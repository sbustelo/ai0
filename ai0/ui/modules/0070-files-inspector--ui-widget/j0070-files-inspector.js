// PATH: ai0/ui/modules/0070-files-inspector--ui-widget/j0070-files-inspector.js
(function () {
    'use strict';

    var root = typeof globalThis !== 'undefined' ? globalThis : {};
    var view = (root.j0 && typeof root.j0.ns === 'function') ? root.j0.ns('ai0.inspectorView') : null;
    var act = (root.j0 && typeof root.j0.ns === 'function') ? root.j0.ns('ai0.inspectorActions') : null;
    if (!view || !act || typeof view.renderInspectorData !== 'function' || typeof act.initViewToggles !== 'function') { return; }

    function queryInspectorDom(hostEl) {
        var q = function (sel) { return hostEl.querySelector(sel); };
        return {
            status: q('[data-j0-insp-status]'), bigIcon: q('[data-j0-insp-big-icon]'),
            nameText: q('[data-j0-insp-name]'), kind: q('[data-j0-insp-kind]'),
            path: q('[data-j0-insp-path]'), size: q('[data-j0-insp-size]'),
            mtime: q('[data-j0-insp-mtime]'), itemsRow: q('[data-j0-insp-items-row]'),
            items: q('[data-j0-insp-items]'), catRow: q('[data-j0-insp-cat-row]'),
            catVal: q('[data-j0-insp-cat-val]'), catBadge: q('[data-j0-insp-cat-badge]'),
            rootRow: q('[data-j0-insp-root-row]'), rootVal: q('[data-j0-insp-root-val]'),
            rootToggle: q('[data-j0-insp-root-toggle]'), permOwner: q('[data-j0-perm="owner"]'),
            permGroup: q('[data-j0-perm="group"]'), permEveryone: q('[data-j0-perm="everyone"]'),
            permLock: q('[data-j0-perm-lock]'), permSave: q('[data-j0-perm-save]'),
            previewSec: q('[data-j0-insp-preview-section]'), previewBox: q('[data-j0-insp-preview]'),
            bigIconBtn: q('[data-j0-insp-edit-root-icon]'), editNameBtn: q('[data-j0-insp-edit-name]'),
            backRootBtn: q('[data-j0-insp-back-root]')
        };
    }

    function getBrowseRootValue() {
        var sel = document.querySelector('[data-j0-root-select]');
        var inp = document.querySelector('input[name="browse_root"]');
        return sel ? sel.value : (inp ? inp.value : '');
    }

    function applyPermsLockUi(dom, locked) {
        [dom.permOwner, dom.permGroup, dom.permEveryone].forEach(function (el) {
            if (el) { el.disabled = locked; }
        });
        if (dom.permSave) { dom.permSave.setAttribute('data-j0-hidden', locked ? 'true' : 'false'); }
        if (dom.permLock) {
            dom.permLock.textContent = locked ? '\uD83D\uDD12' : '\uD83D\uDD13';
            dom.permLock.setAttribute('data-j0-locked', locked ? 'true' : 'false');
        }
    }

    function createInspectorController(hostEl, apiUrl) {
        var dom = queryInspectorDom(hostEl);
        var st = { currentRel: '', currentData: null, inspectSeq: 0 };
        var setStatus = function (msg, isError) {
            if (!dom.status) { return; }
            dom.status.textContent = msg || '';
            dom.status.setAttribute('data-j0-hidden', msg ? 'false' : 'true');
            dom.status.className = 'j0ui-alert-inline ' + (isError ? 'j0ui-alert-danger' : 'j0ui-alert-success');
        };
        var apiCall = async function (payload) {
            var body = JSON.stringify(Object.assign({ browse_root: getBrowseRootValue(), rel_path: st.currentRel }, payload));
            var res = await fetch(apiUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: body });
            return res.json();
        };
        var renderData = function (data) {
            st.currentData = data;
            view.renderInspectorData(dom, data);
            applyPermsLockUi(dom, true);
        };
        var loadItem = async function (relPath) {
            var seq = ++st.inspectSeq;
            st.currentRel = relPath || '';
            setStatus('', false);
            try {
                var data = await apiCall({ op: 'inspect' });
                if (seq === st.inspectSeq) {
                    if (data && data.ok) { renderData(data); }
                    else { setStatus((data && data.message) || 'Inspect failed.', true); }
                }
            } catch (err) {
                if (seq === st.inspectSeq) { setStatus(String(err), true); }
            }
        };
        var returnToContainer = function () {
            document.querySelectorAll('.j0ui-tree-node--selected').forEach(function (el) { el.classList.remove('j0ui-tree-node--selected'); });
            loadItem('');
            if (root.j0 && root.j0.bus && typeof root.j0.bus.emit === 'function') {
                root.j0.bus.emit('j0:tree:select', { path: '', name: '', type: 'dir', source: 'inspector' });
            }
        };
        return {
            dom: dom, apiUrl: apiUrl, getState: function () { return st; }, getBrowseRoot: getBrowseRootValue,
            setStatus: setStatus, apiCall: apiCall, setPermsLocked: function (l) { applyPermsLockUi(dom, l); },
            renderData: renderData, loadItem: loadItem, returnToContainer: returnToContainer
        };
    }

    async function triggerRename(st, ctrl) {
        var nextName = root.prompt('New name:', st.currentData.name || '');
        if (!nextName || nextName.trim() === '' || nextName.trim() === st.currentData.name) { return; }
        var res = await ctrl.apiCall({ op: 'update_attr', field: 'name', value: nextName.trim() });
        ctrl.setStatus(res.message || '', !res.ok);
        if (res.ok && res.refresh_tree && root.j0 && root.j0.bus) {
            root.j0.bus.emit('ai0:tree:request-refresh', { selectRel: res.select_rel || '', forceReveal: Boolean(res.reveal_force) });
        } else if (res.ok && res.reload) { root.location.reload(); }
    }

    function triggerIconPicker(st, ctrl) {
        if (!root.j0 || !root.j0.bus) { return; }
        var d = st.currentData;
        var ssot = (d.ssot && typeof d.ssot === 'object') ? d.ssot : null;
        var hasCustom = Boolean(d.has_custom_icon);
        root.j0.bus.emit('ai0:icon-picker:open', {
            apiUrl: ctrl.apiUrl, browseRoot: ctrl.getBrowseRoot(), itemName: d.name || '',
            current: ssot ? (ssot.raw_custom_icon || '') : (hasCustom ? (d.root_icon || '') : ''),
            currentUrl: ssot ? (ssot.custom_icon || '') : (hasCustom ? (d.root_icon_url || '') : ''),
            customIconFrame: d.custom_icon_frame || '',
            customIconTransform: hasCustom ? (d.custom_icon_transform || null) : null,
            customIconBox: hasCustom ? (d.custom_icon_box || null) : null,
            customIconTint: hasCustom ? (d.custom_icon_tint || null) : null
        });
    }

    async function onHostClick(event, ctrl) {
        var st = ctrl.getState();
        if (event.target.closest('[data-j0-insp-back-root]')) { return ctrl.returnToContainer(); }
        if (event.target.closest('[data-j0-insp-edit-name]') && st.currentData && st.currentRel !== '') { return triggerRename(st, ctrl); }
        if (event.target.closest('[data-j0-insp-edit-root-icon]') && st.currentData && st.currentData.type === 'dir') { return triggerIconPicker(st, ctrl); }
        if (event.target.closest('[data-j0-perm-lock]')) {
            ctrl.setPermsLocked(!(ctrl.dom.permLock && ctrl.dom.permLock.getAttribute('data-j0-locked') !== 'false'));
            return;
        }
        if (event.target.closest('[data-j0-perm-save]')) {
            var pRes = await ctrl.apiCall({
                op: 'update_attr', field: 'permissions',
                owner: ctrl.dom.permOwner ? ctrl.dom.permOwner.value : 'rw',
                group: ctrl.dom.permGroup ? ctrl.dom.permGroup.value : 'r',
                everyone: ctrl.dom.permEveryone ? ctrl.dom.permEveryone.value : 'r'
            });
            ctrl.setStatus(pRes.message || '', !pRes.ok);
            if (pRes.ok) { ctrl.setPermsLocked(true); }
        }
    }

    function hostElApiUrl(ctrl) {
        return ctrl.dom.status && ctrl.dom.status.closest('[data-j0-api-url]')
            ? ctrl.dom.status.closest('[data-j0-api-url]').getAttribute('data-j0-api-url') || ''
            : '';
    }

    function initInspector(hostEl) {
        var apiUrl = hostEl.getAttribute('data-j0-api-url') || '';
        if (!apiUrl) { return; }
        var ctrl = createInspectorController(hostEl, apiUrl);
        hostEl.addEventListener('click', function (ev) { onHostClick(ev, ctrl); });
        hostEl.addEventListener('change', function (ev) {
            var tgl = ev.target.closest('[data-j0-insp-root-toggle]');
            if (tgl) { act.handleRootToggleChange(tgl, ctrl.dom, ctrl.getState, ctrl.apiCall, ctrl.setStatus); }
        });
        if (root.j0 && root.j0.bus && typeof root.j0.bus.on === 'function') {
            root.j0.bus.on('j0:tree:select', function (p) {
                if (!p || p.source !== 'inspector') { ctrl.loadItem(p && typeof p.path === 'string' ? p.path : ''); }
            });
            root.j0.bus.on('ai0:icon-picker:selected', function (p) {
                act.handleIconSelected(p, ctrl.getState, ctrl.apiCall, ctrl.renderData, ctrl.setStatus);
            });
        }
        document.addEventListener('keydown', function (ev) {
            var tag = document.activeElement ? document.activeElement.tagName : '';
            var modalOpen = Boolean(document.querySelector('.j0ui-modal-backdrop[data-j0-hidden="false"]'));
            if (ev.key === 'Escape' && ctrl.getState().currentRel !== '' && !modalOpen && !['INPUT', 'TEXTAREA', 'SELECT'].includes(tag)) {
                ctrl.returnToContainer();
            }
        });
        ctrl.loadItem('');
    }

    function registerIconProvider() {
        if (!root.j0 || typeof root.j0.provide !== 'function') { return; }
        if (typeof root.j0.optional === 'function' && root.j0.optional('iconProvider')) { return; }
        var provider = {
            listCollections: async function (ctx) {
                if (!ctx || !ctx.apiUrl) { return { collections: [], items: [] }; }
                var res = await fetch(ctx.apiUrl, {
                    method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin',
                    body: JSON.stringify({ op: 'list_icons', browse_root: ctx.browseRoot || '' })
                });
                var json = await res.json();
                return { collections: (json && json.ok && Array.isArray(json.collections)) ? json.collections : [], items: (json && json.ok && Array.isArray(json.items)) ? json.items : [] };
            },
            uploadIcon: async function (file, ctx) {
                if (!file || !ctx || !ctx.apiUrl) { return null; }
                var dataUrl = await new Promise(function (resolve, reject) {
                    var r = new FileReader();
                    r.onload = function () { resolve(String(r.result || '')); };
                    r.onerror = function () { reject(new Error('File read failed')); };
                    r.readAsDataURL(file);
                });
                var res = await fetch(ctx.apiUrl, {
                    method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin',
                    body: JSON.stringify({ op: 'upload_icon', browse_root: ctx.browseRoot || '', filename: file.name, data_url: dataUrl })
                });
                var json = await res.json();
                return (json && json.ok && json.item) ? json.item : null;
            }
        };
        root.j0.provide('iconProvider', provider, { tier: 'core' });
    }

    function boot() {
        registerIconProvider();
        act.initWherePathToggle();
        act.initViewToggles();
        document.querySelectorAll('[data-j0-inspector-host]').forEach(initInspector);
    }

    if (typeof document !== 'undefined') {
        if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', boot); }
        else { boot(); }
    }
})();