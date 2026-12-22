// PATH: ai0/ui/modules/0020-tree-browser--ui-widget/j0020b-tree-reconcile.js
(function () {
    'use strict';

    var root = typeof globalThis !== 'undefined' ? globalThis : {};
    var fileBoxesCache = new WeakMap();

    function getCachedFileBoxes(treeRoot) {
        var list = fileBoxesCache.get(treeRoot);
        if (!list) {
            list = Array.from(treeRoot.querySelectorAll('[data-j0-tree-node][data-j0-node-type="file"] > .j0ui-tree-row [data-j0-tree-check]'));
            fileBoxesCache.set(treeRoot, list);
        }
        return list;
    }

    function updateExcludedFilter(treeContainer, onlyExcluded) {
        var nodes = Array.from(treeContainer.querySelectorAll('[data-j0-tree-node]'));
        if (!onlyExcluded) {
            nodes.forEach(function (n) { n.removeAttribute('data-j0-hidden'); });
            return;
        }
        nodes.forEach(function (node) {
            var hasExcl = node.getAttribute('data-j0-excluded') === 'true' || node.querySelector('[data-j0-excluded="true"]') !== null;
            if (!hasExcl) {
                node.setAttribute('data-j0-hidden', 'true');
                return;
            }
            node.removeAttribute('data-j0-hidden');
            if (node.querySelector('[data-j0-excluded="true"]') !== null) {
                node.setAttribute('data-j0-collapsed', 'false');
                var caret = node.querySelector(':scope > .j0ui-tree-row [data-j0-tree-toggle]');
                if (caret) { caret.textContent = '\u25BE'; }
            }
        });
    }

    function syncSearchCheckboxes(host) {
        if (host.getAttribute('data-j0-search-active') !== 'true') { return; }
        var hitBoxes = Array.from(host.querySelectorAll('[data-j0-tree-node][data-j0-search-hit="true"] > .j0ui-tree-row [data-j0-tree-check]'));
        var allC = hitBoxes.length > 0 && hitBoxes.every(function (c) { return c.checked && !c.indeterminate; });
        var noneC = hitBoxes.length === 0 || hitBoxes.every(function (c) { return !c.checked && !c.indeterminate; });
        [host.querySelector('[data-j0-search-check-all]'), document.querySelector('[data-j0-search-dd-check]'), host.querySelector('[data-j0-tree-check-all]')].forEach(function (cb) {
            if (cb) {
                cb.checked = allC;
                cb.indeterminate = !allC && !noneC;
            }
        });
    }

    function syncCollapseButton(host) {
        var btn = host.querySelector('[data-j0-action="tree-toggle-all"]');
        if (!btn) { return; }
        var nodes = Array.from(host.querySelectorAll('[data-j0-tree-node]')).filter(function (node) {
            var branch = node.querySelector(':scope > .j0ui-tree-branch');
            var caret = node.querySelector(':scope > .j0ui-tree-row [data-j0-tree-toggle]');
            if (!branch || !caret) { return false; }
            var open = node.getAttribute('data-j0-collapsed') === 'false' && branch.children.length > 0;
            if (!open && node.getAttribute('data-j0-collapsed') === 'false') { node.setAttribute('data-j0-collapsed', 'true'); }
            caret.textContent = open ? '\u25BE' : '\u25B8';
            return true;
        });
        var anyOpen = nodes.some(function (n) { return n.getAttribute('data-j0-collapsed') === 'false'; });
        btn.setAttribute('data-j0-collapsed-state', anyOpen ? 'false' : 'true');
        var lbl = btn.getAttribute(anyOpen ? 'data-j0-label-collapse' : 'data-j0-label-expand') || (anyOpen ? 'Collapse all' : 'Expand all');
        btn.textContent = lbl;
        btn.setAttribute('title', lbl);
        btn.setAttribute('aria-label', lbl);
    }

    function syncNodeFromChildren(node, cb, branch) {
        var childBoxes = Array.from(branch.querySelectorAll(':scope > .j0ui-tree-node > .j0ui-tree-row [data-j0-tree-check]'));
        if (childBoxes.length === 0) {
            cb.indeterminate = false;
            node.setAttribute('data-j0-excluded', cb.checked ? 'false' : 'true');
            return;
        }
        var allC = childBoxes.every(function (c) { return c.checked && !c.indeterminate; });
        var noneC = childBoxes.every(function (c) { return !c.checked && !c.indeterminate; });
        cb.checked = allC;
        cb.indeterminate = !allC && !noneC;
        var nextExcl = (!allC && noneC) ? 'true' : 'false';
        if (node.getAttribute('data-j0-excluded') !== nextExcl) { node.setAttribute('data-j0-excluded', nextExcl); }
    }

    function syncMasterAndStats(host, treeRoot) {
        var master = host.querySelector('[data-j0-tree-check-all]');
        if (master) {
            var topBoxes = Array.from(treeRoot.querySelectorAll(':scope > .j0ui-tree-node > .j0ui-tree-row [data-j0-tree-check]'));
            var allT = topBoxes.length > 0 && topBoxes.every(function (c) { return c.checked && !c.indeterminate; });
            var noneT = topBoxes.length === 0 || topBoxes.every(function (c) { return !c.checked && !c.indeterminate; });
            master.checked = allT;
            master.indeterminate = !allT && !noneT;
        }
        var statsEl = host.querySelector('[data-j0-tree-stats]');
        if (statsEl) {
            var fBoxes = getCachedFileBoxes(treeRoot);
            var inc = fBoxes.filter(function (b) { return b.checked; }).length;
            statsEl.textContent = inc + ' / ' + fBoxes.length + ' ' + (statsEl.getAttribute('data-j0-label-files') || 'files');
        }
        var fBtn = host.querySelector('[data-j0-action="toggle-excluded-only"]');
        if (fBtn && fBtn.getAttribute('data-j0-active') === 'true') { updateExcludedFilter(treeRoot, true); }
        syncSearchCheckboxes(host);
    }

    function reconcileTree(host) {
        var treeRoot = host.querySelector('[data-j0-tree-root]');
        if (!treeRoot) { return; }
        Array.from(treeRoot.querySelectorAll('[data-j0-tree-node]')).reverse().forEach(function (node) {
            var cb = node.querySelector(':scope > .j0ui-tree-row [data-j0-tree-check]');
            if (!cb) { return; }
            var branch = node.querySelector(':scope > .j0ui-tree-branch');
            if (!branch) {
                cb.indeterminate = false;
                node.setAttribute('data-j0-excluded', cb.checked ? 'false' : 'true');
                return;
            }
            syncNodeFromChildren(node, cb, branch);
        });
        syncMasterAndStats(host, treeRoot);
        syncCollapseButton(host);
    }

    function reconcileAncestors(host, startNode) {
        var treeRoot = host.querySelector('[data-j0-tree-root]');
        if (!treeRoot || !startNode) {
            reconcileTree(host);
            return;
        }
        var pUl = startNode.parentElement;
        var anc = pUl ? pUl.closest('[data-j0-tree-node]') : null;
        while (anc && treeRoot.contains(anc)) {
            var cb = anc.querySelector(':scope > .j0ui-tree-row [data-j0-tree-check]');
            var branch = anc.querySelector(':scope > .j0ui-tree-branch');
            if (cb && branch) { syncNodeFromChildren(anc, cb, branch); }
            pUl = anc.parentElement;
            anc = pUl ? pUl.closest('[data-j0-tree-node]') : null;
        }
        syncMasterAndStats(host, treeRoot);
    }

    var ns = (root.j0 && typeof root.j0.ns === 'function') ? root.j0.ns('ai0.treeReconcile') : {};
    Object.assign(ns, {
        fileBoxesCache: fileBoxesCache, updateExcludedFilter: updateExcludedFilter,
        syncSearchCheckboxes: syncSearchCheckboxes, syncCollapseButton: syncCollapseButton,
        reconcileTree: reconcileTree, reconcileAncestors: reconcileAncestors
    });
})();