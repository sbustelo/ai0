// PATH: ai0/ui/modules/0020-tree-browser--ui-widget/j0020-tree-browser.js
(function () {
    'use strict';

    var root = typeof globalThis !== 'undefined' ? globalThis : {};
    var sState = (root.j0 && typeof root.j0.ns === 'function') ? root.j0.ns('ai0.treeSearchState') : null;
    var tRec = (root.j0 && typeof root.j0.ns === 'function') ? root.j0.ns('ai0.treeReconcile') : null;
    var tDom = (root.j0 && typeof root.j0.ns === 'function') ? root.j0.ns('ai0.treeDom') : null;
    var tLoad = (root.j0 && typeof root.j0.ns === 'function') ? root.j0.ns('ai0.treeLoaderCore') : null;
    var tEvt = (root.j0 && typeof root.j0.ns === 'function') ? root.j0.ns('ai0.treeEvents') : null;
    if (typeof document === 'undefined' || !sState || !tRec || !tDom || !tLoad || !tEvt) {
        return;
    }

    var searchOps = {
        reconcile: tRec.reconcileTree,
        syncCollapse: tRec.syncCollapseButton,
        syncSearchCheckboxes: tRec.syncSearchCheckboxes,
        ensurePathLoaded: tLoad.ensurePathLoaded,
        expandDirNode: tLoad.expandDirNode,
        loadDirChildren: tLoad.loadDirChildren,
        applySearch: function (h, q) { applyTreeSearch(h, q); }
    };

    function applyTreeSearch(host, q) {
        sState.applyTreeSearch(host, q, searchOps);
    }

    if (root.j0 && typeof root.j0.provide === 'function') {
        root.j0.provide('treeLoader', {
            loadDirChildren: tLoad.loadDirChildren,
            reloadBranch: tLoad.reloadBranch,
            ensurePathLoaded: tLoad.ensurePathLoaded,
            expandDirNode: tLoad.expandDirNode,
            whenRestored: function (h) {
                return (h && sState.restorationPromises.get(h)) || Promise.resolve();
            }
        }, { tier: 'core' });
    }

    function expandAncestorsFor(tr, target) {
        var anc = target.parentElement ? target.parentElement.closest('[data-j0-tree-node]') : null;
        while (anc && tr.contains(anc)) {
            if (anc.getAttribute('data-j0-node-type') === 'dir') {
                anc.setAttribute('data-j0-collapsed', 'false');
                var c = anc.querySelector(':scope > .j0ui-tree-row [data-j0-tree-toggle]');
                if (c) {
                    c.textContent = '\u25BE';
                }
            }
            anc = anc.parentElement ? anc.parentElement.closest('[data-j0-tree-node]') : null;
        }
    }

    async function onTreeSwapped(host, selectRel) {
        var tr = host.querySelector('[data-j0-tree-root]');
        if (tr) {
            tRec.fileBoxesCache.delete(tr);
        }
        await sState.restoreExpandedState(host, searchOps);
        if (!tr) {
            return;
        }
        tr.querySelectorAll('.j0ui-tree-row').forEach(function (r) { r.setAttribute('tabindex', '-1'); });
        var target = selectRel !== '' ? await tLoad.ensurePathLoaded(host, selectRel) : null;
        if (target) {
            expandAncestorsFor(tr, target);
            sState.saveExpandedState(host);
            tRec.syncCollapseButton(host);
            tDom.selectAndFocusTreeNode(host, target, true);
            return;
        }
        tDom.syncRovingTabindex(tr, null);
        tDom.emitTreeChanged();
    }

    document.addEventListener('click', function (ev) { tEvt.handleTreeClick(ev, applyTreeSearch); });
    document.addEventListener('change', tEvt.handleTreeChange);
    document.addEventListener('keydown', tEvt.handleTreeKey);

    if (root.j0 && root.j0.bus && typeof root.j0.bus.on === 'function') {
        root.j0.bus.on('ai0:tree:reload-branch', function (p) {
            var rel = p && typeof p.rel === 'string' ? p.rel : '';
            document.querySelectorAll('[data-j0-tree-host]').forEach(function (h) { tLoad.reloadBranch(h, rel); });
        });
        root.j0.bus.on('j0:tree:reconcile', function () {
            document.querySelectorAll('[data-j0-tree-host]').forEach(tRec.reconcileTree);
            tDom.emitTreeChanged();
        });
        root.j0.bus.on('ai0:files:search', function (p) {
            var q = p && typeof p.query === 'string' ? p.query : '';
            document.querySelectorAll('[data-j0-tree-host]').forEach(function (h) { applyTreeSearch(h, q); });
        });
        root.j0.bus.on('ai0:tree:swapped', function (p) {
            var sRel = p && typeof p.selectRel === 'string' ? p.selectRel : '';
            document.querySelectorAll('[data-j0-tree-host]').forEach(function (h) { onTreeSwapped(h, sRel); });
        });
    }

    var bootQuery = (typeof URLSearchParams !== 'undefined' && root.location) ? (new URLSearchParams(root.location.search).get('q') || '') : '';
    document.querySelectorAll('[data-j0-tree-host]').forEach(function (host) {
        tRec.reconcileTree(host);
        var tr = host.querySelector('[data-j0-tree-root]');
        var rPane = host.querySelector('[data-j0-root-pane]');
        if (tr) {
            tr.querySelectorAll('.j0ui-tree-row').forEach(function (r) { r.setAttribute('tabindex', '-1'); });
            tDom.syncRovingTabindex(tr, null);
            if (rPane) {
                tr.addEventListener('scroll', function () {
                    rPane.setAttribute('data-j0-scrolled', tr.scrollTop > 2 ? 'true' : 'false');
                }, { passive: true });
            }
        }
        var pBoot = (async function () {
            await sState.restoreExpandedState(host, searchOps);
            if (bootQuery !== '') {
                applyTreeSearch(host, bootQuery);
                return;
            }
            var kv = (root.j0 && root.j0.vfs && typeof root.j0.vfs.kv === 'function') ? root.j0.vfs.kv() : null;
            var vMode = kv ? kv.get('ai0_files_view_mode', 'tree') : 'tree';
            var savedRel = (vMode !== 'columns' && kv) ? kv.get(sState.selKey(host), '') : '';
            var selNode = savedRel ? tDom.findDirectNodeByRel(host, savedRel) : null;
            if (selNode && tDom.getVisibleTreeNodes(tr).includes(selNode)) {
                document.querySelectorAll('.j0ui-tree-node--selected').forEach(function (el) { el.classList.remove('j0ui-tree-node--selected'); });
                selNode.classList.add('j0ui-tree-node--selected');
                tDom.syncRovingTabindex(tr, selNode);
                if (root.j0 && root.j0.bus) {
                    root.j0.bus.emit('j0:tree:select', {
                        path: savedRel,
                        name: selNode.getAttribute('data-j0-node-name') || '',
                        type: selNode.getAttribute('data-j0-node-type') || 'file'
                    });
                }
            }
        })();
        sState.restorationPromises.set(host, pBoot);
    });
})();