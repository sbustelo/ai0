// PATH: ai0/ui/modules/0025-miller-columns--ui-widget/j0024c-miller-nav.js
(function () {
    'use strict';

    var root = typeof globalThis !== 'undefined' ? globalThis : {};
    var resizer = (root.j0 && typeof root.j0.ns === 'function') ? root.j0.ns('ai0.millerResizer') : null;
    if (typeof document === 'undefined' || !resizer || typeof resizer.drillToRoot !== 'function') {
        return;
    }

    var drillToRoot = resizer.drillToRoot;

    function buildChainFromNode(treeRoot, nodeEl) {
        var chain = [];
        var cur = nodeEl;
        while (cur && treeRoot.contains(cur)) {
            var rel = cur.getAttribute('data-j0-node-path') || '';
            if (rel) {
                chain.unshift(rel);
            }
            cur = cur.parentElement ? cur.parentElement.closest('[data-j0-tree-node]') : null;
        }
        return chain;
    }

    function persistExpandedTree(ctx) {
        if (!root.j0 || !root.j0.vfs || typeof root.j0.vfs.kv !== 'function') {
            return;
        }
        var expanded = [];
        ctx.treeRoot.querySelectorAll('[data-j0-tree-node][data-j0-node-type="dir"][data-j0-collapsed="false"]').forEach(function (n) {
            var b = n.querySelector(':scope > .j0ui-tree-branch');
            var p = n.getAttribute('data-j0-node-path');
            if (p && b && b.children.length > 0) {
                expanded.push(p);
            }
        });
        root.j0.vfs.kv().set(ctx.expKey(), JSON.stringify(expanded));
    }

    function revealPathInTree(ctx, relPath) {
        var target = ctx.findNode(relPath);
        if (!target) {
            return;
        }
        var cur = target;
        while (cur && ctx.treeRoot.contains(cur)) {
            if (cur.getAttribute('data-j0-node-type') === 'dir') {
                cur.setAttribute('data-j0-collapsed', 'false');
                var caret = cur.querySelector(':scope > .j0ui-tree-row [data-j0-tree-toggle]');
                if (caret) {
                    caret.textContent = '\u25BE';
                }
            }
            cur = cur.parentElement ? cur.parentElement.closest('[data-j0-tree-node]') : null;
        }
        document.querySelectorAll('.j0ui-tree-node--selected').forEach(function (el) {
            el.classList.remove('j0ui-tree-node--selected');
        });
        target.classList.add('j0ui-tree-node--selected');
        persistExpandedTree(ctx);
        var hydrator = (root.j0 && typeof root.j0.optional === 'function') ? root.j0.optional('treeSsotHydrator') : null;
        if (hydrator) {
            hydrator.hydrateAllTrees(false);
        }
        var row = target.querySelector(':scope > .j0ui-tree-row') || target;
        if (typeof row.scrollIntoView === 'function') {
            row.scrollIntoView({ block: 'center', inline: 'nearest' });
        }
    }

    function stepMillerVertical(ctx, colIdx, rows, idx, isDown, event) {
        if ((isDown && idx >= rows.length - 1) || (!isDown && idx <= 0)) {
            return;
        }
        event.preventDefault();
        var nextIdx = isDown ? idx + 1 : idx - 1;
        rows[nextIdx].click();
        var fRow = ctx.millerHost.querySelectorAll('[data-j0-miller-col="' + colIdx + '"] .j0ui-miller-row')[nextIdx];
        if (fRow) {
            fRow.focus({ preventScroll: true });
        }
    }

    function stepMillerRight(ctx, colIdx, row, event) {
        var rowPath = row.getAttribute('data-j0-node-path') || '';
        if (row.getAttribute('data-j0-node-type') === 'dir' && ctx.st.path[colIdx] !== rowPath) {
            event.preventDefault();
            row.click();
        }
        var fNext = ctx.millerHost.querySelector('[data-j0-miller-col="' + (colIdx + 1) + '"] .j0ui-miller-row');
        if (fNext) {
            event.preventDefault();
            fNext.click();
            if (fNext.focus) {
                fNext.focus({ preventScroll: true });
            }
        }
    }

    function stepMillerEnterOrSpace(row, event) {
        if (event.key === 'Enter') {
            var rel = row.getAttribute('data-j0-node-path') || '';
            var type = row.getAttribute('data-j0-node-type') || 'file';
            if (!rel) {
                return;
            }
            event.preventDefault();
            if (type === 'dir') {
                drillToRoot(rel);
            } else if (root.j0 && root.j0.bus) {
                root.j0.bus.emit('ai0:file:open-editor', { rel: rel });
            }
            return;
        }
        if (event.key === ' ' && !['INPUT', 'BUTTON'].includes(event.target.tagName)) {
            var cb = row.querySelector('input[type="checkbox"]');
            if (cb) {
                event.preventDefault();
                cb.checked = !cb.checked;
                cb.indeterminate = false;
                cb.dispatchEvent(new Event('change', { bubbles: true }));
            }
        }
    }

    function stepMillerKey(ctx, event, onEmptyColClick) {
        var row = (event.target.closest && event.target.closest('.j0ui-miller-row'))
            || ctx.millerHost.querySelector('.j0ui-miller-row--active');
        if (!row) {
            var first = ctx.millerHost.querySelector('[data-j0-miller-col="0"] .j0ui-miller-row');
            if (first && ['ArrowDown', 'ArrowUp', 'ArrowRight'].includes(event.key)) {
                event.preventDefault();
                first.click();
            }
            return;
        }
        var colEl = row.closest('.j0ui-miller-col');
        var colIdx = parseInt(colEl.getAttribute('data-j0-miller-col') || '0', 10);
        var rows = Array.from(colEl.querySelectorAll('.j0ui-miller-row'));
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            stepMillerVertical(ctx, colIdx, rows, rows.indexOf(row), event.key === 'ArrowDown', event);
            return;
        }
        if (event.key === 'ArrowRight') {
            stepMillerRight(ctx, colIdx, row, event);
            return;
        }
        if (event.key === 'ArrowLeft' && colIdx > 0) {
            event.preventDefault();
            onEmptyColClick(colIdx);
            var pSel = '[data-j0-miller-col="' + (colIdx - 1) + '"]';
            var pRow = ctx.millerHost.querySelector(pSel + ' .j0ui-miller-row--active')
                || ctx.millerHost.querySelector(pSel + ' .j0ui-miller-row');
            if (pRow) {
                pRow.focus();
            }
            return;
        }
        stepMillerEnterOrSpace(row, event);
    }

    async function loadSavedChain(ctx, loader, savedChain) {
        var validChain = [];
        for (var i = 0; i < savedChain.length; i++) {
            var seg = savedChain[i];
            ctx.invalidateIndex();
            var nodeEl = ctx.findNode(seg)
                || (loader && loader.ensurePathLoaded ? await loader.ensurePathLoaded(ctx.workspaceEl, seg) : null);
            if (!nodeEl) {
                break;
            }
            validChain.push(seg);
            var unloadedDir = nodeEl.getAttribute('data-j0-node-type') === 'dir'
                && nodeEl.getAttribute('data-j0-loaded') === 'false';
            if (unloadedDir && loader && loader.loadDirChildren) {
                await loader.loadDirChildren(ctx.workspaceEl, nodeEl);
            }
        }
        return validChain;
    }

    var ns = (root.j0 && typeof root.j0.ns === 'function') ? root.j0.ns('ai0.millerNav') : {};
    ns.buildChainFromNode = buildChainFromNode;
    ns.revealPathInTree = revealPathInTree;
    ns.stepMillerKey = stepMillerKey;
    ns.loadSavedChain = loadSavedChain;
})();