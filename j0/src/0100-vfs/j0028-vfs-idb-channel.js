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