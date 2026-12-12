(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || typeof j0.ns !== 'function') {
        return;
    }
    const ns = j0.ns('vfs.internal');
    if (!ns.errors || ns.codec) {
        return;
    }

    const { VfsError } = ns.errors;
    const MODES = ['text', 'json', 'blob', 'bytes'];
    const BINARY = 'application/octet-stream';
    const MAX_META_BYTES = 4096;
    const MIME = /^[\x20-\x7e]{1,255}$/;
    const encoder = new TextEncoder();
    const tag = (value) => Object.prototype.toString.call(value);

    function fail(code, message, ctx, cause) {
        const info = cause === undefined ? ctx : Object.assign({}, ctx, { cause });
        return new VfsError(code, message, info);
    }

    function isBlob(value) {
        const name = tag(value);
        return name === '[object Blob]' || name === '[object File]';
    }

    function isPlainObject(value) {
        const proto = Object.getPrototypeOf(value);
        return proto === Object.prototype || proto === null;
    }

    // Strict JSON: nothing is silently dropped or reshaped (undefined, functions, NaN, Date, Map, class instances).
    function jsonReplacer(key, value) {
        const raw = this[key];
        const type = typeof raw;
        if (['function', 'symbol', 'undefined', 'bigint'].includes(type)) {
            throw new TypeError('"' + key + '" has unsupported type ' + type + '.');
        }
        if (type === 'number' && !Number.isFinite(raw)) {
            throw new TypeError('"' + key + '" is not a finite number.');
        }
        if (type === 'object' && raw !== null && !Array.isArray(raw) && !isPlainObject(raw)) {
            throw new TypeError('"' + key + '" is not a plain object or array.');
        }
        return value;
    }

    function encodeJson(value, ctx) {
        try {
            return JSON.stringify(value, jsonReplacer);
        } catch (err) {
            throw fail('EINVAL', 'Value is not JSON-serializable: ' + err.message, ctx, err);
        }
    }

    function checkMime(mime, ctx) {
        if (mime === undefined) {
            return '';
        }
        if (typeof mime !== 'string' || !MIME.test(mime)) {
            throw fail('EINVAL', 'mime must be 1 to 255 printable ASCII characters.', ctx);
        }
        return mime;
    }

    function copyBytes(view) {
        return new Uint8Array(view.buffer.slice(view.byteOffset, view.byteOffset + view.byteLength));
    }

    function toBytes(data, mime, ctx) {
        const given = checkMime(mime, ctx);
        if (typeof data === 'string') {
            return { bytes: encoder.encode(data), mime: given || 'text/plain' };
        }
        if (ArrayBuffer.isView(data)) {
            return { bytes: copyBytes(data), mime: given || BINARY };
        }
        if (tag(data) === '[object ArrayBuffer]') {
            return { bytes: new Uint8Array(data.slice(0)), mime: given || BINARY };
        }
        if (isBlob(data)) {
            throw fail('EUNSUPPORTED', 'Blob input needs the async write path.', ctx);
        }
        return { bytes: encoder.encode(encodeJson(data, ctx)), mime: given || 'application/json' };
    }

    async function toBytesAsync(data, mime, ctx) {
        if (!isBlob(data)) {
            return toBytes(data, mime, ctx);
        }
        const given = checkMime(mime, ctx);
        return { bytes: new Uint8Array(await data.arrayBuffer()), mime: given || data.type || BINARY };
    }

    function decodeText(bytes, ctx) {
        try {
            return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
        } catch (err) {
            throw fail('ECORRUPT', 'Stored bytes are not valid UTF-8.', ctx, err);
        }
    }

    function parseJson(text, ctx) {
        try {
            return JSON.parse(text);
        } catch (err) {
            throw fail('ECORRUPT', 'Stored text is not valid JSON.', ctx, err);
        }
    }

    function fromBytes(bytes, mime, as, ctx) {
        if (!MODES.includes(as)) {
            throw fail('EINVAL', 'Unknown read mode: ' + String(as), ctx);
        }
        if (as === 'bytes') {
            return bytes.slice();
        }
        if (as === 'blob') {
            return new Blob([bytes], { type: mime || BINARY });
        }
        const text = decodeText(bytes, ctx);
        return as === 'text' ? text : parseJson(text, ctx);
    }

    function cleanMeta(meta, ctx) {
        if (meta === undefined) {
            return {};
        }
        if (meta === null || typeof meta !== 'object' || Array.isArray(meta) || !isPlainObject(meta)) {
            throw fail('EINVAL', 'meta must be a plain object.', ctx);
        }
        const text = encodeJson(meta, ctx);
        if (encoder.encode(text).length > MAX_META_BYTES) {
            throw fail('EINVAL', 'meta exceeds ' + MAX_META_BYTES + ' bytes.', ctx);
        }
        return JSON.parse(text);
    }

    ns.codec = Object.freeze({ MODES, BINARY, toBytes, toBytesAsync, fromBytes, cleanMeta, isBlob });
})();