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

    function startObserver() {
        mountSubtree(document.body);
        if (!document.body || typeof MutationObserver === 'undefined') {
            return;
        }
        var observer = new MutationObserver(function (mutations) {
            mutations.forEach(function (m) {
                m.addedNodes.forEach(function (node) {
                    if (node && node.nodeType === 1) {
                        mountSubtree(node);
                    }
                });
            });
        });
        observer.observe(document.body, { childList: true, subtree: true });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', startObserver);
    } else {
        startObserver();
    }
})();