// PATH: ai0/ui/modules/0020-tree-browser--ui-widget/j0020b5-tree-keys.js
(function () {
    'use strict';

    var root = typeof globalThis !== 'undefined' ? globalThis : {};
    var sState = (root.j0 && typeof root.j0.ns === 'function') ? root.j0.ns('ai0.treeSearchState') : null;
    var tRec = (root.j0 && typeof root.j0.ns === 'function') ? root.j0.ns('ai0.treeReconcile') : null;
    var tDom = (root.j0 && typeof root.j0.ns === 'function') ? root.j0.ns('ai0.treeDom') : null;
    var tLoad = (root.j0 && typeof root.j0.ns === 'function') ? root.j0.ns('ai0.treeLoaderCore') : null;
    if (typeof document === 'undefined' || !sState || !tRec || !tDom || !tLoad) {
        return;
    }

    function handleTreeArrowRight(event, host, tr, cur) {
        if (cur.getAttribute('data-j0-node-type') !== 'dir') {
            return;
        }
        if (cur.getAttribute('data-j0-collapsed') === 'true') {
            event.preventDefault();
            tLoad.expandDirNode(host, cur).then(function () {
                tRec.syncCollapseButton(host);
                sState.saveExpandedState(host);
                tDom.selectAndFocusTreeNode(host, cur);
            });
            return;
        }
        var visNow = tDom.getVisibleTreeNodes(tr);
        var nxt = visNow[visNow.indexOf(cur) + 1];
        if (nxt && cur.contains(nxt)) {
            event.preventDefault();
            tDom.selectAndFocusTreeNode(host, nxt);
        }
    }

    function handleTreeArrowLeft(event, host, tr, cur) {
        var caret = cur.querySelector(':scope > .j0ui-tree-row [data-j0-tree-toggle]');
        if (cur.getAttribute('data-j0-node-type') === 'dir' && caret && cur.getAttribute('data-j0-collapsed') === 'false') {
            event.preventDefault();
            cur.setAttribute('data-j0-collapsed', 'true');
            caret.textContent = '\u25B8';
            tRec.syncCollapseButton(host);
            sState.saveExpandedState(host);
            tDom.selectAndFocusTreeNode(host, cur);
            return;
        }
        var pNode = cur.parentElement ? cur.parentElement.closest('[data-j0-tree-node]') : null;
        if (pNode && tr.contains(pNode)) {
            event.preventDefault();
            tDom.selectAndFocusTreeNode(host, pNode);
        }
    }

    function handleTreeEnterOrSpace(event, cur) {
        if (event.key === 'Enter') {
            var rel = cur.getAttribute('data-j0-node-path') || '';
            if (!rel) {
                return;
            }
            event.preventDefault();
            if (cur.getAttribute('data-j0-node-type') === 'file' && root.j0 && root.j0.bus) {
                root.j0.bus.emit('ai0:file:open-editor', { rel: rel });
            } else if (cur.getAttribute('data-j0-node-type') === 'dir' && cur.querySelector('.j0ui-tree-row')) {
                cur.querySelector('.j0ui-tree-row').dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }));
            }
            return;
        }
        if (event.key === ' ' && event.target.tagName !== 'BUTTON') {
            var cb = cur.querySelector(':scope > .j0ui-tree-row [data-j0-tree-check]');
            if (cb) {
                event.preventDefault();
                cb.checked = !cb.checked;
                cb.indeterminate = false;
                cb.dispatchEvent(new Event('change', { bubbles: true }));
            }
        }
    }

    function handleTreeKey(event) {
        if (['INPUT', 'TEXTAREA', 'SELECT'].includes(event.target.tagName)) {
            return;
        }
        var tr = event.target.closest ? event.target.closest('[data-j0-tree-root]') : null;
        if (!tr || tr.getAttribute('data-j0-hidden') === 'true') {
            return;
        }
        var host = tr.closest('[data-j0-tree-host]') || document;
        var vis = tDom.getVisibleTreeNodes(tr);
        if (vis.length === 0) {
            return;
        }
        var cur = (event.target.closest && event.target.closest('[data-j0-tree-node]'))
            || tr.querySelector('.j0ui-tree-node--selected') || vis[0];
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            var idx = vis.indexOf(cur);
            var step = event.key === 'ArrowDown' ? (idx + 1) % vis.length : (idx - 1 + vis.length) % vis.length;
            tDom.selectAndFocusTreeNode(host, vis[step]);
            return;
        }
        if (!cur) {
            return;
        }
        if (event.key === 'ArrowRight') {
            handleTreeArrowRight(event, host, tr, cur);
        } else if (event.key === 'ArrowLeft') {
            handleTreeArrowLeft(event, host, tr, cur);
        } else {
            handleTreeEnterOrSpace(event, cur);
        }
    }

    var ns = (root.j0 && typeof root.j0.ns === 'function') ? root.j0.ns('ai0.treeEvents') : {};
    ns.handleTreeKey = handleTreeKey;
})();