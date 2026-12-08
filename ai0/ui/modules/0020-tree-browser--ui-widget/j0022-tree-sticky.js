// PATH: ai0/ui/modules/0020-tree-browser--ui-widget/j0022-tree-sticky.js
(function () {
    'use strict';

    const root = typeof globalThis !== 'undefined' ? globalThis : {};
    if (typeof document === 'undefined') {
        return;
    }

    function computeNodeDepth(nodeEl, treeRoot) {
        let depth = 0;
        let cursor = nodeEl ? nodeEl.parentElement : null;
        while (cursor && cursor !== treeRoot) {
            if (cursor.classList && cursor.classList.contains('j0ui-tree-branch')) {
                depth++;
            }
            cursor = cursor.parentElement;
        }
        return depth;
    }

    function syncTreeDepths(scopeEl) {
        const host = scopeEl && scopeEl.querySelector ? scopeEl : document;
        const roots = host.matches && host.matches('[data-j0-tree-root]')
            ? [host]
            : Array.from(host.querySelectorAll('[data-j0-tree-root]'));
        roots.forEach(function (treeRoot) {
            treeRoot.querySelectorAll('[data-j0-tree-node][data-j0-node-type="dir"]').forEach(function (dirNode) {
                const d = computeNodeDepth(dirNode, treeRoot);
                dirNode.style.setProperty('--j0-tree-depth', String(d));
            });
        });
    }

    function syncRootRowSelection(payload) {
        const isRootSelected = payload && (payload.path === '' || payload.path === null);
        document.querySelectorAll('.j0ui-tree-toolbar--root').forEach(function (bar) {
            bar.classList.toggle('j0ui-tree-node--selected', Boolean(isRootSelected));
        });
    }

    syncTreeDepths(document);

    if (root.j0 && root.j0.bus && typeof root.j0.bus.on === 'function') {
        root.j0.bus.on('ai0:tree:branch-loaded', function (payload) {
            const target = (payload && payload.dirNode) ? payload.dirNode.closest('[data-j0-tree-root]') : document;
            syncTreeDepths(target || document);
        });
        root.j0.bus.on('ai0:tree:swapped', function () {
            syncTreeDepths(document);
        });
        root.j0.bus.on('j0:tree:select', syncRootRowSelection);
    }
})();