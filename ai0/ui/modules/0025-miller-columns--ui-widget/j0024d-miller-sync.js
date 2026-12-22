// PATH: ai0/ui/modules/0025-miller-columns--ui-widget/j0024d-miller-sync.js
(function () {
    'use strict';

    var root = typeof globalThis !== 'undefined' ? globalThis : {};
    var mNav = (root.j0 && typeof root.j0.ns === 'function') ? root.j0.ns('ai0.millerNav') : null;
    if (typeof document === 'undefined' || !mNav || typeof mNav.loadSavedChain !== 'function') {
        return;
    }

    function syncMillerRowsFromTree(ctx) {
        if (ctx.st.mode !== 'columns') {
            return;
        }
        ctx.millerHost.querySelectorAll('.j0ui-miller-row').forEach(function (rowEl) {
            var ref = ctx.st.backing.get(rowEl);
            if (!ref || !ref.nodeEl) {
                return;
            }
            rowEl.setAttribute('data-j0-excluded', ref.nodeEl.getAttribute('data-j0-excluded') === 'true' ? 'true' : 'false');
            var mCb = rowEl.querySelector(':scope > input[type="checkbox"]');
            if (ref.realCb && mCb) {
                mCb.checked = ref.realCb.checked;
                mCb.indeterminate = ref.realCb.indeterminate;
            }
        });
    }

    function syncMillerExternalSelect(ctx, payload, rerender) {
        if (!payload || payload.source === 'miller') {
            return;
        }
        var rel = typeof payload.path === 'string' ? payload.path : '';
        if (rel === '') {
            ctx.st.path = [];
            ctx.savePath();
            if (ctx.st.mode === 'columns') {
                rerender();
            }
            return;
        }
        ctx.invalidateIndex();
        var tNode = ctx.findNode(rel);
        if (!tNode) {
            return;
        }
        ctx.st.path = mNav.buildChainFromNode(ctx.treeRoot, tNode);
        ctx.savePath();
        if (ctx.st.mode === 'columns') {
            rerender();
            var aRow = ctx.millerHost.querySelector('.j0ui-miller-row--active');
            if (aRow && aRow.scrollIntoView) {
                aRow.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
            }
        }
    }

    function bindMillerBusEvents(ctx, setViewMode, rerender) {
        if (!root.j0 || !root.j0.bus || typeof root.j0.bus.on !== 'function') {
            return;
        }
        root.j0.bus.on('j0:segmented:change', function (p) {
            if (p && p.group === 'files-view-mode') {
                setViewMode(p.value, true);
            }
        });
        root.j0.bus.on('ai0:tree:swapped', ctx.invalidateIndex);
        root.j0.bus.on('ai0:tree:branch-loaded', ctx.invalidateIndex);
        root.j0.bus.on('j0:tree:changed', function () { syncMillerRowsFromTree(ctx); });
        root.j0.bus.on('ai0:tree:visual-changed', function () {
            if (ctx.st.mode === 'columns') {
                rerender();
            }
        });
        root.j0.bus.on('j0:tree:select', function (p) { syncMillerExternalSelect(ctx, p, rerender); });
        root.j0.bus.on('ai0:files:search', function (p) {
            if (ctx.st.mode !== 'columns') {
                return;
            }
            var searching = (p && typeof p.query === 'string' ? p.query.trim() : '') !== '';
            ctx.treeRoot.setAttribute('data-j0-hidden', searching ? 'false' : 'true');
            ctx.millerHost.setAttribute('data-j0-hidden', searching ? 'true' : 'false');
            if (!searching) {
                rerender();
            }
        });
    }

    function applyRestoredLeaf(ctx, valid, rerender) {
        ctx.st.path = valid;
        if (ctx.st.mode !== 'columns') {
            return;
        }
        var leafRel = valid[valid.length - 1];
        var leafNode = ctx.findNode(leafRel);
        document.querySelectorAll('.j0ui-tree-node--selected').forEach(function (el) {
            el.classList.remove('j0ui-tree-node--selected');
        });
        if (leafNode) {
            leafNode.classList.add('j0ui-tree-node--selected');
        }
        rerender();
        if (ctx.millerHost.lastElementChild && ctx.millerHost.lastElementChild.scrollIntoView) {
            ctx.millerHost.lastElementChild.scrollIntoView({ inline: 'end', block: 'nearest' });
        }
        if (leafNode && root.j0 && root.j0.bus) {
            root.j0.bus.emit('j0:tree:select', {
                path: leafRel,
                name: leafNode.getAttribute('data-j0-node-name') || '',
                type: leafNode.getAttribute('data-j0-node-type') || 'file',
                source: 'miller'
            });
        }
    }

    async function restoreMillerChain(ctx, rerender) {
        try {
            var loader = (root.j0 && typeof root.j0.optional === 'function') ? root.j0.optional('treeLoader') : null;
            if (loader && loader.whenRestored) {
                await loader.whenRestored(ctx.workspaceEl);
            }
            var raw = (root.j0 && root.j0.vfs && typeof root.j0.vfs.kv === 'function') ? root.j0.vfs.kv().get(ctx.pathKey(), null) : null;
            var parsed = raw ? JSON.parse(raw) : [];
            var savedChain = Array.isArray(parsed) ? parsed.filter(function (x) { return typeof x === 'string' && x !== ''; }) : [];
            var valid = savedChain.length > 0 ? await mNav.loadSavedChain(ctx, loader, savedChain) : [];
            if (valid.length > 0) {
                applyRestoredLeaf(ctx, valid, rerender);
            } else if (ctx.st.mode === 'columns') {
                rerender();
            }
        } catch (e) {
            /* ignore corrupted vfs path */
        } finally {
            ctx.st.restoring = false;
            ctx.savePath();
        }
    }

    var ns = (root.j0 && typeof root.j0.ns === 'function') ? root.j0.ns('ai0.millerSync') : {};
    ns.bindMillerBusEvents = bindMillerBusEvents;
    ns.restoreMillerChain = restoreMillerChain;
})();