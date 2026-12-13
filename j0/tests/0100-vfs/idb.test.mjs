import test from 'node:test';
import assert from 'node:assert/strict';
import { IDBFactory, IDBObjectStore } from 'fake-indexeddb';
import { createWorld } from '../harness.mjs';
import { IDB_FILES, idbWorld } from './support.mjs';
import { conformance } from './conformance.mjs';
import { channelHub } from './fake-channel.mjs';

const E = (code) => ({ name: 'VfsError', code });
const tick = () => new Promise((resolve) => setTimeout(resolve, 10));
let counter = 0;

// Every call is a new "browser profile" unless a factory is given. Channels are off unless a test turns them on.
function open(factory = new IDBFactory(), options = {}) {
    const world = idbWorld(factory);
    return world.j0.ns('vfs.internal').backends.idb({ db: 'db' + (++counter), channel: null, ...options });
}

function raw(factory, name, store, mode, fn) {
    return new Promise((resolve, reject) => {
        const req = factory.open(name, 1);
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
            const db = req.result;
            const tx = db.transaction(store, mode);
            const out = fn(tx.objectStore(store));
            tx.oncomplete = () => { db.close(); resolve(out.result); };
            tx.onerror = () => reject(tx.error);
        };
    });
}

conformance('idb', { make: () => open() });

test('caps describe an async, persistent, binary store with revisions', () => {
    const b = open();
    const c = b.caps;
    assert.deepEqual(
        [c.sync, c.binary, c.rev, c.mtime, c.persistent, c.ssr, c.changes, c.transactional, c.watch],
        [false, true, true, true, true, false, false, true, false]
    );
    assert.deepEqual([c.maxValueBytes, c.maxTotalBytes], [null, null]);
    ['stat', 'read', 'write', 'remove', 'list', 'probe'].forEach((name) => assert.equal(typeof b[name], 'function', name));
    ['statSync', 'readSync', 'writeSync', 'removeSync', 'listSync', 'watch'].forEach((name) => assert.equal(name in b, false, name));
    assert.equal(Object.isFrozen(b), true);
});

test('data survives a new instance and databases are isolated by name', async () => {
    const factory = new IDBFactory();
    const first = open(factory, { db: 'shared' });
    const w = await first.write('/x', 'value', { meta: { k: 1 } });
    const second = open(factory, { db: 'shared' });
    assert.deepEqual(await second.stat('/x'), w);
    assert.equal((await second.read('/x', 'text')).data, 'value');
    assert.equal(await open(factory, { db: 'other' }).stat('/x'), null);
    assert.equal(await open().stat('/x'), null);
});

test('revisions are one counter per database, never reused and unique under concurrency', async () => {
    const b = open();
    const revs = [(await b.write('/a', '1')).rev, (await b.write('/b', '1')).rev, (await b.write('/a', '2')).rev];
    assert.deepEqual(revs, ['1', '2', '3']);
    await b.remove('/a');
    assert.equal((await b.write('/c', '1')).rev, '4');
    const many = await Promise.all(Array.from({ length: 20 }, (_, i) => b.write('/p/' + i, 'v')));
    assert.equal(new Set(many.map((s) => s.rev)).size, 20);
});

test('stored bytes are isolated from callers in both directions', async () => {
    const b = open();
    const src = Uint8Array.of(1, 2, 3);
    await b.write('/f', src);
    src[0] = 99;
    const got = (await b.read('/f', 'bytes')).data;
    got[1] = 99;
    assert.deepEqual(Array.from((await b.read('/f', 'bytes')).data), [1, 2, 3]);
});

