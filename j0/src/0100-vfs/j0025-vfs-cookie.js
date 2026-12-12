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