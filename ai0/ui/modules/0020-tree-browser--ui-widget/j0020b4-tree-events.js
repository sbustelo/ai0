// PATH: ai0/ui/modules/0020-tree-browser--ui-widget/j0020b4-tree-events.js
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

    var lastCheckedByHost = new WeakMap();

    function setSearchMatchesChecked(host, checked) {
        host.querySelectorAll('[data-j0-tree-node][data-j0-search-hit="true"]').forEach(function (node) {
            node.setAttribute('data-j0-excluded', checked ? 'false' : 'true');
            node.querySelectorAll('[data-j0-tree-check]').forEach(function (cb) {
                cb.checked = checked;
                cb.indeterminate = false;
            });
        });
        tRec.reconcileTree(host);
        tDom.emitTreeChanged();
    }

    function handleCheckboxClick(event, cb) {
        var host = cb.closest('[data-j0-tree-host]') || document;
        var prev = lastCheckedByHost.get(host);
        var tr = host.querySelector('[data-j0-tree-root]');
        if (event.shiftKey && prev && prev !== cb && tr) {
            var boxes = Array.from(tr.querySelectorAll('[data-j0-tree-check]'));
            var a = boxes.indexOf(prev);
            var b = boxes.indexOf(cb);
            if (a !== -1 && b !== -1) {
                for (var i = Math.min(a, b); i <= Math.max(a, b); i++) {
                    boxes[i].checked = prev.checked;
                    boxes[i].indeterminate = false;
                    var n = boxes[i].closest('[data-j0-tree-node]');
                    if (n) {
                        n.setAttribute('data-j0-excluded', prev.checked ? 'false' : 'true');
                    }
                }
                tRec.reconcileTree(host);
                tDom.emitTreeChanged();
                return;
            }
        }
        lastCheckedByHost.set(host, cb);
    }

    function handleCaretClick(caret) {
        var cNode = caret.closest('[data-j0-tree-node]');
        var cHost = caret.closest('[data-j0-tree-host]') || document;
        var br = cNode.querySelector(':scope > .j0ui-tree-branch');
        if (cNode.getAttribute('data-j0-collapsed') === 'false' && br && br.children.length > 0) {
            cNode.setAttribute('data-j0-collapsed', 'true');
            caret.textContent = '\u25B8';
            tRec.syncCollapseButton(cHost);
            sState.saveExpandedState(cHost);
            return;
        }
        tLoad.expandDirNode(cHost, cNode).then(function () {
            tRec.syncCollapseButton(cHost);
            sState.saveExpandedState(cHost);
        });
    }

    function handleToggleAllClick(allBtn) {
        var aHost = allBtn.closest('[data-j0-tree-host]') || document;
        if (allBtn.getAttribute('data-j0-collapsed-state') !== 'true') {
            aHost.querySelectorAll('[data-j0-tree-node][data-j0-node-type="dir"]').forEach(function (n) {
                var c = n.querySelector(':scope > .j0ui-tree-row [data-j0-tree-toggle]');
                if (c) {
                    n.setAttribute('data-j0-collapsed', 'true');
                    c.textContent = '\u25B8';
                }
            });
            tRec.syncCollapseButton(aHost);
            sState.saveExpandedState(aHost);
            return;
        }
        var visDirs = tDom.getVisibleTreeNodes(aHost.querySelector('[data-j0-tree-root]')).filter(function (n) {
            return n.getAttribute('data-j0-node-type') === 'dir';
        });
        Promise.all(visDirs.map(function (n) { return tLoad.expandDirNode(aHost, n); })).then(function () {
            tRec.syncCollapseButton(aHost);
            sState.saveExpandedState(aHost);
        });
    }

    function handleClearSearchClick(event, applyTreeSearch) {
        applyTreeSearch(event.target.closest('[data-j0-tree-host]') || document, '');
        var url = new URL(root.location.href);
        if (url.searchParams.has('q')) {
            url.searchParams.delete('q');
            root.history.replaceState(null, '', url.toString());
        }
        if (root.j0 && root.j0.bus) {
            root.j0.bus.emit('ai0:omnibar:clear', {});
        }
    }

    function handleExcludedOnlyToggle(fBtn) {
        var fHost = fBtn.closest('[data-j0-tree-host]') || document;
        var fTree = fHost.querySelector('[data-j0-tree-root]');
        if (!fTree) {
            return;
        }
        var nextF = fBtn.getAttribute('data-j0-active') !== 'true';
        fBtn.setAttribute('data-j0-active', nextF ? 'true' : 'false');
        fBtn.classList.toggle('j0ui-btn--active', nextF);
        tRec.updateExcludedFilter(fTree, nextF);
        tRec.syncCollapseButton(fHost);
    }

    function handleTreeClick(event, applyTreeSearch) {
        var cb = event.target.closest('[data-j0-tree-check]');
        if (cb) {
            handleCheckboxClick(event, cb);
            return;
        }
        var selEl = event.target.closest('[data-j0-tree-select]');
        if (selEl && selEl.closest('[data-j0-tree-node]')) {
            tDom.selectAndFocusTreeNode(selEl.closest('[data-j0-tree-host]') || document, selEl.closest('[data-j0-tree-node]'));
            return;
        }
        var caret = event.target.closest('[data-j0-tree-toggle]');
        if (caret && caret.closest('[data-j0-tree-node]')) {
            handleCaretClick(caret);
            return;
        }
        var fBtn = event.target.closest('[data-j0-action="toggle-excluded-only"]');
        if (fBtn) {
            handleExcludedOnlyToggle(fBtn);
            return;
        }
        if (event.target.closest('[data-j0-action="clear-tree-search"]')) {
            handleClearSearchClick(event, applyTreeSearch);
            return;
        }
        var allBtn = event.target.closest('[data-j0-action="tree-toggle-all"]');
        if (allBtn) {
            handleToggleAllClick(allBtn);
            return;
        }
        var rBar = event.target.closest('.j0ui-tree-toolbar--root');
        if (rBar && !event.target.closest('button, input, a, select')) {
            document.querySelectorAll('.j0ui-tree-node--selected').forEach(function (el) { el.classList.remove('j0ui-tree-node--selected'); });
            sState.saveSelectedState(rBar.closest('[data-j0-tree-host]') || document, '');
            if (root.j0 && root.j0.bus) {
                root.j0.bus.emit('j0:tree:select', { path: '', name: '', type: 'dir' });
            }
        }
    }

    function handleMasterCheckChange(mCb) {
        var mHost = mCb.closest('[data-j0-tree-host]') || document;
        mCb.indeterminate = false;
        if (mHost.getAttribute('data-j0-search-active') === 'true') {
            setSearchMatchesChecked(mHost, mCb.checked);
            return;
        }
        mHost.querySelectorAll('[data-j0-tree-node]').forEach(function (n) {
            n.setAttribute('data-j0-excluded', mCb.checked ? 'false' : 'true');
            var b = n.querySelector(':scope > .j0ui-tree-row [data-j0-tree-check]');
            if (b) {
                b.checked = mCb.checked;
                b.indeterminate = false;
            }
        });
        tRec.reconcileTree(mHost);
        tDom.emitTreeChanged();
    }

    function handleTreeChange(event) {
        var sCb = event.target.closest('[data-j0-search-check-all], [data-j0-search-dd-check]');
        if (sCb) {
            var sHost = sCb.closest('[data-j0-tree-host]') || document.querySelector('[data-j0-tree-host]') || document;
            setSearchMatchesChecked(sHost, sCb.checked);
            return;
        }
        var mCb = event.target.closest('[data-j0-tree-check-all]');
        if (mCb) {
            handleMasterCheckChange(mCb);
            return;
        }
        var box = event.target.closest('[data-j0-tree-check]');
        if (!box) {
            return;
        }
        var host = box.closest('[data-j0-tree-host]') || document;
        var node = box.closest('[data-j0-tree-node]');
        if (!node) {
            tRec.reconcileTree(host);
            tDom.emitTreeChanged();
            return;
        }
        var excl = box.checked ? 'false' : 'true';
        box.indeterminate = false;
        node.setAttribute('data-j0-user-toggled', 'true');
        node.setAttribute('data-j0-excluded', excl);
        node.querySelectorAll('[data-j0-tree-node]').forEach(function (dn) {
            dn.setAttribute('data-j0-excluded', excl);
            var dcb = dn.querySelector(':scope > .j0ui-tree-row [data-j0-tree-check]');
            if (dcb) {
                dcb.checked = box.checked;
                dcb.indeterminate = false;
            }
        });
        tRec.reconcileAncestors(host, node);
        tDom.emitTreeChanged();
    }

    var ns = (root.j0 && typeof root.j0.ns === 'function') ? root.j0.ns('ai0.treeEvents') : {};
    Object.assign(ns, {
        handleTreeClick: handleTreeClick,
        handleTreeChange: handleTreeChange
    });
})();