import test from 'node:test';
import assert from 'node:assert/strict';
import { flatWorld } from './support.mjs';

const { flat } = flatWorld().j0.ns('vfs.internal');
const E = (code) => ({ name: 'VfsError', code });

// A bare medium: misses return undefined and paths() returns an iterator, as a sloppy medium would.
function plain(extra = {}) {
    const files = new Map();
    let n = 0;
    return Object.assign({
        files,
        get: (path) => files.get(path),
        put: (path, rec) => { files.set(path, rec); },
        del: (path) => { files.delete(path); },
        paths: () => files.keys(),
        nextRev: () => String(++n)
    }, extra);
}

test('build rejects media that miss a required method', () => {
    const ok = plain();
    ['get', 'put', 'del', 'paths'].forEach((name) => {
        assert.throws(() => flat.build({ ...ok, [name]: undefined }), TypeError);
    });
    assert.throws(() => flat.build(null), TypeError);
    assert.throws(() => flat.build(plain({ nextRev: undefined }), { caps: { rev: true } }), TypeError);
    assert.doesNotThrow(() => flat.build(plain({ nextRev: undefined })));
});

test('a bare text-only medium gives the full backend surface', async () => {
    const b = flat.build(plain());
    assert.equal(await b.read('/x', 'text'), null);
    assert.equal(await b.stat('/x'), null);
    const w = await b.write('/d/h.txt', 'h\u00e9llo', { meta: { k: 1 } });
    assert.deepEqual(w, { path: '/d/h.txt', kind: 'file', size: 6, mime: 'text/plain', meta: { k: 1 } });
    assert.deepEqual(await b.read('/d/h.txt', 'text'), { data: 'h\u00e9llo', stat: w });
    assert.deepEqual(await b.stat('/d'), { path: '/d', kind: 'dir' });
    assert.deepEqual((await b.list('/')).entries, [{ path: '/d', kind: 'dir' }]);
    assert.equal(await b.remove('/d', { recursive: true }), 1);
    assert.equal(await b.stat('/d'), null);
    assert.deepEqual(b.probe(), { ok: true });
});

test('the backend surface is frozen and caps merge over the defaults', () => {
    const b = flat.build(plain(), { caps: { binary: true, persistent: true } });
    assert.equal(Object.isFrozen(b), true);
    assert.equal(Object.isFrozen(b.caps), true);
    assert.deepEqual([b.caps.sync, b.caps.binary, b.caps.persistent, b.caps.rev, b.caps.maxTotalBytes], [true, true, true, false, null]);
    const names = ['caps', 'probe', 'stat', 'read', 'write', 'remove', 'list', 'statSync', 'readSync', 'writeSync', 'removeSync', 'listSync'];
    assert.deepEqual(Object.keys(b).sort(), names.sort());
});

test('rev and mtime appear only when the caps say so', async () => {
    const on = flat.build(plain(), { caps: { rev: true, mtime: true } });
    const first = await on.write('/a', 'x');
    const second = await on.write('/a', 'y');
    assert.equal(typeof first.mtime, 'number');
    assert.deepEqual([first.rev, second.rev], ['1', '2']);
    const off = await flat.build(plain()).write('/a', 'x');
    assert.equal('rev' in off || 'mtime' in off, false);
});

test('ifRev provides create-only and compare-and-swap writes', async () => {
    const b = flat.build(plain(), { caps: { rev: true } });
    const one = await b.write('/a', 'one', { ifRev: null });
    await assert.rejects(b.write('/a', 'two', { ifRev: null }), (e) => e.code === 'ECONFLICT' && e.current.rev === one.rev);
    const two = await b.write('/a', 'two', { ifRev: one.rev });
    await assert.rejects(b.write('/a', 'three', { ifRev: one.rev }), E('ECONFLICT'));
    assert.equal((await b.read('/a', 'text')).data, 'two');
    assert.equal(await b.remove('/a', { ifRev: two.rev }), 1);
    await assert.rejects(b.write('/a', 'x', { ifRev: 7 }), E('EINVAL'));
    await assert.rejects(flat.build(plain()).write('/a', 'x', { ifRev: null }), (e) => e.code === 'EUNSUPPORTED' && e.unmet[0] === 'rev');
});

