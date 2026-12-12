import test from 'node:test';
import assert from 'node:assert/strict';
import { webStorageWorld } from './support.mjs';
import { conformance } from './conformance.mjs';
import { fakeStorage, fakeTarget } from './fake-storage.mjs';

const { backends } = webStorageWorld().j0.ns('vfs.internal');
const E = (code) => ({ name: 'VfsError', code });
const paths = (res) => res.entries.map((entry) => entry.path);
const readEnv = (storage, key) => JSON.parse(storage.getItem(key));

function setup(kind = 'local', storageOptions) {
    const storage = fakeStorage(storageOptions);
    return { storage, b: backends.webStorage(kind, { prefix: 't:', storage, target: {} }) };
}

conformance('webStorage local', { make: () => setup('local').b });
conformance('webStorage session', { make: () => setup('session').b });

test('caps follow the storage kind', () => {
    const local = setup('local').b.caps;
    const session = setup('session').b.caps;
    assert.deepEqual(
        [local.sync, local.binary, local.rev, local.mtime, local.persistent, local.ssr, local.changes, local.watch],
        [true, false, false, true, true, false, false, false]
    );
    assert.equal(session.persistent, false);
    assert.deepEqual([local.maxValueBytes, local.maxTotalBytes], [null, null]);
});

test('each key is one envelope with a frozen layout and no shadow keys', async () => {
    const { storage, b } = setup();
    const w = await b.write('/ui/theme', 'dark', { meta: { a: 1 } });
    assert.deepEqual(Array.from(storage.raw.keys()), ['t:/ui/theme']);
    const env = readEnv(storage, 't:/ui/theme');
    assert.deepEqual(Object.keys(env), ['v', 'mime', 'mtime', 'meta']);
    assert.deepEqual([env.v, env.mime, env.meta], ['dark', 'text/plain', { a: 1 }]);
    assert.equal(env.mtime, w.mtime);
    await b.write('/ui/theme', 'light');
    assert.equal(storage.raw.size, 1);
    assert.equal(await b.remove('/ui/theme'), 1);
    assert.equal(storage.raw.size, 0);
});

test('json values are stored as text and keep their mime', async () => {
    const { storage, b } = setup();
    await b.write('/d.json', { a: [1, 2] });
    const env = readEnv(storage, 't:/d.json');
    assert.deepEqual([env.v, env.mime], ['{"a":[1,2]}', 'application/json']);
    assert.deepEqual((await b.read('/d.json', 'json')).data, { a: [1, 2] });
});

test('a leading BOM survives the roundtrip', async () => {
    const { storage, b } = setup();
    await b.write('/b', '\ufeffa');
    assert.equal(readEnv(storage, 't:/b').v, '\ufeffa');
    assert.equal((await b.read('/b', 'text')).data, '\ufeffa');
});

test('prefixes isolate mounts that share one storage', async () => {
    const storage = fakeStorage();
    const mk = (prefix) => backends.webStorage('local', { prefix, storage, target: {} });
    const outer = mk('j0v:');
    const inner = mk('j0v:ui:');
    await outer.write('/x', 'outer');
    await inner.write('/theme', 'dark');
    storage.setItem('other:/x', 'foreign');
    storage.setItem('plain', 'foreign');
    assert.deepEqual(paths(await outer.list('/', { recursive: true })), ['/x']);
    assert.deepEqual(paths(await inner.list('/', { recursive: true })), ['/theme']);
    assert.equal(await inner.stat('/x'), null);
    assert.equal(storage.getItem('other:/x'), 'foreign');
});

test('keys under the prefix that are not valid paths are ignored', async () => {
    const { storage, b } = setup();
    ['t:garbage', 't:/a//b', 't:/', 't:/x/..', 't:/a\\b'].forEach((key) => storage.setItem(key, 'junk'));
    await b.write('/ok', 'v');
    assert.deepEqual(paths(await b.list('/', { recursive: true })), ['/ok']);
    assert.equal(storage.getItem('t:garbage'), 'junk');
});

test('a malformed envelope is ECORRUPT on read, stat and list, never null', async () => {
    const bad = [
        'not json', '[]', '1', 'null',
        '{"v":1,"mime":"t","mtime":1,"meta":{}}', '{"v":"x","mtime":1,"meta":{}}',
        '{"v":"x","mime":"t","mtime":"1","meta":{}}', '{"v":"x","mime":"t","mtime":1,"meta":[]}',
        '{"v":"x","mime":"t","mtime":1,"meta":null}', '{"v":"x","mime":"t","mtime":1}'
    ];
    for (const raw of bad) {
        const { storage, b } = setup();
        storage.setItem('t:/k', raw);
        await assert.rejects(b.read('/k', 'text'), (e) => e.code === 'ECORRUPT' && e.path === '/k', raw);
        await assert.rejects(b.stat('/k'), E('ECORRUPT'), raw);
        await assert.rejects(b.list('/'), (e) => e.code === 'ECORRUPT' && e.path === '/k', raw);
    }
});

