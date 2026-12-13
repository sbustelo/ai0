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