(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || typeof j0.ns !== 'function') {
        return;
    }
    const ns = j0.ns('vfs.internal');
    if (!ns.errors || ns.opId) {
        return;
    }

    const { VfsError } = ns.errors;
    const APP_RE = /^[a-z0-9-]{1,32}$/;
    const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
    let appId = 'app';

    function encode6Bytes(b) {
        let out = '';
        for (let i = 0; i < 6; i += 3) {
            const n = (b[i] << 16) | (b[i + 1] << 8) | b[i + 2];
            out += B64[(n >>> 18) & 63] + B64[(n >>> 12) & 63] + B64[(n >>> 6) & 63] + B64[n & 63];
        }
        return out;
    }

    function encodeTs(ms) {
        const hi = Math.floor(ms / 0x100000000) & 0xffff;
        const lo = ms >>> 0;
        const b = new Uint8Array(6);
        b[0] = (hi >>> 8) & 0xff;
        b[1] = hi & 0xff;
        b[2] = (lo >>> 24) & 0xff;
        b[3] = (lo >>> 16) & 0xff;
        b[4] = (lo >>> 8) & 0xff;
        b[5] = lo & 0xff;
        return encode6Bytes(b);
    }

    function random8() {
        const b = new Uint8Array(6);
        const cr = globalThis.crypto;
        if (cr && typeof cr.getRandomValues === 'function') {
            cr.getRandomValues(b);
        } else {
            for (let i = 0; i < 6; i++) {
                b[i] = Math.floor(Math.random() * 256);
            }
        }
        return encode6Bytes(b);
    }

    function setAppId(id) {
        if (typeof id !== 'string' || !APP_RE.test(id)) {
            throw new VfsError('EINVAL', 'appId must match [a-z0-9-]{1,32}.', { op: 'configure' });
        }
        appId = id;
    }

    function generate(mount) {
        const m = typeof mount === 'string' && mount !== '' ? mount : 'vfs';
        return appId + '-' + m + '-' + encodeTs(Date.now()) + '-' + random8();
    }

    ns.opId = Object.freeze({ generate, setAppId, getAppId: () => appId, random8 });
})();