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