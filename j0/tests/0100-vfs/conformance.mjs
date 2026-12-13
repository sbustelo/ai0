// Backend conformance suite (C00 to C13). Every backend must pass it, gated by its caps.
// conformance(label, { make, limited }): make() returns a fresh backend, limited(maxValueBytes, maxTotalBytes) a capped one.
import test from 'node:test';
import assert from 'node:assert/strict';

const E = (code) => ({ name: 'VfsError', code });
const FLAGS = ['sync', 'binary', 'rev', 'changes', 'persistent', 'ssr', 'mtime', 'caseSensitive', 'emptyDirs', 'transactional', 'watch', 'move'];
const OPS = ['stat', 'read', 'write', 'remove', 'list'];
const CALLS = [['stat', (p) => [p]], ['read', (p) => [p, 'text']], ['write', (p) => [p, 'x']], ['remove', (p) => [p]], ['list', (p) => [p]]];
const BAD = ['', 'a', '//', '/a//b', '/a//', '/./a', '/a/..', '/a\\b', '/a\u0000b', null];
const STEPS = [
    ['write', ['/a', 'x']], ['write', ['/a/b', 'x']], ['write', ['/d/x', 'y', { meta: { k: 1 } }]],
    ['read', ['/d/x', 'text']], ['read', ['/d', 'text']], ['stat', ['/d']], ['list', ['/']],
    ['remove', ['/d']], ['remove', ['/d', { recursive: true }]], ['read', ['/d/x', 'text']], ['stat', ['bad']]
];
const pathsOf = (res) => res.entries.map((entry) => entry.path);

function needs(ctx, backend, cap) {
    if (backend.caps[cap]) {
        return true;
    }
    ctx.skip('needs caps.' + cap);
    return false;
}

async function outcomes(backend, sync) {
    const out = [];
    for (const [op, args] of STEPS) {
        try {
            out.push({ ok: sync ? backend[op + 'Sync'](...args) : await backend[op](...args) });
        } catch (err) {
            out.push({ err: err.code });
        }
    }
    return JSON.stringify(out, (key, value) => (key === 'mtime' ? undefined : value));
}

function basics(spec) {
    spec('C00', 'surface and caps', async (b) => {
        OPS.forEach((op) => assert.equal(typeof b[op], 'function', op));
        assert.equal(typeof b.probe, 'function');
        assert.equal(typeof (await b.probe()).ok, 'boolean');
        assert.equal(Object.isFrozen(b.caps), true);
        FLAGS.forEach((flag) => assert.equal(typeof b.caps[flag], 'boolean', flag));
        ['maxValueBytes', 'maxTotalBytes'].forEach((key) => assert.ok(b.caps[key] === null || Number.isInteger(b.caps[key]), key));
        if (b.caps.sync) {
            OPS.forEach((op) => assert.equal(typeof b[op + 'Sync'], 'function', op + 'Sync'));
        }
    });
    spec('C01', 'roundtrip text, json and meta', async (b) => {
        const w = await b.write('/d/note.txt', 'h\u00e9llo', { meta: { title: 't', tags: ['a'] } });
        assert.deepEqual([w.path, w.kind, w.size, w.mime], ['/d/note.txt', 'file', 6, 'text/plain']);
        assert.deepEqual(w.meta, { title: 't', tags: ['a'] });
        w.meta.tags.push('b');
        assert.deepEqual(await b.read('/d/note.txt', 'text'), { data: 'h\u00e9llo', stat: (await b.stat('/d/note.txt')) });
        assert.deepEqual((await b.stat('/d/note.txt')).meta.tags, ['a']);
        const doc = { a: [1, { b: null }], c: 'x' };
        await b.write('/d/doc.json', doc);
        const got = await b.read('/d/doc.json', 'json');
        assert.deepEqual(got.data, doc);
        assert.equal(got.stat.mime, 'application/json');
        assert.equal((await b.write('/d/note.txt', 'new')).size, 3);
    });
    spec('C01', 'roundtrip bytes and blobs', async (b, ctx) => {
        if (!needs(ctx, b, 'binary')) {
            return;
        }
        const w = await b.write('/img.png', Uint8Array.of(0, 255, 1, 128), { mime: 'image/png' });
        assert.deepEqual([w.size, w.mime], [4, 'image/png']);
        assert.deepEqual(Array.from((await b.read('/img.png', 'bytes')).data), [0, 255, 1, 128]);
        const blob = (await b.read('/img.png', 'blob')).data;
        assert.equal(blob.type, 'image/png');
        assert.deepEqual(Array.from(new Uint8Array(await blob.arrayBuffer())), [0, 255, 1, 128]);
        assert.deepEqual([(await b.write('/b', new Blob(['ab'], { type: 'text/x' }))).size, (await b.stat('/b')).mime], [2, 'text/x']);
        assert.equal((await b.write('/ab', Uint8Array.of(1, 2).buffer)).size, 2);
    });
    spec('C02', 'missing paths', async (b) => {
        assert.equal(await b.read('/nope', 'text'), null);
        assert.equal(await b.stat('/nope'), null);
        assert.equal(await b.remove('/nope'), 0);
        assert.deepEqual(await b.list('/nope'), { entries: [], cursor: null });
        await assert.rejects(b.read('/nope', 'bad'), E('EINVAL'));
    });
}

