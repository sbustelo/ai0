(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || typeof j0.ns !== 'function') {
        return;
    }
    const ns = j0.ns('vfs.internal');
    if (!ns.errors || ns.remoteFrame) {
        return;
    }

    const { VfsError, CODES } = ns.errors;
    const VALID_CODES = new Set(CODES);
    const FRAME_MIME = 'application/x-j0-frame';
    const encoder = new TextEncoder();
    const decoder = new TextDecoder('utf-8', { fatal: true });

    function protoErr(message, ctx, status) {
        const info = Object.assign({}, ctx);
        if (typeof status === 'number') {
            info.status = status;
        }
        return new VfsError('EPROTOCOL', message, info);
    }

    function encodeFrame(headerObj, bodyBytes) {
        const headerBytes = encoder.encode(JSON.stringify(headerObj));
        const body = bodyBytes instanceof Uint8Array ? bodyBytes : new Uint8Array(0);
        const out = new Uint8Array(4 + headerBytes.length + body.length);
        new DataView(out.buffer).setUint32(0, headerBytes.length, false);
        out.set(headerBytes, 4);
        if (body.length > 0) {
            out.set(body, 4 + headerBytes.length);
        }
        return out;
    }

    function decodeFrame(bytes, ctx, status) {
        if (!(bytes instanceof Uint8Array) || bytes.length < 4) {
            throw protoErr('Malformed frame: shorter than header length.', ctx, status);
        }
        const headerLen = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(0, false);
        if (4 + headerLen > bytes.length) {
            throw protoErr('Malformed frame: header length exceeds payload.', ctx, status);
        }
        let header;
        try {
            header = JSON.parse(decoder.decode(bytes.subarray(4, 4 + headerLen)));
        } catch (err) {
            throw protoErr('Malformed frame: header is not valid JSON.', ctx, status);
        }
        return { header, body: bytes.subarray(4 + headerLen) };
    }

    function envelopeError(env, ctx, status) {
        const err = env && env.error;
        if (!err || typeof err !== 'object' || typeof err.code !== 'string' || !VALID_CODES.has(err.code)) {
            throw protoErr('Malformed error envelope.', ctx, status);
        }
        const info = Object.assign({}, ctx, { status });
        if (err.current !== undefined) {
            info.current = err.current;
        }
        if (err.code === 'EPERM' && (status === 401 || err.reason === 'auth-required')) {
            info.reason = 'auth-required';
        }
        return new VfsError(err.code, typeof err.message === 'string' ? err.message : err.code, info);
    }

    function unwrapEnvelope(env, body, ctx, status) {
        if (!env || typeof env !== 'object' || typeof env.ok !== 'boolean') {
            throw protoErr('Reply is not a valid VFS envelope.', ctx, status);
        }
        if (env.ok === false) {
            throw envelopeError(env, ctx, status);
        }
        if (!Object.prototype.hasOwnProperty.call(env, 'data')) {
            throw protoErr('Success envelope is missing data.', ctx, status);
        }
        return body === undefined ? { data: env.data } : { data: env.data, body };
    }

    async function parseResponse(res, ctx) {
        const status = typeof res.status === 'number' ? res.status : 0;
        const rawType = (res.headers && typeof res.headers.get === 'function' ? res.headers.get('content-type') : '') || '';
        const type = rawType.split(';')[0].trim().toLowerCase();
        if (type === FRAME_MIME) {
            const bytes = new Uint8Array(await res.arrayBuffer());
            const { header, body } = decodeFrame(bytes, ctx, status);
            return unwrapEnvelope(header, body, ctx, status);
        }
        if (type === 'application/json') {
            let env;
            try {
                env = JSON.parse(await res.text());
            } catch (err) {
                throw protoErr('Reply claimed JSON but could not be parsed.', ctx, status);
            }
            return unwrapEnvelope(env, undefined, ctx, status);
        }
        if (status === 401 || status === 403) {
            const info = Object.assign({}, ctx, { status, reason: status === 401 ? 'auth-required' : 'forbidden' });
            throw new VfsError('EPERM', 'Remote access denied.', info);
        }
        throw protoErr('Unexpected response content-type: ' + (type || 'none'), ctx, status);
    }

    ns.remoteFrame = Object.freeze({ FRAME_MIME, encodeFrame, decodeFrame, parseResponse });
})();