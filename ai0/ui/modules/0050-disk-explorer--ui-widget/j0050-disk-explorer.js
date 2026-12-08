// PATH: ai0/ui/modules/0050-disk-explorer--ui-widget/j0050-disk-explorer.js
(function () {
    'use strict';

    var root = typeof globalThis !== 'undefined' ? globalThis : {};
    if (!root.ai0 || !root.ai0._diskMenuRender || !root.ai0._diskMenuExec) { return; }
    var mRender = root.ai0._diskMenuRender;
    var mExec = root.ai0._diskMenuExec;

    function buildIconElement(iconVal, iconUrl, extraClass) {
        var cls = ('j0ui-icon ' + (extraClass || '')).trim();
        if (iconUrl) {
            var img = document.createElement('img');
            img.className = cls;
            img.setAttribute('src', iconUrl);
            img.setAttribute('alt', '');
            img.setAttribute('aria-hidden', 'true');
            return img;
        }
        var span = document.createElement('span');
        span.className = cls;
        span.setAttribute('aria-hidden', 'true');
        span.textContent = iconVal || '';
        return span;
    }

    function replaceIconNode(targetEl, iconVal, iconUrl, cls) {
        if (!targetEl) { return; }
        targetEl.textContent = '';
        targetEl.appendChild(buildIconElement(iconVal, iconUrl, cls));
    }

    function applyLiveIconUpdate(info) {
        if (!info || typeof info !== 'object') { return; }
        var rel = typeof info.rel === 'string' ? info.rel : '';
        var absPath = typeof info.absPath === 'string' ? info.absPath : '';
        var iconVal = info.icon || '';
        var iconUrl = info.iconUrl || '';
        if (rel === '') {
            replaceIconNode(document.querySelector('[data-j0-dropdown-trigger="ai0-files-root"] .j0ui-icon'), iconVal, iconUrl, 'j0ui-toolbar-icon');
        } else {
            document.querySelectorAll('[data-j0-tree-node], .j0ui-shallow-item').forEach(function (node) {
                if ((node.getAttribute('data-j0-node-path') || '') !== rel) { return; }
                if (iconUrl || iconVal) { node.setAttribute('data-j0-custom-icon', iconUrl || iconVal); }
                else { node.removeAttribute('data-j0-custom-icon'); }
                replaceIconNode(node.querySelector(':scope > .j0ui-tree-row .j0ui-shallow-icon'), iconVal, iconUrl, 'j0ui-tree-icon');
            });
        }
        if (absPath !== '') {
            document.querySelectorAll('[data-j0-dropdown-menu="ai0-files-root"] [data-j0-dropdown-option]').forEach(function (opt) {
                if ((opt.getAttribute('data-j0-value') || '') === absPath) {
                    replaceIconNode(opt.querySelector('.j0ui-icon'), iconVal, iconUrl, 'j0ui-tree-icon');
                }
            });
        }
        if (root.j0 && root.j0.bus && typeof root.j0.bus.emit === 'function') {
            root.j0.bus.emit('ai0:tree:visual-changed', { kind: 'icon', rel: rel });
        }
    }

    function navigateToRoot(nextRoot, vfsKey) {
        if (!nextRoot) { return; }
        if (vfsKey && root.j0 && root.j0.vfs && typeof root.j0.vfs.set === 'function') { root.j0.vfs.set(vfsKey, nextRoot); }
        if (root.j0 && root.j0.bus && typeof root.j0.bus.emit === 'function') {
            root.j0.bus.emit('ai0:disk:root-change', { root: nextRoot, key: vfsKey || '' });
        }
        var url = new URL(root.location.href);
        url.searchParams.delete('scope');
        url.searchParams.set('root', nextRoot);
        root.location.href = url.toString();
    }

    function postAction(fields) {
        var form = document.createElement('form');
        form.method = 'post';
        Object.keys(fields).forEach(function (k) {
            var input = document.createElement('input');
            input.type = 'hidden';
            input.name = k;
            input.value = String(fields[k]);
            form.appendChild(input);
        });
        document.body.appendChild(form);
        form.submit();
    }

    function revealForcedNode(treeRoot, selectRel) {
        var forced = Array.from(treeRoot.querySelectorAll('[data-j0-tree-node]')).find(function (n) {
            return (n.getAttribute('data-j0-node-path') || '') === selectRel;
        });
        var cur = forced;
        while (cur && treeRoot.contains(cur)) {
            cur.setAttribute('data-j0-force-visible', 'true');
            var pUl = cur.parentElement;
            cur = pUl ? pUl.closest('[data-j0-tree-node]') : null;
        }
    }

    function swapContainerNodes(targetEl, sourceEl) {
        if (!targetEl || !sourceEl) { return; }
        targetEl.textContent = '';
        Array.from(sourceEl.childNodes).forEach(function (ch) { targetEl.appendChild(ch.cloneNode(true)); });
    }

    async function refreshTreeInPlace(selectRel, forceReveal) {
        var curTree = document.querySelector('[data-j0-tree-root]');
        if (!curTree) { root.location.reload(); return; }
        var scrollY = curTree.scrollTop;
        try {
            var resp = await fetch(root.location.href, { credentials: 'same-origin', cache: 'no-store' });
            var doc = new DOMParser().parseFromString(await resp.text(), 'text/html');
            var nextTree = doc.querySelector('[data-j0-tree-root]');
            if (!nextTree) { root.location.reload(); return; }
            swapContainerNodes(curTree, nextTree);
            if (forceReveal && selectRel) { revealForcedNode(curTree, selectRel); }
            curTree.scrollTop = scrollY;
            swapContainerNodes(document.querySelector('[data-j0-panel="purge"]'), doc.querySelector('[data-j0-panel="purge"]'));
            var nextStats = doc.querySelector('[data-j0-tree-stats]');
            var curStats = document.querySelector('[data-j0-tree-stats]');
            if (nextStats && curStats) { curStats.textContent = nextStats.textContent; }
            if (root.j0 && root.j0.bus && typeof root.j0.bus.emit === 'function') {
                root.j0.bus.emit('ai0:tree:swapped', { selectRel: selectRel || '', forceReveal: Boolean(forceReveal) });
            }
        } catch (err) { root.location.reload(); }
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

    function initRootSelects() {
        var rootSel = document.querySelector('[data-j0-root-select][data-j0-vfs-root-key]');
        if (!rootSel) { return; }
        var vfsKey = rootSel.getAttribute('data-j0-vfs-root-key') || '';
        var hasExplicit = new URL(root.location.href).searchParams.has('root');
        if (hasExplicit && vfsKey && root.j0 && root.j0.vfs) { root.j0.vfs.set(vfsKey, rootSel.value); }
        else if (!hasExplicit && vfsKey && root.j0 && root.j0.vfs) {
            var saved = root.j0.vfs.get(vfsKey, null);
            if (saved && saved !== rootSel.value) { navigateToRoot(saved, vfsKey); return; }
        }
        rootSel.addEventListener('change', function () { navigateToRoot(rootSel.value, vfsKey); });
        var subSel = document.querySelector('[data-j0-subdir-select]');
        if (subSel) { subSel.addEventListener('change', function () { if (subSel.value) { navigateToRoot(subSel.value, vfsKey); } }); }
    }

    function handleStaticCtxAction(btn, activeItem, menuEl) {
        var act = btn.getAttribute('data-j0-ctx-action');
        var relPath = activeItem.getAttribute('data-j0-node-path') || '';
        var curName = activeItem.getAttribute('data-j0-node-name') || '';
        var rootField = menuEl.getAttribute('data-j0-root-field') || 'browse_root';
        var tabBtn = document.querySelector('[data-j0-tab-group="explorer-workspace"] .j0ui-active');
        var fields = { [rootField]: mExec.resolveBrowseRoot(), rel_path: relPath };
        if (tabBtn && tabBtn.getAttribute('data-j0-target')) { fields.active_tab = tabBtn.getAttribute('data-j0-target'); }
        if (act === 'rename') {
            var next = root.prompt(menuEl.getAttribute('data-j0-prompt-rename') || 'New name:', curName);
            if (next && next.trim() !== '' && next.trim() !== curName) {
                fields.action = 'rename_item';
                fields.new_name = next.trim();
                postAction(fields);
            }
        } else if (act === 'toggle_disable') { fields.action = 'toggle_disable'; postAction(fields); }
        else if (act === 'reveal') { fields.action = 'reveal_finder'; postAction(fields); }
        else if (act === 'snapshot') { fields.action = 'snapshot_item'; postAction(fields); }
        else if (act === 'discard' && root.confirm(menuEl.getAttribute('data-j0-confirm-discard') || 'Mark item as discarded?')) {
            fields.action = 'discard_item';
            postAction(fields);
        }
    }

    async function fetchInspectActions(apiUrl, rel) {
        var clip = mRender.readClipboard();
        try {
            var body = JSON.stringify({ op: 'inspect', browse_root: mExec.resolveBrowseRoot(), rel_path: rel, clipboard_abs: clip ? clip.abs : '' });
            var res = await (await fetch(apiUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: body })).json();
            if (clip && res && res.clipboard_valid === false) { mRender.writeClipboard(null); }
            return res;
        } catch (err) { return null; }
    }

    function initDiskExplorer() {
        initRootSelects();
        var menuEl = document.querySelector('[data-j0-context-menu]');
        if (!menuEl) { return; }
        var activeItem = null;
        var apiHost = document.querySelector('[data-j0-api-url]');
        var apiUrl = apiHost ? (apiHost.getAttribute('data-j0-api-url') || '') : '';
        var hideMenu = function () {
            if (root.j0 && root.j0.ui && typeof root.j0.ui.floatCloseAll === 'function') { root.j0.ui.floatCloseAll(); }
            else { menuEl.setAttribute('data-j0-hidden', 'true'); }
            activeItem = null;
        };
        var openMenuFor = async function (node, cx, cy) {
            if (!node) { return; }
            document.querySelectorAll('.j0ui-tree-node--selected').forEach(function (el) { el.classList.remove('j0ui-tree-node--selected'); });
            node.classList.add('j0ui-tree-node--selected');
            activeItem = node;
            var rel = node.getAttribute('data-j0-node-path') || '';
            var res = apiUrl !== '' ? await fetchInspectActions(apiUrl, rel) : null;
            if (res && res.ok && Array.isArray(res.actions) && res.actions.length > 0) {
                var meta = { name: res.name || node.getAttribute('data-j0-node-name') || '/', type: res.type || node.getAttribute('data-j0-node-type') || 'file', icon: res.root_icon || '', iconUrl: res.root_icon_url || '' };
                mRender.renderDynamicActions(menuEl, res.actions, meta, function (ev) { mExec.handleSubmenuClick(ev, function () { return activeItem; }, apiUrl, hideMenu); });
            }
            if (root.j0 && root.j0.ui && typeof root.j0.ui.floatAt === 'function') { root.j0.ui.floatAt(menuEl, cx, cy); }
            else { menuEl.setAttribute('data-j0-hidden', 'false'); }
            if (root.j0 && root.j0.bus) { root.j0.bus.emit('ai0:disk:context-open', { rel: rel }); }
        };
        var resNode = function (t) { return t.closest('[data-j0-tree-node], [data-j0-disk-item], .j0ui-shallow-item'); };
        document.addEventListener('contextmenu', function (ev) {
            var n = resNode(ev.target) || resolveEmptySpaceContainer(ev.target);
            if (n) { ev.preventDefault(); openMenuFor(n, ev.clientX, ev.clientY); }
        });
        document.addEventListener('click', function (ev) {
            var trig = ev.target.closest('[data-j0-row-menu-trigger]');
            if (trig && resNode(trig)) { ev.preventDefault(); ev.stopPropagation(); var r = trig.getBoundingClientRect(); openMenuFor(resNode(trig), r.right, r.bottom + 2); return; }
            if (menuEl.getAttribute('data-j0-hidden') === 'true') { return; }
            var dyn = ev.target.closest('[data-j0-dyn-action]');
            if (dyn && activeItem && apiUrl !== '') {
                var cMsg = dyn.getAttribute('data-j0-dyn-confirm') || '';
                mRender.clearDynamicSubmenus();
                if (cMsg !== '' && !root.confirm(cMsg)) { hideMenu(); return; }
                var curActItem = activeItem;
                hideMenu();
                mExec.runDynamicAction(dyn, curActItem, apiUrl, refreshTreeInPlace);
                return;
            }
            var stBtn = ev.target.closest('[data-j0-ctx-action]');
            if (stBtn && activeItem) { handleStaticCtxAction(stBtn, activeItem, menuEl); hideMenu(); return; }
            if (!ev.target.closest('[data-j0-context-menu]')) { hideMenu(); }
        });
        if (root.j0 && root.j0.bus && typeof root.j0.bus.on === 'function') {
            root.j0.bus.on('ai0:tree:request-refresh', function (p) { refreshTreeInPlace(p && typeof p.selectRel === 'string' ? p.selectRel : '', Boolean(p && p.forceReveal)); });
            root.j0.bus.on('ai0:node:icon-changed', applyLiveIconUpdate);
            root.j0.bus.on('ai0:file:open-editor', function (p) {
                var rel = p && typeof p.rel === 'string' ? p.rel : '';
                if (!rel || apiUrl === '') { return; }
                var body = JSON.stringify({ op: 'run_action', browse_root: mExec.resolveBrowseRoot(), rel_path: rel, action_id: 'open_in_editor', params: {} });
                fetch(apiUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: body })
                    .then(function (r) { return r.json(); })
                    .then(function (res) { if (res && !res.ok && res.message) { root.alert(res.message); } })
                    .catch(function (err) { root.alert('Editor launch error: ' + String(err)); });
            });
        }
        document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') { hideMenu(); } });
    }

    if (typeof document !== 'undefined') {
        if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', initDiskExplorer); }
        else { initDiskExplorer(); }
    }
})();