function concurrency(spec) {
    spec('C03', 'create-only writes', async (b) => {
        if (!b.caps.rev) {
            await assert.rejects(b.write('/a', 'x', { ifRev: null }), (e) => e.code === 'EUNSUPPORTED' && e.unmet[0] === 'rev');
            await assert.rejects(b.remove('/a', { ifRev: '1' }), E('EUNSUPPORTED'));
            return;
        }
        const one = await b.write('/a', 'one', { ifRev: null });
        await assert.rejects(b.write('/a', 'two', { ifRev: null }), (e) => e.code === 'ECONFLICT' && e.current.rev === one.rev);
        assert.equal((await b.read('/a', 'text')).data, 'one');
    });
    spec('C04', 'stale revisions', async (b, ctx) => {
        if (!needs(ctx, b, 'rev')) {
            return;
        }
        const one = await b.write('/a', 'one');
        const two = await b.write('/a', 'two', { ifRev: one.rev });
        await assert.rejects(b.write('/a', 'three', { ifRev: one.rev }), (e) => e.code === 'ECONFLICT' && e.current.rev === two.rev);
        await assert.rejects(b.remove('/a', { ifRev: one.rev }), E('ECONFLICT'));
        await assert.rejects(b.remove('/gone', { ifRev: one.rev }), (e) => e.code === 'ECONFLICT' && e.current === null);
        assert.equal((await b.read('/a', 'text')).data, 'two');
        assert.equal(await b.remove('/a', { ifRev: two.rev }), 1);
    });
}

function namespace(spec) {
    spec('C05', 'files and directories never overlap', async (b) => {
        await b.write('/a', 'f');
        await b.write('/d/x', 'i');
        await assert.rejects(b.write('/a/b/c', 'x'), E('ENOTDIR'));
        await assert.rejects(b.write('/d', 'x'), E('EISDIR'));
        await assert.rejects(b.write('/', 'x'), E('EISDIR'));
        await assert.rejects(b.read('/d', 'text'), E('EISDIR'));
        await assert.rejects(b.list('/a'), E('ENOTDIR'));
        assert.equal(await b.stat('/a/b'), null);
        assert.deepEqual(await b.stat('/d'), { path: '/d', kind: 'dir' });
    });
    spec('C07', 'remove files and trees', async (b) => {
        await Promise.all(['/a', '/d/x', '/d/y', '/d/s/z'].map((p) => b.write(p, 'v')));
        await assert.rejects(b.remove('/d'), E('ENOTEMPTY'));
        await assert.rejects(b.remove('/d', { recursive: true, ifRev: '1' }), E('EINVAL'));
        assert.equal(await b.remove('/d', { recursive: true }), 3);
        assert.equal(await b.stat('/d'), null);
        assert.equal(await b.remove('/a', { recursive: true }), 1);
        assert.equal(await b.remove('/zzz', { recursive: true }), 0);
    });
}

