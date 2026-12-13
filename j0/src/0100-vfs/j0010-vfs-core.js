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
        kv: via('kv', 'view'),
        tee: via('tee', 'create'),
        backends: ns.backends,
        path: ns.path,
        hash: Object.freeze({ crc32: ns.hash.crc32, crc32Hex: ns.hash.crc32Hex, crc32Blob: ns.hash.crc32Blob }),
        VfsError: ns.errors.VfsError
    };
})();