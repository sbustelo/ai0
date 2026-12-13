(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || typeof j0.ns !== 'function') {
        return;
    }
    const ns = j0.ns('vfs.internal');
    if (ns.ioSniff) {
        return;
    }

    const EXT_KIND = {
        json: 'json',
        txt: 'text',
        md: 'text',
        csv: 'text',
        html: 'text',
        css: 'text',
        js: 'text',
        svg: 'image',
        png: 'image',
        jpg: 'image',
        jpeg: 'image',
        gif: 'image',
        webp: 'image',
        zip: 'zip'
    };

    function hasZipSig(bytes) {
        if (!bytes || bytes.length < 4) {
            return false;
        }
        const pk = bytes[0] === 0x50 && bytes[1] === 0x4b;
        const local = bytes[2] === 0x03 && bytes[3] === 0x04;
        const empty = bytes[2] === 0x05 && bytes[3] === 0x06;
        return pk && (local || empty);
    }

    function isZip(input) {
        if (ArrayBuffer.isView(input)) {
            return hasZipSig(new Uint8Array(input.buffer, input.byteOffset, input.byteLength));
        }
        if (Object.prototype.toString.call(input) === '[object ArrayBuffer]') {
            return hasZipSig(new Uint8Array(input));
        }
        if (input && typeof input.slice === 'function' && typeof input.arrayBuffer === 'function') {
            return input.slice(0, 4).arrayBuffer().then((buf) => hasZipSig(new Uint8Array(buf)));
        }
        return false;
    }

    async function sniffMagic(file) {
        if (!file || typeof file.slice !== 'function' || typeof file.arrayBuffer !== 'function') {
            return new Uint8Array(0);
        }
        const buf = await file.slice(0, 16).arrayBuffer();
        return new Uint8Array(buf);
    }

    function extOf(name) {
        const idx = typeof name === 'string' ? name.lastIndexOf('.') : -1;
        return idx <= 0 ? '' : name.slice(idx + 1).toLowerCase();
    }

    // Extension and MIME rank above container magic so Office/package formats are not misclassified as plain ZIP.
    function classifyKind(name, mime, magic) {
        const ext = extOf(name);
        if (ext && Object.prototype.hasOwnProperty.call(EXT_KIND, ext)) {
            return EXT_KIND[ext];
        }
        const type = typeof mime === 'string' ? mime.toLowerCase() : '';
        if (type === 'application/json' || type.endsWith('+json')) {
            return 'json';
        }
        if (type.startsWith('image/')) {
            return 'image';
        }
        if (type.startsWith('text/')) {
            return 'text';
        }
        if (type === 'application/zip' || type === 'application/x-zip-compressed') {
            return 'zip';
        }
        return hasZipSig(magic) ? 'zip' : 'binary';
    }

    async function toIntakeItem(file, extra = {}) {
        const magic = await sniffMagic(file);
        const name = extra.name || (file && file.name) || '';
        const mime = extra.mime || (file && file.type) || 'application/octet-stream';
        return {
            file,
            name,
            path: extra.path || '',
            kind: classifyKind(name, mime, magic),
            mime,
            magic,
            source: extra.source || 'drop',
            handle: extra.handle || null
        };
    }

    ns.ioSniff = Object.freeze({ hasZipSig, isZip, sniffMagic, classifyKind, toIntakeItem });
})();