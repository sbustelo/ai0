(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || typeof j0.ns !== 'function') {
        return;
    }
    const ns = j0.ns('vfs.internal');
    if (ns.hash) {
        return;
    }

    const TABLE = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
        let c = i;
        for (let k = 0; k < 8; k++) {
            c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
        }
        TABLE[i] = c >>> 0;
    }

    function toBytes(input) {
        if (typeof input === 'string') {
            return new TextEncoder().encode(input);
        }
        if (ArrayBuffer.isView(input)) {
            return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
        }
        if (Object.prototype.toString.call(input) === '[object ArrayBuffer]') {
            return new Uint8Array(input);
        }
        throw new TypeError('[vfs.hash] Expected string, ArrayBuffer or typed array.');
    }

    // IEEE 802.3 CRC32. `prev` is a finished crc, so chunks chain: crc32(b, crc32(a)) equals crc32(a + b).
    function crc32(input, prev = 0) {
        const bytes = toBytes(input);
        let crc = (prev ^ 0xffffffff) >>> 0;
        for (let i = 0; i < bytes.length; i++) {
            crc = TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
        }
        return (crc ^ 0xffffffff) >>> 0;
    }

    function crc32Hex(input, prev = 0) {
        return crc32(input, prev).toString(16).padStart(8, '0');
    }

    async function crc32Blob(blob) {
        if (typeof blob.stream !== 'function') {
            return crc32(await blob.arrayBuffer());
        }
        const reader = blob.stream().getReader();
        let crc = 0;
        let chunk = await reader.read();
        while (!chunk.done) {
            crc = crc32(chunk.value, crc);
            chunk = await reader.read();
        }
        return crc;
    }

    ns.hash = Object.freeze({ toBytes, crc32, crc32Hex, crc32Blob });
})();