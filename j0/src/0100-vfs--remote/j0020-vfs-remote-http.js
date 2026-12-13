(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || typeof j0.ns !== 'function') {
        return;
    }
    const ns = j0.ns('vfs.internal');
    if (!ns.errors || !ns.remoteFrame || ns.remoteHttp) {
        return;
    }

    const { VfsError } = ns.errors;
    const { FRAME_MIME, encodeFrame, parseResponse } = ns.remoteFrame;
    const GET_OPS = new Set(['stat', 'read', 'list', 'discover']);
    const MAX_GET_ARGS = 1536;
    const DEFAULT_TIMEOUT = 30000;

    function buildUrl(endpoint, op, queryArgs) {
        const sep = endpoint.includes('?') ? '&' : '?';
        const base = endpoint + sep + 'op=' + encodeURIComponent(op);
        return queryArgs === null ? base : base + '&a=' + queryArgs;
    }

    async function resolveAuth(authFn, ctx) {
        if (typeof authFn !== 'function') {
            return { headers: {}, args: {} };
        }
        const auth = await authFn();
        if (auth === null) {
            throw new VfsError('EPERM', 'No active session.', Object.assign({}, ctx, { reason: 'auth-required' }));
        }
        if (!auth || typeof auth !== 'object') {
            throw new VfsError('EINVAL', 'auth() must return an object or null.', ctx);
        }
        return {
            headers: auth.headers && typeof auth.headers === 'object' ? auth.headers : {},
            args: auth.args && typeof auth.args === 'object' ? auth.args : {}
        };
    }

    function prepareRequest(endpoint, op, mergedArgs, body, authHeaders) {
        const hasBody = body instanceof Uint8Array && body.length > 0;
        const headers = Object.assign({}, authHeaders);
        if (!hasBody && GET_OPS.has(op)) {
            const encoded = encodeURIComponent(JSON.stringify(mergedArgs));
            if (encoded.length <= MAX_GET_ARGS) {
                return { url: buildUrl(endpoint, op, encoded), init: { method: 'GET', credentials: 'same-origin', headers } };
            }
        }
        headers['Content-Type'] = FRAME_MIME;
        return {
            url: buildUrl(endpoint, op, null),
            init: {
                method: 'POST',
                credentials: 'same-origin',
                headers,
                body: encodeFrame(mergedArgs, hasBody ? body : new Uint8Array(0))
            }
        };
    }

    async function fetchWithTimeout(fetchFn, url, init, timeoutMs, ctx) {
        const Ctrl = globalThis.AbortController;
        const controller = typeof Ctrl === 'function' ? new Ctrl() : null;
        let timer = null;
        if (controller && timeoutMs > 0) {
            init.signal = controller.signal;
            timer = setTimeout(() => controller.abort(), timeoutMs);
        }
        try {
            return await fetchFn(url, init);
        } catch (err) {
            const msg = err && err.name === 'AbortError' ? 'Remote request timed out.' : 'Remote network failure.';
            throw new VfsError('EOFFLINE', msg, Object.assign({}, ctx, { cause: err }));
        } finally {
            if (timer !== null) {
                clearTimeout(timer);
            }
        }
    }

    function create(options = {}) {
        const endpoint = options.endpoint;
        if (typeof endpoint !== 'string' || endpoint.trim() === '') {
            throw new TypeError('[vfs.remote] endpoint must be a non-empty string.');
        }
        const timeoutMs = options.timeout === undefined ? DEFAULT_TIMEOUT : options.timeout;
        if (typeof timeoutMs !== 'number' || !Number.isFinite(timeoutMs) || timeoutMs < 0) {
            throw new TypeError('[vfs.remote] timeout must be a non-negative finite number.');
        }
        const fetchFn = options.fetch || globalThis.fetch;
        if (typeof fetchFn !== 'function') {
            throw new VfsError('EUNSUPPORTED', 'fetch() is not available.', { op: 'remote' });
        }
        async function call(op, args, body) {
            const ctx = { op, path: (args && args.path) || '' };
            const auth = await resolveAuth(options.auth, ctx);
            const mergedArgs = Object.assign({}, args || {}, auth.args);
            const req = prepareRequest(endpoint, op, mergedArgs, body, auth.headers);
            const res = await fetchWithTimeout(fetchFn, req.url, req.init, timeoutMs, ctx);
            return parseResponse(res, ctx);
        }
        return Object.freeze({ call });
    }

    ns.remoteHttp = Object.freeze({ create, MAX_GET_ARGS, DEFAULT_TIMEOUT });
})();