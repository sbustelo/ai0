// PATH: ai0/ui/modules/0025-miller-columns--ui-widget/j0025-miller-columns.js
(function () {
    'use strict';

    var root = typeof globalThis !== 'undefined' ? globalThis : {};
    var resizer = (root.j0 && typeof root.j0.ns === 'function') ? root.j0.ns('ai0.millerResizer') : null;
    var colBuild = (root.j0 && typeof root.j0.ns === 'function') ? root.j0.ns('ai0.millerColumnBuild') : null;
    var mNav = (root.j0 && typeof root.j0.ns === 'function') ? root.j0.ns('ai0.millerNav') : null;
    var mSync = (root.j0 && typeof root.j0.ns === 'function') ? root.j0.ns('ai0.millerSync') : null;
    if (typeof document === 'undefined' || !resizer || !colBuild || !mNav || !mSync || typeof colBuild.buildColumn !== 'function') {
        return;
    }

    var VFS_VIEW_MODE_KEY = 'ai0_files_view_mode';
    var createColumnResizer = resizer.createColumnResizer;
    var buildColumn = colBuild.buildColumn;

    function createMillerState(workspaceEl, treeRoot, millerHost, expandBtn, rootPane) {
        var st = {
            mode: 'tree', path: [], restoring: false, widths: new Map(),
            backing: new WeakMap(), lastChecked: new WeakMap(), index: null
        };
        var rk = workspaceEl.getAttribute('data-j0-tree-root-key') || 'default';
        var ensureIndex = function () {
            if (!st.index) {
                st.index = new Map();
                treeRoot.querySelectorAll('[data-j0-tree-node]').forEach(function (n) {
                    var p = n.getAttribute('data-j0-node-path');
                    if (p) {
                        st.index.set(p, n);
                    }
                });
            }
            return st.index;
        };
        var savePath = function () {
            if (st.restoring || !root.j0 || !root.j0.vfs || typeof root.j0.vfs.kv !== 'function') {
                return;
            }
            var kv = root.j0.vfs.kv();
            kv.set('ai0_miller_path::' + rk, JSON.stringify(st.path));
            kv.set('ai0_tree_selected::' + rk, st.path.length > 0 ? (st.path[st.path.length - 1] || '') : '');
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

    function renderAllColumns(ctx, onSelectNode, onEmptyColClick) {
        if (ctx.st.mode !== 'columns') {
            return;
        }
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
            if (!nodeEl || nodeEl.getAttribute('data-j0-node-type') !== 'dir') {
                break;
            }
            color = nodeEl.getAttribute('data-j0-label-color') || color;
            dimmed = dimmed || nodeEl.getAttribute('data-j0-dimmed') === 'true';
            var branch = nodeEl.querySelector(':scope > .j0ui-tree-branch');
            var nextCol = buildColumn(i + 1, branch, color, dimmed, ctx.st.path[i], colCtx);
            ctx.millerHost.append(nextCol, createColumnResizer(nextCol, i + 1, ctx.st.widths));
        }
    }

    function handleEmptyColClick(ctx, colIdx, rerender) {
        ctx.st.path = ctx.st.path.slice(0, colIdx);
        ctx.savePath();
        document.querySelectorAll('.j0ui-tree-node--selected').forEach(function (el) {
            el.classList.remove('j0ui-tree-node--selected');
        });
        var pRel = colIdx > 0 ? (ctx.st.path[colIdx - 1] || '') : '';
        var pNode = pRel ? ctx.findNode(pRel) : null;
        if (pNode) {
            pNode.classList.add('j0ui-tree-node--selected');
        }
        rerender();
        if (root.j0 && root.j0.bus) {
            root.j0.bus.emit('j0:tree:select', {
                path: pRel, name: pNode ? (pNode.getAttribute('data-j0-node-name') || '') : '', type: 'dir', source: 'miller'
            });
        }
    }

    async function handleSelectNode(ctx, colIdx, nodeEl, rerender) {
        var rel = nodeEl.getAttribute('data-j0-node-path') || '';
        ctx.st.path = ctx.st.path.slice(0, colIdx).concat(rel);
        ctx.savePath();
        document.querySelectorAll('.j0ui-tree-node--selected').forEach(function (el) {
            el.classList.remove('j0ui-tree-node--selected');
        });
        nodeEl.classList.add('j0ui-tree-node--selected');
        var loader = (root.j0 && typeof root.j0.optional === 'function') ? root.j0.optional('treeLoader') : null;
        if (nodeEl.getAttribute('data-j0-node-type') === 'dir' && nodeEl.getAttribute('data-j0-loaded') === 'false' && loader) {
            await loader.loadDirChildren(ctx.workspaceEl, nodeEl);
            ctx.invalidateIndex();
        }
        rerender();
        var rRow = ctx.millerHost.querySelector('[data-j0-miller-col="' + colIdx + '"] .j0ui-miller-row--active');
        if (rRow) {
            rRow.focus({ preventScroll: true });
        }
        if (root.j0 && root.j0.bus) {
            root.j0.bus.emit('j0:tree:select', {
                path: rel,
                name: nodeEl.getAttribute('data-j0-node-name') || '',
                type: nodeEl.getAttribute('data-j0-node-type') || 'file',
                source: 'miller'
            });
        }
        if (ctx.millerHost.lastElementChild && ctx.millerHost.lastElementChild.scrollIntoView) {
            ctx.millerHost.lastElementChild.scrollIntoView({ inline: 'end', block: 'nearest', behavior: 'smooth' });
        }
    }

    function applyViewMode(ctx, mode, persist, rerender) {
        ctx.st.mode = mode === 'columns' ? 'columns' : 'tree';
        var isCols = ctx.st.mode === 'columns';
        ctx.treeRoot.setAttribute('data-j0-hidden', isCols ? 'true' : 'false');
        ctx.millerHost.setAttribute('data-j0-hidden', isCols ? 'false' : 'true');
        if (ctx.expandBtn) {
            ctx.expandBtn.setAttribute('data-j0-hidden', isCols ? 'true' : 'false');
        }
        if (root.j0 && root.j0.ui && root.j0.ui.setSegment) {
            root.j0.ui.setSegment('files-view-mode', ctx.st.mode);
        }
        if (persist && root.j0 && root.j0.vfs && typeof root.j0.vfs.kv === 'function') {
            root.j0.vfs.kv().set(VFS_VIEW_MODE_KEY, ctx.st.mode);
        }
        if (isCols) {
            var sel = ctx.treeRoot.querySelector('.j0ui-tree-node--selected');
            if (ctx.st.path.length === 0 && sel) {
                ctx.st.path = mNav.buildChainFromNode(ctx.treeRoot, sel);
            }
            rerender();
            var tgt = ctx.millerHost.querySelector('.j0ui-miller-row--active') || ctx.millerHost.lastElementChild;
            if (tgt && tgt.scrollIntoView) {
                tgt.scrollIntoView({ block: 'center', inline: 'center' });
            }
        } else if (ctx.st.path.length > 0) {
            mNav.revealPathInTree(ctx, ctx.st.path[ctx.st.path.length - 1]);
        }
    }

    function initMillerHost(workspaceEl) {
        var treeRoot = workspaceEl.querySelector('[data-j0-tree-root]');
        var millerHost = workspaceEl.querySelector('[data-j0-miller-host]');
        if (!treeRoot || !millerHost) {
            return;
        }
        var ctx = createMillerState(
            workspaceEl, treeRoot, millerHost,
            workspaceEl.querySelector('[data-j0-action="tree-toggle-all"]'),
            workspaceEl.querySelector('[data-j0-root-pane]')
        );
        var rerender = function () {
            renderAllColumns(
                ctx,
                function (cIdx, nEl) { return handleSelectNode(ctx, cIdx, nEl, rerender); },
                function (cIdx) { handleEmptyColClick(ctx, cIdx, rerender); }
            );
        };
        var setViewMode = function (mode, persist) {
            applyViewMode(ctx, mode, persist, rerender);
        };
        document.addEventListener('keydown', function (ev) {
            var blocked = ctx.st.mode !== 'columns' || millerHost.getAttribute('data-j0-hidden') === 'true'
                || ['INPUT', 'TEXTAREA', 'SELECT'].includes(ev.target.tagName);
            if (blocked || (ev.target.closest && ev.target.closest('[role="menu"], [role="listbox"], dialog[open]'))) {
                return;
            }
            if (['ArrowDown', 'ArrowUp', 'ArrowRight', 'ArrowLeft', 'Enter', ' '].includes(ev.key)) {
                mNav.stepMillerKey(ctx, ev, function (cIdx) { handleEmptyColClick(ctx, cIdx, rerender); });
            }
        });
        mSync.bindMillerBusEvents(ctx, setViewMode, rerender);
        document.addEventListener('change', function (ev) {
            if (ev.target.closest('[data-j0-view-toggle]') && ctx.st.mode === 'columns') {
                setTimeout(rerender, 0);
            }
        });
        var hydrator = (root.j0 && typeof root.j0.optional === 'function') ? root.j0.optional('treeSsotHydrator') : null;
        if (hydrator) {
            hydrator.ensureReady();
        }
        var savedMode = (root.j0 && root.j0.vfs && typeof root.j0.vfs.kv === 'function') ? root.j0.vfs.kv().get(VFS_VIEW_MODE_KEY, 'tree') : 'tree';
        ctx.st.restoring = true;
        setViewMode(savedMode, false);
        mSync.restoreMillerChain(ctx, rerender);
    }

    document.querySelectorAll('[data-j0-files-workspace]').forEach(initMillerHost);
})();