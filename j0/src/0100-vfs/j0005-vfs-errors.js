(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || typeof j0.ns !== 'function') {
        return;
    }
    const ns = j0.ns('vfs.internal');
    if (ns.errors) {
        return;
    }

    const RETRYABLE = {
        ENOENT: false, EEXIST: false, EISDIR: false, ENOTDIR: false, ENOTEMPTY: false, ECONFLICT: false,
        EQUOTA: false, EPERM: false, EOFFLINE: true, EUNSUPPORTED: false, EINVAL: false, ECORRUPT: false,
        EIO: false, EINTEGRITY: false, EPROTOCOL: false, ENOMOUNT: false, ESTALE: false, EINTAKE_LOOP: false
    };
    const EXTRAS = ['cause', 'current', 'unmet', 'status', 'partial', 'reason', 'layers'];

    class VfsError extends Error {
        constructor(code, message, info = {}) {
            if (!Object.prototype.hasOwnProperty.call(RETRYABLE, code)) {
                throw new TypeError('[vfs] Unknown error code: ' + code);
            }
            super(message || code);
            this.name = 'VfsError';
            this.code = code;
            this.mount = info.mount || '';
            this.path = info.path || '';
            this.op = info.op || '';
            this.retryable = typeof info.retryable === 'boolean' ? info.retryable : RETRYABLE[code];
            EXTRAS.forEach((key) => {
                if (info[key] !== undefined) {
                    this[key] = info[key];
                }
            });
        }
    }

    function isQuota(err) {
        const name = err && err.name;
        return name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED' || Boolean(err && err.code === 22);
    }

    function wrap(err, info) {
        if (err instanceof VfsError) {
            return err;
        }
        const ctx = Object.assign({}, info, { cause: err });
        if (isQuota(err)) {
            return new VfsError('EQUOTA', 'Storage quota exceeded.', ctx);
        }
        const name = err && err.name;
        if (name === 'SecurityError' || name === 'NotAllowedError') {
            return new VfsError('EPERM', 'Storage access denied.', ctx);
        }
        return new VfsError('EIO', String(err && err.message ? err.message : err), ctx);
    }

    ns.errors = Object.freeze({ VfsError, wrap, CODES: Object.freeze(Object.keys(RETRYABLE)) });
})();