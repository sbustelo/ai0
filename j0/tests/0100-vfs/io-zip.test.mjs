import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { createWorld } from '../harness.mjs';
import { ROUTER_FILES } from './support.mjs';

const ioWorld = () => createWorld({ only: ROUTER_FILES, extra: ['0100-vfs--io'] });
const E = (code) => ({ name: 'VfsError', code });

function makeRawZip(entries) {
    const enc = new TextEncoder();
    const { crc32 } = ioWorld().j0.vfs.hash;
    let localLen = 0;
    let cdLen = 0;
    const prepared = entries.map((e) => {
        const nameBytes = enc.encode(e.name);
        const raw = typeof e.data === 'string' ? enc.encode(e.data) : e.data;
        const method = e.method === undefined ? 0 : e.method;
        const body = method === 8 ? new Uint8Array(deflateRawSync(raw)) : raw;
        const item = {
            nameBytes,
            body,
            uncompLen: raw.length,
            method,
            flags: e.flags === undefined ? 0x0800 : e.flags,
            crc: e.crc === undefined ? crc32(raw) : e.crc,
            off: localLen
        };
        localLen += 30 + nameBytes.length + body.length;
        cdLen += 46 + nameBytes.length;
        return item;
    });
    const out = new Uint8Array(localLen + cdLen + 22);
    const dv = new DataView(out.buffer);
    let p = 0;
    prepared.forEach((it) => {
        dv.setUint32(p, 0x04034b50, true);
        dv.setUint16(p + 4, 20, true);
        dv.setUint16(p + 6, it.flags, true);
        dv.setUint16(p + 8, it.method, true);
        dv.setUint32(p + 14, it.crc, true);
        dv.setUint32(p + 18, it.body.length, true);
        dv.setUint32(p + 22, it.uncompLen, true);
        dv.setUint16(p + 26, it.nameBytes.length, true);
        out.set(it.nameBytes, p + 30);
        out.set(it.body, p + 30 + it.nameBytes.length);
        p += 30 + it.nameBytes.length + it.body.length;
    });
    prepared.forEach((it) => {
        dv.setUint32(p, 0x02014b50, true);
        dv.setUint16(p + 4, 20, true);
        dv.setUint16(p + 6, 20, true);
        dv.setUint16(p + 8, it.flags, true);
        dv.setUint16(p + 10, it.method, true);
        dv.setUint32(p + 16, it.crc, true);
        dv.setUint32(p + 20, it.body.length, true);
        dv.setUint32(p + 24, it.uncompLen, true);
        dv.setUint16(p + 28, it.nameBytes.length, true);
        dv.setUint32(p + 42, it.off, true);
        out.set(it.nameBytes, p + 46);
        p += 46 + it.nameBytes.length;
    });
    dv.setUint32(p, 0x06054b50, true);
    dv.setUint16(p + 8, prepared.length, true);
    dv.setUint16(p + 10, prepared.length, true);
    dv.setUint32(p + 12, cdLen, true);
    dv.setUint32(p + 16, localLen, true);
    return out;
}

test('I04: isZip recognizes PK0304, PK0506 and rejects short or plain inputs', async () => {
    const { io } = ioWorld().j0.vfs;
    const localSig = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x00]);
    const emptySig = new Uint8Array([0x50, 0x4b, 0x05, 0x06]);
    const shortBuf = new Uint8Array([0x50, 0x4b, 0x03]);
    const plain = new TextEncoder().encode('hello world');
    assert.equal(io.isZip(localSig), true);
    assert.equal(io.isZip(emptySig), true);
    assert.equal(io.isZip(shortBuf), false);
    assert.equal(io.isZip(plain), false);
    assert.equal(await io.isZip(new Blob([localSig])), true);
    assert.equal(await io.isZip(new Blob([plain])), false);
});

test('I01: pack and unpack roundtrip preserves bytes, paths and CRC32', async () => {
    const { vfs } = ioWorld().j0;
    vfs.mount('src', vfs.backends.memory());
    vfs.mount('dst', vfs.backends.memory());
    const bin = new Uint8Array([0, 1, 2, 255, 128, 64]);
    await vfs.write('src:/a.txt', 'hello');
    await vfs.write('src:/sub/b.bin', bin);
    const blob = await vfs.io.pack('src:/');
    assert.equal(await vfs.io.isZip(blob), true);
    const res = await vfs.io.unpack(blob, 'dst:/out');
    assert.equal(res.count, 2);
    assert.equal(await vfs.read('dst:/out/a.txt', 'text'), 'hello');
    assert.deepEqual(await vfs.read('dst:/out/sub/b.bin', 'bytes'), bin);
});

