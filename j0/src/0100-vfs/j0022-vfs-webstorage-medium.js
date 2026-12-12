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