// PATH: ai0/ui/modules/0050-disk-explorer--ui-widget/j0050-disk-explorer.js
(function () {
    'use strict';

    var root = typeof globalThis !== 'undefined' ? globalThis : {};
    var mRender = (root.j0 && typeof root.j0.ns === 'function') ? root.j0.ns('ai0.diskMenuRender') : null;
    var mExec = (root.j0 && typeof root.j0.ns === 'function') ? root.j0.ns('ai0.diskMenuExec') : null;
    var treeOps = (root.j0 && typeof root.j0.ns === 'function') ? root.j0.ns('ai0.diskTreeOps') : null;
    if (!mRender || !mExec || !treeOps || typeof treeOps.refreshTreeInPlace !== 'function') {
        return;
    }

    function resolveEmptySpaceContainer(target) {
        var rootTool = document.querySelector('.j0ui-tree-toolbar--root[data-j0-tree-node]');
        var col = target.closest('.j0ui-miller-col');
        if (col) {
            var colPath = col.getAttribute('data-j0-col-path') || '';
            var treeRootEl = colPath !== '' ? document.querySelector('[data-j0-tree-root]') : null;
            var hit = treeRootEl ? Array.from(treeRootEl.querySelectorAll('[data-j0-tree-node]')).find(function (n) {
                return (n.getAttribute('data-j0-node-path') || '') === colPath;
            }) : null;
            return hit || rootTool;
        }
        return target.closest('[data-j0-tree-root], .j0ui-miller-host, .j0ui-shallow-list') ? rootTool : null;
    }

    function handleStaticCtxAction(btn, activeItem, menuEl) {
        var act = btn.getAttribute('data-j0-ctx-action');
        var relPath = activeItem.getAttribute('data-j0-node-path') || '';
        var curName = activeItem.getAttribute('data-j0-node-name') || '';
        var rootField = menuEl.getAttribute('data-j0-root-field') || 'browse_root';
        var tabBtn = document.querySelector('[data-j0-tab-group="explorer-workspace"] .j0ui-active');
        var fields = { [rootField]: mExec.resolveBrowseRoot(), rel_path: relPath };
        if (tabBtn && tabBtn.getAttribute('data-j0-target')) {
            fields.active_tab = tabBtn.getAttribute('data-j0-target');
        }
        if (act === 'rename') {
            var next = root.prompt(menuEl.getAttribute('data-j0-prompt-rename') || 'New name:', curName);
            if (next && next.trim() !== '' && next.trim() !== curName) {
                fields.action = 'rename_item';
                fields.new_name = next.trim();
                treeOps.postAction(fields);
            }
            return;
        }
        if (act === 'toggle_disable' || act === 'reveal' || act === 'snapshot') {
            var map = { toggle_disable: 'toggle_disable', reveal: 'reveal_finder', snapshot: 'snapshot_item' };
            fields.action = map[act];
            treeOps.postAction(fields);
            return;
        }
        if (act === 'discard' && root.confirm(menuEl.getAttribute('data-j0-confirm-discard') || 'Mark item as discarded?')) {
            fields.action = 'discard_item';
            treeOps.postAction(fields);
        }
    }

    async function fetchInspectActions(apiUrl, rel) {
        var clip = mRender.readClipboard();
        try {
            var payload = {
                op: 'inspect',
                browse_root: mExec.resolveBrowseRoot(),
                rel_path: rel,
                clipboard_abs: clip ? clip.abs : ''
            };
            var resp = await fetch(apiUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'same-origin',
                body: JSON.stringify(payload)
            });
            var res = await resp.json();
            if (clip && res && res.clipboard_valid === false) {
                mRender.writeClipboard(null);
            }
            return res;
        } catch (err) {
            return null;
        }
    }

    function openEditorForRel(apiUrl, rel) {
        if (!rel || apiUrl === '') {
            return;
        }
        var body = JSON.stringify({
            op: 'run_action',
            browse_root: mExec.resolveBrowseRoot(),
            rel_path: rel,
            action_id: 'open_in_editor',
            params: {}
        });
        fetch(apiUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'same-origin',
            body: body
        })
            .then(function (r) { return r.json(); })
            .then(function (res) {
                if (res && !res.ok && res.message) {
                    root.alert(res.message);
                }
            })
            .catch(function (err) {
                root.alert('Editor launch error: ' + String(err));
            });
    }

    function bindExplorerBusEvents(apiUrl) {
        if (!root.j0 || !root.j0.bus || typeof root.j0.bus.on !== 'function') {
            return;
        }
        root.j0.bus.on('ai0:tree:request-refresh', function (p) {
            var rel = p && typeof p.selectRel === 'string' ? p.selectRel : '';
            treeOps.refreshTreeInPlace(rel, Boolean(p && p.forceReveal));
        });
        root.j0.bus.on('ai0:node:icon-changed', treeOps.applyLiveIconUpdate);
        root.j0.bus.on('ai0:file:open-editor', function (p) {
            openEditorForRel(apiUrl, p && typeof p.rel === 'string' ? p.rel : '');
        });
    }

    function handleExplorerClick(ev, ctx) {
        var trig = ev.target.closest('[data-j0-row-menu-trigger]');
        if (trig && ctx.resNode(trig)) {
            ev.preventDefault();
            ev.stopPropagation();
            var r = trig.getBoundingClientRect();
            ctx.openMenuFor(ctx.resNode(trig), r.right, r.bottom + 2);
            return;
        }
        var activeItem = ctx.getActiveItem();
        if (!activeItem) {
            return;
        }
        var dyn = ev.target.closest('[data-j0-dyn-action]');
        if (dyn && activeItem && ctx.apiUrl !== '') {
            var cMsg = dyn.getAttribute('data-j0-dyn-confirm') || '';
            mRender.clearDynamicSubmenus();
            if (cMsg !== '' && !root.confirm(cMsg)) {
                ctx.hideMenu();
                return;
            }
            ctx.hideMenu();
            mExec.runDynamicAction(dyn, activeItem, ctx.apiUrl, treeOps.refreshTreeInPlace);
            return;
        }
        var stBtn = ev.target.closest('[data-j0-ctx-action]');
        if (stBtn && activeItem) {
            handleStaticCtxAction(stBtn, activeItem, ctx.menuEl);
            ctx.hideMenu();
            return;
        }
        if (!ev.target.closest('[data-j0-context-menu]')) {
            ctx.hideMenu();
        }
    }

    async function openContextMenuFor(node, cx, cy, ctx) {
        if (!node) {
            return;
        }
        document.querySelectorAll('.j0ui-tree-node--selected').forEach(function (el) {
            el.classList.remove('j0ui-tree-node--selected');
        });
        node.classList.add('j0ui-tree-node--selected');
        ctx.setActiveItem(node);
        var rel = node.getAttribute('data-j0-node-path') || '';
        var res = ctx.apiUrl !== '' ? await fetchInspectActions(ctx.apiUrl, rel) : null;
        if (res && res.ok && Array.isArray(res.actions) && res.actions.length > 0) {
            var meta = {
                name: res.name || node.getAttribute('data-j0-node-name') || '/',
                type: res.type || node.getAttribute('data-j0-node-type') || 'file',
                icon: res.root_icon || '',
                iconUrl: res.root_icon_url || ''
            };
            mRender.renderDynamicActions(ctx.menuEl, res.actions, meta, function (ev) {
                mExec.handleSubmenuClick(ev, ctx.getActiveItem, ctx.apiUrl, ctx.hideMenu);
            });
        }
        if (root.j0 && root.j0.ui && typeof root.j0.ui.floatAt === 'function') {
            root.j0.ui.floatAt(ctx.menuEl, cx, cy);
        } else {
            ctx.menuEl.setAttribute('data-j0-hidden', 'false');
        }
        if (root.j0 && root.j0.bus) {
            root.j0.bus.emit('ai0:disk:context-open', { rel: rel });
        }
    }

    function initDiskExplorer() {
        treeOps.initRootSelects();
        var menuEl = document.querySelector('[data-j0-context-menu]');
        if (!menuEl) {
            return;
        }
        var activeItem = null;
        var apiHost = document.querySelector('[data-j0-api-url]');
        var apiUrl = apiHost ? (apiHost.getAttribute('data-j0-api-url') || '') : '';
        var hideMenu = function () {
            mRender.clearDynamicSubmenus();
            if (root.j0 && root.j0.ui && typeof root.j0.ui.floatCloseAll === 'function') {
                root.j0.ui.floatCloseAll();
            } else {
                menuEl.setAttribute('data-j0-hidden', 'true');
            }
            activeItem = null;
        };
        var resNode = function (t) {
            return t.closest('[data-j0-tree-node], [data-j0-disk-item], .j0ui-shallow-item');
        };
        var ctx = {
            menuEl: menuEl,
            apiUrl: apiUrl,
            resNode: resNode,
            hideMenu: hideMenu,
            getActiveItem: function () { return activeItem; },
            setActiveItem: function (n) { activeItem = n; },
            openMenuFor: function (n, x, y) { return openContextMenuFor(n, x, y, ctx); }
        };
        document.addEventListener('contextmenu', function (ev) {
            var n = resNode(ev.target) || resolveEmptySpaceContainer(ev.target);
            if (n) {
                ev.preventDefault();
                ctx.openMenuFor(n, ev.clientX, ev.clientY);
            }
        });
        document.addEventListener('click', function (ev) {
            handleExplorerClick(ev, ctx);
        });
        bindExplorerBusEvents(apiUrl);
        document.addEventListener('keydown', function (ev) {
            if (ev.key === 'Escape') {
                hideMenu();
            }
        });
    }

    if (typeof document !== 'undefined') {
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', initDiskExplorer);
        } else {
            initDiskExplorer();
        }
    }
})();