test('I01: empty directory packs to a valid PK0506 ZIP and unpacks cleanly', async () => {
    const { vfs } = ioWorld().j0;
    vfs.mount('m', vfs.backends.memory());
    const blob = await vfs.io.pack('m:/');
    assert.equal(blob.size, 22);
    assert.equal(await vfs.io.isZip(blob), true);
    const res = await vfs.io.unpack(blob, 'm:/');
    assert.equal(res.count, 0);
});

test('I02: zip-slip entries are rejected with nothing written, while a..b is accepted', async () => {
    const { vfs } = ioWorld().j0;
    vfs.mount('m', vfs.backends.memory());
    for (const bad of ['../x', '/x', 'a\\..\\b', 'C:/x']) {
        const zip = makeRawZip([{ name: 'ok.txt', data: 'safe' }, { name: bad, data: 'evil' }]);
        await assert.rejects(vfs.io.unpack(zip, 'm:/'), E('EINVAL'), bad);
        assert.equal(await vfs.stat('m:/ok.txt'), null, 'nothing written on ' + bad);
    }
    const okZip = makeRawZip([{ name: 'a..b', data: 'legit' }]);
    const res = await vfs.io.unpack(okZip, 'm:/');
    assert.equal(res.count, 1);
    assert.equal(await vfs.read('m:/a..b', 'text'), 'legit');
});

test('I03: maxBytes while inflating and maxEntries reject with EINVAL and no partial output', async () => {
    const { vfs } = ioWorld().j0;
    vfs.mount('m', vfs.backends.memory());
    const deflated = makeRawZip([
        { name: 'first.txt', data: '12345', method: 8 },
        { name: 'bomb.txt', data: 'A'.repeat(2048), method: 8 }
    ]);
    await assert.rejects(vfs.io.unpack(deflated, 'm:/', { maxBytes: 100 }), E('EINVAL'));
    assert.equal(await vfs.stat('m:/first.txt'), null);
    await assert.rejects(vfs.io.unpack(deflated, 'm:/', { maxEntries: 1 }), E('EINVAL'));
    assert.equal(await vfs.stat('m:/first.txt'), null);
    const ok = await vfs.io.unpack(deflated, 'm:/', { maxBytes: 4096 });
    assert.equal(ok.count, 2);
    assert.equal((await vfs.read('m:/bomb.txt', 'text')).length, 2048);
});

test('unpack handles onExists policies and rejects encrypted or corrupt ZIPs', async () => {
    const { vfs } = ioWorld().j0;
    vfs.mount('m', vfs.backends.memory());
    await vfs.write('m:/a.txt', 'old');
    const zip = makeRawZip([{ name: 'a.txt', data: 'new' }]);
    await assert.rejects(vfs.io.unpack(zip, 'm:/', { onExists: 'error' }), E('EEXIST'));
    assert.equal((await vfs.io.unpack(zip, 'm:/', { onExists: 'skip' })).skipped, 1);
    assert.equal(await vfs.read('m:/a.txt', 'text'), 'old');
    const renamed = await vfs.io.unpack(zip, 'm:/', { onExists: 'rename' });
    assert.deepEqual(renamed.paths, ['/a (1).txt']);
    await vfs.io.unpack(zip, 'm:/', { onExists: 'overwrite' });
    assert.equal(await vfs.read('m:/a.txt', 'text'), 'new');
    const encrypted = makeRawZip([{ name: 's.txt', data: 'x', flags: 0x0801 }]);
    await assert.rejects(vfs.io.unpack(encrypted, 'm:/'), E('EUNSUPPORTED'));
    const badCrc = makeRawZip([{ name: 'c.txt', data: 'x', crc: 0x12345678 }]);
    await assert.rejects(vfs.io.unpack(badCrc, 'm:/'), E('ECORRUPT'));
});