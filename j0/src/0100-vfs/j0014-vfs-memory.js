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