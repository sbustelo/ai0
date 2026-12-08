// PATH: j0/src/0500-ui-patterns/j0503b-binder-runtime.js
(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || !j0.bus || !j0.ui || !j0.ui._binderIo) {
        return;
    }

    const io = j0.ui._binderIo;
    const debounceMap = new Map();
    const lastVal = new Map();

    function propagate(source) {
        const canonical = io.read(source);
        if (canonical === null || lastVal.get(source) === canonical) {
            return;
        }
        lastVal.set(source, canonical);

        const key = source.getAttribute('data-j0-bind');
        const scope = io.getScope(source);
        io.getSiblings(key, scope).forEach((el) => {
            if (el !== source) {
                io.write(el, canonical);
            }
        });
        j0.bus.emit('bind:change', { key, val: canonical, source });
    }

    function propagateDebounced(source) {
        const ms = parseInt(source.getAttribute('data-j0-bind-debounce') ?? '0', 10);
        if (ms <= 0) {
            propagate(source);
            return;
        }
        clearTimeout(debounceMap.get(source));
        debounceMap.set(source, setTimeout(() => {
            debounceMap.delete(source);
            propagate(source);
        }, ms));
    }

    j0.ui.initBindings = function (container) {
        const root = container || document;
        const seen = new Set();

        root.querySelectorAll('[data-j0-bind]').forEach((el) => {
            const key = el.getAttribute('data-j0-bind');
            const scope = io.getScope(el);
            const scopeKey = scope && scope.named ? ('named:' + scope.named) : (scope === document ? 'doc' : scope);
            const groupKey = scopeKey + '::' + key;
            if (seen.has(groupKey)) {
                return;
            }
            seen.add(groupKey);

            const siblings = io.getSiblings(key, scope);
            const source = siblings.find((s) => {
                if (!s.matches('input, select, textarea')) {
                    return false;
                }
                const rect = s.getBoundingClientRect();
                return rect.width > 0 || rect.height > 0 || getComputedStyle(s).display !== 'none';
            }) || siblings.find((s) => s.matches('input, select, textarea'));

            if (!source) {
                return;
            }
            const canonical = io.read(source);
            if (canonical === null) {
                return;
            }
            siblings.forEach((sib) => {
                if (sib !== source) {
                    io.write(sib, canonical);
                }
            });
        });
    };

    j0.ui.bind = function (key, val, scopeRef) {
        let scope = document;
        if (typeof scopeRef === 'string') {
            scope = document.querySelector('[data-j0-bind-scope="' + scopeRef + '"]')
                || document.querySelector(scopeRef)
                || document;
        } else if (scopeRef) {
            scope = scopeRef;
        }

        const siblings = scope._named
            ? io.getSiblings(key, { named: scope._named })
            : Array.from(scope.querySelectorAll ? scope.querySelectorAll('[data-j0-bind="' + key + '"]') : []);

        siblings.forEach((el) => {
            if (el !== document.activeElement) {
                io.write(el, val);
            }
        });
        j0.bus.emit('bind:change', { key, val, source: null });
    };

    function onDomInput(e) {
        const el = e.target.closest('[data-j0-bind]');
        if (el && el.matches('input, select, textarea')) {
            propagateDebounced(el);
        }
    }

    document.addEventListener('input', onDomInput);
    document.addEventListener('change', onDomInput);

    j0.bus.on('window:close', ({ trigger }) => {
        const win = trigger && trigger.closest ? trigger.closest('j0-window') : null;
        if (!win) {
            return;
        }
        win.querySelectorAll('[data-j0-bind]').forEach((el) => {
            clearTimeout(debounceMap.get(el));
            debounceMap.delete(el);
            lastVal.delete(el);
        });
    });

    j0.bus.on('system:ready', () => {
        j0.ui.initBindings(document);
    });
})();