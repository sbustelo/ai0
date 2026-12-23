/*! j0 compiled */
;
/* === SOURCE: j0010-kernel.js === */
(function () {
    'use strict';

    const root = typeof globalThis !== 'undefined'
        ? globalThis
        : (typeof window !== 'undefined' ? window : (typeof self !== 'undefined' ? self : {}));

    root.j0 = root.j0 || {};
    const j0 = root.j0;

    if (j0.bus && j0.registry) {
        return;
    }

    class EventChannel {
        constructor(name = 'global') {
            this.name = name;
            this._handlers = new Map();
        }

        emit(action, payload = {}) {
            if (j0.QA && j0.bus && j0.bus.schema) {
                const contract = j0.bus.schema[action];
                if (contract) {
                    for (const [key, expectedType] of Object.entries(contract)) {
                        const actualType = typeof payload[key];
                        if (actualType !== expectedType) {
                            const msg = '[j0:bus:schema] Invalid payload on \'' + action + '\': \'' + key + '\' must be \'' + expectedType + '\', got \'' + actualType + '\'.';
                            j0.logger.error(msg);
                            throw new Error(msg);
                        }
                    }
                }
            }

            const set = this._handlers.get(action);
            if (!set || set.size === 0) {
                return;
            }

            new Set(set).forEach((fn) => {
                try {
                    fn(payload);
                } catch (err) {
                    const preview = fn.toString().substring(0, 60) + '...';
                    j0.logger.error('[j0:bus] Handler crash on \'' + this.name + ':' + action + '\' (' + preview + ')', err);
                    if (action !== 'j0:error' && j0.bus) {
                        j0.bus.emit('j0:error', { channel: this.name, action, error: String(err && err.message ? err.message : err) });
                    }
                }
            });
        }

        on(action, handler) {
            if (typeof handler !== 'function') {
                return () => {};
            }
            if (!this._handlers.has(action)) {
                this._handlers.set(action, new Set());
            }
            this._handlers.get(action).add(handler);
            return () => {
                this.off(action, handler);
            };
        }

        off(action, handler) {
            const set = this._handlers.get(action);
            if (!set) {
                return;
            }
            set.delete(handler);
            if (set.size === 0) {
                this._handlers.delete(action);
            }
        }

        once(action, handler) {
            const wrapper = (payload) => {
                this.off(action, wrapper);
                handler(payload);
            };
            return this.on(action, wrapper);
        }
    }

    const MAX_LOG_ENTRIES = 200;
    const logEntries = [];

    function recordLog(level, msg, data) {
        const entry = { level, msg: String(msg), data: data ?? null, ts: Date.now() };
        logEntries.push(entry);
        if (logEntries.length > MAX_LOG_ENTRIES) {
            logEntries.shift();
        }
        if (j0.bus && level !== 'silent') {
            j0.bus.emit('j0:log', { level, msg: entry.msg });
        }
        return entry;
    }

    j0.EventChannel = EventChannel;
    j0.bus = j0.bus || new EventChannel('global');
    j0.bus.schema = j0.bus.schema || {};
    j0.registry = j0.registry || new Map();

    j0.logger = j0.logger || {
        log(msg, data) {
            recordLog('info', msg, data);
            if (j0.QA || j0.env === 'local') {
                console.log('[j0] ' + msg, data ?? '');
            }
        },
        warn(msg, data) {
            recordLog('warn', msg, data);
            console.warn('[j0:warn] ' + msg, data ?? '');
        },
        error(msg, data) {
            recordLog('error', msg, data);
            console.error('[j0:error] ' + msg, data ?? '');
        },
        history() {
            return logEntries.slice();
        },
        clear() {
            logEntries.length = 0;
        }
    };

    j0.register = (name, instance) => {
        j0.registry.set(name, instance);
        j0.bus.emit('j0:module:registered', { name });
        return instance;
    };

    j0.get = (name) => j0.registry.get(name) ?? null;
    j0.has = (name) => j0.registry.has(name);

    j0.bus.schema['j0:module:registered'] = { name: 'string' };
    j0.bus.schema['j0:module:failed'] = { name: 'string', reason: 'string' };
    j0.bus.schema['j0:error'] = { channel: 'string', action: 'string', error: 'string' };
    j0.bus.schema['j0:log'] = { level: 'string', msg: 'string' };
})();
;
/* === SOURCE: j0015-lifecycle.js === */
// PATH: j0/src/0010-kernel/j0015-lifecycle.js
(function () {
    'use strict';

    const root = typeof globalThis !== 'undefined' ? globalThis : {};
    const j0 = root.j0;
    if (!j0 || !j0.bus || !j0.registry || typeof j0.when === 'function') {
        return;
    }

    const states = new Map();
    const waiters = new Set();

    j0.registry.forEach(function (_val, name) {
        states.set(name, 'ready');
    });

    function collectDeps(deps) {
        const out = {};
        for (let i = 0; i < deps.length; i++) {
            out[deps[i]] = j0.get(deps[i]);
        }
        return out;
    }

    function evaluateWaiter(entry) {
        if (entry.done) {
            return;
        }
        for (let i = 0; i < entry.deps.length; i++) {
            const name = entry.deps[i];
            if (states.get(name) === 'failed') {
                entry.done = true;
                waiters.delete(entry);
                if (typeof entry.onFail === 'function') {
                    entry.onFail({ name: name, reason: 'failed' });
                }
                return;
            }
            if (states.get(name) !== 'ready' && !j0.has(name)) {
                return;
            }
        }
        entry.done = true;
        waiters.delete(entry);
        entry.onReady(collectDeps(entry.deps));
    }

    function flushWaiters() {
        Array.from(waiters).forEach(evaluateWaiter);
    }

    function markReady(payload) {
        if (payload && typeof payload.name === 'string') {
            states.set(payload.name, 'ready');
            flushWaiters();
        }
    }

    j0.bus.on('j0:module:registered', markReady);
    j0.bus.on('j0:service:provided', markReady);

    j0.fail = function (name, reason) {
        if (typeof name !== 'string' || name === '') {
            return;
        }
        const msg = String(reason || 'failed');
        states.set(name, 'failed');
        j0.bus.emit('j0:module:failed', { name: name, reason: msg });
        flushWaiters();
    };

    j0.when = function (deps, onReady, onFail) {
        const list = Array.isArray(deps) ? deps.filter(Boolean) : (deps ? [String(deps)] : []);
        if (typeof onReady !== 'function') {
            return function () {};
        }
        const entry = { deps: list, onReady: onReady, onFail: onFail || null, done: false };
        waiters.add(entry);
        evaluateWaiter(entry);
        return function () {
            entry.done = true;
            waiters.delete(entry);
        };
    };

    j0.scope = function () {
        const cleanups = [];
        let disposed = false;

        function add(fn) {
            if (typeof fn !== 'function') {
                return fn;
            }
            if (disposed) {
                fn();
                return fn;
            }
            cleanups.push(fn);
            return fn;
        }

        return {
            add: add,
            // @ai0-audit-ignore-next-line: dynamic-bus-event (j0.scope generic bus wrapper)
            on: function (action, handler) { return add(j0.bus.on(action, handler)); },
            // @ai0-audit-ignore-next-line: dynamic-bus-event (j0.scope generic bus wrapper)
            once: function (action, handler) { return add(j0.bus.once(action, handler)); },
            when: function (deps, onReady, onFail) { return add(j0.when(deps, onReady, onFail)); },
            dispose: function () {
                if (disposed) {
                    return;
                }
                disposed = true;
                while (cleanups.length > 0) {
                    const fn = cleanups.pop();
                    try {
                        fn();
                    } catch (err) {
                        j0.logger.error('[j0:scope] Dispose error', err);
                    }
                }
            }
        };
    };
})();
;
/* === SOURCE: j0016-services.js === */
// PATH: j0/src/0010-kernel/j0016-services.js
(function () {
    'use strict';

    const root = typeof globalThis !== 'undefined' ? globalThis : {};
    const j0 = root.j0;
    if (!j0 || !j0.bus || !j0.registry || typeof j0.provide === 'function') {
        return;
    }

    const TIER_RANK = { core: 10, plus: 20, pro: 30, god: 40 };
    const serviceTiers = new Map();
    const namespaces = new Map();

    function resolveRank(options) {
        if (!options || typeof options !== 'object') {
            return TIER_RANK.core;
        }
        if (typeof options.rank === 'number') {
            return options.rank;
        }
        const key = String(options.tier || 'core').toLowerCase();
        return TIER_RANK[key] || TIER_RANK.core;
    }

    j0.provide = function (name, instance, options) {
        const key = String(name || '').trim();
        if (key === '') {
            throw new Error('[j0.provide] Service name must be a non-empty string.');
        }
        const rank = resolveRank(options);
        const prevRank = serviceTiers.has(key) ? serviceTiers.get(key) : -1;
        if (rank < prevRank) {
            return j0.get(key);
        }
        const tier = (options && options.tier) ? String(options.tier).toLowerCase() : 'core';
        serviceTiers.set(key, rank);
        j0.register(key, instance);
        j0.bus.emit('j0:service:provided', { name: key, tier: tier });
        return instance;
    };

    j0.optional = function (name) {
        return j0.get(String(name || '').trim());
    };

    j0.require = function (name) {
        const key = String(name || '').trim();
        if (!j0.has(key)) {
            const msg = '[j0.require] Missing required service: ' + key;
            j0.logger.error(msg);
            throw new Error(msg);
        }
        return j0.get(key);
    };

    j0.ns = function (nsName) {
        const key = String(nsName || '').trim();
        if (key === '') {
            throw new Error('[j0.ns] Namespace key must be a non-empty string.');
        }
        if (!namespaces.has(key)) {
            namespaces.set(key, Object.create(null));
        }
        return namespaces.get(key);
    };

    j0.bus.schema['j0:service:provided'] = { name: 'string', tier: 'string' };

    const priorServices = (j0.services && typeof j0.services === 'object') ? j0.services : null;
    if (priorServices) {
        Object.keys(priorServices).forEach(function (k) {
            if (!j0.has(k)) {
                j0.provide(k, priorServices[k], { tier: 'core' });
            }
        });
    }

    if (typeof Proxy === 'function') {
        j0.services = new Proxy(Object.create(null), {
            get: function (_t, prop) {
                return typeof prop === 'string' ? j0.optional(prop) : undefined;
            },
            set: function (_t, prop, value) {
                if (typeof prop === 'string') {
                    j0.provide(prop, value, { tier: 'core' });
                }
                return true;
            },
            has: function (_t, prop) {
                return typeof prop === 'string' && j0.has(prop);
            }
        });
    }
})();
;
/* === SOURCE: j0005-vfs-errors.js === */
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
;
/* === SOURCE: j0006-vfs-hash.js === */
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
;
/* === SOURCE: j0006b-vfs-opid.js === */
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
;
/* === SOURCE: j0007-vfs-path.js === */
(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || typeof j0.ns !== 'function') {
        return;
    }
    const ns = j0.ns('vfs.internal');
    if (!ns.errors || ns.path) {
        return;
    }

    const { VfsError } = ns.errors;
    const encoder = new TextEncoder();
    const FORBIDDEN = /[\u0000-\u001f\u007f\\]/;
    const LONE_SURROGATE = /[\ud800-\udbff](?![\udc00-\udfff])|(?:^|[^\ud800-\udbff])[\udc00-\udfff]/;
    const MOUNT = /^[a-z][a-z0-9-]{0,31}$/;
    const MAX_SEGMENT = 255;
    const MAX_PATH = 1024;

    function invalid(message, path) {
        return new VfsError('EINVAL', message, { path: typeof path === 'string' ? path : '' });
    }

    function byteLength(text) {
        return encoder.encode(text).length;
    }

    function checkSegment(segment, whole) {
        if (segment === '' || segment === '.' || segment === '..') {
            throw invalid('Path has an empty, "." or ".." segment.', whole);
        }
        if (byteLength(segment) > MAX_SEGMENT) {
            throw invalid('Path segment exceeds ' + MAX_SEGMENT + ' bytes.', whole);
        }
    }

    function norm(input, options = {}) {
        if (typeof input !== 'string' || input.charAt(0) !== '/') {
            throw invalid('Path must be a string starting with "/".', input);
        }
        if (FORBIDDEN.test(input) || LONE_SURROGATE.test(input)) {
            throw invalid('Path has control characters, backslash or invalid Unicode.', input);
        }
        if (input === '/') {
            return '/';
        }
        const trimmed = options.trailing && input.endsWith('/') ? input.slice(0, -1) : input;
        const segments = trimmed.slice(1).split('/');
        segments.forEach((segment) => checkSegment(segment, input));
        const out = '/' + segments.join('/');
        if (byteLength(out) > MAX_PATH) {
            throw invalid('Path exceeds ' + MAX_PATH + ' bytes.', input);
        }
        return out;
    }

    function join(...parts) {
        const cleaned = parts
            .map((part) => String(part).replace(/^\/+|\/+$/g, ''))
            .filter((part) => part !== '');
        return norm('/' + cleaned.join('/'));
    }

    function parent(path) {
        const p = norm(path);
        const idx = p.lastIndexOf('/');
        return idx <= 0 ? '/' : p.slice(0, idx);
    }

    function base(path) {
        const p = norm(path);
        return p === '/' ? '' : p.slice(p.lastIndexOf('/') + 1);
    }

    function ext(path) {
        const name = base(path);
        const idx = name.lastIndexOf('.');
        return idx <= 0 ? '' : name.slice(idx + 1);
    }

    function under(path, dir) {
        const p = norm(path);
        const d = norm(dir);
        return d === '/' || p === d || p.startsWith(d + '/');
    }

    function segmentsOf(path) {
        return path === '/' ? [] : path.slice(1).split('/');
    }

    function globSegments(glob) {
        const out = [];
        segmentsOf(norm(glob)).forEach((segment) => {
            if (segment.includes('*') && segment !== '*' && segment !== '**') {
                throw invalid('Glob wildcard must be a whole segment ("*" or "**").', glob);
            }
            if (segment !== '**' || out[out.length - 1] !== '**') {
                out.push(segment);
            }
        });
        return out;
    }

    function cell(g, s, dp, gi, si) {
        const more = si < s.length;
        if (g[gi] === '**') {
            return dp[gi + 1][si] || (more && dp[gi][si + 1]);
        }
        return more && (g[gi] === '*' || g[gi] === s[si]) && dp[gi + 1][si + 1];
    }

    function matchSegments(g, s) {
        const dp = Array.from({ length: g.length + 1 }, () => new Array(s.length + 1).fill(false));
        dp[g.length][s.length] = true;
        for (let gi = g.length - 1; gi >= 0; gi--) {
            for (let si = s.length; si >= 0; si--) {
                dp[gi][si] = Boolean(cell(g, s, dp, gi, si));
            }
        }
        return dp[0][0];
    }

    function match(glob, path) {
        return matchSegments(globSegments(glob), segmentsOf(norm(path)));
    }

    function isMount(name) {
        return typeof name === 'string' && MOUNT.test(name);
    }

    function parseSpec(spec, options) {
        const text = typeof spec === 'string' ? spec : '';
        const idx = text.indexOf(':/');
        const mount = idx < 0 ? text : text.slice(0, idx);
        if (!isMount(mount)) {
            throw invalid('Invalid mount name in spec.', text);
        }
        return { mount, path: idx < 0 ? '/' : norm(text.slice(idx + 1), options) };
    }

    ns.path = Object.freeze({ norm, join, parent, base, ext, under, match, isMount, parseSpec });
})();
;
/* === SOURCE: j0008-vfs-codec.js === */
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
;
/* === SOURCE: j0009-vfs-listing.js === */
(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || typeof j0.ns !== 'function') {
        return;
    }
    const ns = j0.ns('vfs.internal');
    if (!ns.errors || ns.listing) {
        return;
    }

    const { VfsError } = ns.errors;
    const DEFAULT_LIMIT = 500;
    const MAX_LIMIT = 5000;
    const HIDDEN = ['/.j0', '/.cas'];

    function invalid(message) {
        return new VfsError('EINVAL', message, { op: 'list' });
    }

    function options(opts) {
        const o = opts || {};
        const limit = o.limit === undefined ? DEFAULT_LIMIT : o.limit;
        if (!Number.isInteger(limit) || limit < 1) {
            throw invalid('limit must be a positive integer.');
        }
        if (o.cursor !== undefined && o.cursor !== null && typeof o.cursor !== 'string') {
            throw invalid('cursor must be a string.');
        }
        return {
            limit: Math.min(limit, MAX_LIMIT),
            cursor: typeof o.cursor === 'string' ? o.cursor : null,
            recursive: o.recursive === true,
            hidden: o.hidden === true
        };
    }

    function isHidden(path) {
        return HIDDEN.some((root) => path === root || path.startsWith(root + '/'));
    }

    function byPath(a, b) {
        if (a.path < b.path) {
            return -1;
        }
        return a.path > b.path ? 1 : 0;
    }

    function firstAfter(sorted, cursor) {
        let lo = 0;
        let hi = sorted.length;
        while (lo < hi) {
            const mid = (lo + hi) >>> 1;
            if (sorted[mid].path > cursor) {
                hi = mid;
            } else {
                lo = mid + 1;
            }
        }
        return lo;
    }

    // From a flat set of file stats: direct children of `dir`, or every descendant file when recursive.
    function shape(stats, dir, recursive) {
        const prefix = dir === '/' ? '/' : dir + '/';
        const out = [];
        const seen = new Set();
        stats.forEach((stat) => {
            if (!stat.path.startsWith(prefix)) {
                return;
            }
            const rest = stat.path.slice(prefix.length);
            const cut = rest.indexOf('/');
            if (recursive || cut < 0) {
                out.push(stat);
                return;
            }
            const sub = prefix + rest.slice(0, cut);
            if (!seen.has(sub)) {
                seen.add(sub);
                out.push({ path: sub, kind: 'dir' });
            }
        });
        return out;
    }

    // Keyset pagination: the cursor is the last path returned, so concurrent writes never duplicate an entry.
    function page(entries, opt) {
        const sorted = entries.slice().sort(byPath);
        const start = opt.cursor === null ? 0 : firstAfter(sorted, opt.cursor);
        const slice = sorted.slice(start, start + opt.limit);
        const more = start + opt.limit < sorted.length;
        return { entries: slice, cursor: more ? slice[slice.length - 1].path : null };
    }

    // For flat stores without a change feed (memory, cookie, webStorage, idb in E1).
    function run(stats, dir, opts) {
        const opt = options(opts);
        if (opts && opts.since !== undefined) {
            throw new VfsError('EUNSUPPORTED', 'This backend has no change feed.', { path: dir, op: 'list', unmet: ['changes'] });
        }
        const visible = opt.hidden ? stats : stats.filter((stat) => !isHidden(stat.path));
        return page(shape(visible, dir, opt.recursive), opt);
    }

    ns.listing = Object.freeze({ options, isHidden, shape, page, run });
})();
;
/* === SOURCE: j0010-vfs-core.js === */
(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || typeof j0.ns !== 'function' || (j0.vfs && j0.vfs.mount)) {
        return;
    }
    const ns = j0.ns('vfs.internal');
    if (!ns.errors || !ns.path || !ns.hash) {
        return;
    }

    ns.backends = ns.backends || Object.create(null);

    // Events, registry and ops load after this file, so every call resolves them lazily.
    // j0019-vfs-ready.js registers the service once everything is present.
    const via = (module, name) => (...args) => ns[module][name](...args);

    j0.vfs = {
        mount: via('registry', 'mount'),
        unmount: via('registry', 'unmount'),
        mounts: via('registry', 'list'),
        ready: via('registry', 'ready'),
        caps: via('registry', 'caps'),
        stat: via('ops', 'stat'),
        read: via('ops', 'read'),
        write: via('ops', 'write'),
        remove: via('ops', 'remove'),
        list: via('ops', 'list'),
        kv: via('kv', 'view'),
        tee: via('tee', 'create'),
        backends: ns.backends,
        path: ns.path,
        hash: Object.freeze({ crc32: ns.hash.crc32, crc32Hex: ns.hash.crc32Hex, crc32Blob: ns.hash.crc32Blob }),
        VfsError: ns.errors.VfsError
    };
})();
;
/* === SOURCE: j0011-vfs-flat-core.js === */
(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || typeof j0.ns !== 'function') {
        return;
    }
    const ns = j0.ns('vfs.internal');
    if (!ns.errors || !ns.codec || ns.flatCore) {
        return;
    }

    const { VfsError } = ns.errors;
    const { MODES, isBlob } = ns.codec;
    const BASE_CAPS = Object.freeze({
        sync: true,
        binary: false,
        rev: false,
        changes: false,
        persistent: false,
        ssr: false,
        mtime: false,
        caseSensitive: true,
        emptyDirs: false,
        transactional: false,
        watch: false,
        move: false,
        maxValueBytes: null,
        maxTotalBytes: null
    });
    const clone = (value) => JSON.parse(JSON.stringify(value));

    function ctx(op, path) {
        return { op, path: typeof path === 'string' ? path : '' };
    }

    function isBinaryInput(data) {
        const tag = Object.prototype.toString.call(data);
        return ArrayBuffer.isView(data) || tag === '[object ArrayBuffer]' || isBlob(data);
    }

    function unsupported(what, path, op) {
        return new VfsError('EUNSUPPORTED', 'Backend does not support ' + what + '.', { path, op, unmet: [what] });
    }

    function statOf(caps, path, rec) {
        const stat = { path, kind: 'file', size: rec.bytes.length, mime: rec.mime, meta: clone(rec.meta) };
        if (caps.mtime) {
            stat.mtime = rec.mtime;
        }
        if (caps.rev) {
            stat.rev = rec.rev;
        }
        return stat;
    }

    function childPaths(medium, path) {
        const prefix = path === '/' ? '/' : path + '/';
        return medium.paths().filter((candidate) => candidate.startsWith(prefix));
    }

    function isDir(medium, path) {
        return path === '/' || childPaths(medium, path).length > 0;
    }

    function checkMode(as, path) {
        if (!MODES.includes(as)) {
            throw new VfsError('EINVAL', 'Unknown read mode: ' + String(as), ctx('read', path));
        }
    }

    function checkIfRev(caps, ifRev, path, op) {
        if (ifRev === undefined) {
            return;
        }
        if (!caps.rev) {
            throw unsupported('rev', path, op);
        }
        if (ifRev !== null && typeof ifRev !== 'string') {
            throw new VfsError('EINVAL', 'ifRev must be undefined, null or a string.', ctx(op, path));
        }
    }

    ns.flatCore = Object.freeze({
        BASE_CAPS, ctx, isBinaryInput, unsupported, statOf, childPaths, isDir, checkMode, checkIfRev
    });
})();
;
/* === SOURCE: j0012-vfs-flat-mutate.js === */
(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || typeof j0.ns !== 'function') {
        return;
    }
    const ns = j0.ns('vfs.internal');
    if (!ns.errors || !ns.path || !ns.codec || !ns.flatCore || ns.flatMutate) {
        return;
    }

    const { VfsError, wrap } = ns.errors;
    const { parent } = ns.path;
    const { cleanMeta } = ns.codec;
    const core = ns.flatCore;

    function conflict(caps, path, rec, op) {
        const current = rec ? core.statOf(caps, path, rec) : null;
        return new VfsError('ECONFLICT', 'Revision does not match the current value.', { path, op, current });
    }

    function checkRevision(caps, path, rec, ifRev) {
        if (ifRev === undefined) {
            return;
        }
        const stale = ifRev === null ? rec !== null : (rec === null || rec.rev !== ifRev);
        if (stale) {
            throw conflict(caps, path, rec, 'write');
        }
    }

    function checkShape(medium, path) {
        const c = core.ctx('write', path);
        let dir = parent(path);
        while (dir !== '/') {
            if (medium.has(dir)) {
                throw new VfsError('ENOTDIR', 'An ancestor is a file: ' + dir, c);
            }
            dir = parent(dir);
        }
        if (core.isDir(medium, path)) {
            throw new VfsError('EISDIR', 'Path is a directory.', c);
        }
    }

    function checkLimits(medium, caps, path, size) {
        const c = core.ctx('write', path);
        if (caps.maxValueBytes !== null && size > caps.maxValueBytes) {
            throw new VfsError('EQUOTA', 'Value exceeds the per-value limit.', c);
        }
        if (caps.maxTotalBytes === null) {
            return;
        }
        const used = medium.paths().reduce((sum, p) => (p === path ? sum : sum + medium.get(p).bytes.length), 0);
        if (used + size > caps.maxTotalBytes) {
            throw new VfsError('EQUOTA', 'Store capacity exceeded.', c);
        }
    }

    // Validation, shape, revision and limits all run before anything is stored, so a failed write leaves no trace.
    function commit(medium, caps, path, enc, opts) {
        const c = core.ctx('write', path);
        const meta = cleanMeta(opts.meta, c);
        core.checkIfRev(caps, opts.ifRev, path, 'write');
        checkShape(medium, path);
        const current = opts.ifRev === undefined ? null : medium.get(path);
        checkRevision(caps, path, current, opts.ifRev);
        checkLimits(medium, caps, path, enc.bytes.length);
        const next = { bytes: enc.bytes, mime: enc.mime, meta };
        if (caps.mtime) {
            next.mtime = Date.now();
        }
        if (caps.rev) {
            next.rev = medium.nextRev();
        }
        try {
            medium.put(path, next);
        } catch (err) {
            throw wrap(err, c);
        }
        return core.statOf(caps, path, next);
    }

    function removeFile(medium, caps, path, ifRev) {
        const rec = ifRev === undefined ? null : medium.get(path);
        if (ifRev !== undefined && rec.rev !== ifRev) {
            throw conflict(caps, path, rec, 'remove');
        }
        medium.del(path);
        return 1;
    }

    function removeTree(medium, path, recursive, c) {
        const children = core.childPaths(medium, path);
        if (children.length > 0 && !recursive) {
            throw new VfsError('ENOTEMPTY', 'Directory is not empty.', c);
        }
        children.forEach((child) => medium.del(child));
        return children.length;
    }

    function removeNodes(medium, caps, path, opts) {
        const c = core.ctx('remove', path);
        const ifRev = opts.ifRev;
        if (opts.recursive === true && ifRev !== undefined) {
            throw new VfsError('EINVAL', 'recursive cannot be combined with ifRev.', c);
        }
        core.checkIfRev(caps, ifRev, path, 'remove');
        if (ifRev === null) {
            throw new VfsError('EINVAL', 'ifRev must be a string when removing.', c);
        }
        if (medium.has(path)) {
            return removeFile(medium, caps, path, ifRev);
        }
        if (ifRev !== undefined) {
            throw conflict(caps, path, null, 'remove');
        }
        return removeTree(medium, path, opts.recursive === true, c);
    }

    ns.flatMutate = Object.freeze({ commit, removeNodes });
})();
;
/* === SOURCE: j0013-vfs-flat.js === */
(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || typeof j0.ns !== 'function') {
        return;
    }
    const ns = j0.ns('vfs.internal');
    if (!ns.errors || !ns.path || !ns.codec || !ns.listing || !ns.flatCore || !ns.flatMutate || ns.flat) {
        return;
    }

    const { VfsError } = ns.errors;
    const { norm } = ns.path;
    const { toBytes, toBytesAsync, fromBytes } = ns.codec;
    const core = ns.flatCore;
    const mutate = ns.flatMutate;

    function statSync(medium, caps, path) {
        const p = norm(path);
        const rec = medium.get(p);
        if (rec !== null) {
            return core.statOf(caps, p, rec);
        }
        return core.isDir(medium, p) ? { path: p, kind: 'dir' } : null;
    }

    function readSync(medium, caps, path, as) {
        core.checkMode(as, path);
        const p = norm(path);
        const rec = medium.get(p);
        if (rec === null && core.isDir(medium, p)) {
            throw new VfsError('EISDIR', 'Path is a directory.', core.ctx('read', p));
        }
        if (rec === null) {
            return null;
        }
        const data = fromBytes(rec.bytes, rec.mime, as, core.ctx('read', p));
        return { data, stat: core.statOf(caps, p, rec) };
    }

    function gate(caps, data, path) {
        if (!caps.binary && core.isBinaryInput(data)) {
            throw core.unsupported('binary', path, 'write');
        }
    }

    function writeSync(medium, caps, path, data, opts) {
        const p = norm(path);
        const o = opts || {};
        gate(caps, data, p);
        return mutate.commit(medium, caps, p, toBytes(data, o.mime, core.ctx('write', p)), o);
    }

    async function writeAsync(medium, caps, path, data, opts) {
        const p = norm(path);
        const o = opts || {};
        gate(caps, data, p);
        const enc = await toBytesAsync(data, o.mime, core.ctx('write', p));
        return mutate.commit(medium, caps, p, enc, o);
    }

    function removeSync(medium, caps, path, opts) {
        return mutate.removeNodes(medium, caps, norm(path, { trailing: true }), opts || {});
    }

    function listSync(medium, caps, dir, opts) {
        const d = norm(dir, { trailing: true });
        if (medium.get(d) !== null) {
            throw new VfsError('ENOTDIR', 'Path is a file.', core.ctx('list', d));
        }
        const stats = medium.paths().map((p) => core.statOf(caps, p, medium.get(p)));
        return ns.listing.run(stats, d, opts);
    }

    function hasFile(medium, path) {
        if (typeof medium.has === 'function') {
            return Boolean(medium.has(path));
        }
        return (medium.get(path) ?? null) !== null;
    }

    // The root is always a directory, so the medium is never asked about '/'.
    // A medium may return undefined for a miss and any iterable from paths(); the engine always sees null and arrays.
    function normalize(medium) {
        ['get', 'put', 'del', 'paths'].forEach((name) => {
            if (!medium || typeof medium[name] !== 'function') {
                throw new TypeError('[vfs.flat] medium.' + name + ' is required.');
            }
        });
        return {
            get: (path) => (path === '/' ? null : medium.get(path) ?? null),
            has: (path) => path !== '/' && hasFile(medium, path),
            put: (path, rec) => medium.put(path, rec),
            del: (path) => medium.del(path),
            paths: () => Array.from(medium.paths()),
            nextRev: () => medium.nextRev()
        };
    }

    function build(medium, options) {
        const caps = Object.freeze(Object.assign({}, core.BASE_CAPS, (options || {}).caps));
        if (caps.rev && (!medium || typeof medium.nextRev !== 'function')) {
            throw new TypeError('[vfs.flat] caps.rev needs medium.nextRev().');
        }
        const m = normalize(medium);
        const probe = () => (typeof medium.probe === 'function' ? medium.probe() : { ok: true });
        const twins = {
            statSync: (path) => statSync(m, caps, path),
            readSync: (path, as) => readSync(m, caps, path, as),
            writeSync: (path, data, o) => writeSync(m, caps, path, data, o),
            removeSync: (path, o) => removeSync(m, caps, path, o),
            listSync: (dir, o) => listSync(m, caps, dir, o)
        };
        const asyncOf = (fn) => async (...args) => fn(...args);
        return Object.freeze(Object.assign({ caps, probe }, twins, {
            stat: asyncOf(twins.statSync),
            read: asyncOf(twins.readSync),
            write: (path, data, o) => writeAsync(m, caps, path, data, o),
            remove: asyncOf(twins.removeSync),
            list: asyncOf(twins.listSync)
        }));
    }

    ns.flat = Object.freeze({ build });
})();
;
/* === SOURCE: j0014-vfs-memory.js === */
(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || typeof j0.ns !== 'function') {
        return;
    }
    const ns = j0.ns('vfs.internal');
    if (!ns.flat || (ns.backends && ns.backends.memory)) {
        return;
    }

    function limit(options, key) {
        const value = options[key];
        if (value === undefined) {
            return {};
        }
        if (value !== null && !(Number.isInteger(value) && value > 0)) {
            throw new TypeError('[vfs.memory] ' + key + ' must be null or a positive integer.');
        }
        return { [key]: value };
    }

    // Explicit RAM storage. Never a silent fallback: a mount opts into it by name.
    function memory(options) {
        const opts = options || {};
        const files = new Map();
        let counter = 0;
        const caps = Object.assign(
            { binary: true, rev: true, mtime: true },
            limit(opts, 'maxValueBytes'),
            limit(opts, 'maxTotalBytes')
        );
        const medium = {
            get: (path) => files.get(path),
            put: (path, rec) => { files.set(path, rec); },
            del: (path) => { files.delete(path); },
            paths: () => files.keys(),
            nextRev: () => String(++counter)
        };
        return ns.flat.build(medium, { caps });
    }

    ns.backends = ns.backends || Object.create(null);
    ns.backends.memory = memory;
})();
;
/* === SOURCE: j0015-vfs-events.js === */
(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || !j0.bus || typeof j0.ns !== 'function') {
        return;
    }
    const ns = j0.ns('vfs.internal');
    if (ns.events) {
        return;
    }

    const bus = j0.bus;
    const text = (value) => (typeof value === 'string' ? value : '');

    // Under j0.QA the bus checks typeof per field, so every field is always present (empty string when n/a).
    bus.schema['j0:vfs:mounted'] = { mount: 'string' };
    bus.schema['j0:vfs:unmounted'] = { mount: 'string' };
    bus.schema['j0:vfs:changed'] = { mount: 'string', path: 'string', op: 'string', origin: 'string' };
    bus.schema['j0:vfs:storage-error'] = { mount: 'string', path: 'string', op: 'string', code: 'string', reason: 'string' };
    bus.schema['j0:vfs:quota-exceeded'] = { mount: 'string', path: 'string' };
    bus.schema['j0:vfs:degraded'] = { mount: 'string', layer: 'string', op: 'string', code: 'string', recovered: 'boolean' };
    bus.schema['j0:vfs:conflict'] = { mount: 'string', path: 'string', expectedRev: 'string', currentRev: 'string' };
    bus.schema['j0:vfs:offline'] = { mount: 'string' };
    bus.schema['j0:vfs:online'] = { mount: 'string' };
    bus.schema['j0:vfs:auth-required'] = { mount: 'string' };
    bus.schema['j0:vfs:sync-state'] = { mount: 'string', path: 'string', state: 'string' };
    bus.schema['j0:vfs:syncing'] = { mount: 'string', pending: 'number' };
    bus.schema['j0:vfs:synced'] = { mount: 'string', count: 'number' };
    bus.schema['j0:vfs:sync-error'] = { mount: 'string', code: 'string', message: 'string' };

    function mounted(mount) {
        bus.emit('j0:vfs:mounted', { mount: text(mount) });
    }

    function unmounted(mount) {
        bus.emit('j0:vfs:unmounted', { mount: text(mount) });
    }

    function changed(mount, path, op, origin) {
        bus.emit('j0:vfs:changed', { mount: text(mount), path: text(path), op: text(op), origin: text(origin) });
    }

    function degraded(mount, info) {
        const i = info || {};
        const layer = text(i.layer);
        bus.emit('j0:vfs:degraded', { mount: text(mount), layer, op: text(i.op), code: text(i.code), recovered: i.recovered === true });
    }

    function storageError(err, context) {
        const ctx = context || {};
        const mount = text(err.mount) || text(ctx.mount);
        const path = text(err.path) || text(ctx.path);
        const op = text(err.op) || text(ctx.op);
        bus.emit('j0:vfs:storage-error', { mount, path, op, code: text(err.code), reason: text(err.message) });
        if (err.code === 'EQUOTA') {
            bus.emit('j0:vfs:quota-exceeded', { mount, path });
        }
    }

    function conflict(mount, path, expectedRev, currentRev) {
        bus.emit('j0:vfs:conflict', {
            mount: text(mount),
            path: text(path),
            expectedRev: text(expectedRev),
            currentRev: text(currentRev)
        });
    }

    function offline(mount) {
        bus.emit('j0:vfs:offline', { mount: text(mount) });
    }

    function online(mount) {
        bus.emit('j0:vfs:online', { mount: text(mount) });
    }

    function authRequired(mount) {
        bus.emit('j0:vfs:auth-required', { mount: text(mount) });
    }

    function syncState(mount, path, state) {
        bus.emit('j0:vfs:sync-state', { mount: text(mount), path: text(path), state: text(state) });
    }

    function syncing(mount, pending) {
        bus.emit('j0:vfs:syncing', { mount: text(mount), pending: typeof pending === 'number' ? pending : 0 });
    }

    function synced(mount, count) {
        bus.emit('j0:vfs:synced', { mount: text(mount), count: typeof count === 'number' ? count : 0 });
    }

    function syncError(mount, code, message) {
        bus.emit('j0:vfs:sync-error', { mount: text(mount), code: text(code), message: text(message) });
    }

    ns.events = Object.freeze({
        mounted, unmounted, changed, storageError, degraded, conflict, offline, online, authRequired,
        syncState, syncing, synced, syncError
    });
})();
;
/* === SOURCE: j0016-vfs-registry.js === */
(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || typeof j0.ns !== 'function') {
        return;
    }
    const ns = j0.ns('vfs.internal');
    if (!ns.errors || !ns.path || !ns.events || ns.registry) {
        return;
    }

    const { VfsError } = ns.errors;
    const OPS = ['stat', 'read', 'write', 'remove', 'list'];
    const mounts = new Map();
    const connect = (entry) => ns.link && ns.link.connect(entry);
    const disconnect = (entry) => ns.link && ns.link.disconnect(entry);

    function invalid(message, name) {
        return new VfsError('EINVAL', message, { mount: typeof name === 'string' ? name : '', op: 'mount' });
    }

    function checkBackend(name, backend) {
        if (!backend || typeof backend !== 'object' || !backend.caps || typeof backend.caps !== 'object') {
            throw invalid('Backend needs a caps object.', name);
        }
        const needed = OPS.concat(['probe']);
        if (backend.caps.sync) {
            OPS.forEach((op) => needed.push(op + 'Sync'));
        }
        needed.forEach((member) => {
            if (typeof backend[member] !== 'function') {
                throw invalid('Backend is missing ' + member + '().', name);
            }
        });
    }

    const describe = (err) => String((err && err.message) || err || 'probe-failed');
    const outcome = (entry) => (entry.state === 'ok' ? { ok: true } : { ok: false, reason: entry.reason });

    function settle(entry, result) {
        const ok = Boolean(result && result.ok);
        entry.state = ok ? 'ok' : 'unavailable';
        entry.reason = ok ? '' : String((result && result.reason) || 'probe-failed');
        return outcome(entry);
    }

    function startProbe(entry) {
        let result;
        try {
            result = entry.backend.probe();
        } catch (err) {
            result = { ok: false, reason: describe(err) };
        }
        if (result && typeof result.then === 'function') {
            entry.state = 'probing';
            entry.ready = result.then(
                (value) => settle(entry, value),
                (err) => settle(entry, { ok: false, reason: describe(err) })
            );
            return;
        }
        entry.ready = Promise.resolve(settle(entry, result));
    }

    function get(name, op) {
        const entry = mounts.get(name);
        if (!entry) {
            throw new VfsError('ENOMOUNT', 'Unknown mount: ' + String(name), { mount: String(name), op: op || '' });
        }
        return entry;
    }

    function capsOf(entry) {
        const caps = Object.assign({}, entry.backend.caps);
        if (entry.state === 'unavailable') {
            caps.persistent = false;
        }
        return Object.freeze(caps);
    }

    function mount(name, backend, options) {
        if (typeof name !== 'string' || !ns.path.isMount(name)) {
            throw invalid('Invalid mount name.', name);
        }
        if (mounts.has(name)) {
            throw new VfsError('EEXIST', 'Mount already exists: ' + name, { mount: name, op: 'mount' });
        }
        checkBackend(name, backend);
        const receipts = (options || {}).receipts === undefined ? 'off' : options.receipts;
        if (receipts !== 'off') {
            throw new VfsError('EUNSUPPORTED', 'Receipts arrive with E2.', { mount: name, op: 'mount', unmet: ['receipts'] });
        }
        const entry = { name, backend, state: 'probing', reason: '', ready: null };
        mounts.set(name, entry);
        connect(entry);
        startProbe(entry);
        ns.events.mounted(name);
    }

    function unmount(name) {
        disconnect(get(name, 'unmount'));
        mounts.delete(name);
        ns.events.unmounted(name);
    }

    function list() {
        return Array.from(mounts.values()).map((entry) => ({ name: entry.name, caps: capsOf(entry), state: entry.state }));
    }

    async function ready(name) {
        return get(name, 'ready').ready;
    }

    function caps(spec) {
        return capsOf(get(ns.path.parseSpec(spec).mount, 'caps'));
    }

    ns.registry = Object.freeze({ mount, unmount, list, ready, caps, get });
})();
;
/* === SOURCE: j0017-vfs-ops.js === */
(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || typeof j0.ns !== 'function') {
        return;
    }
    const ns = j0.ns('vfs.internal');
    if (!ns.errors || !ns.path || !ns.registry || !ns.events || ns.ops) {
        return;
    }

    const { VfsError, wrap } = ns.errors;
    // Infrastructure failures raise storage-error. Logical ones (conflict, shape, validation) do not.
    const INFRA = new Set(['EQUOTA', 'EIO', 'EPERM', 'ECORRUPT', 'EOFFLINE', 'EINTEGRITY', 'EPROTOCOL']);

    function annotate(err, ctx) {
        const out = wrap(err, ctx);
        out.mount = out.mount || ctx.mount;
        out.path = out.path || ctx.path;
        out.op = out.op || ctx.op;
        return out;
    }

    async function resolve(spec, op, parseOptions) {
        const parsed = ns.path.parseSpec(spec, parseOptions);
        const ctx = { mount: parsed.mount, path: parsed.path, op };
        const entry = ns.registry.get(parsed.mount, op);
        await entry.ready;
        if (entry.state !== 'ok') {
            const message = 'Mount "' + ctx.mount + '" is unavailable: ' + entry.reason + '.';
            throw new VfsError('EUNSUPPORTED', message, Object.assign({ unmet: ['available'], reason: entry.reason }, ctx));
        }
        return { entry, ctx };
    }

    function emitFailure(entry, ctx, out, expectedRev) {
        if (out.code === 'ECONFLICT') {
            const cur = out.current && typeof out.current.rev === 'string' ? out.current.rev : '';
            ns.events.conflict(ctx.mount, ctx.path, typeof expectedRev === 'string' ? expectedRev : '', cur);
        }
        if (out.code === 'EOFFLINE' && !entry.offline) {
            entry.offline = true;
            ns.events.offline(ctx.mount);
        }
        if (out.code === 'EPERM' && (out.reason === 'auth-required' || out.status === 401)) {
            ns.events.authRequired(ctx.mount);
        }
        if (INFRA.has(out.code)) {
            ns.events.storageError(out, ctx);
        }
    }

    async function run(target, args, expectedRev) {
        const { entry, ctx } = target;
        try {
            const res = await entry.backend[ctx.op](...args);
            if (entry.offline) {
                entry.offline = false;
                ns.events.online(ctx.mount);
            }
            return res;
        } catch (err) {
            const out = annotate(err, ctx);
            emitFailure(entry, ctx, out, expectedRev);
            throw out;
        }
    }

    function guardReserved(ctx) {
        if (ctx.path === '/.j0' || ctx.path.startsWith('/.j0/')) {
            throw new VfsError('EPERM', 'Path is reserved for the VFS: ' + ctx.path, ctx);
        }
    }

    async function stat(spec) {
        const target = await resolve(spec, 'stat');
        return run(target, [target.ctx.path]);
    }

    async function read(spec, as = 'text', options) {
        const target = await resolve(spec, 'read');
        const res = await run(target, [target.ctx.path, as]);
        if (res === null) {
            return null;
        }
        return options && options.withStat === true ? res : res.data;
    }

    async function write(spec, data, options) {
        const target = await resolve(spec, 'write');
        guardReserved(target.ctx);
        const o = options || {};
        const stat = await run(target, [target.ctx.path, data, { ifRev: o.ifRev, mime: o.mime, meta: o.meta, opId: o.opId }], o.ifRev);
        ns.events.changed(target.ctx.mount, target.ctx.path, 'write', 'local');
        return { stat, receipt: null };
    }

    async function remove(spec, options) {
        const target = await resolve(spec, 'remove', { trailing: true });
        guardReserved(target.ctx);
        const o = options || {};
        const count = await run(target, [target.ctx.path, { ifRev: o.ifRev, recursive: o.recursive, opId: o.opId }], o.ifRev);
        if (count > 0) {
            ns.events.changed(target.ctx.mount, target.ctx.path, 'remove', 'local');
        }
        return count;
    }

    async function list(spec, options) {
        const target = await resolve(spec, 'list', { trailing: true });
        const o = options || {};
        const page = { cursor: o.cursor, limit: o.limit, since: o.since, recursive: o.recursive, hidden: o.hidden };
        return run(target, [target.ctx.path, page]);
    }

    ns.ops = Object.freeze({ stat, read, write, remove, list });
})();
;
/* === SOURCE: j0018-vfs-link.js === */
(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || typeof j0.ns !== 'function') {
        return;
    }
    const ns = j0.ns('vfs.internal');
    if (!ns.errors || !ns.events || ns.link) {
        return;
    }

    const { wrap } = ns.errors;

    function report(entry, op, err) {
        const ctx = { mount: entry.name, op };
        ns.events.storageError(wrap(err, ctx), ctx);
    }

    function watchBackend(entry) {
        const { backend, name } = entry;
        if (typeof backend.watch !== 'function' || !backend.caps.watch) {
            return;
        }
        try {
            entry.off = backend.watch((event) => {
                const e = event || {};
                ns.events.changed(name, e.path, e.op, 'external');
            });
        } catch (err) {
            report(entry, 'watch', err);
        }
    }

    // Wires a backend to the router: degradation, sync hooks and external-change events for other tabs.
    function connect(entry) {
        const { backend, name } = entry;
        if (typeof backend.attach === 'function') {
            const detach = backend.attach({
                mount: name,
                degraded: (info) => ns.events.degraded(name, info),
                changed: (path, op, origin) => ns.events.changed(name, path, op, origin || 'sync'),
                conflict: (path, exp, cur) => ns.events.conflict(name, path, exp, cur),
                authRequired: () => ns.events.authRequired(name),
                syncState: (path, state) => ns.events.syncState(name, path, state),
                syncing: (pending) => ns.events.syncing(name, pending),
                synced: (count) => ns.events.synced(name, count),
                syncError: (code, msg) => ns.events.syncError(name, code, msg)
            });
            if (typeof detach === 'function') {
                entry.detach = detach;
            }
        }
        watchBackend(entry);
    }

    function disconnect(entry) {
        const detach = entry.detach;
        entry.detach = null;
        if (typeof detach === 'function') {
            try {
                detach();
            } catch (err) {
                report(entry, 'detach', err);
            }
        }
        const off = entry.off;
        entry.off = null;
        if (typeof off !== 'function') {
            return;
        }
        try {
            off();
        } catch (err) {
            report(entry, 'watch', err);
        }
    }

    ns.link = Object.freeze({ connect, disconnect });
})();
;
/* === SOURCE: j0022-vfs-webstorage-medium.js === */
(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || typeof j0.ns !== 'function') {
        return;
    }
    const ns = j0.ns('vfs.internal');
    if (!ns.errors || !ns.path || ns.webMedium) {
        return;
    }

    const { VfsError, wrap } = ns.errors;
    const encoder = new TextEncoder();
    const decoder = new TextDecoder('utf-8', { ignoreBOM: true });
    const GLOBALS = { local: 'localStorage', session: 'sessionStorage' };
    const PROBE_KEY = '.j0-probe';

    const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

    function validEnvelope(env) {
        return isRecord(env)
            && typeof env.v === 'string'
            && typeof env.mime === 'string'
            && Number.isFinite(env.mtime)
            && isRecord(env.meta);
    }

    function corrupt(path, message, cause) {
        return new VfsError('ECORRUPT', message, { path, cause });
    }

    function parseEnvelope(raw, path) {
        let env = null;
        try {
            env = JSON.parse(raw);
        } catch (err) {
            throw corrupt(path, 'Stored envelope is not valid JSON.', err);
        }
        if (!validEnvelope(env)) {
            throw corrupt(path, 'Stored envelope has the wrong shape.');
        }
        return env;
    }

    function resolveStorage(kind, injected) {
        if (injected) {
            return injected;
        }
        const storage = globalThis[GLOBALS[kind]];
        if (!storage) {
            const info = { unmet: ['webStorage'], reason: 'webstorage-unavailable' };
            throw new VfsError('EUNSUPPORTED', 'Web Storage is unavailable.', info);
        }
        return storage;
    }

    // Keys under the prefix that are not valid paths belong to someone else and are ignored.
    function ownPath(prefix, key) {
        if (typeof key !== 'string' || !key.startsWith(prefix) || key.charAt(prefix.length) !== '/') {
            return null;
        }
        const path = key.slice(prefix.length);
        try {
            return path !== '/' && ns.path.norm(path) === path ? path : null;
        } catch (err) {
            return null;
        }
    }

    function listPaths(storage, prefix) {
        const keys = [];
        for (let i = 0; i < storage.length; i++) {
            keys.push(storage.key(i));
        }
        return keys.map((key) => ownPath(prefix, key)).filter((path) => path !== null);
    }

    function probe(store, prefix) {
        try {
            const storage = store();
            const key = prefix + PROBE_KEY;
            storage.setItem(key, '1');
            const echoed = storage.getItem(key);
            storage.removeItem(key);
            return echoed === '1' ? { ok: true } : { ok: false, reason: 'webstorage-readback-failed' };
        } catch (err) {
            return { ok: false, reason: String((err && (err.reason || err.name)) || 'webstorage-error') };
        }
    }

    const toRecord = (env) => ({ bytes: encoder.encode(env.v), mime: env.mime, mtime: env.mtime, meta: env.meta });
    const toEnvelope = (rec) => ({ v: decoder.decode(rec.bytes), mime: rec.mime, mtime: rec.mtime, meta: rec.meta });

    function io(fn) {
        try {
            return fn();
        } catch (err) {
            throw wrap(err);
        }
    }

    // put() stays unwrapped: the flat engine wraps it with the path and operation of the write.
    function create(kind, prefix, injected) {
        const store = () => resolveStorage(kind, injected);
        const keyOf = (path) => prefix + path;
        return {
            get: (path) => io(() => {
                const raw = store().getItem(keyOf(path));
                return raw === null ? null : toRecord(parseEnvelope(raw, path));
            }),
            has: (path) => io(() => store().getItem(keyOf(path)) !== null),
            put: (path, rec) => store().setItem(keyOf(path), JSON.stringify(toEnvelope(rec))),
            del: (path) => io(() => store().removeItem(keyOf(path))),
            paths: () => io(() => listPaths(store(), prefix)),
            probe: () => probe(store, prefix)
        };
    }

    ns.webMedium = Object.freeze({ create, ownPath, resolveStorage });
})();
;
/* === SOURCE: j0023-vfs-webstorage.js === */
(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || typeof j0.ns !== 'function') {
        return;
    }
    const ns = j0.ns('vfs.internal');
    if (!ns.flat || !ns.webMedium || (ns.backends && ns.backends.webStorage)) {
        return;
    }

    const DEFAULT_PREFIX = 'j0v:';

    // Browsers fire `storage` only in other documents, so everything forwarded here is external.
    function forward(event, storageOf, prefix, cb) {
        let same = false;
        try {
            same = event.storageArea === storageOf();
        } catch (err) {
            same = false;
        }
        if (!same) {
            return;
        }
        if (event.key === null) {
            cb({ op: 'remove', path: '/' });
            return;
        }
        const path = ns.webMedium.ownPath(prefix, event.key);
        if (path !== null) {
            cb({ op: event.newValue === null ? 'remove' : 'write', path });
        }
    }

    function watchFor(target, storageOf, prefix) {
        return function watch(cb) {
            const handler = (event) => forward(event, storageOf, prefix, cb);
            target.addEventListener('storage', handler);
            return () => target.removeEventListener('storage', handler);
        };
    }

    function checkArgs(kind, prefix) {
        if (kind !== 'local' && kind !== 'session') {
            throw new TypeError('[vfs.webStorage] kind must be "local" or "session".');
        }
        if (typeof prefix !== 'string' || prefix === '' || prefix.includes('/')) {
            throw new TypeError('[vfs.webStorage] prefix must be a non-empty string without "/".');
        }
    }

    // Options `storage` and `target` are test seams. Without them the browser globals are used.
    function webStorage(kind, options) {
        const opts = options || {};
        const prefix = opts.prefix === undefined ? DEFAULT_PREFIX : opts.prefix;
        checkArgs(kind, prefix);
        const target = opts.target || globalThis;
        const canWatch = typeof target.addEventListener === 'function';
        const medium = ns.webMedium.create(kind, prefix, opts.storage);
        const backend = ns.flat.build(medium, { caps: { persistent: kind === 'local', mtime: true, watch: canWatch } });
        if (!canWatch) {
            return backend;
        }
        const storageOf = () => ns.webMedium.resolveStorage(kind, opts.storage);
        return Object.freeze(Object.assign({}, backend, { watch: watchFor(target, storageOf, prefix) }));
    }

    ns.backends = ns.backends || Object.create(null);
    ns.backends.webStorage = webStorage;
})();
;
/* === SOURCE: j0024-vfs-cookie-medium.js === */
(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || typeof j0.ns !== 'function') {
        return;
    }
    const ns = j0.ns('vfs.internal');
    if (!ns.errors || ns.cookieMedium) {
        return;
    }

    const { VfsError } = ns.errors;
    const encoder = new TextEncoder();
    const decoder = new TextDecoder('utf-8', { ignoreBOM: true });
    const PAIR = /^([A-Za-z0-9_-]+):([^|]*)$/;
    const WIRE = /^[A-Za-z0-9._-]{1,64}$/;
    const BUDGET = 3800;

    const ctx = (op, path) => ({ op, path });
    const corrupt = (message, cause) => new VfsError('ECORRUPT', message, { cause });

    function jarOf(provided) {
        return function jar() {
            const doc = provided || globalThis.document;
            if (!doc || typeof doc.cookie !== 'string') {
                const info = { unmet: ['cookie'], reason: 'cookie-unavailable' };
                throw new VfsError('EUNSUPPORTED', 'Cookies are unavailable.', info);
            }
            return doc;
        };
    }

    function rawCookie(doc, name) {
        const prefix = name + '=';
        const part = String(doc.cookie).split(';').map((piece) => piece.trim()).find((piece) => piece.startsWith(prefix));
        return part === undefined ? '' : part.slice(prefix.length);
    }

    // Strict parsing throws ECORRUPT. Lenient parsing treats a damaged cookie as empty so a write can heal it.
    function parseStrict(raw) {
        const pairs = new Map();
        if (raw === '') {
            return pairs;
        }
        let text = '';
        try {
            text = decodeURIComponent(raw);
        } catch (err) {
            throw corrupt('Cookie is not valid percent-encoding.', err);
        }
        text.split('|').forEach((piece) => {
            const match = PAIR.exec(piece);
            if (match === null) {
                throw corrupt('Cookie has a malformed pair.');
            }
            pairs.set(match[1], match[2]);
        });
        return pairs;
    }

    function parseLenient(raw) {
        try {
            return parseStrict(raw);
        } catch (err) {
            return new Map();
        }
    }

    function attrs(env, age) {
        const list = ['path=' + env.path, 'max-age=' + age, 'SameSite=Lax'];
        return list.concat(env.secure ? ['Secure'] : []).join('; ');
    }

    function persist(env, pairs, context) {
        const doc = env.jar();
        const joined = Array.from(pairs, ([short, wire]) => short + ':' + wire).join('|');
        const encoded = pairs.size === 0 ? '' : encodeURIComponent(joined);
        if (env.name.length + 1 + encoded.length > BUDGET) {
            throw new VfsError('EQUOTA', 'Cookie budget of ' + BUDGET + ' bytes exceeded.', context);
        }
        doc.cookie = env.name + '=' + encoded + '; ' + attrs(env, pairs.size === 0 ? 0 : env.maxAge);
        if (rawCookie(doc, env.name) !== encoded) {
            const info = Object.assign({ reason: 'cookie-write-blocked' }, context);
            throw new VfsError('EIO', 'The browser did not keep the cookie.', info);
        }
    }

    function toWire(spec, value, context) {
        let wire = null;
        try {
            wire = spec.encode(value);
        } catch (err) {
            throw new VfsError('EINVAL', 'Value cannot be encoded for the cookie.', Object.assign({ cause: err }, context));
        }
        if (typeof wire !== 'string' || !WIRE.test(wire)) {
            throw new VfsError('EINVAL', 'Encoded value must match [A-Za-z0-9._-]{1,64}.', context);
        }
        return wire;
    }

    function fromWire(spec, wire, path) {
        let value = null;
        try {
            value = spec.decode(wire);
        } catch (err) {
            throw new VfsError('ECORRUPT', 'Cookie value cannot be decoded.', { path, cause: err });
        }
        if (typeof value !== 'string') {
            throw new VfsError('ECORRUPT', 'The decoder must return a string.', { path });
        }
        return value;
    }

    function probe(env) {
        try {
            const doc = env.jar();
            const key = env.name + '_probe';
            doc.cookie = key + '=1; ' + attrs(env, 60);
            const kept = rawCookie(doc, key) === '1';
            doc.cookie = key + '=; ' + attrs(env, 0);
            return kept ? { ok: true } : { ok: false, reason: 'cookie-write-blocked' };
        } catch (err) {
            return { ok: false, reason: String((err && (err.reason || err.name)) || 'cookie-error') };
        }
    }

    function checkWritable(rec, context) {
        if (rec.mime !== 'text/plain' || Object.keys(rec.meta).length > 0) {
            const info = Object.assign({ unmet: ['meta'] }, context);
            throw new VfsError('EUNSUPPORTED', 'A cookie stores plain text only: no meta and no other mime.', info);
        }
    }

    // env: { name, path, maxAge, secure, map (path -> { short, encode, decode }), jar() }
    function create(env) {
        const read = (strict) => (strict ? parseStrict : parseLenient)(rawCookie(env.jar(), env.name));
        return {
            get(path) {
                const spec = env.map.get(path);
                const wire = spec === undefined ? undefined : read(true).get(spec.short);
                if (wire === undefined) {
                    return null;
                }
                return { bytes: encoder.encode(fromWire(spec, wire, path)), mime: 'text/plain', meta: {} };
            },
            has(path) {
                const spec = env.map.get(path);
                return spec !== undefined && read(false).has(spec.short);
            },
            put(path, rec) {
                const context = ctx('write', path);
                const spec = env.map.get(path);
                if (spec === undefined) {
                    throw new VfsError('EINVAL', 'Path is not in the cookie map: ' + path, context);
                }
                checkWritable(rec, context);
                const pairs = read(false);
                pairs.set(spec.short, toWire(spec, decoder.decode(rec.bytes), context));
                persist(env, pairs, context);
            },
            del(path) {
                const spec = env.map.get(path);
                const pairs = read(false);
                if (spec !== undefined && pairs.delete(spec.short)) {
                    persist(env, pairs, ctx('remove', path));
                }
            },
            paths() {
                const pairs = read(false);
                return Array.from(env.map).filter(([, spec]) => pairs.has(spec.short)).map(([path]) => path);
            },
            assertReadable: () => read(true),
            probe: () => probe(env)
        };
    }

    ns.cookieMedium = Object.freeze({ create, jarOf, BUDGET });
})();
;
/* === SOURCE: j0025-vfs-cookie.js === */
(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || typeof j0.ns !== 'function') {
        return;
    }
    const ns = j0.ns('vfs.internal');
    if (!ns.flat || !ns.cookieMedium || !ns.path || (ns.backends && ns.backends.cookie)) {
        return;
    }

    const NAME = /^[A-Za-z0-9_-]{1,64}$/;
    const SHORT = /^[A-Za-z0-9_-]{1,16}$/;
    const COOKIE_PATH = /^\/[^\s;,\u0000-\u001f]*$/;
    const identity = (value) => value;

    const bad = (message) => new TypeError('[vfs.cookie] ' + message);

    function validKey(key) {
        try {
            return key !== '/' && ns.path.norm(key) === key;
        } catch (err) {
            return false;
        }
    }

    function checkSpec(key, spec, shorts) {
        if (!validKey(key)) {
            throw bad('map key must be a valid non-root path: ' + key);
        }
        if (!spec || typeof spec.short !== 'string' || !SHORT.test(spec.short) || shorts.has(spec.short)) {
            throw bad('map["' + key + '"] needs a unique short key of [A-Za-z0-9_-]{1,16}.');
        }
        ['encode', 'decode'].forEach((fn) => {
            if (spec[fn] !== undefined && typeof spec[fn] !== 'function') {
                throw bad('map["' + key + '"].' + fn + ' must be a function.');
            }
        });
    }

    function normalizeMap(map) {
        if (map === null || typeof map !== 'object' || Array.isArray(map) || Object.keys(map).length === 0) {
            throw bad('map must be a non-empty object.');
        }
        const keys = Object.keys(map);
        const shorts = new Set();
        const out = new Map();
        keys.forEach((key) => {
            checkSpec(key, map[key], shorts);
            shorts.add(map[key].short);
            out.set(key, { short: map[key].short, encode: map[key].encode || identity, decode: map[key].decode || identity });
        });
        keys.forEach((a) => keys.forEach((b) => {
            if (a !== b && ns.path.under(a, b)) {
                throw bad('map keys cannot nest: ' + a + ' is under ' + b + '.');
            }
        }));
        return out;
    }

    function defaultPath() {
        return typeof j0.basePath === 'string' && COOKIE_PATH.test(j0.basePath) ? j0.basePath : '/';
    }

    function httpsPage() {
        return Boolean(globalThis.location && globalThis.location.protocol === 'https:');
    }

    function settings(o) {
        const name = o.name === undefined ? 'j0_ui' : o.name;
        const path = o.path === undefined ? defaultPath() : o.path;
        const maxAge = o.maxAge === undefined ? 31536000 : o.maxAge;
        if (typeof name !== 'string' || !NAME.test(name)) {
            throw bad('name must match [A-Za-z0-9_-]{1,64}.');
        }
        if (typeof path !== 'string' || !COOKIE_PATH.test(path)) {
            throw bad('path must start with "/" and have no spaces, ";" or ",".');
        }
        if (!Number.isInteger(maxAge) || maxAge < 1) {
            throw bad('maxAge must be a positive integer (seconds).');
        }
        return { name, path, maxAge, secure: typeof o.secure === 'boolean' ? o.secure : httpsPage() };
    }

    // A closed set of keys, stored as one `j0_ui` cookie that the server can read on the first byte.
    // Writes outside the map throw EINVAL. Reads outside the map find nothing.
    function cookie(options) {
        const o = options || {};
        const env = Object.assign(settings(o), { map: normalizeMap(o.map), jar: ns.cookieMedium.jarOf(o.document) });
        const medium = ns.cookieMedium.create(env);
        const base = ns.flat.build(medium, { caps: { persistent: true, ssr: true } });
        // The engine never enforces the budget: put() does, including the encoding overhead. caps only reports it.
        const caps = Object.freeze(Object.assign({}, base.caps, { maxTotalBytes: ns.cookieMedium.BUDGET }));
        return Object.freeze(Object.assign({}, base, {
            caps,
            list: async (dir, opts) => {
                medium.assertReadable();
                return base.list(dir, opts);
            },
            listSync: (dir, opts) => {
                medium.assertReadable();
                return base.listSync(dir, opts);
            }
        }));
    }

    ns.backends = ns.backends || Object.create(null);
    ns.backends.cookie = cookie;
})();
;
/* === SOURCE: j0026-vfs-idb-tx.js === */
(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || typeof j0.ns !== 'function') {
        return;
    }
    const ns = j0.ns('vfs.internal');
    if (!ns.errors || ns.idbTx) {
        return;
    }

    const { VfsError } = ns.errors;
    const DB_VERSION = 1;

    function unavailable() {
        const info = { unmet: ['indexedDB'], reason: 'idb-unavailable' };
        return new VfsError('EUNSUPPORTED', 'IndexedDB is unavailable.', info);
    }

    // nodes: metadata only (listing never reads bytes). data: the bytes. sys: the revision counter.
    function upgrade(db) {
        db.createObjectStore('nodes', { keyPath: 'path' });
        db.createObjectStore('data');
        db.createObjectStore('sys', { keyPath: 'key' });
    }

    function openDb(name) {
        return new Promise((resolve, reject) => {
            const factory = globalThis.indexedDB;
            if (!factory) {
                reject(unavailable());
                return;
            }
            let req = null;
            try {
                req = factory.open(name, DB_VERSION);
            } catch (err) {
                reject(err);
                return;
            }
            req.onupgradeneeded = () => upgrade(req.result);
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
        });
    }

    function request(req) {
        return new Promise((resolve, reject) => {
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
        });
    }

    function abortQuietly(tx) {
        try {
            tx.abort();
            return true;
        } catch (err) {
            return false;
        }
    }

    // Runs fn(tx) and commits only if it resolves. Any throw aborts the transaction, so a failed write leaves no trace.
    // fn may await IDB requests only: any other await lets the transaction auto-commit.
    async function transact(db, stores, mode, fn) {
        const tx = db.transaction(stores, mode);
        const finished = new Promise((resolve, reject) => {
            tx.oncomplete = () => resolve();
            tx.onabort = () => reject(tx.error || new Error('Transaction aborted.'));
        });
        finished.catch(() => false);
        let outcome = null;
        try {
            outcome = await fn(tx);
        } catch (err) {
            abortQuietly(tx);
            throw err;
        }
        await finished;
        return outcome;
    }

    // Keys under `path/`. The upper bound is the character after "/", so no sibling can fall inside the range.
    function subtreeRange(path) {
        if (path === '/') {
            return null;
        }
        return globalThis.IDBKeyRange.bound(path + '/', path + '0', false, true);
    }

    ns.idbTx = Object.freeze({ openDb, request, transact, subtreeRange });
})();
;
/* === SOURCE: j0027-vfs-idb-nodes.js === */
(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || typeof j0.ns !== 'function') {
        return;
    }
    const ns = j0.ns('vfs.internal');
    if (!ns.errors || !ns.path || !ns.idbTx || ns.idbNodes) {
        return;
    }

    const { VfsError } = ns.errors;
    const { request, subtreeRange } = ns.idbTx;
    const { parent } = ns.path;

    function statOf(rec) {
        return {
            path: rec.path,
            kind: 'file',
            size: rec.size,
            mime: rec.mime,
            mtime: rec.mtime,
            rev: rec.rev,
            meta: JSON.parse(JSON.stringify(rec.meta))
        };
    }

    async function hasChildren(nodes, path) {
        const keys = await request(nodes.getAllKeys(subtreeRange(path), 1));
        return keys.length > 0;
    }

    async function isDir(nodes, path) {
        return path === '/' || hasChildren(nodes, path);
    }

    function conflict(path, rec, op) {
        const current = rec === undefined ? null : statOf(rec);
        return new VfsError('ECONFLICT', 'Revision does not match the current value.', { path, op, current });
    }

    function checkRevision(path, rec, ifRev, op) {
        if (ifRev === undefined) {
            return;
        }
        const stale = ifRev === null ? rec !== undefined : (rec === undefined || rec.rev !== ifRev);
        if (stale) {
            throw conflict(path, rec, op);
        }
    }

    function checkRevArg(ifRev, ctx, allowNull) {
        const valid = ifRev === undefined || typeof ifRev === 'string' || (allowNull && ifRev === null);
        if (!valid) {
            const shape = allowNull ? 'undefined, null or a string.' : 'undefined or a string.';
            throw new VfsError('EINVAL', 'ifRev must be ' + shape, ctx);
        }
    }

    async function assertWritable(nodes, path) {
        const ctx = { op: 'write', path };
        if (path === '/') {
            throw new VfsError('EISDIR', 'Path is a directory.', ctx);
        }
        let dir = parent(path);
        while (dir !== '/') {
            if ((await request(nodes.count(dir))) > 0) {
                throw new VfsError('ENOTDIR', 'An ancestor is a file: ' + dir, ctx);
            }
            dir = parent(dir);
        }
        if (await hasChildren(nodes, path)) {
            throw new VfsError('EISDIR', 'Path is a directory.', ctx);
        }
    }

    // One counter per database, incremented inside the same transaction as the write.
    async function nextRev(sys) {
        const row = await request(sys.get('rev'));
        const value = (row === undefined ? 0 : row.value) + 1;
        await request(sys.put({ key: 'rev', value }));
        return String(value);
    }

    async function commit(tx, path, enc, meta, ifRev) {
        const nodes = tx.objectStore('nodes');
        await assertWritable(nodes, path);
        checkRevision(path, await request(nodes.get(path)), ifRev, 'write');
        const rev = await nextRev(tx.objectStore('sys'));
        const rec = { path, size: enc.bytes.length, mime: enc.mime, mtime: Date.now(), rev, meta };
        await request(nodes.put(rec));
        await request(tx.objectStore('data').put(enc.bytes, path));
        return statOf(rec);
    }

    async function removeTree(nodes, data, path, recursive) {
        const range = subtreeRange(path);
        const keys = await request(nodes.getAllKeys(range));
        if (keys.length > 0 && !recursive) {
            throw new VfsError('ENOTEMPTY', 'Directory is not empty.', { op: 'remove', path });
        }
        if (keys.length === 0) {
            return 0;
        }
        const pending = range === null ? [nodes.clear(), data.clear()] : [nodes.delete(range), data.delete(range)];
        await Promise.all(pending.map(request));
        return keys.length;
    }

    async function erase(tx, path, opts) {
        const nodes = tx.objectStore('nodes');
        const data = tx.objectStore('data');
        const rec = await request(nodes.get(path));
        checkRevision(path, rec, opts.ifRev, 'remove');
        if (rec !== undefined) {
            await Promise.all([request(nodes.delete(path)), request(data.delete(path))]);
            return 1;
        }
        return removeTree(nodes, data, path, opts.recursive === true);
    }

    async function commitBatch(tx, prepared) {
        const results = [];
        for (let i = 0; i < prepared.length; i++) {
            const item = prepared[i];
            if (item.op === 'write') {
                results.push(await commit(tx, item.path, item.enc, item.meta, item.ifRev));
            } else {
                results.push(await erase(tx, item.path, item.opts));
            }
        }
        return results;
    }

    ns.idbNodes = Object.freeze({ statOf, isDir, checkRevArg, commit, erase, commitBatch });
})();
;
/* === SOURCE: j0028-vfs-idb-channel.js === */
(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || typeof j0.ns !== 'function') {
        return;
    }
    const ns = j0.ns('vfs.internal');
    if (ns.idbChannel) {
        return;
    }

    function defaultFactory() {
        if (typeof globalThis.BroadcastChannel !== 'function') {
            return null;
        }
        return (name) => new globalThis.BroadcastChannel(name);
    }

    function accept(data) {
        const known = data !== null && typeof data === 'object' && (data.op === 'write' || data.op === 'remove');
        return known && typeof data.path === 'string' ? { op: data.op, path: data.path } : null;
    }

    // Announcements are best effort: a dead channel never fails a write, it only means other tabs hear nothing.
    function create(factory, name) {
        let channel = null;
        const get = () => {
            if (channel === null) {
                channel = factory(name);
            }
            return channel;
        };

        function post(op, path) {
            try {
                get().postMessage({ op, path });
                return true;
            } catch (err) {
                channel = null;
                return false;
            }
        }

        function watch(cb) {
            const ch = get();
            const handler = (event) => {
                const message = accept(event ? event.data : null);
                if (message !== null) {
                    cb(message);
                }
            };
            ch.addEventListener('message', handler);
            return () => ch.removeEventListener('message', handler);
        }

        return { post, watch };
    }

    ns.idbChannel = Object.freeze({ defaultFactory, create });
})();
;
/* === SOURCE: j0029-vfs-idb-ops.js === */
(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || typeof j0.ns !== 'function') {
        return;
    }
    const ns = j0.ns('vfs.internal');
    const needs = ['errors', 'path', 'codec', 'listing', 'idbTx', 'idbNodes'];
    if (needs.some((name) => !ns[name]) || ns.idbOps) {
        return;
    }

    const { VfsError } = ns.errors;
    const { norm } = ns.path;
    const { toBytesAsync, fromBytes, cleanMeta, MODES } = ns.codec;
    const { request, transact, subtreeRange } = ns.idbTx;
    const nodes = ns.idbNodes;

    async function stat(env, path) {
        const p = norm(path);
        const db = await env.open();
        return transact(db, ['nodes'], 'readonly', async (tx) => {
            const store = tx.objectStore('nodes');
            const rec = await request(store.get(p));
            if (rec !== undefined) {
                return nodes.statOf(rec);
            }
            return (await nodes.isDir(store, p)) ? { path: p, kind: 'dir' } : null;
        });
    }

    async function load(tx, p) {
        const store = tx.objectStore('nodes');
        const rec = await request(store.get(p));
        if (rec === undefined) {
            if (await nodes.isDir(store, p)) {
                throw new VfsError('EISDIR', 'Path is a directory.', { op: 'read', path: p });
            }
            return null;
        }
        return { rec, bytes: await request(tx.objectStore('data').get(p)) };
    }

    async function read(env, path, as) {
        if (!MODES.includes(as)) {
            throw new VfsError('EINVAL', 'Unknown read mode: ' + String(as), { op: 'read' });
        }
        const p = norm(path);
        const db = await env.open();
        const found = await transact(db, ['nodes', 'data'], 'readonly', (tx) => load(tx, p));
        if (found === null) {
            return null;
        }
        const ctx = { op: 'read', path: p };
        if (!ArrayBuffer.isView(found.bytes)) {
            throw new VfsError('ECORRUPT', 'Stored record has no data.', ctx);
        }
        return { data: fromBytes(found.bytes, found.rec.mime, as, ctx), stat: nodes.statOf(found.rec) };
    }

    async function list(env, dir, opts) {
        const d = norm(dir, { trailing: true });
        const db = await env.open();
        const recs = await transact(db, ['nodes'], 'readonly', async (tx) => {
            const store = tx.objectStore('nodes');
            if (d !== '/' && (await request(store.count(d))) > 0) {
                throw new VfsError('ENOTDIR', 'Path is a file.', { op: 'list', path: d });
            }
            return request(store.getAll(subtreeRange(d)));
        });
        return ns.listing.run(recs.map(nodes.statOf), d, opts);
    }

    async function write(env, path, data, opts) {
        const p = norm(path);
        const o = opts || {};
        const ctx = { op: 'write', path: p };
        nodes.checkRevArg(o.ifRev, ctx, true);
        const meta = cleanMeta(o.meta, ctx);
        const enc = await toBytesAsync(data, o.mime, ctx);
        if (env.maxValueBytes !== null && enc.bytes.length > env.maxValueBytes) {
            throw new VfsError('EQUOTA', 'Value exceeds the per-value limit.', ctx);
        }
        const db = await env.open();
        const stat = await transact(db, ['nodes', 'data', 'sys'], 'readwrite', (tx) => nodes.commit(tx, p, enc, meta, o.ifRev));
        env.announce('write', p);
        return stat;
    }

    async function remove(env, path, opts) {
        const p = norm(path, { trailing: true });
        const o = opts || {};
        const ctx = { op: 'remove', path: p };
        if (o.recursive === true && o.ifRev !== undefined) {
            throw new VfsError('EINVAL', 'recursive cannot be combined with ifRev.', ctx);
        }
        nodes.checkRevArg(o.ifRev, ctx, false);
        const db = await env.open();
        const count = await transact(db, ['nodes', 'data'], 'readwrite', (tx) => nodes.erase(tx, p, o));
        if (count > 0) {
            env.announce('remove', p);
        }
        return count;
    }

    async function prepareOp(env, raw, index) {
        if (!raw || typeof raw !== 'object' || (raw.op !== 'write' && raw.op !== 'remove')) {
            throw new VfsError('EINVAL', 'Batch op #' + index + ' must be "write" or "remove".', { op: 'batch' });
        }
        if (raw.op === 'remove') {
            const p = norm(raw.path, { trailing: true });
            const ctx = { op: 'remove', path: p };
            if (raw.recursive === true && raw.ifRev !== undefined) {
                throw new VfsError('EINVAL', 'recursive cannot be combined with ifRev.', ctx);
            }
            nodes.checkRevArg(raw.ifRev, ctx, false);
            return { op: 'remove', path: p, opts: { ifRev: raw.ifRev, recursive: raw.recursive } };
        }
        const p = norm(raw.path);
        const ctx = { op: 'write', path: p };
        nodes.checkRevArg(raw.ifRev, ctx, true);
        const meta = cleanMeta(raw.meta, ctx);
        const enc = await toBytesAsync(raw.data, raw.mime, ctx);
        if (env.maxValueBytes !== null && enc.bytes.length > env.maxValueBytes) {
            throw new VfsError('EQUOTA', 'Value exceeds the per-value limit.', ctx);
        }
        return { op: 'write', path: p, enc, meta, ifRev: raw.ifRev };
    }

    async function batch(env, ops) {
        if (!Array.isArray(ops)) {
            throw new VfsError('EINVAL', 'batch() expects an array of operations.', { op: 'batch' });
        }
        if (ops.length === 0) {
            return [];
        }
        const prepared = [];
        for (let i = 0; i < ops.length; i++) {
            prepared.push(await prepareOp(env, ops[i], i));
        }
        const db = await env.open();
        const results = await transact(db, ['nodes', 'data', 'sys'], 'readwrite', (tx) => nodes.commitBatch(tx, prepared));
        for (let i = 0; i < prepared.length; i++) {
            if (prepared[i].op === 'write' || results[i] > 0) {
                env.announce(prepared[i].op, prepared[i].path);
            }
        }
        return results;
    }

    ns.idbOps = Object.freeze({ stat, read, list, write, remove, batch });
})();
;
/* === SOURCE: j0030-vfs-idb.js === */
(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || typeof j0.ns !== 'function') {
        return;
    }
    const ns = j0.ns('vfs.internal');
    const needs = ['errors', 'idbTx', 'idbOps', 'idbChannel'];
    if (needs.some((name) => !ns[name]) || (ns.backends && ns.backends.idb)) {
        return;
    }

    const { wrap } = ns.errors;
    const { openDb, transact, request } = ns.idbTx;

    function opener(name) {
        let pending = null;
        const reset = () => {
            pending = null;
        };
        return function open() {
            if (pending === null) {
                pending = openDb(name).then((db) => {
                    db.onversionchange = () => {
                        db.close();
                        reset();
                    };
                    db.onclose = reset;
                    return db;
                }, (err) => {
                    reset();
                    throw err;
                });
            }
            return pending;
        };
    }

    async function probe(open) {
        try {
            const db = await open();
            await transact(db, ['sys'], 'readwrite', async (tx) => {
                const sys = tx.objectStore('sys');
                await request(sys.put({ key: 'probe', value: 1 }));
                await request(sys.delete('probe'));
            });
            return { ok: true };
        } catch (err) {
            return { ok: false, reason: String((err && (err.reason || err.name)) || 'idb-error') };
        }
    }

    function maxValueOf(options) {
        const value = options.maxValueBytes;
        if (value === undefined || value === null) {
            return null;
        }
        if (!Number.isInteger(value) || value < 1) {
            throw new TypeError('[vfs.idb] maxValueBytes must be null or a positive integer.');
        }
        return value;
    }

    function channelFactory(options) {
        const given = options.channel;
        if (given === undefined) {
            return ns.idbChannel.defaultFactory();
        }
        if (given !== null && typeof given !== 'function') {
            throw new TypeError('[vfs.idb] channel must be a function, null or undefined.');
        }
        return given;
    }

    function capsOf(maxValueBytes, canWatch) {
        return Object.freeze({
            sync: false, binary: true, rev: true, changes: false, persistent: true, ssr: false, mtime: true,
            caseSensitive: true, emptyDirs: false, transactional: true, watch: canWatch, move: false,
            maxValueBytes, maxTotalBytes: null
        });
    }

    function guard(op, fn) {
        return async (path, ...rest) => {
            try {
                return await fn(path, ...rest);
            } catch (err) {
                throw wrap(err, { op, path: typeof path === 'string' ? path : '' });
            }
        };
    }

    // One database per mount. Quota is the browser's: maxTotalBytes stays null and a full disk raises EQUOTA.
    function idb(options) {
        const o = options || {};
        if (typeof o.db !== 'string' || o.db === '') {
            throw new TypeError('[vfs.idb] db must be a non-empty string.');
        }
        const factory = channelFactory(o);
        const events = factory === null ? null : ns.idbChannel.create(factory, 'j0-vfs:' + o.db);
        const open = opener(o.db);
        const announce = events === null ? () => false : events.post;
        const env = { open, announce, maxValueBytes: maxValueOf(o) };
        const call = (op) => guard(op, (...args) => ns.idbOps[op](env, ...args));
        const backend = {
            caps: capsOf(env.maxValueBytes, events !== null),
            probe: () => probe(open),
            stat: call('stat'),
            read: call('read'),
            write: call('write'),
            remove: call('remove'),
            list: call('list'),
            batch: call('batch')
        };
        if (events !== null) {
            backend.watch = events.watch;
        }
        return Object.freeze(backend);
    }

    ns.backends = ns.backends || Object.create(null);
    ns.backends.idb = idb;
})();
;
/* === SOURCE: j0031-vfs-tee-config.js === */
(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || typeof j0.ns !== 'function') {
        return;
    }
    const ns = j0.ns('vfs.internal');
    if (!ns.errors || ns.teeConfig) {
        return;
    }

    const { VfsError } = ns.errors;
    const ACKS = ['all', 'primary', 'any'];
    const OPS = ['stat', 'read', 'write', 'remove', 'list', 'probe'];
    const SYNC_OPS = ['statSync', 'readSync', 'writeSync', 'removeSync', 'listSync'];
    const bad = (message) => new TypeError('[vfs.tee] ' + message);
    const every = (layers, key) => layers.every((layer) => layer.caps[key] === true);
    const some = (layers, key) => layers.some((layer) => layer.caps[key] === true);

    function checkLayer(layer, index) {
        if (!layer || typeof layer !== 'object' || !layer.caps || typeof layer.caps !== 'object') {
            throw bad('layer ' + index + ' needs a caps object.');
        }
        if (layer.kind === 'remote') {
            throw new VfsError('EINVAL', 'A remote backend cannot be a tee layer: use mirror.', { op: 'mount' });
        }
        const needed = layer.caps.sync ? OPS.concat(SYNC_OPS) : OPS;
        needed.forEach((member) => {
            if (typeof layer[member] !== 'function') {
                throw bad('layer ' + index + ' is missing ' + member + '().');
            }
        });
    }

    function limitOf(layers, key) {
        const values = layers.map((layer) => layer.caps[key]).filter((value) => Number.isInteger(value));
        return values.length === 0 ? null : Math.min(...values);
    }

    // What a successful write proves: every layer wrote (OR), the primary wrote, or only one is certain (AND).
    function guaranteed(layers, ack, key) {
        if (ack === 'all') {
            return some(layers, key);
        }
        return ack === 'primary' ? layers[0].caps[key] === true : every(layers, key);
    }

    function deriveCaps(layers, ack) {
        return Object.freeze({
            sync: every(layers, 'sync'),
            binary: every(layers, 'binary'),
            rev: ack === 'primary' && layers[0].caps.rev === true,
            changes: false,
            persistent: guaranteed(layers, ack, 'persistent'),
            ssr: guaranteed(layers, ack, 'ssr'),
            mtime: every(layers, 'mtime'),
            caseSensitive: every(layers, 'caseSensitive'),
            emptyDirs: every(layers, 'emptyDirs'),
            transactional: false,
            watch: some(layers, 'watch'),
            move: false,
            maxValueBytes: limitOf(layers, 'maxValueBytes'),
            maxTotalBytes: limitOf(layers, 'maxTotalBytes')
        });
    }

    function orderOf(readOrder, count) {
        const all = Array.from({ length: count }, (unused, index) => index);
        if (readOrder === undefined || readOrder === 'first') {
            return all;
        }
        if (readOrder === 'last') {
            return all.reverse();
        }
        const listed = Array.isArray(readOrder) && readOrder.length > 0;
        const valid = listed && new Set(readOrder).size === readOrder.length
            && readOrder.every((index) => Number.isInteger(index) && index >= 0 && index < count);
        if (!valid) {
            throw bad('readOrder must be "first", "last" or unique layer indexes.');
        }
        return readOrder.slice();
    }

    function normalize(layers, options) {
        if (!Array.isArray(layers) || layers.length < 2) {
            throw bad('needs an array of at least two layers.');
        }
        layers.forEach(checkLayer);
        const o = options || {};
        const ack = o.ack === undefined ? 'all' : o.ack;
        if (!ACKS.includes(ack)) {
            throw bad('ack must be "all", "primary" or "any".');
        }
        if (o.repair !== undefined && typeof o.repair !== 'boolean') {
            throw bad('repair must be a boolean.');
        }
        const caps = deriveCaps(layers, ack);
        const order = orderOf(o.readOrder, layers.length);
        return { layers: layers.slice(), ack, repair: o.repair === true, order, caps, raw: caps.binary ? 'bytes' : 'text' };
    }

    function verdict(results, ack) {
        const oks = results.map((result) => Boolean(result && result.ok));
        let pass = oks.some(Boolean);
        if (ack === 'all') {
            pass = oks.every(Boolean);
        }
        if (ack === 'primary') {
            pass = oks[0];
        }
        const failed = oks.map((ok, index) => (ok ? -1 : index)).filter((index) => index >= 0);
        const reason = failed.map((i) => String((results[i] && results[i].reason) || 'probe-failed')).join(',');
        return { pass, failed, reason };
    }

    ns.teeConfig = Object.freeze({ normalize, verdict });
})();
;
/* === SOURCE: j0032-vfs-tee-drive.js === */
(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || typeof j0.ns !== 'function') {
        return;
    }
    const ns = j0.ns('vfs.internal');
    if (ns.teeDrive) {
        return;
    }

    // Flows are generators that yield layer calls. One flow runs unchanged over sync twins or async methods.
    const call = (index, op, args) => ({ index, op, args });
    const settle = (calls) => ({ settle: calls });

    function invokeSync(layers, c) {
        return layers[c.index][c.op + 'Sync'](...c.args);
    }

    function settleSync(layers, calls) {
        return calls.map((c) => {
            try {
                return { ok: true, value: invokeSync(layers, c) };
            } catch (error) {
                return { ok: false, error };
            }
        });
    }

    function runSync(layers, gen) {
        let step = gen.next();
        while (!step.done) {
            let out = null;
            let failure = null;
            try {
                out = step.value.settle ? settleSync(layers, step.value.settle) : invokeSync(layers, step.value);
            } catch (err) {
                failure = { err };
            }
            step = failure === null ? gen.next(out) : gen.throw(failure.err);
        }
        return step.value;
    }

    function invokeAsync(layers, c) {
        return Promise.resolve().then(() => layers[c.index][c.op](...c.args));
    }

    function settleAsync(layers, calls) {
        const wrap = (c) => invokeAsync(layers, c).then((value) => ({ ok: true, value }), (error) => ({ ok: false, error }));
        return Promise.all(calls.map(wrap));
    }

    async function runAsync(layers, gen) {
        let step = gen.next();
        while (!step.done) {
            let out = null;
            let failure = null;
            try {
                out = await (step.value.settle ? settleAsync(layers, step.value.settle) : invokeAsync(layers, step.value));
            } catch (err) {
                failure = { err };
            }
            step = failure === null ? gen.next(out) : gen.throw(failure.err);
        }
        return step.value;
    }

    ns.teeDrive = Object.freeze({ call, settle, runSync, runAsync });
})();
;
/* === SOURCE: j0033-vfs-tee-state.js === */
(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || typeof j0.ns !== 'function') {
        return;
    }
    const ns = j0.ns('vfs.internal');
    if (!ns.errors || ns.teeState) {
        return;
    }

    const { VfsError } = ns.errors;
    const MEDIUM_FAILURES = new Set(['EIO', 'EOFFLINE', 'EPERM', 'EQUOTA', 'ECORRUPT']);

    // A degradable failure is the medium misbehaving, not a bad call: the tee can keep serving from its other layers.
    function degradable(err) {
        if (!(err instanceof VfsError)) {
            return false;
        }
        return MEDIUM_FAILURES.has(err.code) || (err.code === 'EUNSUPPORTED' && typeof err.reason === 'string');
    }

    function aggregate(failures, info) {
        const codes = new Set(failures.map((f) => f.err.code));
        const code = codes.size === 1 ? failures[0].err.code : 'EIO';
        const layers = failures.map((f) => ({ index: f.index, code: f.err.code }));
        return new VfsError(code, info.message, Object.assign({}, info.ctx, { layers, cause: failures[0].err }));
    }

    // Tracks which layers are down so `degraded` fires once per transition, and once more when a layer recovers.
    function create() {
        const down = new Set();
        let hooks = null;
        const emit = (index, op, code, recovered) => {
            if (hooks !== null && typeof hooks.degraded === 'function') {
                hooks.degraded({ layer: String(index), op, code, recovered });
            }
        };
        return {
            attach(next) {
                hooks = next || null;
            },
            failed(index, op, err) {
                if (!down.has(index)) {
                    down.add(index);
                    emit(index, op, String(err.code || 'EIO'), false);
                }
            },
            worked(index, op) {
                if (down.delete(index)) {
                    emit(index, op, '', true);
                }
            }
        };
    }

    ns.teeState = Object.freeze({ degradable, aggregate, create });
})();
;
/* === SOURCE: j0034-vfs-tee-read.js === */
(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || typeof j0.ns !== 'function') {
        return;
    }
    const ns = j0.ns('vfs.internal');
    const needs = ['errors', 'path', 'codec', 'teeState', 'teeDrive'];
    if (needs.some((name) => !ns[name]) || ns.teeRead) {
        return;
    }

    const { VfsError } = ns.errors;
    const { norm } = ns.path;
    const { MODES, fromBytes } = ns.codec;
    const { degradable, aggregate } = ns.teeState;
    const { call } = ns.teeDrive;
    const encoder = new TextEncoder();

    // One layer, one read. A broken medium is recorded and skipped. Anything else is the caller's mistake.
    function* attempt(env, index, op, args) {
        try {
            const value = yield call(index, op, args);
            env.state.worked(index, op);
            return { value, hit: value !== null, err: null };
        } catch (err) {
            if (!degradable(err)) {
                throw err;
            }
            env.state.failed(index, op, err);
            return { value: null, hit: false, err };
        }
    }

    // Visits layers in read order. Without `all` it stops at the first hit.
    function* visit(env, op, args, all) {
        const results = new Array(env.layers.length).fill(null);
        for (const index of env.order) {
            results[index] = yield* attempt(env, index, op, args);
            if (results[index].hit && !all) {
                break;
            }
        }
        return results;
    }

    // The winning layer, or -1 for a clean miss. A miss next to a broken layer is an error: the data may live there.
    function winner(env, results, ctx) {
        const win = env.order.find((i) => results[i] !== null && results[i].hit);
        if (win !== undefined) {
            return win;
        }
        const failed = env.order.filter((i) => results[i] !== null && results[i].err !== null);
        if (failed.length > 0) {
            const failures = failed.map((i) => ({ index: i, err: results[i].err }));
            throw aggregate(failures, { ctx, message: 'No layer could read the path.' });
        }
        return -1;
    }

    function* stat(env, path) {
        const p = norm(path);
        const results = yield* visit(env, 'stat', [p], false);
        const win = winner(env, results, { op: 'stat', path: p });
        return win < 0 ? null : results[win].value;
    }

    function same(a, b) {
        if (typeof a === 'string' || typeof b === 'string') {
            return a === b;
        }
        return a.length === b.length && a.every((byte, i) => byte === b[i]);
    }

    function needsRepair(win, other) {
        if (other === null) {
            return false;
        }
        if (other.err !== null) {
            return other.err.code === 'ECORRUPT';
        }
        return !other.hit || !same(win.value.data, other.value.data);
    }

    // Best effort: a layer that refuses the copy keeps its own state, and the explicit write path reports it.
    function* heal(env, path, winIndex, results) {
        const win = results[winIndex];
        const targets = env.order.filter((i) => i !== winIndex && needsRepair(win, results[i]));
        const opts = { mime: win.value.stat.mime, meta: win.value.stat.meta };
        for (const index of targets) {
            try {
                yield call(index, 'write', [path, win.value.data, opts]);
            } catch (err) {
                continue;
            }
        }
    }

    function convert(res, raw, as, ctx) {
        if (raw === as) {
            return res;
        }
        const bytes = raw === 'text' ? encoder.encode(res.data) : res.data;
        return { data: fromBytes(bytes, res.stat.mime, as, ctx), stat: res.stat };
    }

    function* read(env, path, as) {
        if (!MODES.includes(as)) {
            throw new VfsError('EINVAL', 'Unknown read mode: ' + String(as), { op: 'read' });
        }
        const p = norm(path);
        const ctx = { op: 'read', path: p };
        const raw = env.repair ? env.raw : as;
        const results = yield* visit(env, 'read', [p, raw], env.repair);
        const win = winner(env, results, ctx);
        if (win < 0) {
            return null;
        }
        if (env.repair) {
            yield* heal(env, p, win, results);
        }
        return convert(results[win].value, raw, as, ctx);
    }

    ns.teeRead = Object.freeze({ flows: { stat, read } });
})();
;
/* === SOURCE: j0035-vfs-tee-list.js === */
(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || typeof j0.ns !== 'function') {
        return;
    }
    const ns = j0.ns('vfs.internal');
    const needs = ['errors', 'path', 'listing', 'teeState', 'teeDrive'];
    if (needs.some((name) => !ns[name]) || ns.teeList) {
        return;
    }

    const { VfsError } = ns.errors;
    const { norm } = ns.path;
    const { degradable, aggregate } = ns.teeState;
    const { call } = ns.teeDrive;

    function* pageAll(index, dir, opts) {
        const entries = [];
        let cursor = null;
        do {
            const page = yield call(index, 'list', [dir, { recursive: opts.recursive, hidden: opts.hidden, limit: 5000, cursor }]);
            entries.push(...page.entries);
            cursor = page.cursor;
        } while (cursor !== null);
        return entries;
    }

    function* collect(env, index, dir, opts) {
        try {
            const entries = yield* pageAll(index, dir, opts);
            env.state.worked(index, 'list');
            return { entries, err: null };
        } catch (err) {
            if (!degradable(err)) {
                throw err;
            }
            env.state.failed(index, 'list', err);
            return { entries: [], err };
        }
    }

    // The union of every layer, the first layer in read order winning on equal paths. A partial union is reported
    // through `degraded`. Only a total failure throws.
    function* list(env, dir, opts) {
        const d = norm(dir, { trailing: true });
        const o = opts || {};
        if (o.since !== undefined) {
            throw new VfsError('EUNSUPPORTED', 'A tee has no change feed.', { op: 'list', path: d, unmet: ['changes'] });
        }
        const page = ns.listing.options(o);
        const merged = new Map();
        const failures = [];
        for (const index of env.order) {
            const got = yield* collect(env, index, d, o);
            if (got.err !== null) {
                failures.push({ index, err: got.err });
            }
            got.entries.forEach((entry) => {
                if (!merged.has(entry.path)) {
                    merged.set(entry.path, entry);
                }
            });
        }
        if (failures.length === env.layers.length) {
            throw aggregate(failures, { ctx: { op: 'list', path: d }, message: 'No layer could list the path.' });
        }
        return ns.listing.page(Array.from(merged.values()), page);
    }

    ns.teeList = Object.freeze({ flows: { list } });
})();
;
/* === SOURCE: j0036-vfs-tee-write.js === */
(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || typeof j0.ns !== 'function') {
        return;
    }
    const ns = j0.ns('vfs.internal');
    const needs = ['errors', 'path', 'teeState', 'teeDrive'];
    if (needs.some((name) => !ns[name]) || ns.teeWrite) {
        return;
    }

    const { VfsError } = ns.errors;
    const { norm } = ns.path;
    const { degradable, aggregate } = ns.teeState;
    const { call, settle } = ns.teeDrive;
    const unconditional = (opts) => Object.assign({}, opts, { ifRev: undefined });

    function ackMet(env, indexes) {
        if (env.ack === 'all') {
            return indexes.length === env.layers.length;
        }
        return env.ack === 'primary' ? indexes.includes(0) : indexes.length > 0;
    }

    function guardRev(env, ifRev, ctx) {
        if (ifRev !== undefined && !env.caps.rev) {
            const info = Object.assign({ unmet: ['rev'] }, ctx);
            throw new VfsError('EUNSUPPORTED', 'Revisions need ack "primary" over a primary layer with rev.', info);
        }
    }

    // The primary goes first, so a refusal there stops the other layers from being written and creates no divergence.
    function* primary(env, op, args) {
        try {
            const value = yield call(0, op, args);
            return { index: 0, ok: true, value };
        } catch (err) {
            if (!degradable(err)) {
                throw err;
            }
            if (env.ack !== 'any') {
                env.state.failed(0, op, err);
                throw err;
            }
            return { index: 0, ok: false, error: err };
        }
    }

    function* secondaries(env, op, args) {
        const indexes = env.layers.map((layer, i) => i).slice(1);
        const settled = yield settle(indexes.map((i) => call(i, op, args)));
        return settled.map((outcome, k) => Object.assign({ index: indexes[k] }, outcome));
    }

    // Checks the ack over every outcome. There is no rollback: a failed layer is reported and the layers may diverge.
    function conclude(env, op, ctx, outcomes) {
        const ok = outcomes.filter((o) => o.ok);
        const failures = outcomes.filter((o) => !o.ok).map((o) => ({ index: o.index, err: o.error }));
        failures.forEach((f) => {
            if (!(f.err instanceof VfsError)) {
                throw f.err;
            }
        });
        failures.forEach((f) => env.state.failed(f.index, op, f.err));
        if (!ackMet(env, ok.map((o) => o.index))) {
            const message = 'The ' + op + ' did not reach the required layers (ack: ' + env.ack + ').';
            throw aggregate(failures, { ctx, message });
        }
        ok.forEach((o) => env.state.worked(o.index, op));
        return ok;
    }

    function* write(env, path, data, opts) {
        const p = norm(path);
        const o = opts || {};
        const ctx = { op: 'write', path: p };
        guardRev(env, o.ifRev, ctx);
        const first = yield* primary(env, 'write', [p, data, o]);
        const rest = yield* secondaries(env, 'write', [p, data, unconditional(o)]);
        return conclude(env, 'write', ctx, [first].concat(rest))[0].value;
    }

    function* remove(env, path, opts) {
        const p = norm(path, { trailing: true });
        const o = opts || {};
        const ctx = { op: 'remove', path: p };
        if (o.recursive === true && o.ifRev !== undefined) {
            throw new VfsError('EINVAL', 'recursive cannot be combined with ifRev.', ctx);
        }
        guardRev(env, o.ifRev, ctx);
        const first = yield* primary(env, 'remove', [p, o]);
        const rest = yield* secondaries(env, 'remove', [p, unconditional(o)]);
        const ok = conclude(env, 'remove', ctx, [first].concat(rest));
        return Math.max(...ok.map((outcome) => outcome.value));
    }

    ns.teeWrite = Object.freeze({ flows: { write, remove } });
})();
;
/* === SOURCE: j0037-vfs-tee.js === */
(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || typeof j0.ns !== 'function') {
        return;
    }
    const ns = j0.ns('vfs.internal');
    const needs = ['teeConfig', 'teeDrive', 'teeState', 'teeRead', 'teeList', 'teeWrite'];
    if (needs.some((name) => !ns[name]) || ns.tee) {
        return;
    }

    const OPS = ['stat', 'read', 'write', 'remove', 'list'];

    function probeSync(layer) {
        try {
            return layer.probe();
        } catch (err) {
            return { ok: false, reason: String((err && err.message) || err) };
        }
    }

    function probeAsync(layer) {
        return Promise.resolve().then(() => layer.probe()).catch((err) => ({ ok: false, reason: String((err && err.message) || err) }));
    }

    function probeOf(env) {
        const conclude = (results) => {
            const v = ns.teeConfig.verdict(results, env.ack);
            v.failed.forEach((index) => env.state.failed(index, 'probe', { code: 'EIO' }));
            return v.pass ? { ok: true } : { ok: false, reason: v.reason };
        };
        if (env.caps.sync) {
            return () => conclude(env.layers.map(probeSync));
        }
        return () => Promise.all(env.layers.map(probeAsync)).then(conclude);
    }

    function watchOf(layers) {
        return function watch(cb) {
            const offs = [];
            try {
                layers.filter((layer) => typeof layer.watch === 'function').forEach((layer) => offs.push(layer.watch(cb)));
            } catch (err) {
                offs.forEach((off) => off());
                throw err;
            }
            return () => offs.forEach((off) => off());
        };
    }

    // A chain that writes to every layer. Mount it like any backend: vfs.mount('ui', vfs.tee([cookie, local], opts)).
    function create(layers, options) {
        const cfg = ns.teeConfig.normalize(layers, options);
        const env = Object.assign({}, cfg, { state: ns.teeState.create() });
        const flows = Object.assign({}, ns.teeRead.flows, ns.teeList.flows, ns.teeWrite.flows);
        const backend = { caps: cfg.caps, probe: probeOf(env), attach: env.state.attach };
        OPS.forEach((op) => {
            backend[op] = (...args) => ns.teeDrive.runAsync(env.layers, flows[op](env, ...args));
            if (cfg.caps.sync) {
                backend[op + 'Sync'] = (...args) => ns.teeDrive.runSync(env.layers, flows[op](env, ...args));
            }
        });
        if (cfg.caps.watch) {
            backend.watch = watchOf(env.layers);
        }
        return Object.freeze(backend);
    }

    ns.tee = Object.freeze({ create });
})();
;
/* === SOURCE: j0040-vfs-kv.js === */
(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || typeof j0.ns !== 'function') {
        return;
    }
    const ns = j0.ns('vfs.internal');
    const needs = ['errors', 'path', 'events', 'registry'];
    if (needs.some((name) => !ns[name]) || ns.kv) {
        return;
    }

    const { VfsError, wrap } = ns.errors;
    const DEFAULT_MOUNT = 'prefs';

    function pathOf(key) {
        if (typeof key !== 'string' || key === '') {
            throw new VfsError('EINVAL', 'kv key must be a non-empty string.', { op: 'key' });
        }
        const path = '/' + encodeURIComponent(key);
        ns.path.norm(path);
        if (path === '/.j0') {
            throw new VfsError('EPERM', 'Key is reserved for the VFS.', { path });
        }
        return path;
    }

    function safePath(key) {
        try {
            return pathOf(key);
        } catch (err) {
            return '';
        }
    }

    function target(mount, op) {
        const entry = ns.registry.get(mount, op);
        if (entry.state !== 'ok') {
            const reason = entry.reason || 'probing';
            const message = 'Mount "' + mount + '" is unavailable: ' + reason + '.';
            throw new VfsError('EUNSUPPORTED', message, { mount, op, unmet: ['available'], reason });
        }
        if (!entry.backend.caps.sync) {
            throw new VfsError('EUNSUPPORTED', 'kv needs a synchronous mount.', { mount, op, unmet: ['sync'] });
        }
        return entry.backend;
    }

    // kv is total: it never throws. Every failure becomes a storage-error event plus the fallback value.
    function attempt(mount, op, key, fallback, fn) {
        try {
            const backend = target(mount, op);
            return fn(backend, key === null ? '' : pathOf(key));
        } catch (err) {
            const ctx = { mount, op, path: key === null ? '' : safePath(key) };
            ns.events.storageError(wrap(err, ctx), ctx);
            return fallback;
        }
    }

    function maxAgeOf(opts, backend, path) {
        const value = opts ? opts.maxAge : undefined;
        if (value === undefined) {
            return 0;
        }
        if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
            throw new VfsError('EINVAL', 'maxAge must be a positive number of milliseconds.', { path });
        }
        if (!backend.caps.mtime) {
            throw new VfsError('EUNSUPPORTED', 'maxAge needs a mount that keeps mtime.', { path, unmet: ['mtime'] });
        }
        return value;
    }

    // Reads never mutate: an expired entry answers with the default and stays stored.
    function getValue(mount, key, def, opts) {
        return attempt(mount, 'read', key, def, (backend, path) => {
            const maxAge = maxAgeOf(opts, backend, path);
            const res = backend.readSync(path, 'text');
            if (res === null || (maxAge > 0 && Date.now() - res.stat.mtime > maxAge)) {
                return def;
            }
            return res.data;
        });
    }

    function coerce(value) {
        if (typeof value === 'string') {
            return value;
        }
        if (typeof value === 'number' || typeof value === 'boolean') {
            return String(value);
        }
        throw new VfsError('EINVAL', 'invalid-value', { op: 'write' });
    }

    function setValue(mount, key, value) {
        return attempt(mount, 'write', key, false, (backend, path) => {
            backend.writeSync(path, coerce(value));
            ns.events.changed(mount, path, 'write', 'local');
            return true;
        });
    }

    function removeValue(mount, key) {
        return attempt(mount, 'remove', key, false, (backend, path) => {
            if (backend.removeSync(path) > 0) {
                ns.events.changed(mount, path, 'remove', 'local');
            }
            return true;
        });
    }

    function hasKey(mount, key) {
        return attempt(mount, 'stat', key, false, (backend, path) => {
            const stat = backend.statSync(path);
            return stat !== null && stat.kind === 'file';
        });
    }

    function addKey(out, path, prefix) {
        if (path.indexOf('/', 1) !== -1) {
            return;
        }
        try {
            const key = decodeURIComponent(path.slice(1));
            if (key.startsWith(prefix)) {
                out.push(key);
            }
        } catch (err) {
            return;
        }
    }

    function listKeys(mount, prefix) {
        return attempt(mount, 'list', null, [], (backend) => {
            if (typeof prefix !== 'string') {
                throw new VfsError('EINVAL', 'prefix must be a string.', { op: 'list' });
            }
            const out = [];
            let cursor = null;
            do {
                const page = backend.listSync('/', { recursive: true, limit: 5000, cursor });
                page.entries.forEach((entry) => addKey(out, entry.path, prefix));
                cursor = page.cursor;
            } while (cursor !== null);
            return out;
        });
    }

    // vfs.kv(mount = 'prefs'): the mount is resolved on every call, so a view can be created before its mount exists.
    function view(mount) {
        const name = mount === undefined ? DEFAULT_MOUNT : mount;
        return Object.freeze({
            get: (key, def = null, opts) => getValue(name, key, def, opts),
            set: (key, value) => setValue(name, key, value),
            remove: (key) => removeValue(name, key),
            has: (key) => hasKey(name, key),
            keys: (prefix = '') => listKeys(name, prefix)
        });
    }

    ns.kv = Object.freeze({ view });
})();
;
/* === SOURCE: j0099-vfs-ready.js === */
(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || typeof j0.ns !== 'function' || typeof j0.register !== 'function' || !j0.vfs || j0.has('vfs')) {
        return;
    }

    const ns = j0.ns('vfs.internal');
    const required = ['errors', 'path', 'hash', 'events', 'registry', 'link', 'ops', 'tee', 'kv'];
    const missing = required.filter((name) => !ns[name]);
    if (missing.length > 0) {
        const reason = 'Missing vfs modules: ' + missing.join(', ');
        j0.logger.error('[vfs] ' + reason);
        if (typeof j0.fail === 'function') {
            j0.fail('vfs', reason);
        }
        return;
    }
    j0.register('vfs', j0.vfs);
})();
;
/* === SOURCE: j0010-vfs-io-sniff.js === */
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
;
/* === SOURCE: j0020-vfs-io-zip-write.js === */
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
;
/* === SOURCE: j0024-vfs-io-zip-parse.js === */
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
;
/* === SOURCE: j0025-vfs-io-zip-read.js === */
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
;
/* === SOURCE: j0030-vfs-io-pack.js === */
(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || typeof j0.ns !== 'function') {
        return;
    }
    const ns = j0.ns('vfs.internal');
    if (!ns.errors || !ns.path || !ns.ioZipWrite || !ns.ioZipRead || ns.ioPack) {
        return;
    }

    const { VfsError } = ns.errors;
    const ON_EXISTS = ['error', 'rename', 'skip', 'overwrite'];
    const DEFAULT_MAX_BYTES = 256 * 1024 * 1024;
    const DEFAULT_MAX_ENTRIES = 10000;

    function positiveInt(value, label) {
        if (!Number.isInteger(value) || value <= 0) {
            throw new VfsError('EINVAL', label + ' must be a positive integer.', { op: 'unpack' });
        }
        return value;
    }

    async function listAll(spec) {
        const entries = [];
        let cursor = null;
        do {
            const page = await j0.vfs.list(spec, { recursive: true, limit: 5000, cursor });
            page.entries.forEach((entry) => entries.push(entry));
            cursor = page.cursor;
        } while (cursor !== null);
        return entries;
    }

    async function pack(spec, options = {}) {
        const format = options.format === undefined ? 'zip' : options.format;
        if (format !== 'zip') {
            throw new VfsError('EUNSUPPORTED', 'Unsupported pack format: ' + format, { op: 'pack' });
        }
        const parsed = ns.path.parseSpec(spec, { trailing: true });
        const rootSpec = parsed.mount + ':' + parsed.path;
        const st = await j0.vfs.stat(rootSpec);
        if (st && st.kind === 'file') {
            const bytes = await j0.vfs.read(rootSpec, 'bytes');
            const zip = ns.ioZipWrite.createZip([{ name: ns.path.base(parsed.path), bytes, mtime: st.mtime }]);
            return new Blob([zip], { type: 'application/zip' });
        }
        if (!st && parsed.path !== '/') {
            throw new VfsError('ENOENT', 'Source path does not exist.', { mount: parsed.mount, path: parsed.path, op: 'pack' });
        }
        const prefix = parsed.path === '/' ? '/' : parsed.path + '/';
        const listed = await listAll(rootSpec);
        const items = [];
        for (let i = 0; i < listed.length; i++) {
            const entry = listed[i];
            const bytes = await j0.vfs.read(parsed.mount + ':' + entry.path, 'bytes');
            items.push({ name: entry.path.slice(prefix.length), bytes, mtime: entry.mtime });
        }
        return new Blob([ns.ioZipWrite.createZip(items)], { type: 'application/zip' });
    }

    async function freeName(mount, target, claimed) {
        const dir = ns.path.parent(target);
        const base = ns.path.base(target);
        const dot = base.lastIndexOf('.');
        const stem = dot > 0 ? base.slice(0, dot) : base;
        const suffix = dot > 0 ? base.slice(dot) : '';
        for (let n = 1; n < 100000; n++) {
            const candidate = ns.path.join(dir, stem + ' (' + n + ')' + suffix);
            if (!claimed.has(candidate) && !(await j0.vfs.stat(mount + ':' + candidate))) {
                return candidate;
            }
        }
        throw new VfsError('EEXIST', 'Could not allocate unique name for ' + target, { mount, path: target, op: 'unpack' });
    }

    async function planWrites(mount, baseDir, files, onExists) {
        const planned = [];
        const claimed = new Set();
        let skipped = 0;
        for (let i = 0; i < files.length; i++) {
            const target = baseDir === '/' ? files[i].path : ns.path.join(baseDir, files[i].path);
            const exists = claimed.has(target) || Boolean(await j0.vfs.stat(mount + ':' + target));
            if (!exists || onExists === 'overwrite') {
                claimed.add(target);
                planned.push({ path: target, bytes: files[i].bytes });
            } else if (onExists === 'skip') {
                skipped += 1;
            } else if (onExists === 'rename') {
                const alt = await freeName(mount, target, claimed);
                claimed.add(alt);
                planned.push({ path: alt, bytes: files[i].bytes });
            } else {
                throw new VfsError('EEXIST', 'Target already exists: ' + target, { mount, path: target, op: 'unpack' });
            }
        }
        return { planned, skipped };
    }

    async function unpack(input, spec, options = {}) {
        const onExists = options.onExists === undefined ? 'error' : options.onExists;
        if (!ON_EXISTS.includes(onExists)) {
            throw new VfsError('EINVAL', 'Invalid onExists policy: ' + onExists, { op: 'unpack' });
        }
        const maxBytes = positiveInt(options.maxBytes === undefined ? DEFAULT_MAX_BYTES : options.maxBytes, 'maxBytes');
        const maxEntries = positiveInt(options.maxEntries === undefined ? DEFAULT_MAX_ENTRIES : options.maxEntries, 'maxEntries');
        const parsed = ns.path.parseSpec(spec, { trailing: true });
        const files = await ns.ioZipRead.readZip(input, { maxBytes, maxEntries });
        const { planned, skipped } = await planWrites(parsed.mount, parsed.path, files, onExists);
        const paths = [];
        for (let i = 0; i < planned.length; i++) {
            await j0.vfs.write(parsed.mount + ':' + planned[i].path, planned[i].bytes);
            paths.push(planned[i].path);
        }
        return { count: paths.length, skipped, paths };
    }

    ns.ioPack = Object.freeze({ pack, unpack });
})();
;
/* === SOURCE: j0035-vfs-io-drop.js === */
(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || typeof j0.ns !== 'function') {
        return;
    }
    const ns = j0.ns('vfs.internal');
    if (!ns.ioSniff || ns.ioDrop) {
        return;
    }

    const guardedDocs = new WeakSet();

    function hasFiles(dt) {
        if (!dt || !dt.types) {
            return false;
        }
        const types = Array.from(dt.types);
        return types.includes('Files') || types.includes('application/x-moz-file');
    }

    function ensureRootGuard(el) {
        const doc = (el && el.ownerDocument) || globalThis.document;
        if (!doc || typeof doc.addEventListener !== 'function' || guardedDocs.has(doc)) {
            return;
        }
        guardedDocs.add(doc);
        const block = (evt) => {
            if (hasFiles(evt.dataTransfer)) {
                evt.preventDefault();
            }
        };
        doc.addEventListener('dragover', block);
        doc.addEventListener('drop', block);
    }

    // Synchronous snapshot of DataTransfer before the first await.
    function captureSync(dt) {
        if (!dt) {
            return [];
        }
        if (dt.items && dt.items.length > 0) {
            const out = [];
            for (let i = 0; i < dt.items.length; i++) {
                const item = dt.items[i];
                if (item.kind !== 'file') {
                    continue;
                }
                const entry = typeof item.webkitGetAsEntry === 'function' ? item.webkitGetAsEntry() : null;
                const handlePromise = typeof item.getAsFileSystemHandle === 'function'
                    ? item.getAsFileSystemHandle()
                    : null;
                const file = typeof item.getAsFile === 'function' ? item.getAsFile() : null;
                out.push({ file, entry, handlePromise });
            }
            return out;
        }
        return dt.files ? Array.from(dt.files).map((file) => ({ file, entry: null, handlePromise: null })) : [];
    }

    function readDirBatch(reader) {
        return new Promise((resolve, reject) => reader.readEntries(resolve, reject));
    }

    async function readEntryFiles(entry, prefix) {
        if (entry.isFile) {
            return new Promise((resolve, reject) => {
                entry.file((file) => resolve([{ file, path: prefix + entry.name }]), reject);
            });
        }
        if (!entry.isDirectory || typeof entry.createReader !== 'function') {
            return [];
        }
        const reader = entry.createReader();
        const nextPrefix = prefix + entry.name + '/';
        const collected = [];
        let batch = await readDirBatch(reader);
        while (batch && batch.length > 0) {
            for (let i = 0; i < batch.length; i++) {
                const nested = await readEntryFiles(batch[i], nextPrefix);
                nested.forEach((n) => collected.push(n));
            }
            batch = await readDirBatch(reader);
        }
        return collected;
    }

    async function resolveCaptured(captured) {
        const items = [];
        for (let i = 0; i < captured.length; i++) {
            const snap = captured[i];
            const handle = snap.handlePromise ? await snap.handlePromise : null;
            if (snap.entry && snap.entry.isDirectory) {
                const nested = await readEntryFiles(snap.entry, '');
                for (let k = 0; k < nested.length; k++) {
                    items.push(await ns.ioSniff.toIntakeItem(nested[k].file, {
                        path: nested[k].path,
                        source: 'drop',
                        handle: null
                    }));
                }
            } else if (snap.file) {
                items.push(await ns.ioSniff.toIntakeItem(snap.file, { source: 'drop', handle }));
            }
        }
        return items;
    }

    function drop(el, handler, options = {}) {
        if (!el || typeof el.addEventListener !== 'function') {
            throw new TypeError('[vfs.io.drop] Expected a DOM element.');
        }
        if (typeof handler !== 'function') {
            throw new TypeError('[vfs.io.drop] Expected a handler function.');
        }
        ensureRootGuard(el);
        const onDragOver = (evt) => {
            const files = hasFiles(evt.dataTransfer);
            if (files) {
                evt.preventDefault();
            }
            if (typeof options.onHover === 'function') {
                options.onHover(files, evt);
            }
        };
        const onDragLeave = (evt) => {
            if (typeof options.onHover === 'function') {
                options.onHover(false, evt);
            }
        };
        const onDrop = (evt) => {
            if (!hasFiles(evt.dataTransfer)) {
                return;
            }
            evt.preventDefault();
            if (typeof evt.stopPropagation === 'function') {
                evt.stopPropagation();
            }
            const captured = captureSync(evt.dataTransfer);
            resolveCaptured(captured)
                .then((items) => handler(items, evt))
                .catch((err) => {
                    if (j0.logger && typeof j0.logger.error === 'function') {
                        j0.logger.error('[vfs.io.drop] Failed to resolve dropped files.', err);
                    }
                });
        };
        el.addEventListener('dragover', onDragOver);
        el.addEventListener('dragleave', onDragLeave);
        el.addEventListener('drop', onDrop);
        return () => {
            el.removeEventListener('dragover', onDragOver);
            el.removeEventListener('dragleave', onDragLeave);
            el.removeEventListener('drop', onDrop);
        };
    }

    ns.ioDrop = Object.freeze({ drop, hasFiles, captureSync });
})();
;
/* === SOURCE: j0038-vfs-io-pick.js === */
(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || typeof j0.ns !== 'function') {
        return;
    }
    const ns = j0.ns('vfs.internal');
    if (!ns.errors || !ns.ioSniff || ns.ioPick) {
        return;
    }

    const { VfsError, wrap } = ns.errors;

    function isAbort(err) {
        return Boolean(err && err.name === 'AbortError');
    }

    async function pickWithDialog(options) {
        const pickerOpts = { multiple: Boolean(options.multiple) };
        if (Array.isArray(options.types)) {
            pickerOpts.types = options.types;
        }
        if (options.startIn) {
            pickerOpts.startIn = options.startIn;
        }
        let handles;
        try {
            handles = await globalThis.showOpenFilePicker(pickerOpts);
        } catch (err) {
            if (isAbort(err)) {
                return [];
            }
            throw wrap(err, { op: 'pick' });
        }
        const items = [];
        for (let i = 0; i < handles.length; i++) {
            const file = await handles[i].getFile();
            items.push(await ns.ioSniff.toIntakeItem(file, { source: 'pick', handle: handles[i] }));
        }
        return items;
    }

    function pickWithInput(options) {
        const doc = globalThis.document;
        if (!doc || typeof doc.createElement !== 'function') {
            return Promise.reject(new VfsError('EUNSUPPORTED', 'File picker is not available.', { op: 'pick' }));
        }
        const input = doc.createElement('input');
        input.type = 'file';
        input.multiple = Boolean(options.multiple);
        if (typeof options.accept === 'string' && options.accept !== '') {
            input.accept = options.accept;
        }
        return new Promise((resolve, reject) => {
            const finish = async () => {
                try {
                    const files = input.files ? Array.from(input.files) : [];
                    const items = [];
                    for (let i = 0; i < files.length; i++) {
                        items.push(await ns.ioSniff.toIntakeItem(files[i], { source: 'pick', handle: null }));
                    }
                    resolve(items);
                } catch (err) {
                    reject(wrap(err, { op: 'pick' }));
                }
            };
            input.addEventListener('change', finish, { once: true });
            input.addEventListener('cancel', () => resolve([]), { once: true });
            input.click();
        });
    }

    async function pick(options = {}) {
        if (typeof globalThis.showOpenFilePicker === 'function') {
            return pickWithDialog(options);
        }
        return pickWithInput(options);
    }

    ns.ioPick = Object.freeze({ pick });
})();
;
/* === SOURCE: j0040-vfs-io-transfer.js === */
(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || typeof j0.ns !== 'function') {
        return;
    }
    const ns = j0.ns('vfs.internal');
    if (!ns.errors || !ns.ioPick || !ns.ioDrop || ns.ioTransfer) {
        return;
    }

    const { VfsError, wrap } = ns.errors;

    function isAbort(err) {
        return Boolean(err && err.name === 'AbortError');
    }

    function isUserActive() {
        const nav = globalThis.navigator;
        return Boolean(nav && nav.userActivation && nav.userActivation.isActive);
    }

    function toBlob(value, mime) {
        if (value instanceof Blob) {
            return value;
        }
        if (typeof value === 'string') {
            return new Blob([value], { type: mime || 'text/plain' });
        }
        if (ArrayBuffer.isView(value) || Object.prototype.toString.call(value) === '[object ArrayBuffer]') {
            return new Blob([value], { type: mime || 'application/octet-stream' });
        }
        throw new VfsError('EINVAL', 'Expected Blob, string, ArrayBuffer or typed array.', { op: 'save' });
    }



    async function safeAbort(writable) {
        if (!writable || typeof writable.abort !== 'function') {
            return;
        }
        try {
            await writable.abort();
        } catch (err) {
            return;
        }
    }

    async function saveViaPicker(blob, options) {
        const pickerOpts = {};
        if (typeof options.name === 'string' && options.name !== '') {
            pickerOpts.suggestedName = options.name;
        }
        if (Array.isArray(options.types)) {
            pickerOpts.types = options.types;
        }
        let handle;
        try {
            handle = await globalThis.showSaveFilePicker(pickerOpts);
        } catch (err) {
            if (isAbort(err)) {
                return null;
            }
            throw wrap(err, { op: 'save' });
        }
        const writable = await handle.createWritable();
        try {
            await writable.write(blob);
            await writable.close();
        } catch (err) {
            await safeAbort(writable);
            throw wrap(err, { op: 'save' });
        }
        return { via: 'picker', handle, bytes: blob.size };
    }

    function saveViaDownload(blob, options) {
        const doc = globalThis.document;
        const URLRef = globalThis.URL;
        if (!doc || typeof doc.createElement !== 'function' || !URLRef || typeof URLRef.createObjectURL !== 'function') {
            throw new VfsError('EUNSUPPORTED', 'Save download fallback is not available.', { op: 'save' });
        }
        const url = URLRef.createObjectURL(blob);
        const link = doc.createElement('a');
        link.href = url;
        link.download = options.name || 'download';
        link.click();
        if (typeof URLRef.revokeObjectURL === 'function') {
            URLRef.revokeObjectURL(url);
        }
        return { via: 'download', handle: null, bytes: blob.size };
    }

    async function save(source, options = {}) {
        const isProducer = typeof source === 'function';
        const raw = isProducer ? await source() : source;
        const blob = toBlob(raw, options.mime);
        const hasPicker = typeof globalThis.showSaveFilePicker === 'function';
        const usePicker = hasPicker && (!isProducer || isUserActive());
        if (usePicker) {
            return saveViaPicker(blob, options);
        }
        return saveViaDownload(blob, options);
    }

    ns.ioTransfer = Object.freeze({ pick: ns.ioPick.pick, drop: ns.ioDrop.drop, save });
})();
;
/* === SOURCE: j0050-vfs-io.js === */
(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || typeof j0.ns !== 'function' || !j0.vfs) {
        return;
    }
    const ns = j0.ns('vfs.internal');
    if (!ns.ioSniff || !ns.ioPack || j0.vfs.io) {
        return;
    }

    const api = {
        isZip: ns.ioSniff.isZip,
        pack: ns.ioPack.pack,
        unpack: ns.ioPack.unpack
    };
    if (ns.ioTransfer) {
        api.pick = ns.ioTransfer.pick;
        api.drop = ns.ioTransfer.drop;
        api.save = ns.ioTransfer.save;
    }

    j0.vfs.io = Object.freeze(api);
})();
;
/* === SOURCE: j0005-hydrator-dom.js === */
// PATH: j0/src/0140-templates/j0005-hydrator-dom.js
(function () {
    'use strict';

    var root = typeof globalThis !== 'undefined' ? globalThis : {};
    root.j0 = root.j0 || {};
    root.j0.helpers = root.j0.helpers || {};

    var ATTR_MAP = { IMG: 'src', AUDIO: 'src', VIDEO: 'src', SOURCE: 'src', A: 'href', LINK: 'href' };

    function parseHelperArgs(str) {
        if (!str || !str.trim()) {
            return [];
        }
        var matches = str.match(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|-?\d+(?:\.\d+)?|true|false/g);
        if (!matches) {
            return [];
        }
        return matches.map(function (m) {
            if (m === 'true') { return true; }
            if (m === 'false') { return false; }
            if (!isNaN(Number(m))) { return Number(m); }
            return m.slice(1, -1).replace(/\\(["'])/g, '$1');
        });
    }

    function resolveHelper(name) {
        if (root.j0.helpers && typeof root.j0.helpers[name] === 'function') {
            return root.j0.helpers[name];
        }
        if ((name === 'L' || name === 'M' || name === 'S') && typeof root.j0[name] === 'function') {
            return root.j0[name];
        }
        if ((name === 'L' || name === 'M' || name === 'S') && typeof root[name] === 'function') {
            return root[name];
        }
        return null;
    }

    function evaluateMacros(str) {
        if (!str || str.indexOf('{') < 0) {
            return str;
        }
        return str.replace(/\{([a-zA-Z0-9_]+)\(([\s\S]*?)\)\}/g, function (match, helperName, innerArgs) {
            if (helperName !== 'L' && helperName !== 'M' && helperName !== 'S') {
                return match;
            }
            var fn = resolveHelper(helperName);
            return typeof fn === 'function' ? String(fn.apply(null, parseHelperArgs(innerArgs))) : match;
        });
    }

    function lookupValue(data, key, fallback) {
        if (data && Object.prototype.hasOwnProperty.call(data, key) && data[key] !== undefined && data[key] !== null) {
            return String(data[key]);
        }
        return fallback !== undefined ? String(fallback) : '';
    }

    function interpolateProps(str, props) {
        if (!str || str.indexOf('{{') < 0) {
            return str;
        }
        return str.replace(/\{?\{\{\s*([\w.-]+)(?:\|(.*?))?\s*\}\}\}?/g, function (_m, k, fb) {
            return lookupValue(props, k, fb);
        });
    }

    function hydrateTextNode(node, props) {
        var val = node.nodeValue || '';
        if (val.indexOf('{') < 0) {
            return;
        }
        val = evaluateMacros(val);
        if (val.indexOf('{{{') >= 0) {
            var replacedRaw = val.replace(/\{\{\{\s*([\w.-]+)(?:\|(.*?))?\s*\}\}\}/g, function (_m, k, fb) {
                return lookupValue(props, k, fb);
            });
            var temp = document.createElement('template');
            // @ai0-audit-ignore-next-line: html-in-js (core template engine triple-mustache unescaped slot)
            temp.innerHTML = replacedRaw.replace(/\{\{\s*([\w.-]+)(?:\|(.*?))?\s*\}\}/g, function (_m, k, fb) {
                var escDiv = document.createElement('div');
                escDiv.textContent = lookupValue(props, k, fb);
                // @ai0-audit-ignore-next-line: html-in-js (DOM entity escaping readback)
                return escDiv.innerHTML;
            });
            if (node.parentNode) {
                node.parentNode.replaceChild(temp.content, node);
            }
            return;
        }
        node.nodeValue = interpolateProps(val, props);
    }

    function hydrateAssetRefs(fragment, basePath) {
        fragment.querySelectorAll('[data-j0-s]').forEach(function (el) {
            var attrName = ATTR_MAP[el.tagName] || 'src';
            var ref = el.getAttribute('data-j0-s') || '';
            var sFn = resolveHelper('S');
            if (typeof sFn === 'function') {
                el.setAttribute(attrName, String(sFn(ref)));
            } else if (/^(https?:|\/|data:)/i.test(ref)) {
                el.setAttribute(attrName, ref);
            } else {
                el.setAttribute(attrName, basePath.replace(/\/+$/, '') + '/' + ref.replace(/^\/+/, ''));
            }
            el.removeAttribute('data-j0-s');
        });
    }

    function hydrateFragment(fragment, data, base) {
        var props = (data && typeof data === 'object') ? data : {};
        var basePath = typeof base === 'string' ? base : './';

        fragment.querySelectorAll('[if]').forEach(function (node) {
            var m = (node.getAttribute('if') || '').match(/\{?\{\{\s*([\w.-]+)(?:\|.*?)?\s*\}\}\}?/);
            if (m && !props[m[1]]) {
                node.remove();
            } else {
                node.removeAttribute('if');
            }
        });

        fragment.querySelectorAll('*').forEach(function (el) {
            Array.from(el.attributes).forEach(function (attr) {
                var val = attr.value;
                if (val && val.indexOf('{') >= 0) {
                    attr.value = interpolateProps(evaluateMacros(val), props);
                }
            });
        });

        var walker = document.createTreeWalker(fragment, NodeFilter.SHOW_TEXT, null, false);
        var textNodes = [];
        var curNode;
        while ((curNode = walker.nextNode())) {
            textNodes.push(curNode);
        }
        textNodes.forEach(function (node) { hydrateTextNode(node, props); });
        hydrateAssetRefs(fragment, basePath);
    }

    root.j0.hydrateFragment = hydrateFragment;
})();
;
/* === SOURCE: j0010-hydrator.js === */
// PATH: j0/src/0140-templates/j0010-hydrator.js
(function () {
    'use strict';

    var root = typeof globalThis !== 'undefined' ? globalThis : {};
    root.j0 = root.j0 || {};
    root.j0.helpers = root.j0.helpers || {};

    function deriveTemplateId(pathOrName) {
        // @j0:pure
        var file = String(pathOrName || '').split('/').pop() || '';
        var base = file.replace(/\.html$/i, '').replace(/^[a-z]?(?:\d+[a-z]?|zz\d{0,2})-/i, '');
        return base.split('--')[0].toLowerCase();
    }

    function stripServerBlocks(rawHtml) {
        // @j0:pure
        var html = String(rawHtml || '');
        html = html.replace(/<j0-ifphp>[\s\S]*?<\/j0-ifphp>/gi, '');
        html = html.replace(/<\/?j0-ifjs>/gi, '');
        html = html.replace(/\s+data-j0-meta=(['"])[\s\S]*?\1/gi, '');
        return html;
    }

    function stripComponentMeta(fragment) {
        if (!fragment || typeof fragment.querySelectorAll !== 'function') {
            return;
        }
        fragment.querySelectorAll('[data-j0-meta]').forEach(function (el) {
            el.removeAttribute('data-j0-meta');
        });
    }

    function findTemplateNode(id) {
        return document.querySelector('template[id="' + id.replace(/"/g, '') + '"]');
    }

    function collectMountProps(tplName, rootEl, extraData) {
        var data = {};
        var rawProps = rootEl.getAttribute('data-j0-props');
        if (rawProps) {
            try {
                data = JSON.parse(rawProps);
            } catch (err) {
                if (root.j0.logger && typeof root.j0.logger.error === 'function') {
                    root.j0.logger.error('[j0:templates] Invalid JSON in data-j0-props for ' + tplName);
                }
            }
        }
        if (extraData && typeof extraData === 'object') {
            Object.assign(data, extraData);
        }
        // @ai0-audit-ignore-next-line: html-in-js (core template slot capture)
        var rawSlot = rootEl.innerHTML;
        if (!Object.prototype.hasOwnProperty.call(data, 'slot') && rawSlot && rawSlot.trim() !== '') {
            data.slot = rawSlot;
        }
        return data;
    }

    function mountTemplate(tplName, rootEl, extraData) {
        if (!rootEl || typeof document === 'undefined') {
            return false;
        }
        var cleanName = deriveTemplateId(tplName);
        var tpl = findTemplateNode('j0-tpl--' + tplName) || findTemplateNode('j0-tpl--' + cleanName);
        if (!tpl) {
            if (root.j0.logger && typeof root.j0.logger.error === 'function') {
                root.j0.logger.error('[j0:templates] Template not found: j0-tpl--' + tplName);
            }
            return false;
        }

        var fragment = tpl.content.cloneNode(true);
        stripComponentMeta(fragment);
        var tplBases = (root.j0.manifest && root.j0.manifest.tpl_bases) || {};
        var data = collectMountProps(tplName, rootEl, extraData);
        if (typeof root.j0.hydrateFragment === 'function') {
            root.j0.hydrateFragment(fragment, data, tplBases[tplName] || tplBases[cleanName] || './');
        }
        var nested = Array.from(fragment.querySelectorAll('[data-h]'));
        rootEl.replaceWith(fragment);
        nested.forEach(function (nestedEl) {
            if (nestedEl.isConnected) {
                mountTemplate(nestedEl.getAttribute('data-h') || '', nestedEl);
            }
        });
        return true;
    }

    function registerTemplate(id, rawHtml) {
        if (typeof document === 'undefined' || !document.head) {
            return null;
        }
        var tplId = 'j0-tpl--' + deriveTemplateId(id);
        var cleaned = stripServerBlocks(rawHtml);
        var existing = findTemplateNode(tplId);
        if (existing) {
            // @ai0-audit-ignore-next-line: html-in-js (Union Mount higher-layer override into <template>)
            existing.innerHTML = cleaned;
            return existing;
        }
        var tpl = document.createElement('template');
        tpl.setAttribute('id', tplId);
        // @ai0-audit-ignore-next-line: html-in-js (core template registration into <template>)
        tpl.innerHTML = cleaned;
        document.head.appendChild(tpl);
        return tpl;
    }

    function loadTemplates(urls) {
        var list = Array.isArray(urls) ? urls : [];
        return Promise.all(list.map(function (url) {
            return fetch(url)
                .then(function (r) { return r.ok ? r.text() : ''; })
                .then(function (html) {
                    if (!html) {
                        return;
                    }
                    var override = html.match(/data-j0-templateid=["']([^"']+)["']/i);
                    var id = override ? override[1] : deriveTemplateId(url);
                    registerTemplate(id, html);
                })
                .catch(function (err) {
                    if (root.j0.logger && typeof root.j0.logger.warn === 'function') {
                        root.j0.logger.warn('[j0:templates] Failed to load template: ' + url, err);
                    }
                });
        }));
    }

    root.j0.stripComponentMeta = stripComponentMeta;
    root.j0.mountTemplate = mountTemplate;
    root.j0.templates = {
        deriveId: deriveTemplateId,
        stripServerBlocks: stripServerBlocks,
        register: registerTemplate,
        load: loadTemplates,
        mount: mountTemplate,
        hydrate: root.j0.hydrateFragment
    };
})();
;
/* === SOURCE: j0020-observer.js === */
// PATH: j0/src/0140-templates/j0020-observer.js
(function () {
    'use strict';

    var root = typeof globalThis !== 'undefined' ? globalThis : {};
    if (typeof document === 'undefined' || !root.j0 || typeof root.j0.mountTemplate !== 'function') {
        return;
    }

    function mountSubtree(container) {
        if (!container) {
            return;
        }
        if (container.nodeType === 1 && container.hasAttribute('data-h') && container.isConnected) {
            root.j0.mountTemplate(container.getAttribute('data-h') || '', container);
            return;
        }
        if (typeof container.querySelectorAll === 'function') {
            container.querySelectorAll('[data-h]').forEach(function (el) {
                if (el.isConnected) {
                    root.j0.mountTemplate(el.getAttribute('data-h') || '', el);
                }
            });
        }
    }

    function initHydration() {
        // @j0:flow
        mountSubtree(document.body);
        if (root.j0.bus && typeof root.j0.bus.on === 'function') {
            root.j0.bus.on('dom:updated', function (payload) {
                mountSubtree((payload && payload.container) ? payload.container : document.body);
            });
        }
    }

    if (root.j0.templates && typeof root.j0.templates === 'object') {
        root.j0.templates.mountSubtree = mountSubtree;
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initHydration);
    } else {
        initHydration();
    }
})();
;
/* === SOURCE: j0501-emitter.js === */
/* PATH: j0/src/0500-ui-patterns/j0010-emitter.js */
(function () {
    'use strict';

    function _parseActionPayload(trigger, action, e) {
        const payload = { trigger, originalEvent: e };
        const raw = trigger.getAttribute('data-j0-payload');
        if (!raw) {
            return payload;
        }
        try {
            Object.assign(payload, JSON.parse(raw));
        } catch (err) {
            globalThis.j0?.logger?.warn(`[j0ui:Emitter] Invalid JSON payload in "${action}":`, raw);
        }
        return payload;
    }

    function _emit(trigger, e) {
        if (e.type === 'touchend' && e.cancelable) {
            e.preventDefault();
        }
        const now = Date.now();
        if (now - parseInt(trigger.getAttribute('data-j0-last-emit') || '0', 10) < 50) {
            return;
        }
        trigger.setAttribute('data-j0-last-emit', now.toString());

        if (trigger.classList.contains('is-disabled') || trigger.hasAttribute('disabled')) {
            globalThis.j0?.logger?.warn(`[j0ui:Emitter] Ignored by is-disabled: "${trigger.getAttribute('data-j0-action')}"`);
            return;
        }
        const action = trigger.getAttribute('data-j0-action');
        if (!action) {
            return;
        }
        const payload = _parseActionPayload(trigger, action, e);
        // @ai0-audit-ignore-next-line: dynamic-bus-event (declarative data-j0-action dispatcher)
        globalThis.j0.bus.emit(action, payload);
        globalThis.j0?.logger?.log(`[j0ui:Emitter] → "${action}"`, payload);
    }

    document.addEventListener('touchend', (e) => {
        const trigger = e.target.closest('[data-j0-action]');
        if (trigger) _emit(trigger, e);
    });

    document.addEventListener('click', (e) => {
        const trigger = e.target.closest('[data-j0-action]');
        if (trigger) _emit(trigger, e);
    });
})();
;
/* === SOURCE: j0502-switcher.js === */
/* PATH: j0/src/0500-ui-patterns/j0020-switcher.js */
(function () {
    'use strict';

    globalThis.j0.ui = globalThis.j0.ui || {};

    globalThis.j0.ui.switchPane = function (scope, key) {
        const container = (typeof scope === 'string')
            ? document.querySelector(`[data-j0-pane-group="${scope}"]`)
            : scope;

        if (!container) {
            if (globalThis.j0?.logger) globalThis.j0.logger.warn(`[j0ui:Switcher] Scope not found:`, scope);
            return;
        }

        container.querySelectorAll('[data-j0-panel]').forEach(panel => {
            const parentGroup = panel.closest('[data-j0-pane-group]');
            if (parentGroup === container) {
                const isTarget = panel.getAttribute('data-j0-panel') === key;
                panel.classList.toggle('j0ui-active', isTarget);
            }
        });
    };

    globalThis.j0.ui.activateItem = function (group, item) {
        if (!group || !item) return;
        group.querySelectorAll('[data-j0-target]').forEach(t => t.classList.remove('j0ui-active'));
        item.classList.add('j0ui-active');
    };

    document.addEventListener('click', (e) => {
        const trigger = e.target.closest('[data-j0-target]');
        if (!trigger) return;
        
        const tabGroup = trigger.closest('[data-j0-tab-group]');
        if (!tabGroup) return;

        const key = trigger.getAttribute('data-j0-target');
        globalThis.j0.ui.activateItem(tabGroup, trigger);

        const groupRef = tabGroup.getAttribute('data-j0-tab-group');
        const scopeEl = tabGroup.closest('j0-window, j0-mount, body');
        
        const paneGroup = groupRef
            ? scopeEl.querySelector(`[data-j0-pane-group="${groupRef}"]`)
            : tabGroup.closest('[data-j0-pane-group]') || tabGroup.parentElement;

        globalThis.j0.ui.switchPane(paneGroup, key);
    });

    if (globalThis.j0?.logger) globalThis.j0.logger.log('[j0ui:Switcher] initialized.');
})();
;
/* === SOURCE: j0503-binder.js === */
// PATH: j0/src/0500-ui-patterns/j0503-binder.js
(function () {
    'use strict';

    if (!globalThis.j0?.bus) {
        console.error('[j0ui:Binder] requires globalThis.j0.bus. Check load order.');
        return;
    }

    globalThis.j0.ui = globalThis.j0.ui || {};

    globalThis.j0.ui.bindTransforms = {
        length:   val => (val ?? '').length,
        percent:  val => Math.round(val * 100) + '%',
        round:    val => Math.round(val),
        abs:      val => Math.abs(val),
        invert:   val => 1 - val,
        bool:     val => val ? 'Enabled' : 'Disabled',
    };



    function _scale(el) {
        const s = parseFloat(el.getAttribute('data-j0-bind-scale'));
        return (isNaN(s) || s === 0) ? 1 : s;
    }

    function _precision(el) {
        const step = el.getAttribute('step');
        if (!step || step === 'any') return 6;
        const parts = step.split('.');
        return parts.length > 1 ? parts[1].length : 0;
    }

    function _getScope(el) {
        const attr = el.getAttribute('data-j0-bind-scope');
        if (attr === '' || attr === null) {
            return el.closest('[data-j0-bind-scope]') || document;
        }
        return { named: attr };
    }

    function _getSiblings(key, scope) {
        if (scope?.named) {
            const containers = document.querySelectorAll(`[data-j0-bind-scope="${scope.named}"]`);
            const result = [];
            containers.forEach(c => c.querySelectorAll(`[data-j0-bind="${key}"]`).forEach(el => result.push(el)));
            return result;
        }
        return Array.from(scope.querySelectorAll(`[data-j0-bind="${key}"]`));
    }

    function _read(el) {
        const scale = _scale(el);
        if (el.type === 'checkbox') return el.checked;
        if (el.type === 'radio') return el.checked ? el.value : null;
        if (el.matches('textarea, select')) return el.value;
        if (el.matches('input')) {
            const n = parseFloat(el.value);
            if (isNaN(n)) return null;
            return parseFloat((n / scale).toFixed(_precision(el)));
        }
        return null;
    }

    function _formatReadOnly(el, canonical, scale, transformKey) {
        if (transformKey) {
            const fn = globalThis.j0.ui.bindTransforms[transformKey];
            if (!fn) {
                globalThis.j0.logger?.warn(`[j0ui:Binder] unknown transform: "${transformKey}"`);
                return canonical;
            }
            return fn(canonical);
        }
        const decimals = parseInt(el.getAttribute('data-j0-bind-format') ?? '-1', 10);
        const scaled = (typeof canonical === 'number') ? canonical * scale : canonical;
        return (decimals >= 0 && typeof scaled === 'number') ? scaled.toFixed(decimals) : scaled;
    }

    function _writeControl(el, canonical, scale) {
        if (el.type === 'checkbox') {
            el.checked = !!canonical;
            return true;
        }
        if (el.type === 'radio') {
            el.checked = (el.value === String(canonical));
            return true;
        }
        if (el.matches('input, select, textarea')) {
            const native = (typeof canonical === 'string') ? canonical : canonical * scale;
            const formatted = (typeof native === 'number') ? parseFloat(native.toFixed(_precision(el))) : native;
            if (String(el.value) !== String(formatted)) {
                el.value = formatted;
            }
            return true;
        }
        return false;
    }

    function _write(el, canonical) {
        if (el === document.activeElement) {
            return;
        }
        const scale = _scale(el);
        if (_writeControl(el, canonical, scale)) {
            return;
        }
        const transformKey = el.getAttribute('data-j0-bind-transform');
        if (!transformKey && el.getAttribute('data-j0-bind-format') === null) {
            return;
        }
        const display = String(_formatReadOnly(el, canonical, scale, transformKey));
        if (el.tagName === 'OUTPUT') {
            el.value = display;
        } else {
            el.textContent = display;
        }
    }

    globalThis.j0.ui._binderIo = {
        scale: _scale,
        precision: _precision,
        getScope: _getScope,
        getSiblings: _getSiblings,
        read: _read,
        write: _write
    };
})();
;
/* === SOURCE: j0503b-binder-runtime.js === */
// PATH: j0/src/0500-ui-patterns/j0503b-binder-runtime.js
(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || !j0.bus || !j0.ui || !j0.ui._binderIo) {
        return;
    }

    const io = j0.ui._binderIo;
    const debounceMap = new Map();
    const lastVal = new Map();

    function propagate(source) {
        const canonical = io.read(source);
        if (canonical === null || lastVal.get(source) === canonical) {
            return;
        }
        lastVal.set(source, canonical);

        const key = source.getAttribute('data-j0-bind');
        const scope = io.getScope(source);
        io.getSiblings(key, scope).forEach((el) => {
            if (el !== source) {
                io.write(el, canonical);
            }
        });
        j0.bus.emit('bind:change', { key, val: canonical, source });
    }

    function propagateDebounced(source) {
        const ms = parseInt(source.getAttribute('data-j0-bind-debounce') ?? '0', 10);
        if (ms <= 0) {
            propagate(source);
            return;
        }
        clearTimeout(debounceMap.get(source));
        debounceMap.set(source, setTimeout(() => {
            debounceMap.delete(source);
            propagate(source);
        }, ms));
    }

    j0.ui.initBindings = function (container) {
        const root = container || document;
        const seen = new Set();

        root.querySelectorAll('[data-j0-bind]').forEach((el) => {
            const key = el.getAttribute('data-j0-bind');
            const scope = io.getScope(el);
            const scopeKey = scope && scope.named ? ('named:' + scope.named) : (scope === document ? 'doc' : scope);
            const groupKey = scopeKey + '::' + key;
            if (seen.has(groupKey)) {
                return;
            }
            seen.add(groupKey);

            const siblings = io.getSiblings(key, scope);
            const source = siblings.find((s) => {
                if (!s.matches('input, select, textarea')) {
                    return false;
                }
                const rect = s.getBoundingClientRect();
                return rect.width > 0 || rect.height > 0 || getComputedStyle(s).display !== 'none';
            }) || siblings.find((s) => s.matches('input, select, textarea'));

            if (!source) {
                return;
            }
            const canonical = io.read(source);
            if (canonical === null) {
                return;
            }
            siblings.forEach((sib) => {
                if (sib !== source) {
                    io.write(sib, canonical);
                }
            });
        });
    };

    j0.ui.bind = function (key, val, scopeRef) {
        let scope = document;
        if (typeof scopeRef === 'string') {
            scope = document.querySelector('[data-j0-bind-scope="' + scopeRef + '"]')
                || document.querySelector(scopeRef)
                || document;
        } else if (scopeRef) {
            scope = scopeRef;
        }

        const siblings = scope._named
            ? io.getSiblings(key, { named: scope._named })
            : Array.from(scope.querySelectorAll ? scope.querySelectorAll('[data-j0-bind="' + key + '"]') : []);

        siblings.forEach((el) => {
            if (el !== document.activeElement) {
                io.write(el, val);
            }
        });
        j0.bus.emit('bind:change', { key, val, source: null });
    };

    function onDomInput(e) {
        const el = e.target.closest('[data-j0-bind]');
        if (el && el.matches('input, select, textarea')) {
            propagateDebounced(el);
        }
    }

    document.addEventListener('input', onDomInput);
    document.addEventListener('change', onDomInput);

    j0.bus.on('window:close', ({ trigger }) => {
        const win = trigger && trigger.closest ? trigger.closest('j0-window') : null;
        if (!win) {
            return;
        }
        win.querySelectorAll('[data-j0-bind]').forEach((el) => {
            clearTimeout(debounceMap.get(el));
            debounceMap.delete(el);
            lastVal.delete(el);
        });
    });

    j0.bus.on('system:ready', () => {
        j0.ui.initBindings(document);
    });
})();
;
/* === SOURCE: j0504-conditioner.js === */
/* PATH: j0/src/0500-ui-patterns/j0040-conditioner.js */
(function () {
    'use strict';

    if (!globalThis.j0?.bus) {
        console.error('[j0ui:Conditioner] requires globalThis.j0.bus.');
        return;
    }

    globalThis.j0.ui = globalThis.j0.ui || {};

    const _state = new Map();

    function _eval(condStr) {
        if (!condStr) return false;
        return condStr.trim().split(/\s+/).some(cond => {
            const sep = cond.indexOf(':');
            if (sep === -1) return false;
            const canal = cond.slice(0, sep);
            const valor = cond.slice(sep + 1);
            return _state.get(canal) === valor;
        });
    }

    function _apply(el) {
        const showWhen   = el.getAttribute('data-j0-show-when');
        const hideWhen   = el.getAttribute('data-j0-hide-when');
        const enableWhen = el.getAttribute('data-j0-enable-when');

        if (showWhen !== null) {
            const visible = _eval(showWhen);
            el.style.display = visible ? '' : 'none';
            el.setAttribute('aria-hidden', visible ? 'false' : 'true');
        }

        if (hideWhen !== null) {
            const hide = _eval(hideWhen);
            el.style.display = hide ? 'none' : '';
            el.setAttribute('aria-hidden', hide ? 'true' : 'false');
        }

        if (enableWhen !== null) {
            const enabled = _eval(enableWhen);
            el.toggleAttribute('disabled', !enabled);
            el.style.pointerEvents = enabled ? '' : 'none';
            el.style.opacity = enabled ? '' : '0.4';
        }
    }

    function _updateAll(scope) {
        const root = scope || document;
        root.querySelectorAll('[data-j0-show-when],[data-j0-hide-when],[data-j0-enable-when]')
            .forEach(_apply);
    }

    globalThis.j0.ui.setState = function (canal, valor) {
        _state.set(canal, valor);
        globalThis.j0.bus.emit('state:set', { canal, valor });
        // @ai0-audit-ignore-next-line: dynamic-bus-event (conditioner state channel broadcast)
        globalThis.j0.bus.emit(`state:${canal}`, { valor });
        _updateAll();
        globalThis.j0.logger?.log(`[j0ui:Conditioner] ${canal} → ${valor}`);
    };

    globalThis.j0.ui.getState = function (canal) {
        return _state.get(canal);
    };

    globalThis.j0.bus.on('state:set', ({ canal, valor }) => {
        if (_state.get(canal) === valor) return; 
        _state.set(canal, valor);
        _updateAll();
    });

    globalThis.j0.bus.on('system:ready', () => {
        _updateAll();
    });

    globalThis.j0.logger?.log('[j0ui:Conditioner] initialized.');
})();
;
/* === SOURCE: j0505-dragger.js === */
// PATH: j0/src/0500-ui-patterns/j0505-dragger.js
(function () {
    'use strict';

    if (!globalThis.j0?.bus) {
        console.error('[j0ui:Dragger] requires globalThis.j0.bus. Check load order.');
        return;
    }

    globalThis.j0.ui = globalThis.j0.ui || {};

    globalThis.j0.ui.dragBounds = {
        rect(el) {
            return {
                get() {
                    const r = el.getBoundingClientRect();
                    return { minX: r.left, maxX: r.right, minY: r.top, maxY: r.bottom };
                },
                contains(x, y) {
                    const b = this.get();
                    return x >= b.minX && x <= b.maxX && y >= b.minY && y <= b.maxY;
                },
                clamp(x, y) {
                    const b = this.get();
                    return {
                        x: Math.max(b.minX, Math.min(b.maxX, x)),
                        y: Math.max(b.minY, Math.min(b.maxY, y)),
                    };
                },
            };
        },
        circle(el) {
            return {
                get() {
                    const r  = el.getBoundingClientRect();
                    const cx = r.left + r.width  / 2;
                    const cy = r.top  + r.height / 2;
                    const radius = Math.min(r.width, r.height) / 2;
                    return { cx, cy, radius };
                },
                contains(x, y) {
                    const { cx, cy, radius } = this.get();
                    return Math.hypot(x - cx, y - cy) <= radius;
                },
                clamp(x, y) {
                    const { cx, cy, radius } = this.get();
                    const dist = Math.hypot(x - cx, y - cy);
                    if (dist <= radius) return { x, y };
                    const angle = Math.atan2(y - cy, x - cx);
                    return { x: cx + radius * Math.cos(angle), y: cy + radius * Math.sin(angle) };
                },
            };
        },
        viewport() {
            return {
                get() {
                    return { minX: 0, maxX: window.innerWidth, minY: 0, maxY: window.innerHeight };
                },
                contains(x, y) {
                    const b = this.get();
                    return x >= b.minX && x <= b.maxX && y >= b.minY && y <= b.maxY;
                },
                clamp(x, y) {
                    const b = this.get();
                    return {
                        x: Math.max(b.minX, Math.min(b.maxX, x)),
                        y: Math.max(b.minY, Math.min(b.maxY, y))
                    };
                }
            };
        }
    };

    globalThis.j0.ui.dragTransform = {
        cartesian: () => (pct) => ({ x: pct.x, y: pct.y }),
        axisX:     () => (pct) => pct.x,
        axisY:     () => (pct) => pct.y,
        polar:     () => (pct) => {
            const x = pct.x * 2 - 1;
            const y = pct.y * 2 - 1;
            return {
                angle:  Math.atan2(y, x),
                radius: Math.min(1, Math.hypot(x, y)),
            };
        },
    };

})();
;
/* === SOURCE: j0505b-drag-dom.js === */
// PATH: j0/src/0500-ui-patterns/j0505b-drag-dom.js
(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || !j0.ui || !j0.ui.dragBounds) {
        return;
    }

    function cssScale(el) {
        const r = el.getBoundingClientRect();
        return {
            x: el.offsetWidth ? r.width / el.offsetWidth : 1,
            y: el.offsetHeight ? r.height / el.offsetHeight : 1
        };
    }

    function snapValue(val, snap) {
        if (!snap || snap === 0) {
            return val;
        }
        if (Array.isArray(snap)) {
            return snap.reduce((prev, cur) => (Math.abs(cur - val) < Math.abs(prev - val) ? cur : prev));
        }
        return Math.round(val / snap) * snap;
    }

    function setCursor(cursor) {
        document.documentElement.style.setProperty('cursor', cursor, 'important');
        document.documentElement.style.setProperty('user-select', cursor ? 'none' : '', 'important');
    }

    function clearCursor() {
        document.documentElement.style.removeProperty('cursor');
        document.documentElement.style.removeProperty('user-select');
    }

    function createGhost(el) {
        const rect = el.getBoundingClientRect();
        const ghost = el.cloneNode(true);
        Object.assign(ghost.style, {
            position: 'fixed',
            left: rect.left + 'px',
            top: rect.top + 'px',
            width: rect.width + 'px',
            height: rect.height + 'px',
            opacity: '0.5',
            pointerEvents: 'none',
            zIndex: '99999',
            boxSizing: 'border-box'
        });
        document.body.appendChild(ghost);
        el.style.opacity = '0.3';
        return ghost;
    }

    function removeGhost(ghost, el) {
        if (ghost) {
            ghost.remove();
        }
        if (el) {
            el.style.opacity = '';
        }
    }

    function findScrollContainer(el) {
        let p = el.parentElement;
        while (p && p !== document.body) {
            const st = getComputedStyle(p);
            if (/auto|scroll/.test(st.overflow + st.overflowX + st.overflowY)) {
                return p;
            }
            p = p.parentElement;
        }
        return null;
    }

    function autoScroll(container, clientX, clientY) {
        if (!container) {
            return;
        }
        const rect = container.getBoundingClientRect();
        const style = getComputedStyle(container);
        if (/auto|scroll/.test(style.overflowX || style.overflow)) {
            if (clientX < rect.left + 40) {
                container.scrollLeft -= 10;
            }
            if (clientX > rect.right - 40) {
                container.scrollLeft += 10;
            }
        }
        if (/auto|scroll/.test(style.overflowY || style.overflow)) {
            if (clientY < rect.top + 40) {
                container.scrollTop -= 10;
            }
            if (clientY > rect.bottom - 40) {
                container.scrollTop += 10;
            }
        }
    }

    function resolveBounds(bounds, el) {
        if (!bounds || bounds === 'parent') {
            return j0.ui.dragBounds.rect(el.parentElement);
        }
        if (bounds === 'viewport') {
            return j0.ui.dragBounds.viewport();
        }
        if (bounds instanceof Element) {
            return j0.ui.dragBounds.rect(bounds);
        }
        return bounds;
    }

    j0.ui._dragDom = {
        cssScale,
        snapValue,
        setCursor,
        clearCursor,
        createGhost,
        removeGhost,
        findScrollContainer,
        autoScroll,
        resolveBounds
    };
})();
;
/* === SOURCE: j0505c-drag-motion.js === */
// PATH: j0/src/0500-ui-patterns/j0505c-drag-motion.js
(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || !j0.ui) {
        return;
    }

    const MOMENTUM_WINDOW_MS = 80;
    const MOMENTUM_DECAY = 0.92;
    const NAV_KEYS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'];

    function velocityTracker() {
        const samples = [];
        return {
            track(x, y, t) {
                samples.push({ x, y, t });
                const cutoff = t - MOMENTUM_WINDOW_MS;
                while (samples.length > 1 && samples[0].t < cutoff) {
                    samples.shift();
                }
            },
            velocity() {
                if (samples.length < 2) {
                    return { vx: 0, vy: 0 };
                }
                const a = samples[0];
                const b = samples[samples.length - 1];
                const dt = b.t - a.t;
                return dt > 0 ? { vx: (b.x - a.x) / dt, vy: (b.y - a.y) / dt } : { vx: 0, vy: 0 };
            }
        };
    }

    function runMomentum(velTracker, startPct, boundsObj, buildCtx, onMomentum, origEvent) {
        const vel = velTracker.velocity();
        let vx = vel.vx;
        let vy = vel.vy;
        let px = startPct.x;
        let py = startPct.y;

        function decay() {
            if (Math.abs(vx) < 0.0001 && Math.abs(vy) < 0.0001) {
                return;
            }
            px = Math.max(0, Math.min(1, px + vx));
            py = Math.max(0, Math.min(1, py + vy));
            vx *= MOMENTUM_DECAY;
            vy *= MOMENTUM_DECAY;
            const b = boundsObj.get();
            const mc = buildCtx(b.minX + px * (b.maxX - b.minX), b.minY + py * (b.maxY - b.minY), origEvent);
            onMomentum(mc);
            requestAnimationFrame(decay);
        }

        requestAnimationFrame(decay);
    }

    function stepFromKey(e, pctX, pctY) {
        if (!NAV_KEYS.includes(e.key)) {
            return null;
        }
        const step = e.shiftKey ? 0.1 : 0.01;
        let nx = pctX;
        let ny = pctY;
        if (e.key === 'ArrowLeft') { nx = Math.max(0, nx - step); }
        if (e.key === 'ArrowRight') { nx = Math.min(1, nx + step); }
        if (e.key === 'ArrowUp') { ny = Math.max(0, ny - step); }
        if (e.key === 'ArrowDown') { ny = Math.min(1, ny + step); }
        if (e.key === 'Home') { nx = 0; }
        if (e.key === 'End') { nx = 1; }
        if (e.key === 'PageUp') { ny = Math.max(0, ny - 0.1); }
        if (e.key === 'PageDown') { ny = Math.min(1, ny + 0.1); }
        return { nx, ny };
    }

    function buildCtx(el, boundsObj, options, startClientX, startClientY, startValue, cancelFn, clientX, clientY, event) {
        const dom = j0.ui._dragDom;
        const scale = dom.cssScale(el.parentElement || el);
        const x = options.axis === 'y' ? (startClientX / scale.x) : (clientX / scale.x);
        const y = options.axis === 'x' ? (startClientY / scale.y) : (clientY / scale.y);
        const clamped = (options.clamp || ((cx, cy) => boundsObj.clamp(cx, cy)))(x, y);
        const b = boundsObj.get();
        const pct = {
            x: dom.snapValue(Math.max(0, Math.min(1, (clamped.x - b.minX) / ((b.maxX - b.minX) || 1))), options.snap),
            y: dom.snapValue(Math.max(0, Math.min(1, (clamped.y - b.minY) / ((b.maxY - b.minY) || 1))), options.snap)
        };
        return {
            el,
            x: clamped.x,
            y: clamped.y,
            dx: clamped.x - startClientX / scale.x,
            dy: clamped.y - startClientY / scale.y,
            pct,
            value: options.transform(pct, { el, event }),
            startValue,
            originalEvent: event,
            cancel: cancelFn
        };
    }

    function applyKeyStep(e, el, boundsObj, options, currentCtx, startValue, makeCtx) {
        const pctX = currentCtx ? currentCtx.pct.x : 0;
        const pctY = currentCtx ? currentCtx.pct.y : 0;
        const next = stepFromKey(e, pctX, pctY);
        if (!next) {
            return null;
        }
        e.preventDefault();
        const b = boundsObj.get();
        const resolvedStart = startValue || options.transform({ x: pctX, y: pctY }, { el, event: e });
        const ctx = makeCtx(
            b.minX + next.nx * ((b.maxX - b.minX) || 1),
            b.minY + next.ny * ((b.maxY - b.minY) || 1),
            e,
            resolvedStart
        );
        if (options.onMove) {
            options.onMove(ctx);
        }
        const val = typeof ctx.value === 'number' ? ctx.value : ctx.pct.x;
        el.setAttribute('aria-valuenow', String(parseFloat(val.toFixed(4))));
        return { ctx, startValue: resolvedStart };
    }

    j0.ui._dragMotion = {
        velocityTracker,
        runMomentum,
        stepFromKey,
        buildCtx,
        applyKeyStep
    };
})();
;
/* === SOURCE: j0505d-draggable.js === */
// PATH: j0/src/0500-ui-patterns/j0505d-draggable.js
(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || !j0.ui || !j0.ui._dragDom || !j0.ui._dragMotion) {
        return;
    }

    const dom = j0.ui._dragDom;
    const motion = j0.ui._dragMotion;

    j0.ui.draggable = function (el, opts = {}) {
        const options = Object.assign({
            axis: 'xy', bounds: 'parent', contains: null, clamp: null,
            transform: j0.ui.dragTransform.cartesian(), threshold: 4, snap: 0,
            ghost: false, momentum: false, enabled: () => true, cursor: null,
            onStart: null, onMove: null, onEnd: null, onCancel: null, onMomentum: null
        }, opts);

        let active = false;
        let cancelled = false;
        let startClientX = 0;
        let startClientY = 0;
        let ghostEl = null;
        let scrollCont = null;
        let velTracker = null;
        let startValue = null;
        let currentCtx = null;
        let rafScroll = null;
        const boundsObj = dom.resolveBounds(options.bounds, el);

        function cancelDrag() {
            cancelled = true;
        }

        function buildCtx(clientX, clientY, event, startOverride) {
            const sv = startOverride !== undefined ? startOverride : startValue;
            return motion.buildCtx(el, boundsObj, options, startClientX, startClientY, sv, cancelDrag, clientX, clientY, event);
        }

        function endDrag(e, isCancel) {
            if (!active) {
                return;
            }
            active = false;
            el.removeEventListener('pointermove', onPointerMove);
            el.removeEventListener('pointerup', onPointerUp);
            cancelAnimationFrame(rafScroll);
            dom.clearCursor();
            dom.removeGhost(ghostEl, el);
            ghostEl = null;
            if (isCancel && currentCtx) {
                if (options.onCancel) {
                    options.onCancel(currentCtx);
                }
            } else if (currentCtx) {
                if (options.onEnd) {
                    options.onEnd(currentCtx);
                }
                if (options.momentum && velTracker && options.onMomentum) {
                    motion.runMomentum(velTracker, currentCtx.pct, boundsObj, buildCtx, options.onMomentum, e);
                }
            }
            currentCtx = null;
            cancelled = false;
            startValue = null;
        }

        function onPointerMove(e) {
            if (!active) {
                return;
            }
            if (!currentCtx) {
                if (Math.hypot(e.clientX - startClientX, e.clientY - startClientY) < options.threshold) {
                    return;
                }
                currentCtx = buildCtx(startClientX, startClientY, e);
                startValue = currentCtx.value;
                currentCtx.startValue = startValue;
                if (!ghostEl && options.ghost) {
                    ghostEl = dom.createGhost(el);
                }
                dom.setCursor(options.cursor || (options.axis === 'x' ? 'ew-resize' : options.axis === 'y' ? 'ns-resize' : 'grabbing'));
                if (options.onStart) {
                    options.onStart(currentCtx);
                }
                if (cancelled) {
                    endDrag(e, true);
                    return;
                }
            }
            currentCtx = buildCtx(e.clientX, e.clientY, e);
            if (velTracker) {
                velTracker.track(e.clientX, e.clientY, e.timeStamp);
            }
            if (ghostEl) {
                ghostEl.style.left = currentCtx.x + 'px';
                ghostEl.style.top = currentCtx.y + 'px';
            }
            if (options.onMove) {
                options.onMove(currentCtx);
            }
            if (cancelled) {
                endDrag(e, true);
                return;
            }
            if (scrollCont) {
                cancelAnimationFrame(rafScroll);
                rafScroll = requestAnimationFrame(() => dom.autoScroll(scrollCont, e.clientX, e.clientY));
            }
        }

        function onPointerUp(e) {
            endDrag(e, false);
        }

        function onKeyDown(e) {
            if (e.key === 'Escape' && active) {
                endDrag(e, true);
                return;
            }
            const res = motion.applyKeyStep(e, el, boundsObj, options, currentCtx, startValue, buildCtx);
            if (res) {
                startValue = res.startValue;
                currentCtx = res.ctx;
            }
        }

        function onPointerDown(e) {
            if ((e.button !== 0 && e.pointerType === 'mouse') || !options.enabled()) {
                return;
            }
            e.preventDefault();
            active = true;
            cancelled = false;
            currentCtx = null;
            startClientX = e.clientX;
            startClientY = e.clientY;
            velTracker = options.momentum ? motion.velocityTracker() : null;
            scrollCont = dom.findScrollContainer(el);
            el.setPointerCapture(e.pointerId);
            el.addEventListener('pointermove', onPointerMove);
            el.addEventListener('pointerup', onPointerUp);
            el.addEventListener('pointercancel', (ev) => endDrag(ev, true), { once: true });
        }

        if (!el.hasAttribute('role')) { el.setAttribute('role', 'slider'); }
        if (!el.hasAttribute('tabindex')) { el.setAttribute('tabindex', '0'); }
        el.addEventListener('pointerdown', onPointerDown);
        el.addEventListener('keydown', onKeyDown);

        return {
            destroy() {
                el.removeEventListener('pointerdown', onPointerDown);
                el.removeEventListener('keydown', onKeyDown);
                if (active) {
                    endDrag(null, true);
                }
            }
        };
    };
})();
;
/* === SOURCE: j0505e-draggable-group.js === */
// PATH: j0/src/0500-ui-patterns/j0505e-draggable-group.js
(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || !j0.ui || !j0.ui.draggable) {
        return;
    }

    j0.ui.draggableGroup = function (elements, opts = {}) {
        const options = Object.assign({
            axis: 'x',
            bounds: 'parent',
            collide: 'push',
            snap: 0,
            onMove: null,
            onEnd: null
        }, opts);

        const prop = options.axis === 'x' ? 'left' : 'top';
        const positions = new Map();
        elements.forEach((el, i) => {
            const pct = parseFloat(el.style[prop]);
            positions.set(el, isNaN(pct) ? i / Math.max(1, elements.length - 1) : pct / 100);
        });

        const snapped = new Map();

        function moveNeighbor(neighbor, pct) {
            positions.set(neighbor, pct);
            neighbor.style[prop] = (pct * 100) + '%';
            if (options.onMove) {
                options.onMove({ el: neighbor, pct: { x: pct, y: 0 }, value: pct });
            }
        }

        function handlePush(newPct, prev, next, prevPct, nextPct) {
            if (newPct > nextPct && next) {
                moveNeighbor(next, newPct);
            }
            if (newPct < prevPct && prev) {
                moveNeighbor(prev, newPct);
            }
        }

        function handleSnap(el, idx, newPct, next, nextPct, origEvent) {
            const partner = snapped.get(el);
            if (partner) {
                const pIdx = elements.indexOf(partner);
                const clamped = pIdx < idx
                    ? Math.max(positions.get(elements[pIdx - 1] ?? null) ?? 0, newPct)
                    : Math.min(positions.get(elements[pIdx + 1] ?? null) ?? 1, newPct);
                moveNeighbor(partner, clamped);
            }
            if (Math.abs(newPct - nextPct) < 0.01 && next && !snapped.has(el)) {
                snapped.set(el, next);
                snapped.set(next, el);
                el.setAttribute('data-j0-drag-snapped', 'true');
                next.setAttribute('data-j0-drag-snapped', 'true');
            }
            if (origEvent && origEvent.altKey && snapped.has(el)) {
                const p = snapped.get(el);
                snapped.delete(el);
                snapped.delete(p);
                el.removeAttribute('data-j0-drag-snapped');
                if (p) { p.removeAttribute('data-j0-drag-snapped'); }
            }
        }

        const handles = elements.map((el, idx) => j0.ui.draggable(el, {
            axis: options.axis,
            bounds: options.bounds,
            snap: options.snap,
            transform: j0.ui.dragTransform.axisX(),
            enabled: () => true,

            onMove(ctx) {
                let newPct = ctx.pct.x;
                const prev = elements[idx - 1];
                const next = elements[idx + 1];
                const prevPct = prev ? positions.get(prev) : -Infinity;
                const nextPct = next ? positions.get(next) : Infinity;

                if (options.collide === 'stop') {
                    newPct = Math.max(prevPct, Math.min(nextPct, newPct));
                } else if (options.collide === 'push') {
                    handlePush(newPct, prev, next, prevPct, nextPct);
                } else if (options.collide === 'snap') {
                    handleSnap(el, idx, newPct, next, nextPct, ctx.originalEvent);
                }

                positions.set(el, newPct);
                el.style[prop] = (newPct * 100) + '%';
                el.setAttribute('aria-valuenow', newPct.toFixed(4));
                if (options.onMove) {
                    options.onMove({ el, pct: { x: newPct, y: 0 }, value: newPct, allPositions: Object.fromEntries(positions) });
                }
            },

            onEnd(ctx) {
                if (options.onEnd) {
                    options.onEnd({ el, pct: ctx.pct, value: ctx.value, allPositions: Object.fromEntries(positions) });
                }
            }
        }));

        return {
            getPositions: () => Object.fromEntries(positions),
            setPosition(el, pct) {
                positions.set(el, pct);
                el.style[prop] = (pct * 100) + '%';
            },
            destroy() {
                handles.forEach((h) => h.destroy());
            }
        };
    };
})();
;
/* === SOURCE: j0505f-drag-init.js === */
// PATH: j0/src/0500-ui-patterns/j0505f-drag-init.js
(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || !j0.bus || !j0.ui || !j0.ui.draggable) {
        return;
    }

    function emitBoundMove(target, value) {
        const key = target.getAttribute('data-j0-bind');
        if (key && j0.ui.bind) {
            j0.ui.bind(key, value, target.closest('[data-j0-bind-scope]') || document);
        }
    }

    function initGroupTrack(track) {
        if (track._j0DragHandle) {
            return;
        }
        const orderAttr = track.getAttribute('data-j0-drag-order');
        const thumbs = orderAttr
            ? orderAttr.split(',').map((k) => track.querySelector('[data-j0-bind="' + k.trim() + '"]')).filter(Boolean)
            : Array.from(track.querySelectorAll('[data-j0-draggable]'));
        if (thumbs.length < 2) {
            return;
        }
        track._j0DragHandle = j0.ui.draggableGroup(thumbs, {
            axis: track.getAttribute('data-j0-drag-axis') || 'x',
            collide: track.getAttribute('data-j0-drag-collide') || 'push',
            snap: parseFloat(track.getAttribute('data-j0-drag-snap') || '0'),
            bounds: track,
            onMove({ el, value }) { emitBoundMove(el, value); }
        });
    }

    function initSingleDraggable(el) {
        if (el._j0DraggableBound || el.closest('[data-j0-drag-group-container]')) {
            return;
        }
        el._j0DraggableBound = true;
        const axis = el.getAttribute('data-j0-drag-axis') || 'xy';
        const transform = axis === 'x'
            ? j0.ui.dragTransform.axisX()
            : (axis === 'y' ? j0.ui.dragTransform.axisY() : j0.ui.dragTransform.cartesian());
        j0.ui.draggable(el, {
            axis,
            ghost: el.hasAttribute('data-j0-drag-ghost'),
            snap: parseFloat(el.getAttribute('data-j0-drag-snap') || '0'),
            transform,
            onMove({ el: target, value }) { emitBoundMove(target, value); }
        });
    }

    function autoInit() {
        document.querySelectorAll('[data-j0-drag-group-container]').forEach(initGroupTrack);
        document.querySelectorAll('[data-j0-draggable]').forEach(initSingleDraggable);
    }

    j0.bus.on('system:ready', autoInit);

    j0.bus.on('dom:updated', ({ container }) => {
        if (container && container.querySelector('[data-j0-drag-group-container], [data-j0-draggable]')) {
            autoInit();
        }
    });

    j0.bus.on('window:close', ({ trigger }) => {
        const win = trigger && trigger.closest ? trigger.closest('j0-window') : null;
        if (!win) {
            return;
        }
        win.querySelectorAll('[data-j0-drag-group-container]').forEach((track) => {
            if (track._j0DragHandle) {
                track._j0DragHandle.destroy();
                track._j0DragHandle = null;
            }
        });
    });
})();
;
/* === SOURCE: j0506-floater.js === */
// PATH: ai0/j0/src/0500-ui-patterns/j0506-floater.js
(function () {
    'use strict';

    const root = typeof globalThis !== 'undefined' ? globalThis : {};
    if (!root.j0 || !root.j0.bus) {
        return;
    }

    const j0 = root.j0;
    j0.ui = j0.ui || {};

    const activeFloaters = new Set();
    const VIEWPORT_MARGIN = 8;
    const TRIGGER_GAP = 4;

    function clampPosition(el, rawX, rawY) {
        const vw = typeof window !== 'undefined' ? window.innerWidth : 1024;
        const vh = typeof window !== 'undefined' ? window.innerHeight : 768;
        const rect = el.getBoundingClientRect();
        const width = rect.width || 180;
        const height = rect.height || 80;

        const maxX = Math.max(VIEWPORT_MARGIN, vw - width - VIEWPORT_MARGIN);
        const maxY = Math.max(VIEWPORT_MARGIN, vh - height - VIEWPORT_MARGIN);

        return {
            x: Math.max(VIEWPORT_MARGIN, Math.min(rawX, maxX)),
            y: Math.max(VIEWPORT_MARGIN, Math.min(rawY, maxY))
        };
    }

    function teleportToBody(el) {
        if (typeof document !== 'undefined' && document.body && el.parentElement !== document.body) {
            document.body.appendChild(el);
        }
    }

    function adaptFor(el, trigger, canFlip) {
        const adapt = j0.ui.floatAdapt;
        if (adapt) {
            adapt.apply(el, trigger);
        }
        return adapt && trigger && canFlip ? adapt.flipY(el, trigger, TRIGGER_GAP, VIEWPORT_MARGIN) : null;
    }

    function closeOne(el) {
        if (!activeFloaters.has(el)) {
            return;
        }
        el.setAttribute('data-j0-hidden', 'true');
        el.setAttribute('data-j0-floater', 'closed');
        activeFloaters.delete(el);
        j0.bus.emit('ui:floater:close', { target: el });
    }

    function isProtected(el, exceptEl, keepAncestors) {
        const pinned = el.getAttribute('data-j0-float-mode') === 'pinned';
        return pinned || el === exceptEl || (Array.isArray(keepAncestors) && keepAncestors.indexOf(el) !== -1);
    }

    function closeAll(exceptEl, keepAncestors) {
        activeFloaters.forEach(function (el) {
            if (isProtected(el, exceptEl, keepAncestors)) {
                return;
            }
            closeOne(el);
        });
    }

    function openAt(el, x, y, opts) {
        if (!el) {
            return;
        }
        j0.bus.emit('ui:dismiss', { source: el, keepAncestors: opts && opts.keepAncestors ? opts.keepAncestors : null });
        teleportToBody(el);
        el.setAttribute('data-j0-hidden', 'false');
        el.setAttribute('data-j0-floater', 'open');

        const trigger = opts && opts.trigger ? opts.trigger : null;
        const flipY = adaptFor(el, trigger, !(opts && opts.noFlip));
        let targetY = flipY === null ? y : flipY;
        const headerEl = el.firstElementChild;
        if (flipY === null && headerEl && headerEl.classList.contains('j0-menu-header')) {
            const padTop = parseFloat(getComputedStyle(el).paddingTop) || 0;
            let offset = padTop + headerEl.getBoundingClientRect().height;
            const nextEl = headerEl.nextElementSibling;
            if (nextEl && nextEl.getAttribute('role') === 'separator') {
                const sepStyle = getComputedStyle(nextEl);
                offset += nextEl.getBoundingClientRect().height
                    + (parseFloat(sepStyle.marginTop) || 0)
                    + (parseFloat(sepStyle.marginBottom) || 0);
            }
            targetY = y - offset;
        }

        const pos = clampPosition(el, x, targetY);
        el.style.setProperty('--j0-float-x', pos.x + 'px');
        el.style.setProperty('--j0-float-y', pos.y + 'px');
        activeFloaters.add(el);
        j0.bus.emit('ui:floater:open', { target: el, trigger: trigger, x: pos.x, y: pos.y });
    }

    function openForTrigger(trigger, el) {
        if (!trigger || !el) {
            return;
        }
        const rect = trigger.getBoundingClientRect();
        openAt(el, rect.left, rect.bottom + TRIGGER_GAP, { trigger: trigger });
    }

    j0.ui.floatAt = openAt;
    j0.ui.floatOpen = openForTrigger;
    j0.ui.floatClose = closeOne;
    j0.ui.floatCloseAll = function () {
        closeAll(null);
    };

    j0.bus.on('ui:dismiss', function (payload) {
        const exceptEl = payload && payload.source ? payload.source : null;
        closeAll(exceptEl, payload && payload.keepAncestors ? payload.keepAncestors : null);
    });

    if (typeof document !== 'undefined') {
        document.addEventListener('click', function (event) {
            const trigger = event.target.closest('[data-j0-float]');
            if (trigger) {
                const targetId = trigger.getAttribute('data-j0-float');
                const panel = targetId ? document.querySelector('[data-j0-float-id="' + targetId + '"]') : null;
                if (panel) {
                    event.preventDefault();
                    if (activeFloaters.has(panel)) {
                        closeAll(null);
                        closeOne(panel);
                    } else {
                        openForTrigger(trigger, panel);
                    }
                }
                return;
            }

            if (activeFloaters.size === 0) {
                return;
            }
            const insideFloater = event.target.closest('[data-j0-floater="open"]');
            if (!insideFloater) {
                j0.bus.emit('ui:dismiss', {});
            }
        });

        document.addEventListener('keydown', function (event) {
            if (event.key === 'Escape' && activeFloaters.size > 0) {
                j0.bus.emit('ui:dismiss', {});
            }
        });
    }

    if (j0.logger && typeof j0.logger.log === 'function') {
        j0.logger.log('[j0ui:Floater] initialized.');
    }
})();
;
/* === SOURCE: j0506b-floater-adapt.js === */
(function () {
    'use strict';

    const root = typeof globalThis !== 'undefined' ? globalThis : {};
    if (typeof document === 'undefined' || !root.j0 || !root.j0.bus) {
        return;
    }

    const j0 = root.j0;
    j0.ui = j0.ui || {};

    const CONTEXT_CLASSES = ['ink-on-paper', 'paper-on-ink', 'accent-on-paper', 'paper-on-accent', 'accent-on-ink', 'ink-on-accent'];
    const CONTEXT_SELECTOR = '.' + CONTEXT_CLASSES.join(', .');
    const DENSITY_SELECTOR = '[data-ipax~="density:compact"], [data-ipax~="density:default"], [data-ipax~="density:mobile"]';
    const copies = new WeakMap();
    const openTargets = new Set();

    function isCopyable(name) {
        return CONTEXT_CLASSES.indexOf(name) !== -1 || name.indexOf('use-') === 0;
    }

    function tokensOf(el) {
        return (el.getAttribute('data-ipax') || '').split(/\s+/).filter(Boolean);
    }

    function isDensity(token) {
        return token.indexOf('density:') === 0;
    }

    function revert(panel) {
        const rec = copies.get(panel);
        if (!rec) {
            return;
        }
        rec.classes.forEach(function (name) {
            panel.classList.remove(name);
        });
        if (rec.ipax === null) {
            panel.removeAttribute('data-ipax');
        } else if (rec.ipax !== undefined) {
            panel.setAttribute('data-ipax', rec.ipax);
        }
        copies.delete(panel);
    }

    function copyContext(panel, source, rec) {
        const ctxEl = source.closest(CONTEXT_SELECTOR);
        const hasOwn = CONTEXT_CLASSES.some(function (name) {
            return panel.classList.contains(name);
        });
        if (!ctxEl || hasOwn) {
            return;
        }
        Array.from(ctxEl.classList).filter(isCopyable).forEach(function (name) {
            panel.classList.add(name);
            rec.classes.push(name);
        });
    }

    function copyDensity(panel, source, rec) {
        const densityEl = source.closest(DENSITY_SELECTOR);
        if (!densityEl || densityEl === document.documentElement || tokensOf(panel).some(isDensity)) {
            return;
        }
        const token = tokensOf(densityEl).find(isDensity);
        if (token) {
            rec.ipax = panel.getAttribute('data-ipax');
            panel.setAttribute('data-ipax', tokensOf(panel).concat(token).join(' '));
        }
    }

    function apply(panel, source) {
        revert(panel);
        if (!source) {
            panel.style.removeProperty('--j0-float-min-width');
            return;
        }
        const rec = { classes: [], ipax: undefined };
        copyContext(panel, source, rec);
        copyDensity(panel, source, rec);
        copies.set(panel, rec);
        panel.style.setProperty('--j0-float-min-width', Math.round(source.getBoundingClientRect().width) + 'px');
    }

    function flipY(panel, trigger, gap, margin) {
        const vh = root.innerHeight || document.documentElement.clientHeight;
        const tRect = trigger.getBoundingClientRect();
        const height = panel.getBoundingClientRect().height;
        const above = tRect.top - gap - height;
        const fitsBelow = tRect.bottom + gap + height <= vh - margin;
        if (fitsBelow || above < margin) {
            return null;
        }
        return above;
    }

    function closeIfOpen(event) {
        if (openTargets.size === 0) {
            return;
        }
        const target = event.target;
        if (target && target.nodeType === 1 && target.closest('[data-j0-floater="open"]')) {
            return;
        }
        if (typeof j0.ui.floatCloseAll === 'function') {
            j0.ui.floatCloseAll();
        }
    }

    j0.bus.on('ui:floater:open', function (payload) {
        if (payload && payload.target) {
            openTargets.add(payload.target);
        }
    });

    j0.bus.on('ui:floater:close', function (payload) {
        if (!payload || !payload.target) {
            return;
        }
        openTargets.delete(payload.target);
        if (payload.target.getAttribute('data-j0-floater') !== 'open') {
            revert(payload.target);
        }
    });

    document.addEventListener('scroll', closeIfOpen, { capture: true, passive: true });
    root.addEventListener('resize', closeIfOpen);

    j0.ui.floatAdapt = {
        apply: apply,
        revert: revert,
        flipY: flipY
    };
})();
;
/* === SOURCE: j0010-j0-segmented.js === */
// PATH: j0/src/0540-ui-controls/j0010-j0-segmented.js
(function () {
    'use strict';

    const root = typeof globalThis !== 'undefined' ? globalThis : {};
    if (typeof document === 'undefined') {
        return;
    }

    function activateSegment(groupEl, btnEl, emit) {
        if (!groupEl || !btnEl) {
            return;
        }
        groupEl.querySelectorAll('[data-j0-segment]').forEach(function (btn) {
            const isTarget = btn === btnEl;
            btn.classList.toggle('j0-active', isTarget);
            btn.setAttribute('aria-pressed', isTarget ? 'true' : 'false');
        });
        if (emit && root.j0 && root.j0.bus && typeof root.j0.bus.emit === 'function') {
            root.j0.bus.emit('j0:segmented:change', {
                group: groupEl.getAttribute('data-j0-segmented') || '',
                value: btnEl.getAttribute('data-j0-segment') || '',
                trigger: btnEl
            });
        }
    }

    document.addEventListener('click', function (event) {
        const btn = event.target.closest('[data-j0-segmented] [data-j0-segment]');
        if (!btn) {
            return;
        }
        const groupEl = btn.closest('[data-j0-segmented]');
        activateSegment(groupEl, btn, true);
    });

    root.j0 = root.j0 || {};
    root.j0.ui = root.j0.ui || {};
    root.j0.ui.setSegment = function (groupName, value) {
        const groupEl = document.querySelector('[data-j0-segmented="' + groupName + '"]');
        if (!groupEl) {
            return;
        }
        const btn = groupEl.querySelector('[data-j0-segment="' + value + '"]');
        if (btn) {
            activateSegment(groupEl, btn, false);
        }
    };
})();
;
/* === SOURCE: j0010-music-vocab.js === */
(function () {
    'use strict';

    // [2026-12-22 ai0-strategy] Pure leaf service owning bounded modal scales, Roman chords, and C/L/A/S functional pitch tokens.
    const j0 = globalThis.j0;
    if (!j0 || typeof j0.provide !== 'function') {
        return;
    }

    const NOTE_TO_PC = {
        C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5,
        'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11
    };
    const PC_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
    const ROMAN_BASE = { I: 0, II: 2, III: 4, IV: 5, V: 7, VI: 9, VII: 11 };

    const SCALES = {
        'major': { intervals: [0, 2, 4, 5, 7, 9, 11], signature: [4, 11], tension: 0.15 },
        'natural-minor': { intervals: [0, 2, 3, 5, 7, 8, 10], signature: [3, 8], tension: 0.30 },
        'harmonic-minor': { intervals: [0, 2, 3, 5, 7, 8, 11], signature: [3, 8, 11], tension: 0.55 },
        'dorian': { intervals: [0, 2, 3, 5, 7, 9, 10], signature: [3, 9], tension: 0.35 },
        'lydian-dominant': { intervals: [0, 2, 4, 6, 7, 9, 10], signature: [6, 10], tension: 0.45 },
        'phrygian-dominant': { intervals: [0, 1, 4, 5, 7, 8, 10], signature: [1, 4, 8], tension: 0.78 },
        'blues': { intervals: [0, 3, 5, 6, 7, 10], signature: [3, 6, 10], tension: 0.50 },
        'diminished': { intervals: [0, 2, 3, 5, 6, 8, 9, 11], signature: [3, 6, 9], tension: 0.90 }
    };

    const QUALITIES = {
        'maj': { chord: [0, 4, 7], color: [2, 9], guide: [4, 7] },
        '7': { chord: [0, 4, 7, 10], color: [2, 6, 9], guide: [4, 10] },
        'maj7': { chord: [0, 4, 7, 11], color: [2, 6, 9], guide: [4, 11] },
        'm': { chord: [0, 3, 7], color: [2, 5, 8], guide: [3, 7] },
        'm7': { chord: [0, 3, 7, 10], color: [2, 5, 9], guide: [3, 10] },
        'm7b5': { chord: [0, 3, 6, 10], color: [2, 5, 8], guide: [3, 10] },
        'dim7': { chord: [0, 3, 6, 9], color: [2, 5, 8], guide: [3, 9] },
        '7b9': { chord: [0, 4, 7, 10], color: [1, 8], guide: [4, 10] }
    };

    function mod(n, m) {
        return n - Math.floor(n / m) * m;
    }

    function nextRand(seed) {
        const next = (seed + 0x9E3779B9) | 0;
        let z = next;
        z = Math.imul(z ^ (z >>> 16), 0x85EBCA6B);
        z = Math.imul(z ^ (z >>> 13), 0xC2B2AE35);
        const u = (z ^ (z >>> 16)) >>> 0;
        return { seed: next >>> 0, value: u / 4294967296 };
    }

    function parseKeyPc(keyName) {
        const clean = typeof keyName === 'string' ? keyName.trim() : '';
        if (!Object.prototype.hasOwnProperty.call(NOTE_TO_PC, clean)) {
            return { ok: false, type: 'invalid-key', pc: 0, name: 'C' };
        }
        const pc = NOTE_TO_PC[clean];
        return { ok: true, type: 'key', pc: pc, name: PC_NAMES[pc] };
    }

    function buildScale(keyName, scaleId) {
        const keyRes = typeof keyName === 'number'
            ? { ok: true, pc: mod(keyName, 12) }
            : parseKeyPc(keyName);
        const spec = Object.prototype.hasOwnProperty.call(SCALES, scaleId) ? SCALES[scaleId] : null;
        if (!keyRes.ok || !spec) {
            return { ok: false, type: 'invalid-scale', keyPc: 0, scaleId: 'major', pcs: [0, 2, 4, 5, 7, 9, 11], signaturePcs: [4, 11], tension: 0.15 };
        }
        const pcs = spec.intervals.map(function (iv) { return mod(keyRes.pc + iv, 12); });
        const sig = spec.signature.map(function (iv) { return mod(keyRes.pc + iv, 12); });
        return { ok: true, type: 'scale', keyPc: keyRes.pc, scaleId: scaleId, pcs: pcs, signaturePcs: sig, tension: spec.tension };
    }

    function parseRomanToken(symbol) {
        const str = typeof symbol === 'string' ? symbol.trim() : '';
        let pos = 0;
        let acc = 0;
        while (pos < str.length && (str[pos] === 'b' || str[pos] === '#')) {
            acc += str[pos] === '#' ? 1 : -1;
            pos += 1;
        }
        const numStart = pos;
        while (pos < str.length && 'IViv'.indexOf(str[pos]) !== -1) {
            pos += 1;
        }
        const rawNum = str.slice(numStart, pos);
        const upper = rawNum.toUpperCase();
        if (!rawNum || !Object.prototype.hasOwnProperty.call(ROMAN_BASE, upper)) {
            return { ok: false, offset: 0, qualityId: 'maj' };
        }
        const isLower = rawNum === rawNum.toLowerCase();
        const suffix = str.slice(pos);
        const map = { '': isLower ? 'm' : 'maj', '7': isLower ? 'm7' : '7', 'maj7': 'maj7', 'm': 'm', 'm7': 'm7', 'm7b5': 'm7b5', '0': 'm7b5', 'dim7': 'dim7', '07': 'dim7', '7b9': '7b9' };
        if (!Object.prototype.hasOwnProperty.call(map, suffix)) {
            return { ok: false, offset: 0, qualityId: 'maj' };
        }
        return { ok: true, offset: mod(ROMAN_BASE[upper] + acc, 12), qualityId: map[suffix] };
    }

    function resolveChord(keyPc, romanSymbol) {
        const parsed = parseRomanToken(romanSymbol);
        if (!parsed.ok) {
            return { ok: false, type: 'invalid-chord', symbol: String(romanSymbol || ''), rootPc: 0, qualityId: 'maj', chordPcs: [0, 4, 7], colorPcs: [2, 9], guidePcs: [4, 7] };
        }
        const rootPc = mod(keyPc + parsed.offset, 12);
        const q = QUALITIES[parsed.qualityId];
        return {
            ok: true,
            type: 'chord',
            symbol: romanSymbol.trim(),
            rootPc: rootPc,
            qualityId: parsed.qualityId,
            chordPcs: q.chord.map(function (iv) { return mod(rootPc + iv, 12); }),
            colorPcs: q.color.map(function (iv) { return mod(rootPc + iv, 12); }),
            guidePcs: q.guide.map(function (iv) { return mod(rootPc + iv, 12); })
        };
    }

    function nearestMidiForPc(targetPc, refMidi, minMidi, maxMidi) {
        let best = minMidi;
        let bestDist = 999;
        for (let m = minMidi; m <= maxMidi; m += 1) {
            if (mod(m, 12) === targetPc) {
                const dist = Math.abs(m - refMidi);
                if (dist < bestDist) {
                    bestDist = dist;
                    best = m;
                }
            }
        }
        return best;
    }

    function classifyPitch(midi, chord, scalePcs) {
        const pc = mod(midi, 12);
        const cIdx = chord.chordPcs.indexOf(pc);
        if (cIdx !== -1) {
            return { role: 'C', slot: cIdx, targetSlot: cIdx, midi: midi };
        }
        const lIdx = chord.colorPcs.indexOf(pc);
        if (lIdx !== -1) {
            return { role: 'L', slot: lIdx, targetSlot: 0, midi: midi };
        }
        const sIdx = Array.isArray(scalePcs) ? scalePcs.indexOf(pc) : -1;
        if (sIdx !== -1) {
            return { role: 'S', slot: sIdx, targetSlot: 0, midi: midi };
        }
        const upTarget = chord.chordPcs.indexOf(mod(pc + 1, 12));
        if (upTarget !== -1) {
            return { role: 'A', slot: -1, targetSlot: upTarget, midi: midi };
        }
        const downTarget = chord.chordPcs.indexOf(mod(pc - 1, 12));
        return { role: 'A', slot: 1, targetSlot: downTarget !== -1 ? downTarget : 0, midi: midi };
    }

    function realizeToken(token, chord, scalePcs, refMidi, range) {
        if (!token || typeof token !== 'object' || !chord || !Array.isArray(chord.chordPcs)) {
            return { ok: false, type: 'invalid-token', midi: 60, role: 'C' };
        }
        const minM = range && typeof range.min === 'number' ? range.min : 48;
        const maxM = range && typeof range.max === 'number' ? range.max : 84;
        const ref = typeof refMidi === 'number' ? refMidi : 64;
        const role = token.role || 'C';
        const slot = typeof token.slot === 'number' ? token.slot : 0;
        if (role === 'A') {
            const tSlot = typeof token.targetSlot === 'number' ? token.targetSlot : 0;
            const anchorPc = chord.chordPcs[mod(tSlot, chord.chordPcs.length)];
            const baseMidi = typeof token.targetMidi === 'number' ? token.targetMidi : nearestMidiForPc(anchorPc, ref, minM, maxM);
            const raw = baseMidi + (slot < 0 ? -1 : 1);
            return { ok: true, type: 'pitch', midi: Math.max(minM, Math.min(maxM, raw)), role: 'A' };
        }
        const pool = role === 'L' && chord.colorPcs.length > 0
            ? chord.colorPcs
            : (role === 'S' && Array.isArray(scalePcs) && scalePcs.length > 0 ? scalePcs : chord.chordPcs);
        const pc = pool[mod(slot, pool.length)];
        return { ok: true, type: 'pitch', midi: nearestMidiForPc(pc, ref, minM, maxM), role: role };
    }

    j0.provide('mc.vocab', Object.freeze({
        SCALES: SCALES,
        PC_NAMES: PC_NAMES,
        mod: mod,
        nextRand: nextRand,
        parseKeyPc: parseKeyPc,
        buildScale: buildScale,
        resolveChord: resolveChord,
        nearestMidiForPc: nearestMidiForPc,
        classifyPitch: classifyPitch,
        realizeToken: realizeToken
    }), { tier: 'core' });
})();
;
/* === SOURCE: j0020-rhythm-cells.js === */
(function () {
    'use strict';

    // [2026-12-22 ai0-strategy] Pure leaf service owning quantized 16th-note rhythm cells, swing projection, and MIDI onset cell matching.
    const j0 = globalThis.j0;
    if (!j0 || typeof j0.provide !== 'function') {
        return;
    }

    const TPQ = 480;
    const STEP_TICKS = 120;
    const BAR_TICKS = 1920;
    const HALF_BAR_TICKS = 960;

    const CELLS = {
        'rest-half': { hits: [], mask: 0 },
        'pickup-two': { hits: [{ step: 6, dur: 1, accent: 0.72 }, { step: 7, dur: 1, accent: 0.84 }], mask: 192 },
        'charleston': { hits: [{ step: 0, dur: 3, accent: 1.00 }, { step: 3, dur: 3, accent: 0.86 }], mask: 9 },
        'klezmer-bulgar': { hits: [{ step: 0, dur: 3, accent: 1.00 }, { step: 3, dur: 3, accent: 0.90 }, { step: 6, dur: 2, accent: 0.85 }], mask: 73 },
        'swing-walk': { hits: [{ step: 0, dur: 2, accent: 0.95 }, { step: 2, dur: 2, accent: 0.75 }, { step: 4, dur: 2, accent: 0.90 }, { step: 6, dur: 2, accent: 0.75 }], mask: 85 },
        'bebop-burst': { hits: [{ step: 0, dur: 2, accent: 0.95 }, { step: 2, dur: 1, accent: 0.72 }, { step: 3, dur: 1, accent: 0.82 }, { step: 4, dur: 3, accent: 0.90 }], mask: 29 },
        'offbeat-ska': { hits: [{ step: 2, dur: 2, accent: 0.86 }, { step: 6, dur: 2, accent: 0.86 }], mask: 68 },
        'syncopated-answer': { hits: [{ step: 1, dur: 2, accent: 0.84 }, { step: 3, dur: 2, accent: 0.90 }, { step: 6, dur: 2, accent: 0.76 }], mask: 74 },
        'cadence-long': { hits: [{ step: 0, dur: 6, accent: 1.00 }], mask: 1 },
        'scold-prosody': { hits: [{ step: 0, dur: 2, accent: 1.00 }, { step: 2, dur: 1, accent: 0.85 }, { step: 3, dur: 3, accent: 0.96 }, { step: 6, dur: 2, accent: 0.90 }], mask: 77 },
        'industrial-16th': {
            hits: [
                { step: 0, dur: 1, accent: 0.98 }, { step: 1, dur: 1, accent: 0.68 },
                { step: 2, dur: 1, accent: 0.82 }, { step: 3, dur: 1, accent: 0.70 },
                { step: 4, dur: 1, accent: 0.94 }, { step: 5, dur: 1, accent: 0.68 },
                { step: 6, dur: 1, accent: 0.82 }, { step: 7, dur: 1, accent: 0.74 }
            ],
            mask: 255
        },
        'enclosure-lead': { hits: [{ step: 4, dur: 2, accent: 0.76 }, { step: 6, dur: 2, accent: 0.88 }], mask: 80 }
    };

    const CELL_IDS = Object.keys(CELLS);

    function stepToTick(barIdx, step16, swing) {
        const sw = Math.max(0.50, Math.min(0.72, typeof swing === 'number' ? swing : 0.50));
        const beat = Math.floor(step16 / 4);
        const sub = step16 - beat * 4;
        const eighthSplit = TPQ * sw;
        let subTicks = 0;
        if (sub === 1) {
            subTicks = Math.round(eighthSplit * 0.5);
        } else if (sub === 2) {
            subTicks = Math.round(eighthSplit);
        } else if (sub === 3) {
            subTicks = Math.round(eighthSplit + (TPQ - eighthSplit) * 0.5);
        }
        return barIdx * BAR_TICKS + beat * TPQ + subTicks;
    }

    function expandCell(cellId, barIdx, halfIdx, swing) {
        if (!Object.prototype.hasOwnProperty.call(CELLS, cellId)) {
            return { ok: false, type: 'invalid-cell', cellId: String(cellId || ''), hits: [] };
        }
        const baseStep = (halfIdx ? 1 : 0) * 8;
        const hits = CELLS[cellId].hits.map(function (h) {
            const s16 = baseStep + h.step;
            const startTick = stepToTick(barIdx, s16, swing);
            const endTick = stepToTick(barIdx, s16 + h.dur, swing);
            return {
                startTick: startTick,
                durTicks: Math.max(30, endTick - startTick),
                accent: h.accent,
                step16: s16
            };
        });
        return { ok: true, type: 'cell-hits', cellId: cellId, hits: hits };
    }

    function bitCount8(x) {
        let v = x & 255;
        let count = 0;
        while (v > 0) {
            count += v & 1;
            v >>>= 1;
        }
        return count;
    }

    function quantizeHalfBar(notes, halfStartTick) {
        const list = Array.isArray(notes) ? notes : [];
        let mask = 0;
        let matchedNotes = 0;
        for (let i = 0; i < list.length; i += 1) {
            const rel = list[i].startTick - halfStartTick;
            if (rel >= -30 && rel < HALF_BAR_TICKS - 30) {
                const step = Math.max(0, Math.min(7, Math.round(rel / STEP_TICKS)));
                mask |= (1 << step);
                matchedNotes += 1;
            }
        }
        let bestId = 'rest-half';
        let bestDist = 99;
        for (let c = 0; c < CELL_IDS.length; c += 1) {
            const id = CELL_IDS[c];
            const dist = bitCount8(mask ^ CELLS[id].mask);
            if (dist < bestDist) {
                bestDist = dist;
                bestId = id;
            }
        }
        return { ok: true, type: 'quantized-cell', cellId: bestId, mask: mask, distance: bestDist, noteCount: matchedNotes };
    }

    j0.provide('mc.rhythm', Object.freeze({
        TPQ: TPQ,
        STEP_TICKS: STEP_TICKS,
        BAR_TICKS: BAR_TICKS,
        HALF_BAR_TICKS: HALF_BAR_TICKS,
        CELLS: CELLS,
        CELL_IDS: CELL_IDS,
        stepToTick: stepToTick,
        expandCell: expandCell,
        quantizeHalfBar: quantizeHalfBar
    }), { tier: 'core' });
})();
;
/* === SOURCE: j0030-smf-encode.js === */
(function () {
    'use strict';

    // [2026-12-22 ai0-strategy] Pure leaf Standard MIDI File (Format 1) encoder converting symbolic scores into .mid bytes.
    const j0 = globalThis.j0;
    if (!j0 || typeof j0.provide !== 'function') {
        return;
    }

    function pushVlq(out, value) {
        const v = Math.max(0, value | 0);
        const stack = [v & 0x7F];
        let rem = v >>> 7;
        while (rem > 0) {
            stack.push((rem & 0x7F) | 0x80);
            rem >>>= 7;
        }
        for (let i = stack.length - 1; i >= 0; i -= 1) {
            out.push(stack[i]);
        }
    }

    function encodeAscii(text) {
        const str = String(text || '');
        const bytes = [];
        for (let i = 0; i < str.length; i += 1) {
            const code = str.charCodeAt(i);
            bytes.push(code < 128 ? code : 63);
        }
        return bytes;
    }

    function collectTrackEvents(track, isConductor, tempoMap) {
        const events = [];
        const nameBytes = encodeAscii(isConductor ? 'conductor' : (track.name || 'track'));
        const namePkt = [0xFF, 0x03];
        pushVlq(namePkt, nameBytes.length);
        events.push({ tick: 0, prio: 1, bytes: namePkt.concat(nameBytes) });

        if (isConductor) {
            const tempos = Array.isArray(tempoMap) && tempoMap.length > 0 ? tempoMap : [{ tick: 0, bpm: 120 }];
            for (let t = 0; t < tempos.length; t += 1) {
                const bpm = Math.max(20, Math.min(300, Number(tempos[t].bpm) || 120));
                const mpq = Math.round(60000000 / bpm);
                events.push({
                    tick: Math.max(0, tempos[t].tick | 0),
                    prio: 1,
                    bytes: [0xFF, 0x51, 0x03, (mpq >>> 16) & 0xFF, (mpq >>> 8) & 0xFF, mpq & 0xFF]
                });
            }
            return events;
        }

        const ch = Math.max(0, Math.min(15, track.channel | 0));
        if (typeof track.program === 'number' && ch !== 9) {
            events.push({ tick: 0, prio: 1, bytes: [0xC0 | ch, Math.max(0, Math.min(127, track.program | 0))] });
        }
        const notes = Array.isArray(track.notes) ? track.notes : [];
        for (let i = 0; i < notes.length; i += 1) {
            const n = notes[i];
            const start = Math.max(0, n.startTick | 0);
            const dur = Math.max(1, n.durTicks | 0);
            const pitch = Math.max(0, Math.min(127, n.midi | 0));
            const vel = Math.max(1, Math.min(127, typeof n.velocity === 'number' ? (n.velocity | 0) : 92));
            events.push({ tick: start, prio: 2, bytes: [0x90 | ch, pitch, vel] });
            events.push({ tick: start + dur, prio: 0, bytes: [0x80 | ch, pitch, 0] });
        }
        return events;
    }

    function serializeMTrk(events) {
        const sorted = events.slice().sort(function (a, b) {
            if (a.tick !== b.tick) {
                return a.tick - b.tick;
            }
            return a.prio - b.prio;
        });
        const body = [];
        let prevTick = 0;
        for (let i = 0; i < sorted.length; i += 1) {
            const delta = Math.max(0, sorted[i].tick - prevTick);
            pushVlq(body, delta);
            for (let b = 0; b < sorted[i].bytes.length; b += 1) {
                body.push(sorted[i].bytes[b]);
            }
            prevTick = sorted[i].tick;
        }
        pushVlq(body, 0);
        body.push(0xFF, 0x2F, 0x00);
        const len = body.length;
        const chunk = new Uint8Array(8 + len);
        chunk.set([0x4D, 0x54, 0x72, 0x6B, (len >>> 24) & 0xFF, (len >>> 16) & 0xFF, (len >>> 8) & 0xFF, len & 0xFF], 0);
        chunk.set(body, 8);
        return chunk;
    }

    function encodeSmf(score) {
        if (!score || typeof score !== 'object' || !Array.isArray(score.tracks) || score.tracks.length === 0) {
            return { ok: false, type: 'invalid-score', reason: 'Score requires at least one track.', bytes: null, trackCount: 0, noteCount: 0 };
        }
        const tpq = Math.max(24, Math.min(9600, Number(score.tpq) || 480)) | 0;
        const chunks = [serializeMTrk(collectTrackEvents(null, true, score.tempoMap))];
        let noteCount = 0;
        for (let i = 0; i < score.tracks.length; i += 1) {
            const tr = score.tracks[i] || {};
            noteCount += Array.isArray(tr.notes) ? tr.notes.length : 0;
            chunks.push(serializeMTrk(collectTrackEvents(tr, false, null)));
        }
        const ntrks = chunks.length;
        let totalBytes = 14;
        for (let c = 0; c < chunks.length; c += 1) {
            totalBytes += chunks[c].length;
        }
        const out = new Uint8Array(totalBytes);
        out.set([
            0x4D, 0x54, 0x68, 0x64, 0x00, 0x00, 0x00, 0x06,
            0x00, 0x01, (ntrks >>> 8) & 0xFF, ntrks & 0xFF,
            (tpq >>> 8) & 0xFF, tpq & 0xFF
        ], 0);
        let offset = 14;
        for (let c = 0; c < chunks.length; c += 1) {
            out.set(chunks[c], offset);
            offset += chunks[c].length;
        }
        return { ok: true, type: 'smf-bytes', bytes: out, trackCount: ntrks, noteCount: noteCount };
    }

    j0.provide('mc.smfEncode', Object.freeze({
        encodeSmf: encodeSmf
    }), { tier: 'core' });
})();
;
/* === SOURCE: j0040-smf-decode.js === */
(function () {
    'use strict';

    // [2026-12-22 ai0-strategy] Pure leaf Standard MIDI File (Format 0/1) parser normalizing external .mid files to 480 TPQ.
    const j0 = globalThis.j0;
    if (!j0 || typeof j0.provide !== 'function') {
        return;
    }

    const TARGET_TPQ = 480;

    function readU32(b, p) {
        return (((b[p] << 24) | (b[p + 1] << 16) | (b[p + 2] << 8) | b[p + 3]) >>> 0);
    }

    function readVlq(bytes, pos, limit) {
        let val = 0;
        let cur = pos;
        for (let count = 0; count < 4; count += 1) {
            if (cur >= limit) {
                return { ok: false, value: 0, next: cur };
            }
            const byte = bytes[cur];
            cur += 1;
            val = (val << 7) | (byte & 0x7F);
            if ((byte & 0x80) === 0) {
                return { ok: true, value: val, next: cur };
            }
        }
        return { ok: false, value: 0, next: cur };
    }

    function decodeEventAt(bytes, pos, limit, prevStatus) {
        if (pos >= limit) {
            return { ok: false, kind: 'eof', status: 0, next: pos };
        }
        let cur = pos;
        let status = bytes[cur];
        if (status < 0x80) {
            if (prevStatus < 0x80) {
                return { ok: false, kind: 'bad-running-status', status: 0, next: cur };
            }
            status = prevStatus;
        } else {
            cur += 1;
        }
        if (status === 0xFF) {
            if (cur >= limit) {
                return { ok: false, kind: 'truncated-meta', status: 0, next: cur };
            }
            const metaType = bytes[cur];
            const lenRes = readVlq(bytes, cur + 1, limit);
            if (!lenRes.ok || lenRes.next + lenRes.value > limit) {
                return { ok: false, kind: 'truncated-meta-body', status: 0, next: cur };
            }
            return { ok: true, kind: 'meta', status: 0, metaType: metaType, dataStart: lenRes.next, dataLen: lenRes.value, next: lenRes.next + lenRes.value };
        }
        if (status === 0xF0 || status === 0xF7) {
            const sxLen = readVlq(bytes, cur, limit);
            if (!sxLen.ok || sxLen.next + sxLen.value > limit) {
                return { ok: false, kind: 'truncated-sysex', status: 0, next: cur };
            }
            return { ok: true, kind: 'sysex', status: 0, next: sxLen.next + sxLen.value };
        }
        const hi = status & 0xF0;
        const width = (hi === 0xC0 || hi === 0xD0) ? 1 : 2;
        if (cur + width > limit) {
            return { ok: false, kind: 'truncated-midi', status: 0, next: cur };
        }
        return { ok: true, kind: 'midi', status: status, hi: hi, channel: status & 0x0F, a: bytes[cur], b: width === 2 ? bytes[cur + 1] : 0, next: cur + width };
    }

    function applyTrackEvent(acc, pkt, bytes, scaledTick) {
        if (pkt.kind === 'meta') {
            if (pkt.metaType === 0x03 && pkt.dataLen > 0) {
                let title = '';
                for (let i = 0; i < pkt.dataLen; i += 1) {
                    title += String.fromCharCode(bytes[pkt.dataStart + i]);
                }
                acc.name = title.trim() || acc.name;
            } else if (pkt.metaType === 0x51 && pkt.dataLen === 3) {
                const s = pkt.dataStart;
                const mpq = (bytes[s] << 16) | (bytes[s + 1] << 8) | bytes[s + 2];
                if (mpq > 0) {
                    acc.tempos.push({ tick: scaledTick, bpm: Math.round(60000000 / mpq) });
                }
            }
            return;
        }
        if (pkt.kind !== 'midi') {
            return;
        }
        acc.channel = acc.channel === null ? pkt.channel : acc.channel;
        if (pkt.hi === 0xC0) {
            acc.program = pkt.a;
            return;
        }
        const key = String(pkt.channel * 128 + pkt.a);
        if (pkt.hi === 0x90 && pkt.b > 0) {
            if (!acc.open[key]) {
                acc.open[key] = [];
            }
            acc.open[key].push({ startTick: scaledTick, velocity: pkt.b, channel: pkt.channel, midi: pkt.a });
        } else if (pkt.hi === 0x80 || (pkt.hi === 0x90 && pkt.b === 0)) {
            const stack = acc.open[key];
            if (stack && stack.length > 0) {
                const hit = stack.shift();
                acc.notes.push({ startTick: hit.startTick, durTicks: Math.max(1, scaledTick - hit.startTick), midi: hit.midi, velocity: hit.velocity, channel: hit.channel, trackIdx: acc.trackIdx });
            }
        }
    }

    function parseTrackSlice(bytes, start, end, scale, trackIdx) {
        const acc = { trackIdx: trackIdx, name: 'track-' + String(trackIdx), channel: null, program: null, notes: [], tempos: [], open: Object.create(null) };
        let cur = start;
        let rawTick = 0;
        let prevStatus = 0;
        while (cur < end) {
            const dRes = readVlq(bytes, cur, end);
            if (!dRes.ok) {
                return { ok: false, reason: 'Invalid VLQ delta in MTrk.' };
            }
            rawTick += dRes.value;
            const pkt = decodeEventAt(bytes, dRes.next, end, prevStatus);
            if (!pkt.ok) {
                return { ok: false, reason: 'Malformed MIDI event (' + pkt.kind + ').' };
            }
            prevStatus = pkt.status > 0 ? pkt.status : prevStatus;
            cur = pkt.next;
            applyTrackEvent(acc, pkt, bytes, Math.round(rawTick * scale));
            if (pkt.kind === 'meta' && pkt.metaType === 0x2F) {
                break;
            }
        }
        const endTick = Math.round(rawTick * scale);
        const openKeys = Object.keys(acc.open);
        for (let k = 0; k < openKeys.length; k += 1) {
            const rem = acc.open[openKeys[k]];
            for (let r = 0; r < rem.length; r += 1) {
                acc.notes.push({ startTick: rem[r].startTick, durTicks: Math.max(60, endTick - rem[r].startTick), midi: rem[r].midi, velocity: rem[r].velocity, channel: rem[r].channel, trackIdx: trackIdx });
            }
        }
        return { ok: true, track: { name: acc.name, channel: acc.channel === null ? 0 : acc.channel, program: acc.program, notes: acc.notes }, tempos: acc.tempos };
    }

    function decodeSmf(input) {
        const bytes = input instanceof Uint8Array ? input : (input instanceof ArrayBuffer ? new Uint8Array(input) : null);
        if (!bytes || bytes.length < 18 || readU32(bytes, 0) !== 0x4D546864 || readU32(bytes, 4) < 6) {
            return { ok: false, type: 'invalid-smf-header', reason: 'Missing or truncated MThd header.' };
        }
        const format = (bytes[8] << 8) | bytes[9];
        const ntrks = (bytes[10] << 8) | bytes[11];
        const div = (bytes[12] << 8) | bytes[13];
        if ((format !== 0 && format !== 1) || ntrks < 1 || (div & 0x8000) !== 0 || div === 0) {
            return { ok: false, type: 'unsupported-smf', reason: 'Only positive TPQ Format 0/1 SMF files are supported.' };
        }
        const scale = TARGET_TPQ / div;
        let pos = 8 + readU32(bytes, 4);
        const tracks = [];
        const tempoMap = [];
        const allNotes = [];
        for (let t = 0; t < ntrks && pos + 8 <= bytes.length; t += 1) {
            const tag = readU32(bytes, pos);
            const len = readU32(bytes, pos + 4);
            if (pos + 8 + len > bytes.length) {
                return { ok: false, type: 'truncated-mtrk', reason: 'MTrk chunk exceeds file length.' };
            }
            if (tag === 0x4D54726B) {
                const parsed = parseTrackSlice(bytes, pos + 8, pos + 8 + len, scale, t);
                if (!parsed.ok) {
                    return { ok: false, type: 'corrupt-mtrk', reason: parsed.reason };
                }
                tracks.push(parsed.track);
                Array.prototype.push.apply(tempoMap, parsed.tempos);
                Array.prototype.push.apply(allNotes, parsed.track.notes);
            }
            pos += 8 + len;
        }
        return { ok: true, type: 'smf-score', format: format, sourceTpq: div, tpq: TARGET_TPQ, tempoMap: tempoMap, tracks: tracks, notes: allNotes };
    }

    j0.provide('mc.smfDecode', Object.freeze({
        decodeSmf: decodeSmf
    }), { tier: 'core' });
})();
;
/* === SOURCE: j0010-conductor.js === */
(function () {
    'use strict';

    // [2026-12-22 ai0-strategy] Flow + Pure Conductor translating static j0.bus cues into quantized harmonic and roster frames.
    const j0 = globalThis.j0;
    if (!j0 || !j0.bus || typeof j0.provide !== 'function') {
        return;
    }

    function clampNum(val, min, max, fallback) {
        const n = typeof val === 'number' && Number.isFinite(val) ? val : fallback;
        return Math.max(min, Math.min(max, n));
    }

    function normalizeSettings(raw, vocab) {
        const src = raw && typeof raw === 'object' ? raw : {};
        const keyRes = vocab.parseKeyPc(typeof src.key === 'string' ? src.key : 'C');
        const scaleId = src.scale && Object.prototype.hasOwnProperty.call(vocab.SCALES, src.scale)
            ? src.scale
            : 'lydian-dominant';
        return {
            mood: typeof src.mood === 'string' && src.mood !== '' ? src.mood : 'playful-workday',
            style: typeof src.style === 'string' && src.style !== '' ? src.style : 'klezmer-cartoon-jazz',
            bpm: clampNum(src.bpm, 40, 240, 120),
            key: keyRes.name,
            keyPc: keyRes.pc,
            scale: scaleId,
            swing: clampNum(src.swing, 0.50, 0.68, 0.62),
            windowBars: clampNum(src.windowBars, 2, 4, 2) | 0,
            seed: (typeof src.seed === 'number' ? src.seed : 20261222) >>> 0,
            defaultLead: typeof src.leadMusician === 'string' && src.leadMusician !== '' ? src.leadMusician : 'klezmer-clarinet'
        };
    }

    function createState(song) {
        const vocab = j0.require('mc.vocab');
        const doc = song && typeof song === 'object' ? song : {};
        const cfg = normalizeSettings(doc.settings, vocab);
        const cond = doc.conductor && typeof doc.conductor === 'object' ? doc.conductor : {};
        const cues = cond.cues && typeof cond.cues === 'object' ? Object.assign({}, cond.cues) : {};
        return {
            settings: cfg,
            cues: cues,
            baseKeyPc: cfg.keyPc,
            activeKeyPc: cfg.keyPc,
            prevKeyPc: cfg.keyPc,
            pivoted: false,
            scaleId: cfg.scale,
            bpm: cfg.bpm,
            swing: cfg.swing,
            tensionLevel: 0.30,
            cadenceOrder: 'open',
            activeCue: '',
            pendingCue: null,
            cueEpoch: 0,
            flags: { tension: false, foremanActive: false },
            composerBoost: {},
            judgeBias: { tonicGravity: 0.65, dissonanceTarget: 0.28 },
            leadMusician: cfg.defaultLead,
            musicianMode: {}
        };
    }

    function resolveModulatedKey(state, cueName, spec, vocab) {
        const shift = typeof spec.keyShiftSemitones === 'number' ? (spec.keyShiftSemitones | 0) : 0;
        if (spec.resolveToBaseKey === true) {
            return vocab.mod(state.baseKeyPc + shift, 12);
        }
        if (shift !== 0 && state.activeCue !== cueName) {
            return vocab.mod(state.activeKeyPc + shift, 12);
        }
        return state.activeKeyPc;
    }

    function applyCue(state, cueName, intensity) {
        const vocab = j0.require('mc.vocab');
        const name = typeof cueName === 'string' ? cueName.trim() : '';
        if (name === '' || !Object.prototype.hasOwnProperty.call(state.cues, name)) {
            return { ok: false, type: 'unknown-cue', state: state };
        }
        const spec = state.cues[name] || {};
        const gain = clampNum(intensity, 0.2, 1.5, 1.0);
        const nextKeyPc = resolveModulatedKey(state, name, spec, vocab);
        const nextScale = spec.targetScale && Object.prototype.hasOwnProperty.call(vocab.SCALES, spec.targetScale)
            ? spec.targetScale
            : state.scaleId;
        const bias = spec.judgeBias && typeof spec.judgeBias === 'object' ? spec.judgeBias : {};
        const nextState = Object.assign({}, state, {
            prevKeyPc: state.activeKeyPc,
            activeKeyPc: nextKeyPc,
            pivoted: nextKeyPc !== state.activeKeyPc,
            scaleId: nextScale,
            bpm: clampNum(state.settings.bpm + (Number(spec.bpmDelta) || 0) * gain, 40, 240, state.bpm),
            swing: typeof spec.swingOverride === 'number' ? clampNum(spec.swingOverride, 0.50, 0.68, state.swing) : state.settings.swing,
            tensionLevel: clampNum((typeof spec.tensionLevel === 'number' ? spec.tensionLevel : state.tensionLevel) * gain, 0, 1, 0.5),
            cadenceOrder: typeof spec.cadenceOrder === 'string' ? spec.cadenceOrder : 'open',
            activeCue: name,
            pendingCue: null,
            cueEpoch: state.cueEpoch + 1,
            flags: Object.assign({}, state.flags, spec.flags && typeof spec.flags === 'object' ? spec.flags : {}),
            composerBoost: Object.assign({}, spec.composerBoost && typeof spec.composerBoost === 'object' ? spec.composerBoost : {}),
            judgeBias: {
                tonicGravity: clampNum(bias.tonicGravity, 0, 1, state.judgeBias.tonicGravity),
                dissonanceTarget: clampNum(bias.dissonanceTarget, 0, 1, state.judgeBias.dissonanceTarget)
            },
            leadMusician: typeof spec.leadMusician === 'string' && spec.leadMusician !== '' ? spec.leadMusician : state.settings.defaultLead,
            musicianMode: Object.assign({}, spec.musicianMode && typeof spec.musicianMode === 'object' ? spec.musicianMode : {})
        });
        return { ok: true, type: 'cue-applied', state: nextState };
    }

    function queueCue(state, cueName, intensity) {
        const name = typeof cueName === 'string' ? cueName.trim() : '';
        if (name === '' || !Object.prototype.hasOwnProperty.call(state.cues, name)) {
            return { ok: false, type: 'unknown-cue', state: state };
        }
        const spec = state.cues[name] || {};
        if (spec.quantize === 'immediate') {
            return applyCue(state, name, intensity);
        }
        return {
            ok: true,
            type: 'cue-queued',
            state: Object.assign({}, state, { pendingCue: { cue: name, intensity: clampNum(intensity, 0.2, 1.5, 1.0) } })
        };
    }

    function applyMacro(state, macro) {
        const vocab = j0.require('mc.vocab');
        const m = macro && typeof macro === 'object' ? macro : {};
        const keyRes = typeof m.key === 'string' && m.key !== '' ? vocab.parseKeyPc(m.key) : { ok: false, pc: state.activeKeyPc };
        const nextKey = keyRes.ok ? keyRes.pc : state.activeKeyPc;
        const nextScale = typeof m.scale === 'string' && Object.prototype.hasOwnProperty.call(vocab.SCALES, m.scale) ? m.scale : state.scaleId;
        return Object.assign({}, state, {
            prevKeyPc: state.activeKeyPc,
            activeKeyPc: nextKey,
            pivoted: nextKey !== state.activeKeyPc,
            scaleId: nextScale,
            bpm: m.bpm > 0 ? clampNum(m.bpm, 40, 240, state.bpm) : state.bpm,
            swing: m.swing >= 0.50 ? clampNum(m.swing, 0.50, 0.68, state.swing) : state.swing,
            tensionLevel: m.tensionLevel >= 0 ? clampNum(m.tensionLevel, 0, 1, state.tensionLevel) : state.tensionLevel
        });
    }

    function planWindow(state, barIndex) {
        const vocab = j0.require('mc.vocab');
        const bar = Math.max(0, barIndex | 0);
        let working = state;
        if (working.pendingCue) {
            const flushed = applyCue(working, working.pendingCue.cue, working.pendingCue.intensity);
            working = flushed.ok ? flushed.state : Object.assign({}, working, { pendingCue: null });
        } else if (working.pivoted) {
            working = Object.assign({}, working, { pivoted: false });
        }
        const r1 = vocab.nextRand((working.settings.seed ^ Math.imul(bar + 1, 0x45D9F3B) ^ Math.imul(working.cueEpoch + 1, 0x119DE1F3)) >>> 0);
        const winIdx = Math.floor(bar / working.settings.windowBars);
        const frame = {
            barIndex: bar,
            windowBars: working.settings.windowBars,
            phrasePhase: vocab.mod(winIdx, 2) === 0 ? 'call' : 'answer',
            baseKeyPc: working.baseKeyPc,
            activeKeyPc: working.activeKeyPc,
            activeKeyName: vocab.PC_NAMES[working.activeKeyPc],
            prevKeyPc: working.prevKeyPc,
            pivoted: working.pivoted,
            scaleId: working.scaleId,
            bpm: working.bpm,
            swing: working.swing,
            tensionLevel: working.tensionLevel,
            cadenceOrder: working.cadenceOrder,
            activeCue: working.activeCue,
            flags: Object.assign({}, working.flags),
            composerBoost: Object.assign({}, working.composerBoost),
            judgeBias: Object.assign({}, working.judgeBias),
            leadMusician: working.leadMusician,
            musicianMode: Object.assign({}, working.musicianMode),
            seed: r1.seed
        };
        return { ok: true, type: 'conductor-frame', state: working, frame: frame };
    }

    function wireConductorFlow() {
        let liveState = null;
        j0.bus.schema['music:song-data'] = { song: 'object' };
        j0.bus.schema['music:cue'] = { cue: 'string', intensity: 'number' };
        j0.bus.schema['music:macro'] = { bpm: 'number', swing: 'number', tensionLevel: 'number', key: 'string', scale: 'string' };
        j0.bus.schema['music:request-frame'] = { barIndex: 'number' };
        j0.bus.schema['music:conductor-frame'] = { barIndex: 'number', frame: 'object' };

        j0.bus.on('music:song-data', function (ev) {
            liveState = createState(ev && ev.song ? ev.song : {});
        });
        j0.bus.on('music:cue', function (ev) {
            if (!liveState) {
                liveState = createState({});
            }
            const res = queueCue(liveState, ev.cue, ev.intensity);
            liveState = res.state;
        });
        j0.bus.on('music:macro', function (ev) {
            if (!liveState) {
                liveState = createState({});
            }
            liveState = applyMacro(liveState, ev);
        });
        j0.bus.on('music:request-frame', function (ev) {
            if (!liveState) {
                liveState = createState({});
            }
            const planned = planWindow(liveState, ev.barIndex);
            liveState = planned.state;
            j0.bus.emit('music:conductor-frame', { barIndex: planned.frame.barIndex, frame: planned.frame });
        });

        j0.provide('mc.conductor', Object.freeze({
            createState: createState,
            applyCue: applyCue,
            queueCue: queueCue,
            applyMacro: applyMacro,
            planWindow: planWindow,
            getLiveState: function () { return liveState; }
        }), { tier: 'core' });
    }

    j0.when(['mc.vocab'], wireConductorFlow);
})();
;
/* === SOURCE: j0010-motif-composer.js === */
(function () {
    'use strict';

    // [2026-12-22 ai0-strategy] Pure Motif-Grammar Composer generating arch-shaped call/response phrases with leap recovery.
    const j0 = globalThis.j0;
    if (!j0 || typeof j0.provide !== 'function') {
        return;
    }

    function pickChordPlan(frame, variantIdx) {
        const sc = frame.scaleId;
        const resolve = frame.cadenceOrder === 'authentic-resolve';
        let base = ['Imaj7', 'vi7', 'ii7', 'V7'];
        if (sc === 'phrygian-dominant' || (frame.flags && frame.flags.tension)) {
            base = variantIdx === 0 ? ['i', 'bII', 'iv', 'V7b9'] : ['i', 'iv', '#IVdim7', 'V7b9'];
            if (resolve) {
                base = ['iv', 'V7b9', 'i', 'i'];
            }
        } else if (sc === 'natural-minor' || sc === 'harmonic-minor' || sc === 'dorian') {
            base = resolve
                ? (variantIdx === 0 ? ['iv7', 'V7b9', 'im', 'im'] : ['iim7b5', 'V7b9', 'im7', 'im7'])
                : (variantIdx === 0 ? ['im7', 'iv7', 'bVI7', 'V7b9'] : ['im7', 'iim7b5', 'iv7', 'V7']);
        } else if (sc === 'lydian-dominant' || sc === 'blues') {
            base = resolve
                ? (variantIdx === 0 ? ['I7', 'IV7', 'V7', 'I7'] : ['ii7', 'V7', 'I7', 'I7'])
                : (variantIdx === 0 ? ['I7', 'IV7', '#IVdim7', 'V7'] : ['I7', 'ii7', '#IVdim7', 'V7']);
        } else if (resolve) {
            base = variantIdx === 0 ? ['ii7', 'V7', 'Imaj7', 'Imaj7'] : ['IVmaj7', 'V7', 'Imaj7', 'Imaj7'];
        }
        const plan = base.slice();
        if (frame.pivoted) {
            plan[0] = (sc === 'natural-minor' || sc === 'phrygian-dominant') ? 'iim7b5' : 'ii7';
        }
        return plan;
    }

    function pickCellPlan(frame, variantIdx) {
        const resolve = frame.cadenceOrder === 'authentic-resolve';
        if (variantIdx === 0) {
            return [
                'klezmer-bulgar',
                'bebop-burst',
                'syncopated-answer',
                resolve ? 'cadence-long' : 'enclosure-lead'
            ];
        }
        return [
            'charleston',
            'klezmer-bulgar',
            'rest-half',
            resolve ? 'cadence-long' : 'charleston'
        ];
    }

    function chooseMotifToken(ctx) {
        if (ctx.isFinalNote) {
            if (ctx.cadenceOrder === 'authentic-resolve') {
                return { role: 'C', slot: 0, forcePc: ctx.keyPc };
            }
            if (ctx.cadenceOrder === 'half-tense') {
                return { role: ctx.chord.colorPcs.length > 0 ? 'L' : 'C', slot: 1, forcePc: null };
            }
        }
        if (Math.abs(ctx.lastInterval) >= 5) {
            const stepDir = ctx.lastInterval > 0 ? -1 : 1;
            return { role: 'S', slot: ctx.scaleIdx + stepDir, forcePc: null };
        }
        if (ctx.hitIdx === ctx.hitCount - 2 && ctx.hitCount >= 3) {
            return { role: 'A', slot: -1, targetSlot: 1, forcePc: null };
        }
        if (ctx.halfIdx === 1 && ctx.hitIdx === 1) {
            return { role: 'L', slot: 0, forcePc: null };
        }
        const chordSlot = ctx.vocab.mod(ctx.hitIdx + ctx.halfIdx + ctx.variantIdx, 3);
        return { role: 'C', slot: chordSlot, forcePc: null };
    }

    function renderMotifSketch(frame, variantIdx, vocab, rhythm) {
        const scale = vocab.buildScale(frame.activeKeyPc, frame.scaleId);
        const baseChords = pickChordPlan(frame, variantIdx);
        const baseCells = pickCellPlan(frame, variantIdx);
        const halfCount = frame.windowBars * 2;
        const chords = [];
        const cells = [];
        const notes = [];
        const archTargets = [64, 72, 67, 62];
        let prevMidi = 64 + variantIdx * 2;
        let lastInterval = 0;

        for (let h = 0; h < halfCount; h += 1) {
            const idx4 = vocab.mod(h, 4);
            const barOffset = Math.floor(h / 2);
            const halfInBar = vocab.mod(h, 2);
            const chordSym = baseChords[idx4];
            const cellId = baseCells[idx4];
            chords.push(chordSym);
            cells.push(cellId);
            const chord = vocab.resolveChord(frame.activeKeyPc, chordSym);
            const expanded = rhythm.expandCell(cellId, frame.barIndex + barOffset, halfInBar, frame.swing);

            for (let i = 0; i < expanded.hits.length; i += 1) {
                const hit = expanded.hits[i];
                const isFinal = (h === halfCount - 1) && (i === expanded.hits.length - 1);
                const curScaleIdx = Math.max(0, scale.pcs.indexOf(vocab.mod(prevMidi, 12)));
                const tok = chooseMotifToken({
                    isFinalNote: isFinal,
                    cadenceOrder: frame.cadenceOrder,
                    keyPc: frame.activeKeyPc,
                    chord: chord,
                    lastInterval: lastInterval,
                    scaleIdx: curScaleIdx,
                    hitIdx: i,
                    hitCount: expanded.hits.length,
                    halfIdx: idx4,
                    variantIdx: variantIdx,
                    vocab: vocab
                });
                const targetRef = Math.abs(lastInterval) >= 5
                    ? prevMidi + (lastInterval > 0 ? -2 : 2)
                    : archTargets[idx4];
                const midi = tok.forcePc !== null
                    ? vocab.nearestMidiForPc(tok.forcePc, 62, 55, 79)
                    : vocab.realizeToken(tok, chord, scale.pcs, targetRef, { min: 55, max: 79 }).midi;
                lastInterval = notes.length > 0 ? (midi - prevMidi) : 0;
                prevMidi = midi;
                notes.push({
                    barOffset: barOffset,
                    halfIdx: halfInBar,
                    startTick: hit.startTick,
                    durTicks: hit.durTicks,
                    midi: midi,
                    velocity: Math.round(76 + hit.accent * 34),
                    role: tok.role,
                    slot: tok.slot,
                    chordSymbol: chordSym
                });
            }
        }
        return {
            composerId: 'motif-grammar',
            candidateIdx: variantIdx,
            keyPc: frame.activeKeyPc,
            scaleId: frame.scaleId,
            chords: chords,
            cells: cells,
            notes: notes,
            suggestedBpmDelta: 0
        };
    }

    function proposeMotif(frame) {
        const vocab = j0.require('mc.vocab');
        const rhythm = j0.require('mc.rhythm');
        return [
            renderMotifSketch(frame, 0, vocab, rhythm),
            renderMotifSketch(frame, 1, vocab, rhythm)
        ];
    }

    j0.provide('mc.composer.motif-grammar', Object.freeze({
        id: 'motif-grammar',
        label: 'Motif Grammar',
        defaultWeight: 1.0,
        propose: proposeMotif
    }), { tier: 'core' });
})();
;
/* === SOURCE: j0010-industrial-composer.js === */
(function () {
    'use strict';

    // [2026-12-22 ai0-strategy] Pure Industrial-Ostinato Composer producing assembly-line pendulum riffs and prosodic scolding figures.
    const j0 = globalThis.j0;
    if (!j0 || typeof j0.provide !== 'function') {
        return;
    }

    function pickIndustrialChords(frame, variantIdx) {
        const tense = frame.scaleId === 'phrygian-dominant' || (frame.flags && frame.flags.tension);
        if (tense) {
            return variantIdx === 0
                ? ['i', 'bII', 'iv', 'V7b9']
                : ['i', '#IVdim7', 'bVI7', 'V7b9'];
        }
        if (frame.cadenceOrder === 'authentic-resolve') {
            return ['I7', 'IV7', 'V7', 'I7'];
        }
        return variantIdx === 0
            ? ['I7', '#IVdim7', 'I7', 'V7']
            : ['im7', 'iv7', '#IVdim7', 'V7b9'];
    }

    function pickIndustrialCells(frame, variantIdx) {
        if (variantIdx === 0) {
            return ['industrial-16th', 'offbeat-ska', 'bebop-burst', 'enclosure-lead'];
        }
        return [
            'scold-prosody',
            'offbeat-ska',
            'scold-prosody',
            frame.cadenceOrder === 'authentic-resolve' ? 'cadence-long' : 'pickup-two'
        ];
    }

    function renderIndustrialSketch(frame, variantIdx, vocab, rhythm) {
        const scale = vocab.buildScale(frame.activeKeyPc, frame.scaleId);
        const baseChords = pickIndustrialChords(frame, variantIdx);
        const baseCells = pickIndustrialCells(frame, variantIdx);
        const pendulumRoles = [
            { role: 'C', slot: 0 },
            { role: 'L', slot: 0 },
            { role: 'C', slot: 1 },
            { role: 'A', slot: -1, targetSlot: 2 },
            { role: 'C', slot: 2 },
            { role: 'S', slot: 3 },
            { role: 'L', slot: 1 },
            { role: 'C', slot: 1 }
        ];
        const halfCount = frame.windowBars * 2;
        const chords = [];
        const cells = [];
        const notes = [];
        const archRef = [62, 71, 66, 65];
        let prevMidi = 63;
        let lastJump = 0;

        for (let h = 0; h < halfCount; h += 1) {
            const idx4 = vocab.mod(h, 4);
            const barOffset = Math.floor(h / 2);
            const halfInBar = vocab.mod(h, 2);
            const chordSym = baseChords[idx4];
            const cellId = baseCells[idx4];
            chords.push(chordSym);
            cells.push(cellId);
            const chord = vocab.resolveChord(frame.activeKeyPc, chordSym);
            const expanded = rhythm.expandCell(cellId, frame.barIndex + barOffset, halfInBar, frame.swing);

            for (let i = 0; i < expanded.hits.length; i += 1) {
                const hit = expanded.hits[i];
                const isLast = (h === halfCount - 1) && (i === expanded.hits.length - 1);
                let tok = pendulumRoles[vocab.mod(i + idx4, pendulumRoles.length)];
                if (Math.abs(lastJump) >= 5) {
                    const sIdx = Math.max(0, scale.pcs.indexOf(vocab.mod(prevMidi, 12)));
                    tok = { role: 'S', slot: sIdx + (lastJump > 0 ? -1 : 1) };
                }
                if (isLast && frame.cadenceOrder === 'half-tense') {
                    tok = { role: chord.colorPcs.length > 0 ? 'L' : 'C', slot: 1 };
                }
                const ref = Math.abs(lastJump) >= 5 ? (prevMidi + (lastJump > 0 ? -2 : 2)) : archRef[idx4];
                const midi = vocab.realizeToken(tok, chord, scale.pcs, ref, { min: 56, max: 76 }).midi;
                lastJump = notes.length > 0 ? (midi - prevMidi) : 0;
                prevMidi = midi;
                notes.push({
                    barOffset: barOffset,
                    halfIdx: halfInBar,
                    startTick: hit.startTick,
                    durTicks: hit.durTicks,
                    midi: midi,
                    velocity: Math.round(82 + hit.accent * 36),
                    role: tok.role,
                    slot: tok.slot,
                    chordSymbol: chordSym
                });
            }
        }
        return {
            composerId: 'industrial-ostinato',
            candidateIdx: variantIdx,
            keyPc: frame.activeKeyPc,
            scaleId: frame.scaleId,
            chords: chords,
            cells: cells,
            notes: notes,
            suggestedBpmDelta: frame.flags && frame.flags.tension ? 4 : 0
        };
    }

    function proposeIndustrial(frame) {
        const vocab = j0.require('mc.vocab');
        const rhythm = j0.require('mc.rhythm');
        return [
            renderIndustrialSketch(frame, 0, vocab, rhythm),
            renderIndustrialSketch(frame, 1, vocab, rhythm)
        ];
    }

    j0.provide('mc.composer.industrial-ostinato', Object.freeze({
        id: 'industrial-ostinato',
        label: 'Industrial Ostinato',
        defaultWeight: 0.95,
        propose: proposeIndustrial
    }), { tier: 'core' });
})();
;
/* === SOURCE: j0010-judge.js === */
(function () {
    'use strict';

    // [2026-12-22 ai0-strategy] Pure musicological Judge scoring candidate phrase sketches across arch, leap recovery, cohesion, and tension bias.
    const j0 = globalThis.j0;
    if (!j0 || typeof j0.provide !== 'function') {
        return;
    }

    function scoreMelodicArch(notes, startTick, totalTicks) {
        if (!Array.isArray(notes) || notes.length < 3 || totalTicks <= 0) {
            return 0.10;
        }
        let minM = 127;
        let maxM = 0;
        let peakTick = startTick;
        let peakHits = 0;
        let covered = 0;
        for (let i = 0; i < notes.length; i += 1) {
            const m = notes[i].midi;
            covered += notes[i].durTicks;
            if (m < minM) {
                minM = m;
            }
            if (m > maxM) {
                maxM = m;
                peakTick = notes[i].startTick;
                peakHits = 1;
            } else if (m === maxM) {
                peakHits += 1;
            }
        }
        const span = maxM - minM;
        const spanScore = (span >= 5 && span <= 18) ? 1.0 : (span < 3 ? 0.12 : 0.55);
        const uniqueScore = peakHits <= 2 ? 1.0 : Math.max(0.20, 1.0 - (peakHits - 2) * 0.22);
        const relPos = (peakTick - startTick) / totalTicks;
        const posScore = (relPos >= 0.18 && relPos <= 0.85) ? 1.0 : 0.55;
        const density = covered / totalTicks;
        const breathScore = (density >= 0.35 && density <= 0.88) ? 1.0 : 0.50;
        return (spanScore * 0.35) + (uniqueScore * 0.30) + (posScore * 0.20) + (breathScore * 0.15);
    }

    function scoreLeapRecovery(notes) {
        if (!Array.isArray(notes) || notes.length < 3) {
            return 0.40;
        }
        let leaps = 0;
        let recovered = 0;
        for (let i = 1; i < notes.length; i += 1) {
            const d0 = notes[i].midi - notes[i - 1].midi;
            if (Math.abs(d0) >= 5) {
                leaps += 1;
                if (i + 1 >= notes.length) {
                    recovered += 0.60;
                } else {
                    const d1 = notes[i + 1].midi - notes[i].midi;
                    const contrary = (d0 > 0 && d1 < 0) || (d0 < 0 && d1 > 0);
                    if (contrary && Math.abs(d1) >= 1 && Math.abs(d1) <= 4) {
                        recovered += 1.0;
                    }
                }
            }
        }
        return leaps === 0 ? 0.82 : (recovered / leaps);
    }

    function scoreMotifCohesion(cells, notes) {
        if (!Array.isArray(notes) || notes.length < 4) {
            return 0.25;
        }
        const seenCells = Object.create(null);
        let cellRepeats = 0;
        const cList = Array.isArray(cells) ? cells : [];
        for (let c = 0; c < cList.length; c += 1) {
            if (seenCells[cList[c]]) {
                cellRepeats += 1;
            }
            seenCells[cList[c]] = true;
        }
        const seenIntervals = Object.create(null);
        let ivRepeats = 0;
        for (let i = 1; i < notes.length; i += 1) {
            const key = String(notes[i].midi - notes[i - 1].midi);
            if (seenIntervals[key]) {
                ivRepeats += 1;
            }
            seenIntervals[key] = true;
        }
        const ratio = ((cList.length > 1 ? cellRepeats / (cList.length - 1) : 0) * 0.5)
            + ((ivRepeats / (notes.length - 1)) * 0.5);
        if (ratio >= 0.25 && ratio <= 0.72) {
            return 1.0;
        }
        return ratio < 0.25 ? Math.max(0.20, ratio * 3.5) : Math.max(0.15, 1.0 - (ratio - 0.72) * 2.8);
    }

    function scoreTensionAlignment(sketch, frame, vocab) {
        const notes = sketch.notes;
        if (!Array.isArray(notes) || notes.length === 0) {
            return 0.10;
        }
        const bias = frame.judgeBias || { tonicGravity: 0.65, dissonanceTarget: 0.28 };
        const lastPc = vocab.mod(notes[notes.length - 1].midi, 12);
        const relEnd = vocab.mod(lastPc - frame.activeKeyPc, 12);
        const tonicAffinity = relEnd === 0 ? 1.0 : ((relEnd === 3 || relEnd === 4 || relEnd === 7) ? 0.55 : 0.08);
        let cadScore = 1.0 - Math.abs(bias.tonicGravity - tonicAffinity);
        if (frame.cadenceOrder === 'authentic-resolve' && relEnd === 0) {
            cadScore = Math.min(1.0, cadScore + 0.20);
        } else if (frame.cadenceOrder === 'half-tense' && relEnd !== 0) {
            cadScore = Math.min(1.0, cadScore + 0.20);
        }
        let colorHits = 0;
        for (let i = 0; i < notes.length; i += 1) {
            const rel = vocab.mod(notes[i].midi - frame.activeKeyPc, 12);
            if (notes[i].role === 'L' || notes[i].role === 'A' || rel === 1 || rel === 6 || rel === 8) {
                colorHits += 1;
            }
        }
        const disRatio = Math.min(1.0, (colorHits / notes.length) * 1.6);
        const disScore = 1.0 - Math.abs(bias.dissonanceTarget - disRatio);
        return (cadScore * 0.58) + (disScore * 0.42);
    }

    function scoreModulationSmoothness(sketch, prevSummary, vocab) {
        if (!prevSummary || !Array.isArray(prevSummary.lastChordPcs) || !Array.isArray(sketch.chords) || sketch.chords.length === 0) {
            return 0.85;
        }
        const first = vocab.resolveChord(sketch.keyPc, sketch.chords[0]);
        let shared = 0;
        for (let i = 0; i < first.chordPcs.length; i += 1) {
            if (prevSummary.lastChordPcs.indexOf(first.chordPcs[i]) !== -1) {
                shared += 1;
            }
        }
        const prevRoot = prevSummary.lastChordPcs[0] || 0;
        const rawDist = vocab.mod(first.rootPc - prevRoot, 12);
        const rootStep = Math.min(rawDist, 12 - rawDist);
        return Math.min(1.0, 0.45 + shared * 0.22 + (rootStep <= 5 ? 0.20 : 0.05));
    }

    function listActiveComposers() {
        const plugins = [];
        if (!j0.registry || typeof j0.registry.forEach !== 'function') {
            return plugins;
        }
        j0.registry.forEach(function (val, key) {
            if (typeof key === 'string' && key.indexOf('mc.composer.') === 0 && val && typeof val.propose === 'function') {
                plugins.push(val);
            }
        });
        return plugins.sort(function (a, b) { return String(a.id).localeCompare(String(b.id)); });
    }

    function evaluateCandidates(candidates, frame, judgeConfig, prevSummary) {
        const vocab = j0.require('mc.vocab');
        const rhythm = j0.require('mc.rhythm');
        const list = Array.isArray(candidates) ? candidates : [];
        if (list.length === 0) {
            return { ok: false, type: 'empty-candidates', winner: null, rankings: [] };
        }
        const cfg = judgeConfig && typeof judgeConfig === 'object' ? judgeConfig : {};
        const wArch = typeof cfg.archWeight === 'number' ? cfg.archWeight : 1.0;
        const wRec = typeof cfg.recoveryWeight === 'number' ? cfg.recoveryWeight : 1.0;
        const wCoh = typeof cfg.cohesionWeight === 'number' ? cfg.cohesionWeight : 1.0;
        const wTen = typeof cfg.tensionWeight === 'number' ? cfg.tensionWeight : 1.3;
        const wMod = typeof cfg.voiceWeight === 'number' ? cfg.voiceWeight : 0.9;
        const wSum = Math.max(0.01, wArch + wRec + wCoh + wTen + wMod);
        const startTick = frame.barIndex * rhythm.BAR_TICKS;
        const totalTicks = frame.windowBars * rhythm.BAR_TICKS;

        const rankings = list.map(function (sketch, idx) {
            const metrics = {
                melodicArch: scoreMelodicArch(sketch.notes, startTick, totalTicks),
                leapRecovery: scoreLeapRecovery(sketch.notes),
                motifCohesion: scoreMotifCohesion(sketch.cells, sketch.notes),
                tensionAlignment: scoreTensionAlignment(sketch, frame, vocab),
                modulationSmoothness: scoreModulationSmoothness(sketch, prevSummary, vocab)
            };
            const baseScore = (metrics.melodicArch * wArch + metrics.leapRecovery * wRec + metrics.motifCohesion * wCoh
                + metrics.tensionAlignment * wTen + metrics.modulationSmoothness * wMod) / wSum;
            const rawBoost = frame.composerBoost && typeof frame.composerBoost[sketch.composerId] === 'number'
                ? frame.composerBoost[sketch.composerId]
                : 1.0;
            const boost = Math.max(0.55, Math.min(1.85, rawBoost));
            return { sketch: sketch, totalScore: baseScore * boost, baseScore: baseScore, boost: boost, metrics: metrics, order: idx };
        });

        rankings.sort(function (a, b) {
            if (Math.abs(b.totalScore - a.totalScore) > 1e-6) {
                return b.totalScore - a.totalScore;
            }
            return a.order - b.order;
        });
        return { ok: true, type: 'judge-verdict', winner: rankings[0].sketch, rankings: rankings };
    }

    j0.provide('mc.judge', Object.freeze({
        listActiveComposers: listActiveComposers,
        evaluateCandidates: evaluateCandidates
    }), { tier: 'core' });
})();
;
/* === SOURCE: j0010-harmonizer.js === */
(function () {
    'use strict';

    // [2026-12-22 ai0-strategy] Pure four-part Harmonizer computing minimum-motion voice leading and soloist rest masks.
    const j0 = globalThis.j0;
    if (!j0 || typeof j0.provide !== 'function') {
        return;
    }

    function buildUpperTriads(chord, vocab) {
        const g0 = chord.guidePcs[0];
        const g1 = chord.guidePcs.length > 1 ? chord.guidePcs[1] : chord.chordPcs[0];
        const thirdTone = chord.colorPcs.length > 0 ? chord.colorPcs[0] : chord.chordPcs[0];
        const targetSet = [g0, g1, thirdTone];
        const perms = [
            [targetSet[0], targetSet[1], targetSet[2]],
            [targetSet[1], targetSet[0], targetSet[2]],
            [targetSet[1], targetSet[2], targetSet[0]],
            [targetSet[2], targetSet[0], targetSet[1]]
        ];
        const triads = [];
        for (let p = 0; p < perms.length; p += 1) {
            const pcs = perms[p];
            for (let baseOct = 52; baseOct <= 62; baseOct += 3) {
                const t = vocab.nearestMidiForPc(pcs[0], baseOct, 52, 64);
                const a = vocab.nearestMidiForPc(pcs[1], t + 4, t + 2, 70);
                const s = vocab.nearestMidiForPc(pcs[2], a + 4, a + 2, 76);
                if (t < a && a < s && (s - t) <= 16) {
                    triads.push([t, a, s]);
                }
            }
        }
        return triads.length > 0 ? triads : [[55, 60, 64]];
    }

    function scoreUpperTransition(triad, prevUpper, leadPcs, vocab) {
        const motion = Math.abs(triad[0] - prevUpper[0])
            + Math.abs(triad[1] - prevUpper[1])
            + Math.abs(triad[2] - prevUpper[2]);
        let clashPenalty = 0;
        for (let v = 0; v < 3; v += 1) {
            const vPc = vocab.mod(triad[v], 12);
            for (let l = 0; l < leadPcs.length; l += 1) {
                const diff = vocab.mod(vPc - leadPcs[l], 12);
                if (diff === 1 || diff === 11) {
                    clashPenalty += 2.5;
                }
            }
        }
        return motion + clashPenalty;
    }

    function chooseFourPartVoicing(chord, prevVoicing, leadPcs, vocab) {
        const prevBass = Array.isArray(prevVoicing) && prevVoicing.length === 4 ? prevVoicing[0] : 43;
        const prevUpper = Array.isArray(prevVoicing) && prevVoicing.length === 4
            ? [prevVoicing[1], prevVoicing[2], prevVoicing[3]]
            : [55, 60, 64];
        const bassMidi = vocab.nearestMidiForPc(chord.rootPc, prevBass, 36, 51);
        const candidates = buildUpperTriads(chord, vocab);
        let best = candidates[0];
        let bestCost = 999;
        for (let i = 0; i < candidates.length; i += 1) {
            const cost = scoreUpperTransition(candidates[i], prevUpper, leadPcs, vocab);
            if (cost < bestCost) {
                bestCost = cost;
                best = candidates[i];
            }
        }
        const upperMotion = Math.abs(best[0] - prevUpper[0])
            + Math.abs(best[1] - prevUpper[1])
            + Math.abs(best[2] - prevUpper[2]);
        return {
            voices: [bassMidi, best[0], best[1], best[2]],
            motionSemitones: upperMotion
        };
    }

    function computeFillWindows(notes, baseBarIndex, halfCount, vocab, rhythm) {
        const list = Array.isArray(notes) ? notes : [];
        const windows = [];
        for (let h = 0; h < halfCount; h += 1) {
            const barOffset = Math.floor(h / 2);
            const halfInBar = vocab.mod(h, 2);
            const startTick = (baseBarIndex + barOffset) * rhythm.BAR_TICKS + halfInBar * rhythm.HALF_BAR_TICKS;
            const endTick = startTick + rhythm.HALF_BAR_TICKS;
            let covered = 0;
            let lastEnd = startTick;
            const leadPcs = [];
            for (let i = 0; i < list.length; i += 1) {
                const n = list[i];
                if (n.startTick >= startTick - 15 && n.startTick < endTick - 15) {
                    covered += Math.min(n.durTicks, endTick - n.startTick);
                    lastEnd = Math.max(lastEnd, Math.min(endTick, n.startTick + n.durTicks));
                    leadPcs.push(vocab.mod(n.midi, 12));
                }
            }
            const freeTicks = endTick - lastEnd;
            const openForFill = covered === 0 || freeTicks >= 360;
            windows.push({
                halfIndex: h,
                barOffset: barOffset,
                halfIdx: halfInBar,
                startTick: startTick,
                fillStartTick: covered === 0 ? startTick : lastEnd,
                fillDurTicks: covered === 0 ? rhythm.HALF_BAR_TICKS : Math.max(0, freeTicks),
                openForFill: openForFill,
                leadPcs: leadPcs
            });
        }
        return windows;
    }

    function harmonizeSketch(sketch, frame, prevVoicing) {
        const vocab = j0.require('mc.vocab');
        const rhythm = j0.require('mc.rhythm');
        if (!sketch || !Array.isArray(sketch.chords) || sketch.chords.length === 0) {
            return { ok: false, type: 'invalid-sketch', section: null };
        }
        const halfCount = sketch.chords.length;
        const fillWindows = computeFillWindows(sketch.notes, frame.barIndex, halfCount, vocab, rhythm);
        const halfBars = [];
        let curVoicing = Array.isArray(prevVoicing) && prevVoicing.length === 4 ? prevVoicing.slice() : null;
        let lastChordPcs = [0, 4, 7];

        for (let h = 0; h < halfCount; h += 1) {
            const win = fillWindows[h];
            const chord = vocab.resolveChord(sketch.keyPc, sketch.chords[h]);
            const voiced = chooseFourPartVoicing(chord, curVoicing, win.leadPcs, vocab);
            curVoicing = voiced.voices;
            lastChordPcs = chord.chordPcs.slice();
            halfBars.push({
                halfIndex: h,
                barOffset: win.barOffset,
                halfIdx: win.halfIdx,
                startTick: win.startTick,
                durTicks: rhythm.HALF_BAR_TICKS,
                chordSymbol: sketch.chords[h],
                rootPc: chord.rootPc,
                qualityId: chord.qualityId,
                voices: voiced.voices,
                motionSemitones: voiced.motionSemitones,
                openForFill: win.openForFill
            });
        }

        const effectiveBpm = Math.max(40, Math.min(240, frame.bpm + (Number(sketch.suggestedBpmDelta) || 0)));
        return {
            ok: true,
            type: 'voiced-section',
            section: {
                barIndex: frame.barIndex,
                windowBars: frame.windowBars,
                composerId: sketch.composerId,
                keyPc: sketch.keyPc,
                scaleId: sketch.scaleId,
                bpm: effectiveBpm,
                swing: frame.swing,
                leadNotes: sketch.notes.slice(),
                halfBars: halfBars,
                fillWindows: fillWindows,
                lastVoicing: curVoicing,
                lastChordPcs: lastChordPcs
            }
        };
    }

    j0.provide('mc.harmonizer', Object.freeze({
        harmonizeSketch: harmonizeSketch
    }), { tier: 'core' });
})();
;
/* === SOURCE: j0010-drummer.js === */
(function () {
    'use strict';

    // [2026-12-22 ai0-strategy] Pure brush-drummer performer switching between jazz brushes, woodblock tension, and turnaround fills.
    const j0 = globalThis.j0;
    if (!j0 || typeof j0.provide !== 'function') {
        return;
    }

    function renderDrummer(section, frame) {
        const rhythm = j0.require('mc.rhythm');
        const mode = (frame.musicianMode && frame.musicianMode['brush-drummer']) || 'brushes-warm';
        const alert = mode === 'woodblock-alert' || Boolean(frame.flags && frame.flags.tension);
        const notes = [];
        for (let b = 0; b < section.windowBars; b += 1) {
            const barIdx = section.barIndex + b;
            for (let beat = 0; beat < 4; beat += 1) {
                const s = beat * 4;
                const t0 = rhythm.stepToTick(barIdx, s, section.swing);
                const tOff = rhythm.stepToTick(barIdx, s + 2, section.swing);
                notes.push({ startTick: t0, durTicks: 110, midi: 42, velocity: beat === 0 ? 84 : 66 });
                if (beat === 1 || beat === 3) {
                    notes.push({ startTick: t0, durTicks: 120, midi: 38, velocity: alert ? 88 : 74 });
                    notes.push({ startTick: tOff, durTicks: 90, midi: alert ? 76 : 42, velocity: alert ? 92 : 58 });
                } else {
                    notes.push({ startTick: t0, durTicks: 140, midi: 36, velocity: beat === 0 ? 94 : 78 });
                }
            }
        }
        const lastFill = section.fillWindows[section.fillWindows.length - 1];
        if (lastFill && lastFill.openForFill && lastFill.fillDurTicks >= 360) {
            notes.push({ startTick: lastFill.fillStartTick, durTicks: 90, midi: 38, velocity: 70 });
            notes.push({ startTick: lastFill.fillStartTick + 160, durTicks: 90, midi: alert ? 76 : 38, velocity: 82 });
        }
        return {
            id: 'brush-drummer',
            name: 'Brush Drummer',
            channel: 9,
            program: 0,
            instrumentStack: ['sampler:brush-kit', 'midi:ch10', 'synth:percussion'],
            notes: notes
        };
    }

    j0.provide('mc.musician.brush-drummer', Object.freeze({
        id: 'brush-drummer',
        role: 'rhythm',
        perform: renderDrummer
    }), { tier: 'core' });
})();
;
/* === SOURCE: j0010-bassist.js === */
(function () {
    'use strict';

    // [2026-12-22 ai0-strategy] Pure walking-bassist performer playing quarter walks with chromatic approaches or klezmer two-feel.
    const j0 = globalThis.j0;
    if (!j0 || typeof j0.provide !== 'function') {
        return;
    }

    function renderBassist(section, frame) {
        const vocab = j0.require('mc.vocab');
        const mode = (frame.musicianMode && frame.musicianMode['walking-bassist']) || 'walk';
        const notes = [];
        const hbs = section.halfBars;
        for (let i = 0; i < hbs.length; i += 1) {
            const hb = hbs[i];
            const rootMidi = hb.voices[0];
            const nextHb = hbs[i + 1] || hbs[0];
            const nextRoot = nextHb.voices[0];
            if (mode === 'low-two-feel') {
                const fifth = vocab.nearestMidiForPc(vocab.mod(hb.rootPc + 7, 12), rootMidi + 4, 34, 52);
                notes.push({ startTick: hb.startTick, durTicks: 440, midi: rootMidi, velocity: 92 });
                notes.push({ startTick: hb.startTick + 480, durTicks: 420, midi: fifth, velocity: 78 });
            } else {
                const approach = nextRoot > rootMidi ? nextRoot - 1 : nextRoot + 1;
                notes.push({ startTick: hb.startTick, durTicks: 430, midi: rootMidi, velocity: 94 });
                notes.push({ startTick: hb.startTick + 480, durTicks: 420, midi: Math.max(34, Math.min(54, approach)), velocity: 82 });
            }
        }
        return {
            id: 'walking-bassist',
            name: 'Walking Bassist',
            channel: 2,
            program: 32,
            instrumentStack: ['sampler:upright-bass', 'midi:ch3', 'synth:acoustic-bass'],
            notes: notes
        };
    }

    j0.provide('mc.musician.walking-bassist', Object.freeze({
        id: 'walking-bassist',
        role: 'bass',
        perform: renderBassist
    }), { tier: 'core' });
})();
;
/* === SOURCE: j0010-organist.js === */
(function () {
    'use strict';

    // [2026-12-22 ai0-strategy] Pure Hammond organist voicing Harmonizer upper guide tones with rest-window conversational fills.
    const j0 = globalThis.j0;
    if (!j0 || typeof j0.provide !== 'function') {
        return;
    }

    function pushChord(notes, upper, tick, dur, vel) {
        for (let v = 0; v < upper.length; v += 1) {
            notes.push({ startTick: tick, durTicks: dur, midi: upper[v], velocity: vel });
        }
    }

    function renderOrganist(section, frame) {
        const rhythm = j0.require('mc.rhythm');
        const mode = (frame.musicianMode && frame.musicianMode['hammond-organist']) || 'comp-warm';
        const staccato = mode === 'staccato';
        const notes = [];
        for (let i = 0; i < section.halfBars.length; i += 1) {
            const hb = section.halfBars[i];
            const upper = [hb.voices[1], hb.voices[2], hb.voices[3]];
            const barIdx = section.barIndex + hb.barOffset;
            const baseStep = hb.halfIdx * 8;
            const hit1 = rhythm.stepToTick(barIdx, baseStep, section.swing);
            const hit2 = rhythm.stepToTick(barIdx, baseStep + 6, section.swing);
            pushChord(notes, upper, hit1, staccato ? 180 : 420, staccato ? 82 : 68);
            pushChord(notes, upper, hit2, staccato ? 150 : 280, staccato ? 74 : 60);
            const fill = section.fillWindows[i];
            if (fill && fill.openForFill && fill.fillDurTicks >= 360) {
                notes.push({ startTick: fill.fillStartTick, durTicks: 180, midi: upper[2], velocity: 74 });
                notes.push({ startTick: fill.fillStartTick + 190, durTicks: 170, midi: upper[1], velocity: 70 });
            }
        }
        return {
            id: 'hammond-organist',
            name: 'Hammond Organist',
            channel: 1,
            program: 16,
            instrumentStack: ['sampler:hammond-b3', 'midi:ch2', 'synth:drawbar-organ'],
            notes: notes
        };
    }

    j0.provide('mc.musician.hammond-organist', Object.freeze({
        id: 'hammond-organist',
        role: 'harmony',
        perform: renderOrganist
    }), { tier: 'core' });
})();
;
/* === SOURCE: j0010-clarinet.js === */
(function () {
    'use strict';

    // [2026-12-22 ai0-strategy] Pure primary lead clarinetist with expressive klezmer grace notes, muting on cue handoff.
    const j0 = globalThis.j0;
    if (!j0 || typeof j0.provide !== 'function') {
        return;
    }

    function renderClarinet(section, frame) {
        const active = !frame.leadMusician || frame.leadMusician === 'klezmer-clarinet';
        const notes = [];
        if (active) {
            for (let i = 0; i < section.leadNotes.length; i += 1) {
                const n = section.leadNotes[i];
                if (n.durTicks >= 300 && n.startTick >= 55 && (i === 0 || n.role === 'L')) {
                    notes.push({ startTick: n.startTick - 50, durTicks: 48, midi: n.midi - 1, velocity: 70 });
                }
                notes.push({
                    startTick: n.startTick,
                    durTicks: Math.max(80, Math.round(n.durTicks * 0.90)),
                    midi: n.midi,
                    velocity: n.velocity
                });
            }
        }
        return {
            id: 'klezmer-clarinet',
            name: 'Klezmer Clarinet',
            channel: 0,
            program: 71,
            instrumentStack: ['sampler:clarinet', 'midi:ch1', 'synth:odd-harmonic-reed'],
            notes: notes
        };
    }

    j0.provide('mc.musician.klezmer-clarinet', Object.freeze({
        id: 'klezmer-clarinet',
        role: 'lead',
        perform: renderClarinet
    }), { tier: 'core' });
})();
;
/* === SOURCE: j0010-trombone.js === */
(function () {
    'use strict';

    // [2026-12-22 ai0-strategy] Pure cue-lead foreman trombonist taking solo ownership an octave lower with plunger phrasing.
    const j0 = globalThis.j0;
    if (!j0 || typeof j0.provide !== 'function') {
        return;
    }

    function renderTrombone(section, frame) {
        const active = frame.leadMusician === 'foreman-trombone';
        const notes = [];
        if (active) {
            for (let i = 0; i < section.leadNotes.length; i += 1) {
                const n = section.leadNotes[i];
                const lowMidi = Math.max(44, Math.min(62, n.midi - 12));
                notes.push({
                    startTick: n.startTick,
                    durTicks: Math.max(90, Math.round(n.durTicks * 0.78)),
                    midi: lowMidi,
                    velocity: Math.min(122, n.velocity + 12)
                });
            }
        }
        return {
            id: 'foreman-trombone',
            name: 'Foreman Trombone',
            channel: 3,
            program: 57,
            instrumentStack: ['sampler:plunger-trombone', 'midi:ch4', 'synth:formant-brass'],
            notes: notes
        };
    }

    j0.provide('mc.musician.foreman-trombone', Object.freeze({
        id: 'foreman-trombone',
        role: 'lead',
        perform: renderTrombone
    }), { tier: 'core' });
})();
;
/* === SOURCE: j0010-clean-synth.js === */
(function () {
    'use strict';

    // [2026-12-22 ai0-strategy] Clean Web Audio SoundProvider using PeriodicWave harmonics and smooth formants with zero laser sweeps.
    const j0 = globalThis.j0;
    if (!j0 || typeof j0.provide !== 'function') {
        return;
    }

    let ctx = null;
    let masterBus = null;
    let comp = null;
    let waves = null;

    function midiToHz(midi) {
        return 440 * Math.pow(2, (midi - 69) / 12);
    }

    function buildWaves(ac) {
        const mk = function (imag) {
            return ac.createPeriodicWave(new Float32Array(imag.length), new Float32Array(imag));
        };
        const buf = ac.createBuffer(1, Math.floor(ac.sampleRate * 0.25), ac.sampleRate);
        const ch = buf.getChannelData(0);
        for (let i = 0; i < ch.length; i += 1) {
            ch[i] = Math.random() * 2 - 1;
        }
        return {
            reed: mk([0, 1.0, 0.06, 0.44, 0.04, 0.16, 0.02, 0.06]),
            organ: mk([0, 0.90, 0.72, 0.50, 0.22, 0.0, 0.10]),
            bass: mk([0, 1.0, 0.42, 0.12, 0.05]),
            brass: mk([0, 0.85, 0.70, 0.52, 0.34, 0.18, 0.10]),
            noise: buf
        };
    }

    function ensureAudio() {
        const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
        if (!AC) {
            return null;
        }
        if (!ctx) {
            ctx = new AC();
            comp = ctx.createDynamicsCompressor();
            comp.threshold.value = -14;
            comp.ratio.value = 4;
            comp.connect(ctx.destination);
            waves = buildWaves(ctx);
        }
        if (!masterBus) {
            masterBus = ctx.createGain();
            masterBus.gain.value = 0.42;
            masterBus.connect(comp);
        }
        if (ctx.state === 'suspended') {
            ctx.resume();
        }
        return ctx;
    }

    function playPercussion(ac, dest, note, when) {
        const g = ac.createGain();
        const vel = Math.max(0.15, (note.velocity || 80) / 127);
        g.connect(dest);
        if (note.midi === 36 || note.midi === 76) {
            const osc = ac.createOscillator();
            const isWood = note.midi === 76;
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(isWood ? 940 : 108, when);
            if (!isWood) {
                osc.frequency.exponentialRampToValueAtTime(48, when + 0.08);
            }
            g.gain.setValueAtTime(0.001, when);
            g.gain.linearRampToValueAtTime(vel * (isWood ? 0.20 : 0.34), when + 0.006);
            g.gain.exponentialRampToValueAtTime(0.001, when + (isWood ? 0.042 : 0.11));
            osc.connect(g);
            osc.start(when);
            osc.stop(when + (isWood ? 0.05 : 0.13));
            return;
        }
        const src = ac.createBufferSource();
        src.buffer = waves.noise;
        const flt = ac.createBiquadFilter();
        const isHat = note.midi === 42;
        flt.type = isHat ? 'highpass' : 'bandpass';
        flt.frequency.setValueAtTime(isHat ? 6400 : 2200, when);
        flt.Q.value = isHat ? 0.7 : 1.1;
        g.gain.setValueAtTime(0.001, when);
        g.gain.linearRampToValueAtTime(vel * (isHat ? 0.07 : 0.14), when + 0.008);
        g.gain.exponentialRampToValueAtTime(0.001, when + (isHat ? 0.055 : 0.095));
        src.connect(flt);
        flt.connect(g);
        src.start(when);
        src.stop(when + 0.12);
    }

    function playMelodic(ac, dest, patch, note, when, dur) {
        const osc = ac.createOscillator();
        const flt = ac.createBiquadFilter();
        const g = ac.createGain();
        const vel = Math.max(0.15, (note.velocity || 85) / 127);
        const hz = midiToHz(note.midi);
        const spec = patch === 'acoustic-bass'
            ? { w: waves.bass, cut: 680, endCut: 240, atk: 0.012, amp: 0.36, rel: 0.05, q: 0.8 }
            : patch === 'drawbar-organ'
                ? { w: waves.organ, cut: 1750, endCut: 1650, atk: 0.016, amp: 0.10, rel: 0.045, q: 0.7 }
                : patch === 'formant-brass'
                    ? { w: waves.brass, cut: 420, endCut: 860, atk: 0.022, amp: 0.28, rel: 0.055, q: 1.8 }
                    : { w: waves.reed, cut: 1550, endCut: 1400, atk: 0.018, amp: 0.22, rel: 0.045, q: 0.9 };
        osc.setPeriodicWave(spec.w);
        osc.frequency.setValueAtTime(hz, when);
        flt.type = 'lowpass';
        flt.Q.value = spec.q;
        flt.frequency.setValueAtTime(spec.cut, when);
        flt.frequency.linearRampToValueAtTime(spec.endCut, when + Math.min(dur * 0.55, 0.16));
        g.gain.setValueAtTime(0.0008, when);
        g.gain.linearRampToValueAtTime(vel * spec.amp, when + spec.atk);
        g.gain.setValueAtTime(vel * spec.amp * 0.82, when + Math.max(spec.atk + 0.01, dur));
        g.gain.exponentialRampToValueAtTime(0.0008, when + dur + spec.rel);
        osc.connect(flt);
        flt.connect(g);
        g.connect(dest);
        osc.start(when);
        osc.stop(when + dur + spec.rel + 0.02);
    }

    function scheduleNote(patch, note, when, dur) {
        const ac = ensureAudio();
        if (!ac || !masterBus) {
            return;
        }
        if (patch === 'percussion') {
            playPercussion(ac, masterBus, note, when);
            return;
        }
        playMelodic(ac, masterBus, patch, note, when, Math.max(0.045, dur));
    }

    function stopAll() {
        if (!ctx || !masterBus) {
            return;
        }
        const dead = masterBus;
        masterBus = null;
        const now = ctx.currentTime;
        dead.gain.cancelScheduledValues(now);
        dead.gain.setValueAtTime(Math.max(0.001, dead.gain.value), now);
        dead.gain.exponentialRampToValueAtTime(0.0001, now + 0.025);
        globalThis.setTimeout(function () { dead.disconnect(); }, 45);
    }

    j0.provide('mc.sound.synth', Object.freeze({
        id: 'synth',
        priority: 10,
        isReady: function () { return true; },
        ensureAudio: ensureAudio,
        getTime: function () { return ctx ? ctx.currentTime : 0; },
        scheduleNote: scheduleNote,
        stopAll: stopAll
    }), { tier: 'core' });
})();
;
/* === SOURCE: j0020-player-flow.js === */
(function () {
    'use strict';

    // [2026-12-22 ai0-strategy] Flow + IO playback orchestrator running lookahead scheduling, musician roster, provider stack, and SMF export.
    const j0 = globalThis.j0;
    if (!j0 || !j0.bus || typeof j0.provide !== 'function') {
        return;
    }

    function listRegistryByPrefix(prefix) {
        const out = [];
        j0.registry.forEach(function (val, key) {
            if (typeof key === 'string' && key.indexOf(prefix) === 0 && val) {
                out.push(val);
            }
        });
        return out.sort(function (a, b) { return String(a.id).localeCompare(String(b.id)); });
    }

    function resolveProvider(stack) {
        const providers = listRegistryByPrefix('mc.sound.');
        const list = Array.isArray(stack) ? stack : [];
        for (let i = 0; i < list.length; i += 1) {
            const parts = String(list[i]).split(':');
            const provId = parts[0];
            const patch = parts[1] || 'odd-harmonic-reed';
            for (let p = 0; p < providers.length; p += 1) {
                if (providers[p].id === provId && providers[p].isReady()) {
                    return { provider: providers[p], patch: patch };
                }
            }
        }
        const fallback = j0.optional('mc.sound.synth');
        return fallback ? { provider: fallback, patch: 'odd-harmonic-reed' } : null;
    }

    function composeWindow(frame, judgeCfg, prevSummary, prevVoicing) {
        const judge = j0.require('mc.judge');
        const harmonizer = j0.require('mc.harmonizer');
        const composers = judge.listActiveComposers();
        const candidates = [];
        for (let c = 0; c < composers.length; c += 1) {
            Array.prototype.push.apply(candidates, composers[c].propose(frame, prevSummary));
        }
        const verdict = judge.evaluateCandidates(candidates, frame, judgeCfg, prevSummary);
        const harm = harmonizer.harmonizeSketch(verdict.winner, frame, prevVoicing);
        const musicians = listRegistryByPrefix('mc.musician.');
        const tracks = musicians.map(function (m) { return m.perform(harm.section, frame); });
        return { section: harm.section, tracks: tracks, verdict: verdict };
    }

    function scheduleTracks(tracks, section, winStartSec) {
        const rhythm = j0.require('mc.rhythm');
        const secPerTick = 60 / (section.bpm * rhythm.TPQ);
        const winStartTick = section.barIndex * rhythm.BAR_TICKS;
        for (let t = 0; t < tracks.length; t += 1) {
            const tr = tracks[t];
            const resolved = resolveProvider(tr.instrumentStack);
            if (!resolved) {
                continue;
            }
            for (let n = 0; n < tr.notes.length; n += 1) {
                const ev = tr.notes[n];
                const when = winStartSec + Math.max(0, ev.startTick - winStartTick) * secPerTick;
                resolved.provider.scheduleNote(resolved.patch, ev, when, ev.durTicks * secPerTick);
            }
        }
        return section.windowBars * rhythm.BAR_TICKS * secPerTick;
    }

    function appendRecorded(recorded, tracks, section) {
        recorded.tempoMap.push({ tick: section.barIndex * 1920, bpm: section.bpm });
        for (let i = 0; i < tracks.length; i += 1) {
            const tr = tracks[i];
            if (!recorded.byId[tr.id]) {
                recorded.byId[tr.id] = { name: tr.name, channel: tr.channel, program: tr.program, notes: [] };
            }
            Array.prototype.push.apply(recorded.byId[tr.id].notes, tr.notes);
        }
    }

    function wirePlayerFlow() {
        let timer = null;
        let playing = false;
        let nextBar = 0;
        let nextWinSec = 0;
        let prevSummary = null;
        let prevVoicing = null;
        let judgeCfg = {};
        let recorded = { tempoMap: [], byId: Object.create(null) };

        j0.bus.schema['music:transport'] = { action: 'string' };
        j0.bus.schema['music:judge-config'] = { archWeight: 'number', tensionWeight: 'number', cohesionWeight: 'number' };
        j0.bus.schema['music:export-mid'] = { format: 'string' };
        j0.bus.schema['music:section-ready'] = { barIndex: 'number', composerId: 'string', keyName: 'string', scaleId: 'string', bpm: 'number', leadMusician: 'string', activeCue: 'string' };
        j0.bus.schema['music:midi-ready'] = { ok: 'boolean', filename: 'string', noteCount: 'number', bytes: 'object' };

        function stopPlayback() {
            playing = false;
            if (timer !== null) {
                globalThis.clearInterval(timer);
                timer = null;
            }
            const synth = j0.optional('mc.sound.synth');
            if (synth) {
                synth.stopAll();
            }
        }

        function tickScheduler() {
            const synth = j0.optional('mc.sound.synth');
            if (!playing || !synth) {
                return;
            }
            if (synth.getTime() + 0.35 >= nextWinSec) {
                j0.bus.emit('music:request-frame', { barIndex: nextBar });
            }
        }

        j0.bus.on('music:conductor-frame', function (ev) {
            if (!playing) {
                return;
            }
            const built = composeWindow(ev.frame, judgeCfg, prevSummary, prevVoicing);
            prevSummary = { lastChordPcs: built.section.lastChordPcs };
            prevVoicing = built.section.lastVoicing;
            const durSec = scheduleTracks(built.tracks, built.section, nextWinSec);
            appendRecorded(recorded, built.tracks, built.section);
            nextWinSec += durSec;
            nextBar += built.section.windowBars;
            j0.bus.emit('music:section-ready', {
                barIndex: built.section.barIndex,
                composerId: built.section.composerId,
                keyName: ev.frame.activeKeyName,
                scaleId: built.section.scaleId,
                bpm: built.section.bpm,
                leadMusician: ev.frame.leadMusician,
                activeCue: ev.frame.activeCue
            });
        });

        j0.bus.on('music:transport', function (ev) {
            if (ev.action === 'stop') {
                stopPlayback();
                return;
            }
            if (ev.action === 'play') {
                stopPlayback();
                const synth = j0.require('mc.sound.synth');
                synth.ensureAudio();
                playing = true;
                nextBar = 0;
                prevSummary = null;
                prevVoicing = null;
                recorded = { tempoMap: [], byId: Object.create(null) };
                nextWinSec = synth.getTime() + 0.08;
                j0.bus.emit('music:request-frame', { barIndex: 0 });
                timer = globalThis.setInterval(tickScheduler, 60);
            }
        });

        j0.bus.on('music:judge-config', function (ev) {
            judgeCfg = Object.assign({}, judgeCfg, ev);
        });

        j0.bus.on('music:export-mid', function () {
            const enc = j0.require('mc.smfEncode');
            const tracks = Object.keys(recorded.byId).map(function (k) { return recorded.byId[k]; });
            const res = enc.encodeSmf({ tpq: 480, tempoMap: recorded.tempoMap, tracks: tracks });
            j0.bus.emit('music:midi-ready', {
                ok: res.ok,
                filename: 'shlemiel-composed.mid',
                noteCount: res.noteCount,
                bytes: res.bytes || new Uint8Array(0)
            });
        });

        j0.provide('mc.player', Object.freeze({
            composeWindow: composeWindow,
            stop: stopPlayback
        }), { tier: 'core' });
    }

    j0.when(['mc.conductor', 'mc.judge', 'mc.harmonizer', 'mc.smfEncode'], wirePlayerFlow);
})();
;
/* === SOURCE: j0010-player-ui.js === */
(function () {
    'use strict';

    // [2026-12-22 ai0-strategy] Minimal Milestone 1 UI flow wiring declarative template controls to static music:* EventBus topics.
    const j0 = globalThis.j0;
    if (!j0 || !j0.bus || typeof document === 'undefined') {
        return;
    }

    function readSeedSong() {
        const el = document.querySelector('[data-mc-song]');
        if (!el) {
            return {};
        }
        try {
            return JSON.parse(el.textContent || '{}');
        } catch (_err) {
            return {};
        }
    }

    function saveMidiBytes(ev) {
        if (!ev.ok || !ev.bytes || ev.bytes.length === 0) {
            return;
        }
        const blob = new Blob([ev.bytes], { type: 'audio/midi' });
        if (j0.vfs && j0.vfs.io && typeof j0.vfs.io.save === 'function') {
            j0.vfs.io.save(blob, { name: ev.filename, mime: 'audio/midi' });
        }
    }

    function bootUi() {
        if (j0.templates && typeof j0.templates.mountSubtree === 'function') {
            j0.templates.mountSubtree(document.body);
        }
        const root = document.querySelector('[data-mc-root]');
        const statusEl = document.querySelector('[data-mc-status]');
        if (!root) {
            return;
        }
        if (j0.ui && typeof j0.ui.initBindings === 'function') {
            j0.ui.initBindings(root);
        }
        const judgeState = { archWeight: 1.0, tensionWeight: 1.3, cohesionWeight: 1.0 };
        j0.bus.emit('music:song-data', { song: readSeedSong() });

        root.addEventListener('click', function (e) {
            const btn = e.target.closest('button');
            if (!btn) {
                return;
            }
            if (btn.hasAttribute('data-mc-transport')) {
                j0.bus.emit('music:transport', { action: btn.getAttribute('data-mc-transport') });
            } else if (btn.hasAttribute('data-mc-cue')) {
                const cue = btn.getAttribute('data-mc-cue');
                j0.bus.emit('music:cue', { cue: cue, intensity: 1 });
                if (statusEl) {
                    statusEl.textContent = 'Queued cue: ' + cue + ' (applies on next phrase barline)';
                }
            } else if (btn.hasAttribute('data-mc-export')) {
                j0.bus.emit('music:export-mid', { format: 'mid' });
            }
        });

        j0.bus.on('j0:ui:bind-change', function (ev) {
            const val = Number(ev.val);
            if (!Number.isFinite(val)) {
                return;
            }
            if (ev.key === 'bpm' || ev.key === 'swing') {
                j0.bus.emit('music:macro', {
                    bpm: ev.key === 'bpm' ? val : 0,
                    swing: ev.key === 'swing' ? val : 0,
                    tensionLevel: -1,
                    key: '',
                    scale: ''
                });
            } else if (ev.key === 'archWeight' || ev.key === 'tensionWeight') {
                judgeState[ev.key] = val;
                j0.bus.emit('music:judge-config', Object.assign({}, judgeState));
            }
        });

        j0.bus.on('music:section-ready', function (ev) {
            if (statusEl) {
                statusEl.textContent = 'Bar ' + ev.barIndex + ' · ' + ev.keyName + ' ' + ev.scaleId
                    + ' · ' + Math.round(ev.bpm) + ' BPM · Composer: ' + ev.composerId
                    + ' · Lead: ' + ev.leadMusician + (ev.activeCue ? ' · Cue: ' + ev.activeCue : '');
            }
        });

        j0.bus.on('music:midi-ready', saveMidiBytes);
    }

    j0.when(['mc.player'], function () {
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', bootUi, { once: true });
        } else {
            bootUi();
        }
    });
})();