test('an unconditional write or remove heals a corrupt entry without decoding it', async () => {
    const { storage, b } = setup();
    storage.setItem('t:/k', 'garbage');
    await assert.rejects(b.write('/k/x', 'v'), E('ENOTDIR'));
    assert.equal((await b.write('/k', 'fresh')).size, 5);
    assert.equal((await b.read('/k', 'text')).data, 'fresh');
    storage.setItem('t:/k', 'garbage');
    assert.equal(await b.remove('/k'), 1);
    assert.equal(storage.getItem('t:/k'), null);
});

test('a full storage raises EQUOTA and leaves the old value intact', async () => {
    const { b } = setup('local', { quota: 150 });
    await b.write('/a', 'x');
    await assert.rejects(b.write('/big', 'y'.repeat(200)), (e) => e.code === 'EQUOTA' && e.path === '/big' && e.op === 'write');
    assert.equal(await b.stat('/big'), null);
    await assert.rejects(b.write('/a', 'z'.repeat(200)), E('EQUOTA'));
    assert.equal((await b.read('/a', 'text')).data, 'x');
});

test('blocked storage fails the probe and every operation', async () => {
    const world = webStorageWorld();
    const denied = () => Object.assign(new Error('denied'), { name: 'SecurityError' });
    Object.defineProperty(world, 'localStorage', { get() { throw denied(); } });
    const b = world.j0.ns('vfs.internal').backends.webStorage('local', { prefix: 't:', target: {} });
    assert.deepEqual(b.probe(), { ok: false, reason: 'SecurityError' });
    await assert.rejects(b.read('/a', 'text'), E('EPERM'));
    await assert.rejects(b.write('/a', 'x'), E('EPERM'));
    await assert.rejects(b.list('/'), E('EPERM'));
});

test('missing Web Storage reports unavailable', async () => {
    const world = webStorageWorld();
    Object.defineProperty(world, 'localStorage', { value: undefined });
    const b = world.j0.ns('vfs.internal').backends.webStorage('local', { prefix: 't:', target: {} });
    assert.deepEqual(b.probe(), { ok: false, reason: 'webstorage-unavailable' });
    await assert.rejects(b.read('/a', 'text'), (e) => e.code === 'EUNSUPPORTED' && e.reason === 'webstorage-unavailable');
});

test('probe cleans up after itself and detects a storage that drops writes', () => {
    const { storage, b } = setup();
    assert.deepEqual(b.probe(), { ok: true });
    assert.equal(storage.raw.size, 0);
    const lossy = fakeStorage();
    lossy.getItem = () => null;
    const dropped = backends.webStorage('local', { prefix: 't:', storage: lossy, target: {} });
    assert.deepEqual(dropped.probe(), { ok: false, reason: 'webstorage-readback-failed' });
    const full = backends.webStorage('local', { prefix: 't:', storage: fakeStorage({ quota: 0 }), target: {} });
    assert.deepEqual(full.probe(), { ok: false, reason: 'QuotaExceededError' });
});

test('kind and prefix are validated and the default prefix is j0v:', async () => {
    assert.throws(() => backends.webStorage('cookie', { storage: fakeStorage() }), TypeError);
    assert.throws(() => backends.webStorage(undefined, { storage: fakeStorage() }), TypeError);
    ['', 'a/b', 5, null].forEach((prefix) => {
        assert.throws(() => backends.webStorage('local', { prefix, storage: fakeStorage() }), TypeError);
    });
    const storage = fakeStorage();
    await backends.webStorage('local', { storage, target: {} }).write('/x', '1');
    assert.deepEqual(Array.from(storage.raw.keys()), ['j0v:/x']);
});

test('watch forwards storage events from other documents and ignores the rest', () => {
    const storage = fakeStorage();
    const target = fakeTarget();
    const b = backends.webStorage('local', { prefix: 't:', storage, target });
    assert.equal(b.caps.watch, true);
    const seen = [];
    const off = b.watch((event) => seen.push(event));
    const fire = (extra) => target.fire({ storageArea: storage, key: null, newValue: null, ...extra });
    fire({ key: 't:/a', newValue: '{}' });
    fire({ key: 't:/a', newValue: null });
    fire({ key: 'other:/a', newValue: 'x' });
    fire({ key: 't:garbage', newValue: 'x' });
    fire({ storageArea: fakeStorage(), key: 't:/b', newValue: 'x' });
    fire({});
    assert.deepEqual(seen, [{ op: 'write', path: '/a' }, { op: 'remove', path: '/a' }, { op: 'remove', path: '/' }]);
    off();
    assert.equal(target.count(), 0);
    fire({ key: 't:/a', newValue: 'x' });
    assert.equal(seen.length, 3);
});

test('without an event target there is no watch', () => {
    const { b } = setup();
    assert.equal(b.caps.watch, false);
    assert.equal('watch' in b, false);
});