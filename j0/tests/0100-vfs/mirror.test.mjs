import test from 'node:test';
import assert from 'node:assert/strict';
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { createWorld } from '../harness.mjs';
import { ROUTER_FILES } from './support.mjs';

const MIRROR_FILES = [
    ...ROUTER_FILES,
    'j0006b-vfs-opid.js',
    'j0026-vfs-idb-tx.js',
    'j0027-vfs-idb-nodes.js',
    'j0028-vfs-idb-channel.js',
    'j0029-vfs-idb-ops.js',
    'j0030-vfs-idb.js'
];

let dbSeq = 0;

function makeWorld(globals = {}) {
    const world = createWorld({
        only: MIRROR_FILES,
        extra: ['0100-vfs--remote'],
        globals: { indexedDB: new IDBFactory(), IDBKeyRange, ...globals }
    });
    world.j0.QA = true;
    return world;
}

// In-memory remote mock with rev, changes feed (since + tombstones), offline toggle, auth toggle and opId idempotency.
function makeFar(world) {
    const { VfsError } = world.j0.vfs;
    const files = new Map();
    const log = [];
    const seenOps = new Map();
    let revSeq = 0;
    const ctrl = { offline: false, unauth: false, staleBefore: 0, writes: 0 };

    const checkNet = () => {
        if (ctrl.unauth) {
            throw new VfsError('EPERM', 'Expired', { status: 401, reason: 'auth-required' });
        }
        if (ctrl.offline) {
            throw new VfsError('EOFFLINE', 'Offline');
        }
    };

    const backend = {
        kind: 'remote',
        caps: Object.freeze({
            sync: false, binary: true, rev: true, changes: true, persistent: true,
            ssr: false, mtime: true, caseSensitive: true, emptyDirs: false,
            transactional: false, watch: false, move: false, maxValueBytes: null, maxTotalBytes: null
        }),
        probe: () => ({ ok: true }),
        async stat(path) {
            checkNet();
            const rec = files.get(path);
            return rec ? { ...rec.stat } : null;
        },
        async read(path, as = 'text') {
            checkNet();
            const rec = files.get(path);
            if (!rec) {
                return null;
            }
            const data = as === 'bytes' ? rec.bytes.slice() : new TextDecoder().decode(rec.bytes);
            return { data, stat: { ...rec.stat } };
        },
        async write(path, data, opts = {}) {
            checkNet();
            if (opts.opId && seenOps.has(opts.opId)) {
                return seenOps.get(opts.opId);
            }
            const cur = files.get(path);
            if (opts.ifRev === null && cur) {
                throw new VfsError('ECONFLICT', 'exists', { path, current: { ...cur.stat } });
            }
            if (typeof opts.ifRev === 'string' && (!cur || cur.stat.rev !== opts.ifRev)) {
                throw new VfsError('ECONFLICT', 'stale', { path, current: cur ? { ...cur.stat } : null });
            }
            const bytes = data instanceof Uint8Array ? data.slice() : new TextEncoder().encode(String(data));
            const stat = { path, kind: 'file', size: bytes.length, mime: opts.mime || 'text/plain', mtime: Date.now(), rev: 'r' + (++revSeq), meta: opts.meta || {} };
            files.set(path, { bytes, stat });
            log.push({ seq: revSeq, entry: { ...stat } });
            ctrl.writes += 1;
            if (opts.opId) {
                seenOps.set(opts.opId, stat);
            }
            return { ...stat };
        },
        async remove(path, opts = {}) {
            checkNet();
            const cur = files.get(path);
            if (typeof opts.ifRev === 'string' && (!cur || cur.stat.rev !== opts.ifRev)) {
                throw new VfsError('ECONFLICT', 'stale', { path, current: cur ? { ...cur.stat } : null });
            }
            if (!cur) {
                return 0;
            }
            files.delete(path);
            revSeq += 1;
            log.push({ seq: revSeq, entry: { path, kind: 'file', deleted: true, rev: 'r' + revSeq } });
            return 1;
        },
        async list(_dir, opts = {}) {
            checkNet();
            if (opts.since !== undefined) {
                const n = Number(opts.since);
                if (n < ctrl.staleBefore) {
                    throw new VfsError('ESTALE', 'Checkpoint expired');
                }
                const entries = log.filter((it) => it.seq > n).map((it) => ({ ...it.entry }));
                return { entries, cursor: null, checkpoint: String(revSeq) };
            }
            const entries = Array.from(files.values()).map((rec) => ({ ...rec.stat }));
            return { entries, cursor: null, checkpoint: String(revSeq) };
        }
    };
    return { backend, ctrl, files };
}

test('R09: 100000 generated opIds have zero collisions and obey grammar', () => {
    const world = makeWorld();
    const { opId } = world.j0.ns('vfs.internal');
    opId.setAppId('ai0');
    const re = /^ai0-work-[A-Za-z0-9_-]{8}-[A-Za-z0-9_-]{8}$/;
    const set = new Set();
    for (let i = 0; i < 100000; i++) {
        const id = opId.generate('work');
        assert.equal(re.test(id), true, id);
        set.add(id);
    }
    assert.equal(set.size, 100000);
});