function listing(spec) {
    spec('C06', 'listing shape, recursion and hidden paths', async (b) => {
        await Promise.all(['/a.txt', '/d/x', '/d/y', '/d/s/z', '/.j0/outbox/1'].map((p) => b.write(p, 'v')));
        const root = await b.list('/');
        assert.deepEqual(pathsOf(root), ['/a.txt', '/d']);
        assert.deepEqual(root.entries.map((e) => e.kind), ['file', 'dir']);
        assert.deepEqual(pathsOf(await b.list('/d')), ['/d/s', '/d/x', '/d/y']);
        const deep = await b.list('/', { recursive: true });
        assert.deepEqual(pathsOf(deep), ['/a.txt', '/d/s/z', '/d/x', '/d/y']);
        assert.ok(deep.entries.every((e) => e.kind === 'file' && typeof e.size === 'number'));
        assert.deepEqual(pathsOf(await b.list('/', { hidden: true })), ['/.j0', '/a.txt', '/d']);
    });
    spec('C06', 'pagination', async (b) => {
        const all = Array.from({ length: 7 }, (_, i) => '/p/' + i);
        await Promise.all(all.map((p) => b.write(p, 'v')));
        const seen = [];
        let cursor = null;
        let pages = 0;
        do {
            const res = await b.list('/p', { limit: 3, cursor });
            assert.ok(res.entries.length <= 3);
            seen.push(...pathsOf(res));
            cursor = res.cursor;
            pages++;
        } while (cursor !== null);
        assert.deepEqual([pages, seen], [3, all]);
        await assert.rejects(b.list('/p', { limit: 0 }), E('EINVAL'));
    });
    spec('C13', 'no change feed means no since', async (b, ctx) => {
        if (b.caps.changes) {
            return ctx.skip('backend has a change feed (tombstone suite)');
        }
        await assert.rejects(b.list('/', { since: 'x' }), (e) => e.code === 'EUNSUPPORTED' && e.unmet[0] === 'changes');
    });
}

function rejection(spec) {
    spec('C08', 'invalid paths fail on every operation', async (b) => {
        for (const [op, argsOf] of CALLS) {
            for (const p of BAD) {
                await assert.rejects(b[op](...argsOf(p)), E('EINVAL'), op + ' ' + String(p));
                if (b.caps.sync) {
                    assert.throws(() => b[op + 'Sync'](...argsOf(p)), E('EINVAL'), op + 'Sync ' + String(p));
                }
            }
        }
        for (const op of ['stat', 'read', 'write']) {
            await assert.rejects(b[op]('/a/', 'text'), E('EINVAL'), op + ' trailing slash');
        }
    });
    spec('C09', 'corrupt data is an error, never null', async (b) => {
        await b.write('/j', '{bad');
        await assert.rejects(b.read('/j', 'json'), E('ECORRUPT'));
        assert.equal((await b.read('/j', 'text')).data, '{bad');
        await b.write('/e', '');
        await assert.rejects(b.read('/e', 'json'), E('ECORRUPT'));
        if (b.caps.binary) {
            await b.write('/bin', Uint8Array.of(0xff, 0xfe));
            await assert.rejects(b.read('/bin', 'text'), E('ECORRUPT'));
            assert.deepEqual(Array.from((await b.read('/bin', 'bytes')).data), [255, 254]);
        }
    });
    spec('C11', 'binary input on a text-only backend', async (b, ctx) => {
        if (b.caps.binary) {
            return ctx.skip('backend supports binary');
        }
        for (const value of [Uint8Array.of(1), Uint8Array.of(1).buffer, new Blob(['x'])]) {
            await assert.rejects(b.write('/b', value), (e) => e.code === 'EUNSUPPORTED' && e.unmet[0] === 'binary');
        }
        assert.equal(await b.stat('/b'), null);
        if (b.caps.sync) {
            assert.throws(() => b.writeSync('/b', Uint8Array.of(1)), E('EUNSUPPORTED'));
        }
    });
}

function limitsAndParity(spec, limited) {
    spec('C10', 'quota is enforced before storing and replacements count once', async (_unused, ctx) => {
        if (!limited) {
            return ctx.skip('no limited factory');
        }
        const b = await limited(8, 12);
        await b.write('/a', 'aaaaaaaa');
        await assert.rejects(b.write('/b', 'bbbbbbbbb'), E('EQUOTA'));
        await assert.rejects(b.write('/c', 'cccccc'), E('EQUOTA'));
        assert.deepEqual([await b.stat('/b'), await b.stat('/c')], [null, null]);
        assert.equal((await b.read('/a', 'text')).data, 'aaaaaaaa');
        await b.write('/a', 'aaaa');
        await b.write('/c', 'cccccc');
        await b.write('/d', 'dd');
        await assert.rejects(b.write('/e', 'e'), E('EQUOTA'));
    });
    spec('C12', 'sync twins match the async calls', async (b, ctx, make) => {
        if (!needs(ctx, b, 'sync')) {
            return;
        }
        assert.equal(await outcomes(b, true), await outcomes(await make(), false));
    });
}

export function conformance(label, { make, limited }) {
    const spec = (id, name, fn) => test(label + ' ' + id + ': ' + name, async (ctx) => fn(await make(), ctx, make));
    basics(spec);
    concurrency(spec);
    namespace(spec);
    listing(spec);
    rejection(spec);
    limitsAndParity((id, name, fn) => spec(id, name, fn), limited ? (v, t) => limited(v, t) : null);
}