test('two instances over one database cannot both win a compare-and-swap', async () => {
    const factory = new IDBFactory();
    const a = open(factory, { db: 's' });
    const b = open(factory, { db: 's' });
    const base = await a.write('/doc', 'v0');
    const results = await Promise.allSettled([a.write('/doc', 'A', { ifRev: base.rev }), b.write('/doc', 'B', { ifRev: base.rev })]);
    const won = results.filter((r) => r.status === 'fulfilled');
    const lost = results.filter((r) => r.status === 'rejected');
    assert.deepEqual([won.length, lost.length], [1, 1]);
    assert.equal(lost[0].reason.code, 'ECONFLICT');
    assert.equal(lost[0].reason.current.rev, won[0].value.rev);
});

test('watch reports writes and removals made through another instance, never failed ones or its own', async () => {
    const factory = new IDBFactory();
    const hub = channelHub();
    const a = open(factory, { db: 'w', channel: hub.create });
    const b = open(factory, { db: 'w', channel: hub.create });
    assert.equal(a.caps.watch, true);
    const heardByB = [];
    const heardByA = [];
    const off = b.watch((event) => heardByB.push(event));
    a.watch((event) => heardByA.push(event));
    await a.write('/d/x', '1');
    assert.equal(await a.remove('/d', { recursive: true }), 1);
    assert.equal(await a.remove('/nope'), 0);
    await assert.rejects(a.write('/d/x', 'z', { ifRev: 'zz' }), E('ECONFLICT'));
    await tick();
    assert.deepEqual(heardByB, [{ op: 'write', path: '/d/x' }, { op: 'remove', path: '/d' }]);
    assert.deepEqual(heardByA, []);
    off();
    await a.write('/q', '1');
    await tick();
    assert.equal(heardByB.length, 2);
});

test('malformed channel messages are ignored', async () => {
    const hub = channelHub();
    const b = open(new IDBFactory(), { db: 'w', channel: hub.create });
    const heard = [];
    b.watch((event) => heard.push(event));
    const stranger = hub.create('j0-vfs:w');
    [null, undefined, 'text', 5, {}, { op: 'write' }, { op: 'nope', path: '/a' }, { op: 'write', path: 5 }].forEach((m) => stranger.postMessage(m));
    stranger.postMessage({ op: 'remove', path: '/ok' });
    await tick();
    assert.deepEqual(heard, [{ op: 'remove', path: '/ok' }]);
});

test('a dead channel never fails a write and a working one is picked up again', async () => {
    let broken = true;
    const sent = [];
    const channel = () => ({
        postMessage(message) {
            if (broken) {
                throw new Error('dead');
            }
            sent.push(message);
        },
        addEventListener() {},
        removeEventListener() {}
    });
    const b = open(new IDBFactory(), { channel });
    assert.equal((await b.write('/a', '1')).size, 1);
    broken = false;
    await b.write('/b', '1');
    assert.deepEqual(sent, [{ op: 'write', path: '/b' }]);
});

test('configuration is validated', () => {
    const world = idbWorld();
    const { backends } = world.j0.ns('vfs.internal');
    [undefined, null, '', 5].forEach((db) => assert.throws(() => backends.idb({ db }), TypeError));
    assert.throws(() => backends.idb(), TypeError);
    ['x', 5, {}].forEach((channel) => assert.throws(() => backends.idb({ db: 'a', channel }), TypeError));
    [0, -1, 1.5, '5', NaN].forEach((maxValueBytes) => assert.throws(() => backends.idb({ db: 'a', channel: null, maxValueBytes }), TypeError));
    assert.equal(backends.idb({ db: 'a', channel: null }).caps.watch, false);
    assert.equal(backends.idb({ db: 'a', channel: () => ({}) }).caps.watch, true);
});

test('maxValueBytes rejects oversized values before touching the database', async () => {
    const b = open(undefined, { maxValueBytes: 4 });
    assert.equal(b.caps.maxValueBytes, 4);
    await b.write('/a', 'abcd');
    await assert.rejects(b.write('/a', 'abcde'), (e) => e.code === 'EQUOTA' && e.path === '/a');
    assert.equal((await b.read('/a', 'text')).data, 'abcd');
});

