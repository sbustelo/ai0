import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld } from '../harness.mjs';

const codec = () => createWorld({ only: ['j0005-vfs-errors.js', 'j0008-vfs-codec.js'] }).j0.ns('vfs.internal').codec;
const code = (c) => ({ name: 'VfsError', code: c });
const dec = (bytes) => new TextDecoder().decode(bytes);
const enc = (text) => new TextEncoder().encode(text);

test('toBytes encodes text as UTF-8 with a default mime', () => {
    const { toBytes } = codec();
    const out = toBytes('h\u00e9llo');
    assert.deepEqual(Array.from(out.bytes), Array.from(enc('h\u00e9llo')));
    assert.equal(out.mime, 'text/plain');
    assert.equal(toBytes('x', 'text/markdown').mime, 'text/markdown');
});

test('toBytes copies buffers and views so later writes cannot leak in', () => {
    const { toBytes } = codec();
    const src = Uint8Array.from([1, 2, 3, 4, 5]);
    const view = src.subarray(1, 4);
    const fromView = toBytes(view);
    const fromBuf = toBytes(src.buffer);
    src[2] = 99;
    assert.deepEqual(Array.from(fromView.bytes), [2, 3, 4]);
    assert.deepEqual(Array.from(fromBuf.bytes), [1, 2, 3, 4, 5]);
    assert.equal(fromView.mime, 'application/octet-stream');
    assert.equal(toBytes(view, 'image/png').mime, 'image/png');
});

test('toBytes stores JSON values as application/json', () => {
    const { toBytes } = codec();
    const bare = Object.assign(Object.create(null), { k: 1 });
    const cases = [
        [{ a: 1, b: [true, null, 'x'] }, '{"a":1,"b":[true,null,"x"]}'],
        [[1, 2], '[1,2]'], [42, '42'], [false, 'false'], [null, 'null'], [bare, '{"k":1}']
    ];
    cases.forEach(([value, text]) => {
        const out = toBytes(value);
        assert.equal(dec(out.bytes), text);
        assert.equal(out.mime, 'application/json');
    });
});

test('toBytes rejects values JSON would silently change or drop', () => {
    const { toBytes } = codec();
    const cyclic = {};
    cyclic.self = cyclic;
    class Box { constructor() { this.v = 1; } }
    const sparse = [1, , 3];
    const bad = [undefined, () => 1, Symbol('s'), NaN, Infinity, -Infinity, 10n, new Date(0), new Map(), new Set(), /x/,
        cyclic, { a: undefined }, { f() {} }, { n: NaN }, [undefined], sparse, new Box(), { d: new Date(0) }, { u: new Uint8Array(1) }];
    bad.forEach((value) => assert.throws(() => toBytes(value), code('EINVAL')));
});

test('mime must be printable ASCII up to 255 characters', () => {
    const { toBytes } = codec();
    ['', 'a\nb', 'x'.repeat(256), 'caf\u00e9/x', 42, null].forEach((m) => assert.throws(() => toBytes('x', m), code('EINVAL')));
    assert.equal(toBytes('x', 'x'.repeat(255)).mime.length, 255);
});

test('Blob input needs the async path and keeps its type', async () => {
    const { toBytes, toBytesAsync } = codec();
    const blob = new Blob(['ab'], { type: 'image/png' });
    assert.throws(() => toBytes(blob), code('EUNSUPPORTED'));
    const out = await toBytesAsync(blob);
    assert.deepEqual([Array.from(out.bytes), out.mime], [[97, 98], 'image/png']);
    assert.equal((await toBytesAsync(blob, 'image/x')).mime, 'image/x');
    assert.equal((await toBytesAsync(new Blob(['z']))).mime, 'application/octet-stream');
    assert.equal(dec((await toBytesAsync('plain')).bytes), 'plain');
    await assert.rejects(toBytesAsync(blob, ''), code('EINVAL'));
});

test('errors carry the call context', () => {
    const { toBytes, fromBytes } = codec();
    const ctx = { mount: 'data', path: '/a', op: 'write' };
    assert.throws(() => toBytes(undefined, undefined, ctx),
        (e) => e.code === 'EINVAL' && e.mount === 'data' && e.path === '/a' && e.op === 'write');
    assert.throws(() => fromBytes(Uint8Array.from([0xff]), '', 'text', { op: 'read' }),
        (e) => e.code === 'ECORRUPT' && e.op === 'read' && e.cause instanceof Error);
});

test('fromBytes decodes text without touching a BOM and parses JSON', () => {
    const { fromBytes } = codec();
    assert.equal(fromBytes(Uint8Array.from([0xef, 0xbb, 0xbf, 0x61]), '', 'text'), '\ufeffa');
    assert.deepEqual(fromBytes(enc('{"a":[1,2]}'), '', 'json'), { a: [1, 2] });
    assert.equal(fromBytes(enc(''), '', 'text'), '');
});

test('fromBytes never turns corrupt data into a value', () => {
    const { fromBytes } = codec();
    const cases = [[Uint8Array.from([0xff, 0xfe]), 'text'], [Uint8Array.from([0xc3]), 'json'],
        [enc('{bad'), 'json'], [enc(''), 'json'], [enc('\ufeff{}'), 'json']];
    cases.forEach(([bytes, as]) => assert.throws(() => fromBytes(bytes, '', as), code('ECORRUPT')));
});

test('fromBytes returns copies and honors the mime for blobs', async () => {
    const { fromBytes } = codec();
    const stored = Uint8Array.from([1, 2, 3]);
    const out = fromBytes(stored, '', 'bytes');
    out[0] = 9;
    assert.equal(stored[0], 1);
    const blob = fromBytes(stored, 'image/png', 'blob');
    assert.equal(blob.type, 'image/png');
    assert.deepEqual(Array.from(new Uint8Array(await blob.arrayBuffer())), [1, 2, 3]);
    assert.equal(fromBytes(stored, '', 'blob').type, 'application/octet-stream');
    ['', 'Text', null, undefined, 'buffer'].forEach((as) => assert.throws(() => fromBytes(stored, '', as), code('EINVAL')));
});

test('cleanMeta clones plain objects within 4 KiB', () => {
    const { cleanMeta } = codec();
    assert.deepEqual(cleanMeta(undefined), {});
    const src = { title: 't', tags: ['a'] };
    const out = cleanMeta(src);
    out.tags.push('b');
    assert.deepEqual(src, { title: 't', tags: ['a'] });
    const sized = (n) => ({ a: 'x'.repeat(n) });
    assert.deepEqual(Object.keys(cleanMeta(sized(4088))), ['a']);
    assert.throws(() => cleanMeta(sized(4089)), code('EINVAL'));
    [null, 'x', 1, [], [1], () => 1, new Date(0), { f: () => 1 }].forEach((m) => assert.throws(() => cleanMeta(m), code('EINVAL')));
});