test('text-only backends refuse binary input, binary ones accept it', async () => {
    const text = flat.build(plain());
    for (const value of [Uint8Array.of(1), Uint8Array.of(1).buffer, new Blob(['x'])]) {
        await assert.rejects(text.write('/b', value), (e) => e.code === 'EUNSUPPORTED' && e.unmet[0] === 'binary');
    }
    assert.throws(() => text.writeSync('/b', Uint8Array.of(1)), E('EUNSUPPORTED'));
    const bin = flat.build(plain(), { caps: { binary: true } });
    const w = await bin.write('/b', new Blob(['ab'], { type: 'image/png' }));
    assert.deepEqual([w.size, w.mime], [2, 'image/png']);
    assert.throws(() => bin.writeSync('/c', new Blob(['x'])), E('EUNSUPPORTED'));
});

test('files and directories never overlap', async () => {
    const b = flat.build(plain());
    await b.write('/a', 'f');
    await b.write('/d/x', 'i');
    await assert.rejects(b.write('/a/b/c', 'x'), E('ENOTDIR'));
    await assert.rejects(b.write('/d', 'x'), E('EISDIR'));
    await assert.rejects(b.write('/', 'x'), E('EISDIR'));
    await assert.rejects(b.read('/d', 'text'), E('EISDIR'));
    await assert.rejects(b.list('/a'), E('ENOTDIR'));
    await assert.rejects(b.remove('/d'), E('ENOTEMPTY'));
    assert.equal(await b.remove('/a/b'), 0);
    assert.deepEqual((await b.list('/', { recursive: true })).entries.map((e) => e.path), ['/a', '/d/x']);
});

test('limits are enforced before storing and replacements count once', async () => {
    const b = flat.build(plain(), { caps: { maxValueBytes: 6, maxTotalBytes: 10 } });
    await b.write('/a', 'aaaaaa');
    await b.write('/b', 'bbbb');
    await b.write('/a', 'aaaaaa');
    await assert.rejects(b.write('/c', 'c'), E('EQUOTA'));
    await assert.rejects(b.write('/a', 'aaaaaaa'), E('EQUOTA'));
    assert.equal((await b.read('/a', 'text')).data, 'aaaaaa');
    assert.equal(await b.stat('/c'), null);
    assert.equal(await b.remove('/b'), 1);
    assert.equal((await b.write('/c', 'cccc')).size, 4);
});

test('medium failures become VfsError and leave no trace', async () => {
    let failure = null;
    const base = plain();
    base.put = (path, rec) => {
        if (failure) {
            throw failure;
        }
        base.files.set(path, rec);
    };
    const b = flat.build(base);
    failure = Object.assign(new Error('full'), { name: 'QuotaExceededError' });
    await assert.rejects(b.write('/a', 'x'), (e) => e.code === 'EQUOTA' && e.cause === failure && e.path === '/a' && e.op === 'write');
    failure = new Error('disk gone');
    await assert.rejects(b.write('/a', 'x'), (e) => e.code === 'EIO' && e.message === 'disk gone');
    assert.equal(await b.stat('/a'), null);
    failure = null;
    assert.equal((await b.write('/a', 'x')).size, 1);
});

test('sync twins and async calls share one state', async () => {
    const b = flat.build(plain(), { caps: { rev: true } });
    const w = b.writeSync('/a', 'one');
    assert.deepEqual(await b.stat('/a'), w);
    assert.deepEqual(b.readSync('/a', 'text'), await b.read('/a', 'text'));
    assert.equal(b.removeSync('/a', { ifRev: w.rev }), 1);
    assert.equal(b.statSync('/a'), null);
    assert.throws(() => b.statSync('bad'), E('EINVAL'));
    await assert.rejects(b.stat('bad'), E('EINVAL'));
    assert.deepEqual(b.listSync('/'), await b.list('/'));
});

test('probe delegates to the medium when it has one', () => {
    const b = flat.build(plain({ probe: () => ({ ok: false, reason: 'blocked' }) }));
    assert.deepEqual(b.probe(), { ok: false, reason: 'blocked' });
});