test('M01: offline edit, coalescing, reconnect drain and tombstone delete with no resurrection', async () => {
    const world = makeWorld();
    const { vfs } = world.j0;
    const near = vfs.backends.idb({ db: 'm-' + (++dbSeq), channel: null });
    const far = makeFar(world);
    far.ctrl.offline = true;

    const m = vfs.mirror({ near, far: far.backend, clientId: 'c1' });
    vfs.mount('work', m);

    await vfs.write('work:/doc.txt', 'v1');
    await vfs.write('work:/doc.txt', 'v2');
    assert.equal(vfs.sync.state('work:/doc.txt'), 'pending');
    assert.equal((await vfs.sync.flush('work')).offline, true);
    assert.equal(far.files.size, 0);

    far.ctrl.offline = false;
    const drained = await vfs.sync.flush('work');
    assert.equal(drained.pushed, 1);
    assert.equal(vfs.sync.state('work:/doc.txt'), 'synced');
    assert.equal(new TextDecoder().decode(far.files.get('/doc.txt').bytes), 'v2');

    // Delete on far from another device -> pull removes locally without resurrection.
    const remoteRev = far.files.get('/doc.txt').stat.rev;
    await far.backend.remove('/doc.txt', { ifRev: remoteRev });
    const pulled = await vfs.sync.flush('work');
    assert.equal(pulled.pulled, 1);
    assert.equal(await vfs.stat('work:/doc.txt'), null);
});

test('M01: conflict ask keeps conflict copy, 401 suspends outbox, ESTALE triggers full resync', async () => {
    const world = makeWorld();
    const { vfs } = world.j0;
    const conflicts = [];
    const auths = [];
    world.j0.bus.on('j0:vfs:conflict', (p) => conflicts.push(p));
    world.j0.bus.on('j0:vfs:auth-required', (p) => auths.push(p));

    const near = vfs.backends.idb({ db: 'm-' + (++dbSeq), channel: null });
    const far = makeFar(world);
    await far.backend.write('/note.txt', 'remote-v1', { ifRev: null });

    const m = vfs.mirror({ near, far: far.backend, onConflict: 'ask', clientId: 'tabA' });
    vfs.mount('work', m);
    await vfs.sync.flush('work');
    assert.equal(await vfs.read('work:/note.txt', 'text'), 'remote-v1');

    // Concurrent edit on far and near.
    const r1 = far.files.get('/note.txt').stat.rev;
    await far.backend.write('/note.txt', 'remote-v2', { ifRev: r1 });
    await vfs.write('work:/note.txt', 'local-v2');
    await vfs.sync.flush('work');

    assert.equal(vfs.sync.state('work:/note.txt'), 'conflict');
    assert.equal(conflicts.length, 1);
    assert.equal(await vfs.read('work:/note.txt', 'text'), 'remote-v2');
    const listed = await vfs.list('work:/');
    const copy = listed.entries.find((e) => e.path.includes('(conflict '));
    assert.ok(copy);
    assert.equal(await vfs.read('work:' + copy.path, 'text'), 'local-v2');

    // 401 suspends outbox without dropping pending writes.
    await vfs.write('work:/pending.txt', 'keep');
    far.ctrl.unauth = true;
    assert.equal((await vfs.sync.flush('work')).suspended, true);
    assert.equal(auths.length, 1);
    far.ctrl.unauth = false;
    await m.resume();
    assert.equal(new TextDecoder().decode(far.files.get('/pending.txt').bytes), 'keep');

    // ESTALE triggers full resync.
    await far.backend.write('/extra.txt', 'from-far', { ifRev: null });
    far.ctrl.staleBefore = 9999;
    await vfs.sync.flush('work');
    assert.equal(await vfs.read('work:/extra.txt', 'text'), 'from-far');
});

test('M01: seed is idempotent, respects maxBytes and uses navigator.locks when present', async () => {
    let lockCalls = 0;
    const world = makeWorld({
        navigator: {
            locks: {
                async request(_name, fn) {
                    lockCalls += 1;
                    return fn();
                }
            }
        }
    });
    const { vfs } = world.j0;
    const near = vfs.backends.idb({ db: 'm-' + (++dbSeq), channel: null });
    await near.write('/small.txt', 'hi');
    await near.write('/big.txt', '1234567890');
    const far = makeFar(world);

    vfs.mount('work', vfs.mirror({ near, far: far.backend, seed: true, maxBytes: 5 }));
    await vfs.sync.flush('work');
    assert.equal(far.files.has('/small.txt'), true);
    assert.equal(far.files.has('/big.txt'), false);
    assert.equal(lockCalls, 1);

    // Second flush does not re-seed.
    const before = far.ctrl.writes;
    await vfs.sync.flush('work');
    assert.equal(far.ctrl.writes, before);
});