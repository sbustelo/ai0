(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || typeof j0.ns !== 'function') {
        return;
    }
    const ns = j0.ns('vfs.internal');
    if (!ns.errors || !ns.path || ns.ioZipParse) {
        return;
    }

    const { VfsError } = ns.errors;
    const decoder = new TextDecoder('utf-8', { fatal: true });
    const DRIVE_PREFIX = /^[A-Za-z]:/;

    function corrupt(msg) {
        return new VfsError('ECORRUPT', msg, { op: 'unpack' });
    }

    function findEocd(bytes, dv) {
        const min = Math.max(0, bytes.length - 65557);
        for (let i = bytes.length - 22; i >= min; i--) {
            if (dv.getUint32(i, true) === 0x06054b50 && dv.getUint16(i + 20, true) === bytes.length - i - 22) {
                return i;
            }
        }
        throw corrupt('Invalid ZIP: end of central directory not found.');
    }

    function readEocd(bytes, dv, maxEntries) {
        if (bytes.length < 22) {
            throw corrupt('Invalid ZIP: archive too short.');
        }
        const pos = findEocd(bytes, dv);
        const count = dv.getUint16(pos + 10, true);
        const cdSize = dv.getUint32(pos + 12, true);
        const cdOffset = dv.getUint32(pos + 16, true);
        const hasZip64Loc = pos >= 20 && dv.getUint32(pos - 20, true) === 0x07064b50;
        if (hasZip64Loc || count === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) {
            throw new VfsError('EUNSUPPORTED', 'ZIP64 archives are not supported.', { op: 'unpack' });
        }
        if (count > maxEntries) {
            throw new VfsError('EINVAL', 'ZIP entry count exceeds maxEntries.', { op: 'unpack' });
        }
        if (cdOffset + cdSize > pos) {
            throw corrupt('Invalid ZIP: central directory out of bounds.');
        }
        return { count, cdSize, cdOffset };
    }

    function sanitizeEntryPath(rawName) {
        if (rawName.includes('\\') || rawName.startsWith('/') || DRIVE_PREFIX.test(rawName)) {
            throw new VfsError('EINVAL', 'Unsafe ZIP entry path: ' + rawName, { op: 'unpack', path: rawName });
        }
        const isDir = rawName.endsWith('/');
        const trimmed = isDir ? rawName.slice(0, -1) : rawName;
        if (trimmed === '') {
            return { isDir: true, path: '/' };
        }
        return { isDir, path: ns.path.norm('/' + trimmed) };
    }

    function validateCentralFlags(flags, method, compSize, uncompSize, localOffset) {
        if (flags & 1) {
            throw new VfsError('EUNSUPPORTED', 'Encrypted ZIP entries are not supported.', { op: 'unpack' });
        }
        if (compSize === 0xffffffff || uncompSize === 0xffffffff || localOffset === 0xffffffff) {
            throw new VfsError('EUNSUPPORTED', 'ZIP64 entries are not supported.', { op: 'unpack' });
        }
        if (method !== 0 && method !== 8) {
            throw new VfsError('EUNSUPPORTED', 'Unsupported ZIP compression method: ' + method, { op: 'unpack' });
        }
    }

    function parseCentralEntry(bytes, dv, pos) {
        if (pos + 46 > bytes.length || dv.getUint32(pos, true) !== 0x02014b50) {
            throw corrupt('Invalid ZIP: bad central directory header.');
        }
        const method = dv.getUint16(pos + 10, true);
        const crc = dv.getUint32(pos + 16, true);
        const compSize = dv.getUint32(pos + 20, true);
        const uncompSize = dv.getUint32(pos + 24, true);
        const nameLen = dv.getUint16(pos + 28, true);
        const localOffset = dv.getUint32(pos + 42, true);
        validateCentralFlags(dv.getUint16(pos + 8, true), method, compSize, uncompSize, localOffset);
        const nextPos = pos + 46 + nameLen + dv.getUint16(pos + 30, true) + dv.getUint16(pos + 32, true);
        if (nextPos > bytes.length) {
            throw corrupt('Invalid ZIP: central directory entry truncated.');
        }
        let rawName;
        try {
            rawName = decoder.decode(bytes.subarray(pos + 46, pos + 46 + nameLen));
        } catch (err) {
            throw corrupt('Invalid ZIP: non-UTF-8 entry name.');
        }
        const clean = sanitizeEntryPath(rawName);
        return { nextPos, entry: { path: clean.path, isDir: clean.isDir, method, crc, compSize, localOffset } };
    }

    ns.ioZipParse = Object.freeze({ corrupt, readEocd, parseCentralEntry });
})();