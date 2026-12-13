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