// PATH: ai0/ui/modules/0025-miller-columns--ui-widget/j0025-miller-columns.js
(function () {
    'use strict';

    var root = typeof globalThis !== 'undefined' ? globalThis : {};
    if (typeof document === 'undefined' || !root.ai0 || !root.ai0._millerResizer || !root.ai0._millerColumnBuild) {
        return;
    }

    var VFS_VIEW_MODE_KEY = 'ai0_files_view_mode';
    var createColumnResizer = root.ai0._millerResizer.createColumnResizer;
    var drillToRoot = root.ai0._millerResizer.drillToRoot;
    var buildColumn = root.ai0._millerColumnBuild.buildColumn;

    function createMillerState(workspaceEl, treeRoot, millerHost, expandBtn, rootPane) {
        var st = { mode: 'tree', path: [], restoring: false, widths: new Map(), backing: new WeakMap(), lastChecked: new WeakMap(), index: null };
        var rk = workspaceEl.getAttribute('data-j0-tree-root-key') || 'default';
        var ensureIndex = function () {
            if (!st.index) {
                st.index = new Map();
                treeRoot.querySelectorAll('[data-j0-tree-node]').forEach(function (n) {
                    var p = n.getAttribute('data-j0-node-path');
                    if (p) { st.index.set(p, n); }
                });
            }
            return st.index;
        };
        var savePath = function () {
            if (st.restoring || !root.j0 || !root.j0.vfs || typeof root.j0.vfs.set !== 'function') { return; }
            root.j0.vfs.set('ai0_miller_path::' + rk, JSON.stringify(st.path));
            root.j0.vfs.set('ai0_tree_selected::' + rk, st.path.length > 0 ? (st.path[st.path.length - 1] || '') : '');
        };
        return {
            workspaceEl: workspaceEl, treeRoot: treeRoot, millerHost: millerHost, expandBtn: expandBtn, rootPane: rootPane, st: st,
            invalidateIndex: function () { st.index = null; },
            findNode: function (rel) { return rel ? (ensureIndex().get(rel) || null) : null; },
            savePath: savePath,
            pathKey: function () { return 'ai0_miller_path::' + rk; },
            expKey: function () { return 'ai0_tree_expanded::' + rk; }
        };
    }

    function buildChainFromNode(treeRoot, nodeEl) {
        var chain = [];
        var cur = nodeEl;
        while (cur && treeRoot.contains(cur)) {
            var rel = cur.getAttribute('data-j0-node-path') || '';
            if (rel) { chain.unshift(rel); }
            cur = cur.parentElement ? cur.parentElement.closest('[data-j0-tree-node]') : null;
        }
        return chain;
    }

    function revealPathInTree(ctx, relPath) {
        var target = ctx.findNode(relPath);
        if (!target) { return; }
        var cur = target;
        while (cur && ctx.treeRoot.contains(cur)) {
            if (cur.getAttribute('data-j0-node-type') === 'dir') {
                cur.setAttribute('data-j0-collapsed', 'false');
                var caret = cur.querySelector(':scope > .j0ui-tree-row [data-j0-tree-toggle]');
                if (caret) { caret.textContent = '\u25BE'; }
            }
            cur = cur.parentElement ? cur.parentElement.closest('[data-j0-tree-node]') : null;
        }
        document.querySelectorAll('.j0ui-tree-node--selected').forEach(function (el) { el.classList.remove('j0ui-tree-node--selected'); });
        target.classList.add('j0ui-tree-node--selected');
        if (root.j0 && root.j0.vfs && typeof root.j0.vfs.set === 'function') {
            var expanded = [];
            ctx.treeRoot.querySelectorAll('[data-j0-tree-node][data-j0-node-type="dir"][data-j0-collapsed="false"]').forEach(function (n) {
                var b = n.querySelector(':scope > .j0ui-tree-branch');
                var p = n.getAttribute('data-j0-node-path');
                if (p && b && b.children.length > 0) { expanded.push(p); }
            });
            root.j0.vfs.set(ctx.expKey(), JSON.stringify(expanded));
        }
        if (root.j0 && root.j0.services && root.j0.services.treeSsotHydrator) {
            root.j0.services.treeSsotHydrator.hydrateAllTrees(false);
        }
        var row = target.querySelector(':scope > .j0ui-tree-row') || target;
        if (typeof row.scrollIntoView === 'function') { row.scrollIntoView({ block: 'center', inline: 'nearest' }); }
    }

    function renderAllColumns(ctx, onSelectNode, onEmptyColClick) {
        if (ctx.st.mode !== 'columns') { return; }
        ctx.millerHost.textContent = '';
        var colCtx = {
            colWidths: ctx.st.widths, activePath: ctx.st.path, rowBackingMap: ctx.st.backing,
            lastCheckedByCol: ctx.st.lastChecked, onSelectNode: onSelectNode, onEmptyColClick: onEmptyColClick
        };
        var color = ctx.rootPane ? (ctx.rootPane.getAttribute('data-j0-label-color') || '') : '';
        var dimmed = false;
        var col0 = buildColumn(0, ctx.treeRoot, color, dimmed, '', colCtx);
        ctx.millerHost.append(col0, createColumnResizer(col0, 0, ctx.st.widths));
        for (var i = 0; i < ctx.st.path.length; i++) {
            var nodeEl = ctx.findNode(ctx.st.path[i]);
            if (!nodeEl || nodeEl.getAttribute('data-j0-node-type') !== 'dir') { break; }
            color = nodeEl.getAttribute('data-j0-label-color') || color;
            dimmed = dimmed || nodeEl.getAttribute('data-j0-dimmed') === 'true';
            var nextCol = buildColumn(i + 1, nodeEl.querySelector(':scope > .j0ui-tree-branch'), color, dimmed, ctx.st.path[i], colCtx);
            ctx.millerHost.append(nextCol, createColumnResizer(nextCol, i + 1, ctx.st.widths));
        }
    }

    function stepMillerKey(ctx, event, onSelectNode, onEmptyColClick) {
        var row = (event.target.closest && event.target.closest('.j0ui-miller-row')) || ctx.millerHost.querySelector('.j0ui-miller-row--active');
        if (!row) {
            var first = ctx.millerHost.querySelector('[data-j0-miller-col="0"] .j0ui-miller-row');
            if (first && ['ArrowDown', 'ArrowUp', 'ArrowRight'].includes(event.key)) { event.preventDefault(); first.click(); }
            return;
        }
        var colEl = row.closest('.j0ui-miller-col');
        var colIdx = parseInt(colEl.getAttribute('data-j0-miller-col') || '0', 10);
        var rows = Array.from(colEl.querySelectorAll('.j0ui-miller-row'));
        var idx = rows.indexOf(row);
        if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && ((event.key === 'ArrowDown' && idx < rows.length - 1) || (event.key === 'ArrowUp' && idx > 0))) {
            event.preventDefault();
            var nextIdx = event.key === 'ArrowDown' ? idx + 1 : idx - 1;
            rows[nextIdx].click();
            var fRow = ctx.millerHost.querySelectorAll('[data-j0-miller-col="' + colIdx + '"] .j0ui-miller-row')[nextIdx];
            if (fRow) { fRow.focus({ preventScroll: true }); }
        } else if (event.key === 'ArrowRight') {
            if (row.getAttribute('data-j0-node-type') === 'dir' && ctx.st.path[colIdx] !== (row.getAttribute('data-j0-node-path') || '')) { event.preventDefault(); row.click(); }
            var fNext = ctx.millerHost.querySelector('[data-j0-miller-col="' + (colIdx + 1) + '"] .j0ui-miller-row');
            if (fNext) { event.preventDefault(); fNext.click(); if (fNext.focus) { fNext.focus({ preventScroll: true }); } }
        } else if (event.key === 'ArrowLeft' && colIdx > 0) {
            event.preventDefault();
            onEmptyColClick(colIdx);
            var pRow = ctx.millerHost.querySelector('[data-j0-miller-col="' + (colIdx - 1) + '"] .j0ui-miller-row--active') || ctx.millerHost.querySelector('[data-j0-miller-col="' + (colIdx - 1) + '"] .j0ui-miller-row');
            if (pRow) { pRow.focus(); }
        } else if (event.key === 'Enter') {
            var rel = row.getAttribute('data-j0-node-path') || '';
            var type = row.getAttribute('data-j0-node-type') || 'file';
            if (!rel) { return; }
            event.preventDefault();
            if (type === 'dir') { drillToRoot(rel); }
            else if (root.j0 && root.j0.bus) { root.j0.bus.emit('ai0:file:open-editor', { rel: rel }); }
        } else if (event.key === ' ' && !['INPUT', 'BUTTON'].includes(event.target.tagName)) {
            var cb = row.querySelector('input[type="checkbox"]');
            if (cb) { event.preventDefault(); cb.checked = !cb.checked; cb.indeterminate = false; cb.dispatchEvent(new Event('change', { bubbles: true })); }
        }
    }

    async function loadSavedChain(ctx, loader, savedChain) {
        var validChain = [];
        for (var i = 0; i < savedChain.length; i++) {
            var seg = savedChain[i];
            ctx.invalidateIndex();
            var nodeEl = ctx.findNode(seg) || (loader && loader.ensurePathLoaded ? await loader.ensurePathLoaded(ctx.workspaceEl, seg) : null);
            if (!nodeEl) { break; }
            validChain.push(seg);
            if (nodeEl.getAttribute('data-j0-node-type') === 'dir' && nodeEl.getAttribute('data-j0-loaded') === 'false' && loader && loader.loadDirChildren) {
                await loader.loadDirChildren(ctx.workspaceEl, nodeEl);
            }
        }
        return validChain;
    }

    function initMillerHost(workspaceEl) {
        var treeRoot = workspaceEl.querySelector('[data-j0-tree-root]');
        var millerHost = workspaceEl.querySelector('[data-j0-miller-host]');
        if (!treeRoot || !millerHost) { return; }
        var ctx = createMillerState(workspaceEl, treeRoot, millerHost, workspaceEl.querySelector('[data-j0-action="tree-toggle-all"]'), workspaceEl.querySelector('[data-j0-root-pane]'));
        var setViewMode = function (mode, persist) {
            ctx.st.mode = mode === 'columns' ? 'columns' : 'tree';
            var isCols = ctx.st.mode === 'columns';
            treeRoot.setAttribute('data-j0-hidden', isCols ? 'true' : 'false');
            millerHost.setAttribute('data-j0-hidden', isCols ? 'false' : 'true');
            if (ctx.expandBtn) { ctx.expandBtn.setAttribute('data-j0-hidden', isCols ? 'true' : 'false'); }
            if (root.j0 && root.j0.ui && root.j0.ui.setSegment) { root.j0.ui.setSegment('files-view-mode', ctx.st.mode); }
            if (persist && root.j0 && root.j0.vfs && root.j0.vfs.set) { root.j0.vfs.set(VFS_VIEW_MODE_KEY, ctx.st.mode); }
            if (isCols) {
                if (ctx.st.path.length === 0 && treeRoot.querySelector('.j0ui-tree-node--selected')) {
                    ctx.st.path = buildChainFromNode(treeRoot, treeRoot.querySelector('.j0ui-tree-node--selected'));
                }
                renderAllColumns(ctx, onSelectNode, onEmptyColClick);
                var tgt = millerHost.querySelector('.j0ui-miller-row--active') || millerHost.lastElementChild;
                if (tgt && tgt.scrollIntoView) { tgt.scrollIntoView({ block: 'center', inline: 'center' }); }
            } else if (ctx.st.path.length > 0) { revealPathInTree(ctx, ctx.st.path[ctx.st.path.length - 1]); }
        };
        var onEmptyColClick = function (colIdx) {
            ctx.st.path = ctx.st.path.slice(0, colIdx);
            ctx.savePath();
            document.querySelectorAll('.j0ui-tree-node--selected').forEach(function (el) { el.classList.remove('j0ui-tree-node--selected'); });
            var pRel = colIdx > 0 ? (ctx.st.path[colIdx - 1] || '') : '';
            var pNode = pRel ? ctx.findNode(pRel) : null;
            if (pNode) { pNode.classList.add('j0ui-tree-node--selected'); }
            renderAllColumns(ctx, onSelectNode, onEmptyColClick);
            if (root.j0 && root.j0.bus) { root.j0.bus.emit('j0:tree:select', { path: pRel, name: pNode ? (pNode.getAttribute('data-j0-node-name') || '') : '', type: 'dir', source: 'miller' }); }
        };
        var onSelectNode = async function (colIdx, nodeEl) {
            var rel = nodeEl.getAttribute('data-j0-node-path') || '';
            ctx.st.path = ctx.st.path.slice(0, colIdx).concat(rel);
            ctx.savePath();
            document.querySelectorAll('.j0ui-tree-node--selected').forEach(function (el) { el.classList.remove('j0ui-tree-node--selected'); });
            nodeEl.classList.add('j0ui-tree-node--selected');
            if (nodeEl.getAttribute('data-j0-node-type') === 'dir' && nodeEl.getAttribute('data-j0-loaded') === 'false' && root.j0 && root.j0.services && root.j0.services.treeLoader) {
                await root.j0.services.treeLoader.loadDirChildren(workspaceEl, nodeEl);
                ctx.invalidateIndex();
            }
            renderAllColumns(ctx, onSelectNode, onEmptyColClick);
            var rRow = millerHost.querySelector('[data-j0-miller-col="' + colIdx + '"] .j0ui-miller-row--active');
            if (rRow) { rRow.focus({ preventScroll: true }); }
            if (root.j0 && root.j0.bus) { root.j0.bus.emit('j0:tree:select', { path: rel, name: nodeEl.getAttribute('data-j0-node-name') || '', type: nodeEl.getAttribute('data-j0-node-type') || 'file', source: 'miller' }); }
            if (millerHost.lastElementChild && millerHost.lastElementChild.scrollIntoView) { millerHost.lastElementChild.scrollIntoView({ inline: 'end', block: 'nearest', behavior: 'smooth' }); }
        };
        document.addEventListener('keydown', function (ev) {
            if (ctx.st.mode !== 'columns' || millerHost.getAttribute('data-j0-hidden') === 'true' || ['INPUT', 'TEXTAREA', 'SELECT'].includes(ev.target.tagName)) { return; }
            if (ev.target.closest && ev.target.closest('[role="menu"], [role="listbox"], dialog[open]')) { return; }
            if (['ArrowDown', 'ArrowUp', 'ArrowRight', 'ArrowLeft', 'Enter', ' '].includes(ev.key)) { stepMillerKey(ctx, ev, onSelectNode, onEmptyColClick); }
        });
        if (root.j0 && root.j0.bus && typeof root.j0.bus.on === 'function') {
            root.j0.bus.on('j0:segmented:change', function (p) { if (p && p.group === 'files-view-mode') { setViewMode(p.value, true); } });
            root.j0.bus.on('ai0:tree:swapped', ctx.invalidateIndex);
            root.j0.bus.on('ai0:tree:branch-loaded', ctx.invalidateIndex);
            root.j0.bus.on('j0:tree:changed', function () {
                if (ctx.st.mode !== 'columns') { return; }
                millerHost.querySelectorAll('.j0ui-miller-row').forEach(function (rowEl) {
                    var ref = ctx.st.backing.get(rowEl);
                    if (!ref || !ref.nodeEl) { return; }
                    rowEl.setAttribute('data-j0-excluded', ref.nodeEl.getAttribute('data-j0-excluded') === 'true' ? 'true' : 'false');
                    var mCb = rowEl.querySelector(':scope > input[type="checkbox"]');
                    if (ref.realCb && mCb) { mCb.checked = ref.realCb.checked; mCb.indeterminate = ref.realCb.indeterminate; }
                });
            });
            root.j0.bus.on('ai0:tree:visual-changed', function () { if (ctx.st.mode === 'columns') { renderAllColumns(ctx, onSelectNode, onEmptyColClick); } });
            root.j0.bus.on('j0:tree:select', function (p) {
                if (!p || p.source === 'miller') { return; }
                var rel = typeof p.path === 'string' ? p.path : '';
                if (rel === '') { ctx.st.path = []; ctx.savePath(); if (ctx.st.mode === 'columns') { renderAllColumns(ctx, onSelectNode, onEmptyColClick); } return; }
                ctx.invalidateIndex();
                var tNode = ctx.findNode(rel);
                if (tNode) {
                    ctx.st.path = buildChainFromNode(treeRoot, tNode);
                    ctx.savePath();
                    if (ctx.st.mode === 'columns') {
                        renderAllColumns(ctx, onSelectNode, onEmptyColClick);
                        var aRow = millerHost.querySelector('.j0ui-miller-row--active');
                        if (aRow && aRow.scrollIntoView) { aRow.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' }); }
                    }
                }
            });
            root.j0.bus.on('ai0:files:search', function (p) {
                if (ctx.st.mode !== 'columns') { return; }
                var searching = (p && typeof p.query === 'string' ? p.query.trim() : '') !== '';
                treeRoot.setAttribute('data-j0-hidden', searching ? 'false' : 'true');
                millerHost.setAttribute('data-j0-hidden', searching ? 'true' : 'false');
                if (!searching) { renderAllColumns(ctx, onSelectNode, onEmptyColClick); }
            });
        }
        document.addEventListener('change', function (ev) { if (ev.target.closest('[data-j0-view-toggle]') && ctx.st.mode === 'columns') { setTimeout(function () { renderAllColumns(ctx, onSelectNode, onEmptyColClick); }, 0); } });
        if (root.j0 && root.j0.services && root.j0.services.treeSsotHydrator) { root.j0.services.treeSsotHydrator.ensureReady(); }
        var savedMode = (root.j0 && root.j0.vfs && root.j0.vfs.get) ? root.j0.vfs.get(VFS_VIEW_MODE_KEY, 'tree') : 'tree';
        ctx.st.restoring = true;
        setViewMode(savedMode, false);
        (async function () {
            try {
                var loader = root.j0 && root.j0.services && root.j0.services.treeLoader;
                if (loader && loader.whenRestored) { await loader.whenRestored(workspaceEl); }
                var raw = (root.j0 && root.j0.vfs && root.j0.vfs.get) ? root.j0.vfs.get(ctx.pathKey(), null) : null;
                var parsed = raw ? JSON.parse(raw) : [];
                var savedChain = Array.isArray(parsed) ? parsed.filter(function (x) { return typeof x === 'string' && x !== ''; }) : [];
                var valid = savedChain.length > 0 ? await loadSavedChain(ctx, loader, savedChain) : [];
                if (valid.length > 0) {
                    ctx.st.path = valid;
                    var leafNode = ctx.findNode(valid[valid.length - 1]);
                    if (ctx.st.mode === 'columns') {
                        document.querySelectorAll('.j0ui-tree-node--selected').forEach(function (el) { el.classList.remove('j0ui-tree-node--selected'); });
                        if (leafNode) { leafNode.classList.add('j0ui-tree-node--selected'); }
                        renderAllColumns(ctx, onSelectNode, onEmptyColClick);
                        if (millerHost.lastElementChild && millerHost.lastElementChild.scrollIntoView) { millerHost.lastElementChild.scrollIntoView({ inline: 'end', block: 'nearest' }); }
                        if (leafNode && root.j0 && root.j0.bus) { root.j0.bus.emit('j0:tree:select', { path: valid[valid.length - 1], name: leafNode.getAttribute('data-j0-node-name') || '', type: leafNode.getAttribute('data-j0-node-type') || 'file', source: 'miller' }); }
                    }
                } else if (ctx.st.mode === 'columns') { renderAllColumns(ctx, onSelectNode, onEmptyColClick); }
            } catch (e) {} finally { ctx.st.restoring = false; ctx.savePath(); }
        })();
    }

    document.querySelectorAll('[data-j0-files-workspace]').forEach(initMillerHost);
})();