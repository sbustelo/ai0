// PATH: ai0/ui/modules/0020-tree-browser--ui-widget/j0020-tree-browser.js
(function () {
    'use strict';

    var root = typeof globalThis !== 'undefined' ? globalThis : {};
    if (typeof document === 'undefined' || !root.ai0 || !root.ai0._treeSearchState || !root.ai0._treeReconcile) {
        return;
    }

    var sState = root.ai0._treeSearchState;
    var tRec = root.ai0._treeReconcile;
    var pendingLoads = new WeakMap();
    var lastCheckedByHost = new WeakMap();

    function emitTreeChanged() {
        if (root.j0 && root.j0.bus) { root.j0.bus.emit('j0:tree:changed', {}); }
    }

    function appendRowControls(li, item, hasChildren, rawRel, rawName, excluded) {
        var row = document.createElement('div');
        row.className = 'j0ui-tree-row';
        row.setAttribute('tabindex', '-1');
        if (hasChildren) {
            var caret = document.createElement('button');
            caret.type = 'button';
            caret.className = 'j0ui-tree-caret';
            caret.setAttribute('data-j0-tree-toggle', '');
            caret.textContent = '\u25B8';
            row.appendChild(caret);
        } else {
            var sp = document.createElement('span');
            sp.className = 'j0ui-tree-caret-spacer';
            row.appendChild(sp);
        }
        var cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.setAttribute('data-j0-tree-check', '');
        if (!(item.is_dir) || item.heavy || hasChildren) { cb.name = 'selected_files[]'; }
        cb.value = rawRel;
        cb.checked = !excluded;
        var lbl = document.createElement('span');
        lbl.className = 'j0ui-tree-label';
        lbl.setAttribute('data-j0-tree-select', '');
        lbl.setAttribute('title', rawName);
        var menuBtn = document.createElement('button');
        menuBtn.type = 'button';
        menuBtn.className = 'j0ui-row-menu-trigger';
        menuBtn.setAttribute('data-j0-row-menu-trigger', '');
        menuBtn.setAttribute('aria-label', 'Item actions');
        menuBtn.textContent = '\u25BE';
        row.append(cb, lbl, menuBtn);
        li.appendChild(row);
    }

    function buildLazyTreeNodeEl(item, parentForceState) {
        var isDir = Boolean(item.is_dir);
        var hasChildren = isDir && Boolean(item.has_children);
        var rawName = String(item.name || '');
        var rawRel = String(item.rel || '');
        var excluded = parentForceState !== null ? !parentForceState : Boolean(item.excluded);
        var li = document.createElement('li');
        li.className = 'j0ui-tree-node';
        var attrMap = {
            'data-j0-label-color': item.color ? String(item.color) : '',
            'data-j0-project-root': item.is_project_root ? 'true' : '',
            'data-j0-symlink': item.is_symlink ? 'true' : '',
            'data-j0-os-hidden': item.os_hidden ? 'true' : '',
            'data-j0-dimmed': (rawName.startsWith('_') || rawName.startsWith('.')) ? 'true' : '',
            'data-j0-has': item.has ? String(item.has) : '',
            'data-j0-custom-icon': item.custom_icon ? String(item.custom_icon) : '',
            'data-j0-custom-icon-frame': item.custom_icon_frame ? String(item.custom_icon_frame) : '',
            'data-j0-custom-icon-transform': item.custom_icon_transform ? JSON.stringify(item.custom_icon_transform) : '',
            'data-j0-custom-icon-box': item.custom_icon_box ? JSON.stringify(item.custom_icon_box) : '',
            'data-j0-custom-icon-tint': item.custom_icon_tint ? JSON.stringify(item.custom_icon_tint) : '',
            'data-j0-note': item.note ? String(item.note) : ''
        };
        Object.keys(attrMap).forEach(function (k) { if (attrMap[k]) { li.setAttribute(k, attrMap[k]); } });
        li.setAttribute('data-j0-tree-node', '');
        li.setAttribute('data-j0-node-type', isDir ? 'dir' : 'file');
        li.setAttribute('data-j0-node-path', rawRel);
        li.setAttribute('data-j0-node-name', rawName);
        li.setAttribute('data-j0-cat', String(item.cat || 'none'));
        li.setAttribute('data-j0-excluded', excluded ? 'true' : 'false');
        li.setAttribute('data-j0-loaded', hasChildren ? 'false' : 'true');
        li.setAttribute('data-j0-collapsed', 'true');
        appendRowControls(li, item, hasChildren, rawRel, rawName, excluded);
        if (hasChildren) {
            var ul = document.createElement('ul');
            ul.className = 'j0ui-tree-branch';
            li.appendChild(ul);
        }
        return li;
    }

    async function fetchBranchItems(apiUrl, browseRoot, relPath) {
        var body = JSON.stringify({ op: 'list_dir', browse_root: browseRoot, rel_path: relPath });
        var data = await (await fetch(apiUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body })).json();
        return (data && data.ok && Array.isArray(data.items)) ? data.items : null;
    }

    function populateBranchItems(ulEl, items, forceState) {
        ulEl.textContent = '';
        var frag = document.createDocumentFragment();
        items.forEach(function (it) { frag.appendChild(buildLazyTreeNodeEl(it, forceState)); });
        ulEl.appendChild(frag);
        if (root.j0 && root.j0.services && root.j0.services.treeSsotHydrator) {
            root.j0.services.treeSsotHydrator.hydrateAllTrees(false);
        }
    }

    async function loadDirChildren(host, dirNode) {
        if (!host || !dirNode || dirNode.getAttribute('data-j0-loaded') !== 'false') { return true; }
        if (pendingLoads.has(dirNode)) { return pendingLoads.get(dirNode); }
        var apiUrl = host.getAttribute('data-j0-api-url') || '';
        if (!apiUrl) { dirNode.setAttribute('data-j0-loaded', 'true'); return false; }
        var task = (async function () {
            try {
                var items = await fetchBranchItems(apiUrl, host.getAttribute('data-j0-tree-root-key') || '', dirNode.getAttribute('data-j0-node-path') || '');
                if (!items) { return false; }
                var branch = dirNode.querySelector(':scope > .j0ui-tree-branch') || document.createElement('ul');
                if (!branch.parentNode) { branch.className = 'j0ui-tree-branch'; dirNode.appendChild(branch); }
                var parentCb = dirNode.querySelector(':scope > .j0ui-tree-row [data-j0-tree-check]');
                var fState = (dirNode.getAttribute('data-j0-user-toggled') === 'true' && parentCb) ? Boolean(parentCb.checked) : null;
                populateBranchItems(branch, items, fState);
                if (parentCb) { parentCb.removeAttribute('name'); }
                dirNode.setAttribute('data-j0-loaded', 'true');
                var tr = host.querySelector('[data-j0-tree-root]');
                if (tr) { tRec.fileBoxesCache.delete(tr); }
                tRec.reconcileAncestors(host, dirNode);
                if (root.j0 && root.j0.bus) { root.j0.bus.emit('ai0:tree:branch-loaded', { rel: dirNode.getAttribute('data-j0-node-path') || '', dirNode: dirNode }); }
                return true;
            } catch (err) { return false; } finally { pendingLoads.delete(dirNode); }
        })();
        pendingLoads.set(dirNode, task);
        return task;
    }

    async function reloadBranch(host, branchRel) {
        var apiUrl = host ? (host.getAttribute('data-j0-api-url') || '') : '';
        if (!host || !apiUrl) { return false; }
        var cleanRel = String(branchRel || '').replace(/^\/+|\/+$/g, '');
        var dirNode = cleanRel === '' ? null : (Array.from(host.querySelectorAll('[data-j0-tree-node][data-j0-node-type="dir"]')).find(function (n) {
            return (n.getAttribute('data-j0-node-path') || '') === cleanRel;
        }) || null);
        var targetUl = cleanRel === '' ? host.querySelector('[data-j0-tree-root]') : (dirNode ? dirNode.querySelector(':scope > .j0ui-tree-branch') : null);
        if (!targetUl && dirNode) { targetUl = document.createElement('ul'); targetUl.className = 'j0ui-tree-branch'; dirNode.appendChild(targetUl); }
        if (!targetUl) { return false; }
        try {
            var items = await fetchBranchItems(apiUrl, host.getAttribute('data-j0-tree-root-key') || '', cleanRel);
            if (!items) { return false; }
            populateBranchItems(targetUl, items, null);
            if (dirNode) { dirNode.setAttribute('data-j0-loaded', 'true'); }
            var tr = host.querySelector('[data-j0-tree-root]');
            if (tr) { tRec.fileBoxesCache.delete(tr); }
            tRec.reconcileTree(host);
            syncRovingTabindex(tr, null);
            emitTreeChanged();
            return true;
        } catch (err) { return false; }
    }

    function findDirectNodeByRel(host, relPath) {
        if (!host || !relPath) { return null; }
        return Array.from(host.querySelectorAll('[data-j0-tree-root] [data-j0-tree-node]')).find(function (n) {
            return (n.getAttribute('data-j0-node-path') || '') === relPath;
        }) || null;
    }

    async function ensurePathLoaded(host, relPath) {
        var parts = String(relPath || '').trim().split('/').filter(Boolean);
        var acc = '';
        var curNode = null;
        for (var i = 0; i < parts.length; i++) {
            acc = acc === '' ? parts[i] : (acc + '/' + parts[i]);
            curNode = findDirectNodeByRel(host, acc);
            if (!curNode) { return null; }
            if (i < parts.length - 1 && curNode.getAttribute('data-j0-node-type') === 'dir' && curNode.getAttribute('data-j0-loaded') === 'false') {
                await loadDirChildren(host, curNode);
            }
        }
        return curNode;
    }

    async function expandDirNode(host, node) {
        if (!host || !node || node.getAttribute('data-j0-node-type') !== 'dir') { return false; }
        var caret = node.querySelector(':scope > .j0ui-tree-row [data-j0-tree-toggle]');
        if (!caret) { return false; }
        if (node.getAttribute('data-j0-loaded') === 'false') {
            node.setAttribute('data-j0-collapsed', 'false');
            caret.textContent = '\u25BE';
            await loadDirChildren(host, node);
        }
        var branch = node.querySelector(':scope > .j0ui-tree-branch');
        var hasKids = Boolean(branch && branch.children.length > 0);
        node.setAttribute('data-j0-collapsed', hasKids ? 'false' : 'true');
        caret.textContent = hasKids ? '\u25BE' : '\u25B8';
        return hasKids;
    }

    function getVisibleTreeNodes(treeRoot) {
        var result = [];
        var walk = function (ulEl) {
            if (!ulEl) { return; }
            Array.from(ulEl.children).forEach(function (li) {
                if (!li.hasAttribute('data-j0-tree-node')) { return; }
                if (['true'].includes(li.getAttribute('data-j0-hidden')) || ['true'].includes(li.getAttribute('data-j0-view-hidden')) || ['true'].includes(li.getAttribute('data-j0-search-hidden'))) { return; }
                result.push(li);
                if (li.getAttribute('data-j0-node-type') === 'dir' && li.getAttribute('data-j0-collapsed') === 'false') { walk(li.querySelector(':scope > .j0ui-tree-branch')); }
            });
        };
        walk(treeRoot);
        return result;
    }

    function syncRovingTabindex(treeRoot, activeNode) {
        if (!treeRoot) { return; }
        treeRoot.querySelectorAll('.j0ui-tree-row[tabindex]').forEach(function (r) { r.setAttribute('tabindex', '-1'); });
        var target = activeNode || treeRoot.querySelector('.j0ui-tree-node--selected') || getVisibleTreeNodes(treeRoot)[0] || null;
        var row = target ? target.querySelector(':scope > .j0ui-tree-row') : null;
        if (row) { row.setAttribute('tabindex', '0'); }
    }

    function selectAndFocusTreeNode(host, node, smoothCenter) {
        if (!node) { return; }
        var treeRoot = host.querySelector('[data-j0-tree-root]');
        document.querySelectorAll('.j0ui-tree-node--selected').forEach(function (el) { el.classList.remove('j0ui-tree-node--selected'); });
        node.classList.add('j0ui-tree-node--selected');
        sState.saveSelectedState(host, node.getAttribute('data-j0-node-path') || '');
        syncRovingTabindex(treeRoot, node);
        var row = node.querySelector(':scope > .j0ui-tree-row');
        if (row) {
            row.focus({ preventScroll: true });
            if (row.scrollIntoView) { row.scrollIntoView(smoothCenter ? { behavior: 'smooth', block: 'center', inline: 'nearest' } : { block: 'nearest', inline: 'nearest' }); }
        }
        if (root.j0 && root.j0.bus) {
            root.j0.bus.emit('j0:tree:select', { path: node.getAttribute('data-j0-node-path') || '', name: node.getAttribute('data-j0-node-name') || '', type: node.getAttribute('data-j0-node-type') || 'file' });
        }
    }

    var searchOps = {
        reconcile: tRec.reconcileTree, syncCollapse: tRec.syncCollapseButton, syncSearchCheckboxes: tRec.syncSearchCheckboxes,
        ensurePathLoaded: ensurePathLoaded, expandDirNode: expandDirNode, loadDirChildren: loadDirChildren,
        applySearch: function (h, q) { applyTreeSearch(h, q, searchOps); }
    };
    function applyTreeSearch(host, q) { sState.applyTreeSearch(host, q, searchOps); }

    root.j0 = root.j0 || {};
    root.j0.services = root.j0.services || {};
    root.j0.services.treeLoader = {
        loadDirChildren: loadDirChildren, reloadBranch: reloadBranch, ensurePathLoaded: ensurePathLoaded,
        expandDirNode: expandDirNode, whenRestored: function (h) { return (h && sState.restorationPromises.get(h)) || Promise.resolve(); }
    };

    function setSearchMatchesChecked(host, checked) {
        host.querySelectorAll('[data-j0-tree-node][data-j0-search-hit="true"]').forEach(function (node) {
            node.setAttribute('data-j0-excluded', checked ? 'false' : 'true');
            node.querySelectorAll('[data-j0-tree-check]').forEach(function (cb) { cb.checked = checked; cb.indeterminate = false; });
        });
        tRec.reconcileTree(host);
        emitTreeChanged();
    }

    function handleTreeClick(event) {
        var cb = event.target.closest('[data-j0-tree-check]');
        if (cb) {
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
                        if (n) { n.setAttribute('data-j0-excluded', prev.checked ? 'false' : 'true'); }
                    }
                    tRec.reconcileTree(host);
                    emitTreeChanged();
                    return;
                }
            }
            lastCheckedByHost.set(host, cb);
            return;
        }
        var selEl = event.target.closest('[data-j0-tree-select]');
        if (selEl && selEl.closest('[data-j0-tree-node]')) { selectAndFocusTreeNode(selEl.closest('[data-j0-tree-host]') || document, selEl.closest('[data-j0-tree-node]')); return; }
        var caret = event.target.closest('[data-j0-tree-toggle]');
        if (caret && caret.closest('[data-j0-tree-node]')) {
            var cNode = caret.closest('[data-j0-tree-node]');
            var cHost = caret.closest('[data-j0-tree-host]') || document;
            var br = cNode.querySelector(':scope > .j0ui-tree-branch');
            if (cNode.getAttribute('data-j0-collapsed') === 'false' && br && br.children.length > 0) {
                cNode.setAttribute('data-j0-collapsed', 'true'); caret.textContent = '\u25B8'; tRec.syncCollapseButton(cHost); sState.saveExpandedState(cHost);
            } else { expandDirNode(cHost, cNode).then(function () { tRec.syncCollapseButton(cHost); sState.saveExpandedState(cHost); }); }
            return;
        }
        var fBtn = event.target.closest('[data-j0-action="toggle-excluded-only"]');
        if (fBtn) {
            var fHost = fBtn.closest('[data-j0-tree-host]') || document;
            var fTree = fHost.querySelector('[data-j0-tree-root]');
            if (fTree) {
                var nextF = fBtn.getAttribute('data-j0-active') !== 'true';
                fBtn.setAttribute('data-j0-active', nextF ? 'true' : 'false');
                fBtn.classList.toggle('j0ui-btn--active', nextF);
                tRec.updateExcludedFilter(fTree, nextF);
                tRec.syncCollapseButton(fHost);
            }
            return;
        }
        if (event.target.closest('[data-j0-action="clear-tree-search"]')) {
            var qHost = event.target.closest('[data-j0-tree-host]') || document;
            applyTreeSearch(qHost, '');
            var url = new URL(root.location.href);
            if (url.searchParams.has('q')) { url.searchParams.delete('q'); root.history.replaceState(null, '', url.toString()); }
            if (root.j0 && root.j0.bus) { root.j0.bus.emit('ai0:omnibar:clear', {}); }
            return;
        }
        var allBtn = event.target.closest('[data-j0-action="tree-toggle-all"]');
        if (allBtn) {
            var aHost = allBtn.closest('[data-j0-tree-host]') || document;
            if (allBtn.getAttribute('data-j0-collapsed-state') !== 'true') {
                aHost.querySelectorAll('[data-j0-tree-node][data-j0-node-type="dir"]').forEach(function (n) {
                    var c = n.querySelector(':scope > .j0ui-tree-row [data-j0-tree-toggle]');
                    if (c) { n.setAttribute('data-j0-collapsed', 'true'); c.textContent = '\u25B8'; }
                });
                tRec.syncCollapseButton(aHost); sState.saveExpandedState(aHost);
            } else {
                var visDirs = getVisibleTreeNodes(aHost.querySelector('[data-j0-tree-root]')).filter(function (n) { return n.getAttribute('data-j0-node-type') === 'dir'; });
                Promise.all(visDirs.map(function (n) { return expandDirNode(aHost, n); })).then(function () { tRec.syncCollapseButton(aHost); sState.saveExpandedState(aHost); });
            }
            return;
        }
        var rBar = event.target.closest('.j0ui-tree-toolbar--root');
        if (rBar && !event.target.closest('button, input, a, select')) {
            document.querySelectorAll('.j0ui-tree-node--selected').forEach(function (el) { el.classList.remove('j0ui-tree-node--selected'); });
            sState.saveSelectedState(rBar.closest('[data-j0-tree-host]') || document, '');
            if (root.j0 && root.j0.bus) { root.j0.bus.emit('j0:tree:select', { path: '', name: '', type: 'dir' }); }
        }
    }

    function handleTreeChange(event) {
        var sCb = event.target.closest('[data-j0-search-check-all], [data-j0-search-dd-check]');
        if (sCb) { setSearchMatchesChecked(sCb.closest('[data-j0-tree-host]') || document.querySelector('[data-j0-tree-host]') || document, sCb.checked); return; }
        var mCb = event.target.closest('[data-j0-tree-check-all]');
        if (mCb) {
            var mHost = mCb.closest('[data-j0-tree-host]') || document;
            mCb.indeterminate = false;
            if (mHost.getAttribute('data-j0-search-active') === 'true') { setSearchMatchesChecked(mHost, mCb.checked); return; }
            mHost.querySelectorAll('[data-j0-tree-node]').forEach(function (n) {
                n.setAttribute('data-j0-excluded', mCb.checked ? 'false' : 'true');
                var b = n.querySelector(':scope > .j0ui-tree-row [data-j0-tree-check]');
                if (b) { b.checked = mCb.checked; b.indeterminate = false; }
            });
            tRec.reconcileTree(mHost); emitTreeChanged(); return;
        }
        var box = event.target.closest('[data-j0-tree-check]');
        if (!box) { return; }
        var host = box.closest('[data-j0-tree-host]') || document;
        var node = box.closest('[data-j0-tree-node]');
        if (!node) { tRec.reconcileTree(host); emitTreeChanged(); return; }
        var excl = box.checked ? 'false' : 'true';
        box.indeterminate = false;
        node.setAttribute('data-j0-user-toggled', 'true');
        node.setAttribute('data-j0-excluded', excl);
        node.querySelectorAll('[data-j0-tree-node]').forEach(function (dn) {
            dn.setAttribute('data-j0-excluded', excl);
            var dcb = dn.querySelector(':scope > .j0ui-tree-row [data-j0-tree-check]');
            if (dcb) { dcb.checked = box.checked; dcb.indeterminate = false; }
        });
        tRec.reconcileAncestors(host, node);
        emitTreeChanged();
    }

    function handleTreeKey(event) {
        if (['INPUT', 'TEXTAREA', 'SELECT'].includes(event.target.tagName)) { return; }
        var tr = event.target.closest ? event.target.closest('[data-j0-tree-root]') : null;
        if (!tr || tr.getAttribute('data-j0-hidden') === 'true') { return; }
        var host = tr.closest('[data-j0-tree-host]') || document;
        var vis = getVisibleTreeNodes(tr);
        if (vis.length === 0) { return; }
        var cur = (event.target.closest && event.target.closest('[data-j0-tree-node]')) || tr.querySelector('.j0ui-tree-node--selected') || vis[0];
        var idx = vis.indexOf(cur);
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            var step = event.key === 'ArrowDown' ? (idx + 1) % vis.length : (idx - 1 + vis.length) % vis.length;
            selectAndFocusTreeNode(host, vis[step]);
        } else if (event.key === 'ArrowRight' && cur && cur.getAttribute('data-j0-node-type') === 'dir') {
            if (cur.getAttribute('data-j0-collapsed') === 'true') { event.preventDefault(); expandDirNode(host, cur).then(function () { tRec.syncCollapseButton(host); sState.saveExpandedState(host); selectAndFocusTreeNode(host, cur); }); }
            else { var nxt = getVisibleTreeNodes(tr)[getVisibleTreeNodes(tr).indexOf(cur) + 1]; if (nxt && cur.contains(nxt)) { event.preventDefault(); selectAndFocusTreeNode(host, nxt); } }
        } else if (event.key === 'ArrowLeft' && cur) {
            var caret = cur.querySelector(':scope > .j0ui-tree-row [data-j0-tree-toggle]');
            if (cur.getAttribute('data-j0-node-type') === 'dir' && caret && cur.getAttribute('data-j0-collapsed') === 'false') { event.preventDefault(); cur.setAttribute('data-j0-collapsed', 'true'); caret.textContent = '\u25B8'; tRec.syncCollapseButton(host); sState.saveExpandedState(host); selectAndFocusTreeNode(host, cur); }
            else { var pNode = cur.parentElement ? cur.parentElement.closest('[data-j0-tree-node]') : null; if (pNode && tr.contains(pNode)) { event.preventDefault(); selectAndFocusTreeNode(host, pNode); } }
        } else if (event.key === 'Enter' && cur) {
            var rel = cur.getAttribute('data-j0-node-path') || '';
            if (!rel) { return; }
            event.preventDefault();
            if (cur.getAttribute('data-j0-node-type') === 'file' && root.j0 && root.j0.bus) { root.j0.bus.emit('ai0:file:open-editor', { rel: rel }); }
            else if (cur.getAttribute('data-j0-node-type') === 'dir' && cur.querySelector('.j0ui-tree-row')) { cur.querySelector('.j0ui-tree-row').dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true })); }
        } else if (event.key === ' ' && cur && event.target.tagName !== 'BUTTON') {
            var cb = cur.querySelector(':scope > .j0ui-tree-row [data-j0-tree-check]');
            if (cb) { event.preventDefault(); cb.checked = !cb.checked; cb.indeterminate = false; cb.dispatchEvent(new Event('change', { bubbles: true })); }
        }
    }

    async function onTreeSwapped(host, selectRel) {
        var tr = host.querySelector('[data-j0-tree-root]');
        if (tr) { tRec.fileBoxesCache.delete(tr); }
        await sState.restoreExpandedState(host, searchOps);
        if (!tr) { return; }
        tr.querySelectorAll('.j0ui-tree-row').forEach(function (r) { r.setAttribute('tabindex', '-1'); });
        var target = selectRel !== '' ? await ensurePathLoaded(host, selectRel) : null;
        if (target) {
            var anc = target.parentElement ? target.parentElement.closest('[data-j0-tree-node]') : null;
            while (anc && tr.contains(anc)) {
                if (anc.getAttribute('data-j0-node-type') === 'dir') { anc.setAttribute('data-j0-collapsed', 'false'); var c = anc.querySelector(':scope > .j0ui-tree-row [data-j0-tree-toggle]'); if (c) { c.textContent = '\u25BE'; } }
                anc = anc.parentElement ? anc.parentElement.closest('[data-j0-tree-node]') : null;
            }
            sState.saveExpandedState(host); tRec.syncCollapseButton(host); selectAndFocusTreeNode(host, target, true); return;
        }
        syncRovingTabindex(tr, null); emitTreeChanged();
    }

    document.addEventListener('click', handleTreeClick);
    document.addEventListener('change', handleTreeChange);
    document.addEventListener('keydown', handleTreeKey);
    if (root.j0 && root.j0.bus && typeof root.j0.bus.on === 'function') {
        root.j0.bus.on('ai0:tree:reload-branch', function (p) { document.querySelectorAll('[data-j0-tree-host]').forEach(function (h) { reloadBranch(h, p && typeof p.rel === 'string' ? p.rel : ''); }); });
        root.j0.bus.on('j0:tree:reconcile', function () { document.querySelectorAll('[data-j0-tree-host]').forEach(tRec.reconcileTree); emitTreeChanged(); });
        root.j0.bus.on('ai0:files:search', function (p) { document.querySelectorAll('[data-j0-tree-host]').forEach(function (h) { applyTreeSearch(h, p && typeof p.query === 'string' ? p.query : ''); }); });
        root.j0.bus.on('ai0:tree:swapped', function (p) { var sRel = p && typeof p.selectRel === 'string' ? p.selectRel : ''; document.querySelectorAll('[data-j0-tree-host]').forEach(function (h) { onTreeSwapped(h, sRel); }); });
    }

    var bootQuery = (typeof URLSearchParams !== 'undefined' && root.location) ? (new URLSearchParams(root.location.search).get('q') || '') : '';
    document.querySelectorAll('[data-j0-tree-host]').forEach(function (host) {
        tRec.reconcileTree(host);
        var tr = host.querySelector('[data-j0-tree-root]');
        var rPane = host.querySelector('[data-j0-root-pane]');
        if (tr) {
            tr.querySelectorAll('.j0ui-tree-row').forEach(function (r) { r.setAttribute('tabindex', '-1'); });
            syncRovingTabindex(tr, null);
            if (rPane) { tr.addEventListener('scroll', function () { rPane.setAttribute('data-j0-scrolled', tr.scrollTop > 2 ? 'true' : 'false'); }, { passive: true }); }
        }
        var pBoot = (async function () {
            await sState.restoreExpandedState(host, searchOps);
            if (bootQuery !== '') { applyTreeSearch(host, bootQuery); return; }
            var vMode = (root.j0 && root.j0.vfs && root.j0.vfs.get) ? root.j0.vfs.get('ai0_files_view_mode', 'tree') : 'tree';
            var savedRel = (vMode !== 'columns' && root.j0 && root.j0.vfs && root.j0.vfs.get) ? root.j0.vfs.get(sState.selKey(host), '') : '';
            var selNode = savedRel ? findDirectNodeByRel(host, savedRel) : null;
            if (selNode && getVisibleTreeNodes(tr).includes(selNode)) {
                document.querySelectorAll('.j0ui-tree-node--selected').forEach(function (el) { el.classList.remove('j0ui-tree-node--selected'); });
                selNode.classList.add('j0ui-tree-node--selected');
                syncRovingTabindex(tr, selNode);
                if (root.j0 && root.j0.bus) { root.j0.bus.emit('j0:tree:select', { path: savedRel, name: selNode.getAttribute('data-j0-node-name') || '', type: selNode.getAttribute('data-j0-node-type') || 'file' }); }
            }
        })();
        sState.restorationPromises.set(host, pBoot);
    });
})();