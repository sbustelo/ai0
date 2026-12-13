(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || typeof j0.ns !== 'function') {
        return;
    }
    const ns = j0.ns('vfs.internal');
    if (!ns.errors || !ns.hash || !ns.ioZipParse || ns.ioZipRead) {
        return;
    }

    const { VfsError } = ns.errors;
    const { crc32 } = ns.hash;
    const { corrupt, readEocd, parseCentralEntry } = ns.ioZipParse;

    async function feedWriter(writer, bytes) {
        try {
            await writer.write(bytes);
            await writer.close();
        } catch (err) {
            return err;
        }
        return null;
    }

    function concatChunks(chunks, total) {
        const out = new Uint8Array(total);
        let offset = 0;
        chunks.forEach((chunk) => {
            out.set(chunk, offset);
            offset += chunk.byteLength;
        });
        return out;
    }

    async function inflateLimited(compBytes, budget) {
        if (typeof globalThis.DecompressionStream !== 'function') {
            throw new VfsError('EUNSUPPORTED', 'DecompressionStream is not available.', { op: 'unpack' });
        }
        const ds = new globalThis.DecompressionStream('deflate-raw');
        const writing = feedWriter(ds.writable.getWriter(), compBytes);
        const reader = ds.readable.getReader();
        const chunks = [];
        let entryLen = 0;
        try {
            let step = await reader.read();
            while (!step.done) {
                const chunk = step.value;
                budget.used += chunk.byteLength;
                if (budget.used > budget.max) {
                    await reader.cancel();
                    throw new VfsError('EINVAL', 'ZIP output exceeds maxBytes.', { op: 'unpack' });
                }
                chunks.push(chunk);
                entryLen += chunk.byteLength;
                step = await reader.read();
            }
        } catch (err) {
            await writing;
            throw err instanceof VfsError ? err : corrupt('Invalid ZIP: deflate stream failed.');
        }
        await writing;
        return concatChunks(chunks, entryLen);
    }

    async function extractEntry(bytes, dv, entry, budget) {
        const off = entry.localOffset;
        if (off + 30 > bytes.length || dv.getUint32(off, true) !== 0x04034b50) {
            throw corrupt('Invalid ZIP: bad local file header.');
        }
        const dataStart = off + 30 + dv.getUint16(off + 26, true) + dv.getUint16(off + 28, true);
        const dataEnd = dataStart + entry.compSize;
        if (dataEnd > bytes.length) {
            throw corrupt('Invalid ZIP: entry data truncated.');
        }
        const raw = bytes.subarray(dataStart, dataEnd);
        let out;
        if (entry.method === 0) {
            budget.used += raw.byteLength;
            if (budget.used > budget.max) {
                throw new VfsError('EINVAL', 'ZIP output exceeds maxBytes.', { op: 'unpack' });
            }
            out = raw.slice();
        } else {
            out = await inflateLimited(raw, budget);
        }
        if (crc32(out) !== entry.crc) {
            throw corrupt('Invalid ZIP: CRC32 mismatch on ' + entry.path);
        }
        return { path: entry.path, bytes: out };
    }

    async function toBytes(input) {
        if (ArrayBuffer.isView(input)) {
            return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
        }
        if (Object.prototype.toString.call(input) === '[object ArrayBuffer]') {
            return new Uint8Array(input);
        }
        if (input && typeof input.arrayBuffer === 'function') {
            return new Uint8Array(await input.arrayBuffer());
        }
        throw new VfsError('EINVAL', 'Expected Blob, ArrayBuffer or typed array.', { op: 'unpack' });
    }

    async function readZip(input, options = {}) {
        const maxBytes = options.maxBytes === undefined ? 256 * 1024 * 1024 : options.maxBytes;
        const maxEntries = options.maxEntries === undefined ? 10000 : options.maxEntries;
        const bytes = await toBytes(input);
        const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        const eocd = readEocd(bytes, dv, maxEntries);
        const entries = [];
        let pos = eocd.cdOffset;
        for (let i = 0; i < eocd.count; i++) {
            const parsed = parseCentralEntry(bytes, dv, pos);
            pos = parsed.nextPos;
            if (!parsed.entry.isDir) {
                entries.push(parsed.entry);
            }
        }
        const budget = { used: 0, max: maxBytes };
        const files = [];
        for (let i = 0; i < entries.length; i++) {
            files.push(await extractEntry(bytes, dv, entries[i], budget));
        }
        return files;
    }

    ns.ioZipRead = Object.freeze({ readZip });
})();