// PATH: j0/src/0140-templates/j0020-observer.js
(function () {
    'use strict';

    var root = typeof globalThis !== 'undefined' ? globalThis : {};
    if (typeof document === 'undefined' || !root.j0 || typeof root.j0.mountTemplate !== 'function') {
        return;
    }

    function mountSubtree(container) {
        if (!container) {
            return;
        }
        if (container.nodeType === 1 && container.hasAttribute('data-h') && container.isConnected) {
            root.j0.mountTemplate(container.getAttribute('data-h') || '', container);
            return;
        }
        if (typeof container.querySelectorAll === 'function') {
            container.querySelectorAll('[data-h]').forEach(function (el) {
                if (el.isConnected) {
                    root.j0.mountTemplate(el.getAttribute('data-h') || '', el);
                }
            });
        }
    }

    function initHydration() {
        // @j0:flow
        mountSubtree(document.body);
        if (root.j0.bus && typeof root.j0.bus.on === 'function') {
            root.j0.bus.on('dom:updated', function (payload) {
                mountSubtree((payload && payload.container) ? payload.container : document.body);
            });
        }
    }

    if (root.j0.templates && typeof root.j0.templates === 'object') {
        root.j0.templates.mountSubtree = mountSubtree;
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initHydration);
    } else {
        initHydration();
    }
})();