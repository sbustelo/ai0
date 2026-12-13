(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || typeof j0.ns !== 'function') {
        return;
    }
    const ns = j0.ns('vfs.internal');
    if (!ns.errors || !ns.hash || ns.ioZipWrite) {
        return;
    }

    const { VfsError } = ns.errors;
    const { crc32 } = ns.hash;
    const encoder = new TextEncoder();
    const MAX_U16 = 0xffff;
    const MAX_U32 = 0xffffffff;

    function dosStamp(mtime) {
        const d = new Date(typeof mtime === 'number' && Number.isFinite(mtime) ? mtime : Date.now());
        const year = Math.max(1980, Math.min(2107, d.getFullYear())) - 1980;
        const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
        const date = (year << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
        return { time, date };
    }

    function writeLocal(dv, offset, item) {
        dv.setUint32(offset, 0x04034b50, true);
        dv.setUint16(offset + 4, 20, true);
        dv.setUint16(offset + 6, 0x0800, true);
        dv.setUint16(offset + 8, 0, true);
        dv.setUint16(offset + 10, item.stamp.time, true);
        dv.setUint16(offset + 12, item.stamp.date, true);
        dv.setUint32(offset + 14, item.crc, true);
        dv.setUint32(offset + 18, item.bytes.length, true);
        dv.setUint32(offset + 22, item.bytes.length, true);
        dv.setUint16(offset + 26, item.nameBytes.length, true);
        dv.setUint16(offset + 28, 0, true);
    }

    function writeCentral(dv, offset, item) {
        dv.setUint32(offset, 0x02014b50, true);
        dv.setUint16(offset + 4, 20, true);
        dv.setUint16(offset + 6, 20, true);
        dv.setUint16(offset + 8, 0x0800, true);
        dv.setUint16(offset + 10, 0, true);
        dv.setUint16(offset + 12, item.stamp.time, true);
        dv.setUint16(offset + 14, item.stamp.date, true);
        dv.setUint32(offset + 16, item.crc, true);
        dv.setUint32(offset + 20, item.bytes.length, true);
        dv.setUint32(offset + 24, item.bytes.length, true);
        dv.setUint16(offset + 28, item.nameBytes.length, true);
        dv.setUint16(offset + 30, 0, true);
        dv.setUint16(offset + 32, 0, true);
        dv.setUint16(offset + 34, 0, true);
        dv.setUint16(offset + 36, 0, true);
        dv.setUint32(offset + 38, 0, true);
        dv.setUint32(offset + 42, item.localOffset, true);
    }

    function writeEocd(dv, offset, count, cdSize, cdOffset) {
        dv.setUint32(offset, 0x06054b50, true);
        dv.setUint16(offset + 4, 0, true);
        dv.setUint16(offset + 6, 0, true);
        dv.setUint16(offset + 8, count, true);
        dv.setUint16(offset + 10, count, true);
        dv.setUint32(offset + 12, cdSize, true);
        dv.setUint32(offset + 16, cdOffset, true);
        dv.setUint16(offset + 20, 0, true);
    }

    function prepareItems(entries) {
        if (entries.length > MAX_U16) {
            throw new VfsError('EUNSUPPORTED', 'ZIP64 archives are not supported.', { op: 'pack' });
        }
        let localSize = 0;
        let cdSize = 0;
        const items = entries.map((entry) => {
            const nameBytes = encoder.encode(entry.name);
            const bytes = entry.bytes instanceof Uint8Array ? entry.bytes : new Uint8Array(entry.bytes);
            const item = { nameBytes, bytes, crc: crc32(bytes), stamp: dosStamp(entry.mtime), localOffset: localSize };
            localSize += 30 + nameBytes.length + bytes.length;
            cdSize += 46 + nameBytes.length;
            return item;
        });
        if (localSize + cdSize + 22 > MAX_U32) {
            throw new VfsError('EUNSUPPORTED', 'ZIP64 archives are not supported.', { op: 'pack' });
        }
        return { items, localSize, cdSize };
    }

    function createZip(entries) {
        const { items, localSize, cdSize } = prepareItems(entries);
        const out = new Uint8Array(localSize + cdSize + 22);
        const dv = new DataView(out.buffer);
        let pos = 0;
        items.forEach((item) => {
            writeLocal(dv, pos, item);
            out.set(item.nameBytes, pos + 30);
            out.set(item.bytes, pos + 30 + item.nameBytes.length);
            pos += 30 + item.nameBytes.length + item.bytes.length;
        });
        items.forEach((item) => {
            writeCentral(dv, pos, item);
            out.set(item.nameBytes, pos + 46);
            pos += 46 + item.nameBytes.length;
        });
        writeEocd(dv, pos, items.length, cdSize, localSize);
        return out;
    }

    ns.ioZipWrite = Object.freeze({ createZip });
})();