test('ifRev must be a string, and null only on writes', async () => {
    const b = open();
    await assert.rejects(b.write('/a', 'x', { ifRev: 7 }), E('EINVAL'));
    await assert.rejects(b.remove('/a', { ifRev: null }), E('EINVAL'));
    await assert.rejects(b.remove('/a', { ifRev: 7 }), E('EINVAL'));
    assert.equal(await b.stat('/a'), null);
});

test('without IndexedDB the probe fails and every operation says why', async () => {
    const world = createWorld({ only: IDB_FILES });
    const b = world.j0.ns('vfs.internal').backends.idb({ db: 'x', channel: null });
    assert.deepEqual(await b.probe(), { ok: false, reason: 'idb-unavailable' });
    await assert.rejects(b.read('/a', 'text'), (e) => e.code === 'EUNSUPPORTED' && e.reason === 'idb-unavailable');
    await assert.rejects(b.write('/a', 'x'), E('EUNSUPPORTED'));
});

test('a browser that refuses to open the database is a permission error', async () => {
    const denied = { open() { throw new DOMException('denied', 'SecurityError'); } };
    const b = idbWorld(denied).j0.ns('vfs.internal').backends.idb({ db: 'x', channel: null });
    assert.deepEqual(await b.probe(), { ok: false, reason: 'SecurityError' });
    await assert.rejects(b.stat('/a'), E('EPERM'));
});

test('a quota failure while storing rolls the whole write back', async (t) => {
    const b = open();
    const before = await b.write('/a', 'old');
    const original = IDBObjectStore.prototype.put;
    const spy = t.mock.method(IDBObjectStore.prototype, 'put', function (...args) {
        if (this.name === 'data') {
            throw new DOMException('full', 'QuotaExceededError');
        }
        return original.apply(this, args);
    });
    await assert.rejects(b.write('/a', 'new'), (e) => e.code === 'EQUOTA' && e.path === '/a' && e.op === 'write');
    await assert.rejects(b.write('/b', 'x'), E('EQUOTA'));
    spy.mock.restore();
    assert.deepEqual(await b.stat('/a'), before);
    assert.equal(await b.stat('/b'), null);
    assert.equal((await b.write('/a', 'new')).size, 3);
});

test('a metadata record without its bytes is corruption, never an empty value', async () => {
    const factory = new IDBFactory();
    const b = open(factory, { db: 'broken' });
    await b.write('/a', 'x');
    await raw(factory, 'broken', 'data', 'readwrite', (store) => store.delete('/a'));
    await assert.rejects(b.read('/a', 'text'), (e) => e.code === 'ECORRUPT' && e.path === '/a');
    assert.equal((await b.stat('/a')).size, 1);
    assert.equal(await b.remove('/a'), 1);
});

test('batch applies writes and removes atomically and rolls back all changes on failure', async () => {
    const b = open();
    const init = await b.batch([
        { op: 'write', path: '/a', data: '1', ifRev: null },
        { op: 'write', path: '/b', data: '2', ifRev: null }
    ]);
    assert.equal(init.length, 2);
    assert.equal(init[0].rev, '1');
    assert.equal(init[1].rev, '2');

    await assert.rejects(b.batch([
        { op: 'write', path: '/a', data: 'updated', ifRev: init[0].rev },
        { op: 'remove', path: '/b', ifRev: 'wrong-rev' }
    ]), E('ECONFLICT'));
    assert.equal((await b.read('/a', 'text')).data, '1');
    assert.equal((await b.read('/b', 'text')).data, '2');

    const next = await b.batch([
        { op: 'write', path: '/a', data: 'updated', ifRev: init[0].rev },
        { op: 'remove', path: '/b', ifRev: init[1].rev }
    ]);
    assert.equal(next[0].rev, '3');
    assert.equal(next[1], 1);
    assert.equal(await b.stat('/b'), null);
});