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