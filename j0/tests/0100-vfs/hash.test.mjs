import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { createWorld } from '../harness.mjs';

const hash = () => createWorld({ only: ['j0006-vfs-hash.js'] }).j0.ns('vfs.internal').hash;
const sample = (length, mul) => Uint8Array.from({ length }, (_, i) => (i * mul + 7) & 0xff);

test('crc32 standard vectors', () => {
    const { crc32, crc32Hex } = hash();
    assert.equal(crc32('123456789'), 0xcbf43926);
    assert.equal(crc32(''), 0);
    assert.equal(crc32Hex('123456789'), 'cbf43926');
    assert.equal(crc32Hex(''), '00000000');
    assert.equal(crc32Hex('a'), 'e8b7be43');
});

test('crc32 accepts strings, buffers and views over the same bytes', () => {
    const { crc32 } = hash();
    const bytes = new TextEncoder().encode('xx\u00e1yy');
    const view = new Uint8Array(bytes.buffer, 2, 2);
    assert.equal(crc32('xx\u00e1yy'), crc32(bytes));
    assert.equal(crc32(bytes.buffer), crc32(bytes));
    assert.equal(crc32(view), crc32('\u00e1'));
    assert.throws(() => crc32(42), TypeError);
});

test('crc32 chains across chunks like a single pass', () => {
    const { crc32 } = hash();
    const data = sample(300, 31);
    const whole = crc32(data);
    for (let cut = 0; cut <= data.length; cut += 13) {
        assert.equal(crc32(data.subarray(cut), crc32(data.subarray(0, cut))), whole);
    }
});

test('crc32 matches zlib when available', { skip: typeof zlib.crc32 !== 'function' }, () => {
    const { crc32 } = hash();
    const data = sample(1000, 131);
    assert.equal(crc32(data), zlib.crc32(data));
});

test('crc32Blob streams chunks to the same value', async () => {
    const { crc32Blob } = hash();
    assert.equal(await crc32Blob(new Blob(['1234', '56789'])), 0xcbf43926);
    assert.equal(await crc32Blob(new Blob([])), 0);
});