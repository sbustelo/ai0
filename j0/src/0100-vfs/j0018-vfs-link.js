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

    // Wires a backend to the router: degradation hooks for chains and external-change events for other tabs.
    function connect(entry) {
        const { backend, name } = entry;
        if (typeof backend.attach === 'function') {
            backend.attach({ degraded: (info) => ns.events.degraded(name, info) });
        }
        watchBackend(entry);
    }

    function disconnect(entry) {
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