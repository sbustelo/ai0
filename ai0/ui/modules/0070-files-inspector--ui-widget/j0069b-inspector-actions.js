// PATH: ai0/ui/modules/0070-files-inspector--ui-widget/j0069b-inspector-actions.js
(function () {
    'use strict';

    var root = typeof globalThis !== 'undefined' ? globalThis : {};
    var view = (root.j0 && typeof root.j0.ns === 'function') ? root.j0.ns('ai0.inspectorView') : null;
    if (!view || typeof view.renderInspectorData !== 'function') { return; }

    function syncNodeAttrs(selector, targetRel, attrsMap) {
        document.querySelectorAll(selector).forEach(function (n) {
            if ((n.getAttribute('data-j0-node-path') || '') !== targetRel) {
                return;
            }
            Object.keys(attrsMap).forEach(function (k) {
                var v = attrsMap[k];
                if (v) {
                    n.setAttribute(k, v);
                } else {
                    n.removeAttribute(k);
                }
            });
        });
    }

    function buildIconAttrsMap(res, payload, targetRel) {
        var savedFrame = typeof res.custom_icon_frame === 'string'
            ? res.custom_icon_frame
            : (res.custom_icon_frame ? 'folder' : '');
        var customIcon = targetRel === ''
            ? (res.icon_url || (res.icon || ''))
            : ((res.ssot && res.ssot.custom_icon) || res.icon_url || (payload.value ? (res.icon || '') : ''));
        return {
            'data-j0-custom-icon': customIcon,
            'data-j0-custom-icon-frame': savedFrame,
            'data-j0-custom-icon-transform': res.custom_icon_transform ? JSON.stringify(res.custom_icon_transform) : '',
            'data-j0-custom-icon-box': res.custom_icon_box ? JSON.stringify(res.custom_icon_box) : '',
            'data-j0-custom-icon-tint': res.custom_icon_tint ? JSON.stringify(res.custom_icon_tint) : ''
        };
    }

    function applySavedIconPayload(res, payload, currentRel, apiCall, renderData, setStatus) {
        var targetRel = typeof res.rel === 'string' ? res.rel : currentRel;
        var selector = targetRel === '' ? '.j0ui-tree-toolbar--root[data-j0-tree-node]' : '[data-j0-tree-root] [data-j0-tree-node]';
        syncNodeAttrs(selector, targetRel, buildIconAttrsMap(res, payload, targetRel));
        apiCall({ op: 'inspect' }).then(function (fresh) {
            if (fresh && fresh.ok) { renderData(fresh); }
        });
        setStatus(res.message || '', false);
        if (root.j0 && root.j0.bus && typeof root.j0.bus.emit === 'function') {
            root.j0.bus.emit('ai0:tree:visual-changed', { kind: 'icon', rel: targetRel });
            root.j0.bus.emit('ai0:node:icon-changed', {
                rel: targetRel, absPath: res.abs_path || '', icon: res.icon || '', iconUrl: res.icon_url || ''
            });
        }
    }

    async function handleIconSelected(payload, getState, apiCall, renderData, setStatus) {
        if (!payload || typeof payload.value !== 'string') {
            return;
        }
        var frameName = (typeof payload.customIconFrame === 'string' && payload.customIconFrame !== '')
            ? payload.customIconFrame
            : (payload.customIconFrame === true ? 'folder' : '');
        var useFrame = frameName !== '';
        var res = await apiCall({
            op: 'update_attr',
            field: 'root_icon',
            value: payload.value,
            custom_icon_frame: useFrame ? frameName : false,
            custom_icon_transform: (payload.value && payload.customIconTransform) ? payload.customIconTransform : null,
            custom_icon_box: (useFrame && payload.customIconBox) ? payload.customIconBox : null,
            custom_icon_tint: (useFrame && payload.customIconTint) ? payload.customIconTint : null
        });
        if (!res || !res.ok) {
            setStatus((res && res.message) || 'Failed to update icon.', true);
            return;
        }
        applySavedIconPayload(res, payload, getState().currentRel, apiCall, renderData, setStatus);
    }

    async function handleRootToggleChange(toggle, dom, getState, apiCall, setStatus) {
        var st = getState();
        if (!st.currentData || st.currentData.type !== 'dir') {
            return;
        }
        var nextState = toggle.checked;
        var res = await apiCall({ op: 'update_attr', field: 'is_project_root', value: nextState });
        if (!res || !res.ok) {
            toggle.checked = !nextState;
            setStatus((res && res.message) || 'Failed to update Project Root.', true);
            return;
        }
        st.currentData.is_project_root = nextState;
        var flag = nextState ? 'true' : 'false';
        if (dom.bigIcon) {
            dom.bigIcon.setAttribute('data-j0-project-root', flag);
        }
        if (st.currentRel === '') {
            var rootSlot = document.querySelector('[data-j0-dropdown-trigger="ai0-files-root"] .j0ui-icon-slot');
            if (rootSlot) {
                rootSlot.setAttribute('data-j0-project-root', flag);
            }
        } else {
            syncNodeAttrs('[data-j0-tree-root] [data-j0-tree-node], .j0ui-shallow-item', st.currentRel, {
                'data-j0-project-root': nextState ? 'true' : ''
            });
        }
        setStatus(res.message || '', false);
        if (root.j0 && root.j0.bus && typeof root.j0.bus.emit === 'function') {
            root.j0.bus.emit('ai0:tree:visual-changed', { kind: 'project-root', rel: st.currentRel, value: nextState });
        }
    }

    function initViewToggles() {
        var showU = document.querySelector('[data-j0-view-toggle="underscore"]');
        var showD = document.querySelector('[data-j0-view-toggle="dot"]');
        if (root.j0 && root.j0.vfs && typeof root.j0.vfs.kv === 'function') {
            var kv = root.j0.vfs.kv();
            if (showU) {
                showU.checked = kv.get(view.VFS_SHOW_UNDERSCORE, '1') !== '0';
            }
            if (showD) {
                showD.checked = kv.get(view.VFS_SHOW_DOT, '1') !== '0';
            }
        }
        document.addEventListener('change', function (event) {
            var toggle = event.target.closest('[data-j0-view-toggle]');
            if (!toggle) {
                return;
            }
            var kind = toggle.getAttribute('data-j0-view-toggle');
            document.querySelectorAll('[data-j0-tree-root] [data-j0-force-visible="true"]').forEach(function (n) {
                n.removeAttribute('data-j0-force-visible');
            });
            if (root.j0 && root.j0.vfs && typeof root.j0.vfs.kv === 'function') {
                root.j0.vfs.kv().set(kind === 'dot' ? view.VFS_SHOW_DOT : view.VFS_SHOW_UNDERSCORE, toggle.checked ? '1' : '0');
            }
            view.applyVisibilityFilters();
        });
        if (root.j0 && root.j0.bus && typeof root.j0.bus.on === 'function') {
            root.j0.bus.on('ai0:tree:swapped', function () {
                view.applyVisibilityFilters(false);
            });
        }
        view.applyVisibilityFilters(true);
    }

    function initWherePathToggle() {
        document.addEventListener('click', function (event) {
            var btn = event.target.closest ? event.target.closest('[data-j0-where-toggle]') : null;
            if (!btn) {
                return;
            }
            var expanded = btn.getAttribute('data-j0-where-toggle') === 'expanded';
            btn.setAttribute('data-j0-where-toggle', expanded ? 'collapsed' : 'expanded');
            btn.textContent = expanded ? ((btn.getAttribute('data-j0-marker-tag') || '') + ' \u25B8') : ((btn.getAttribute('data-j0-marker-dir') || '') + ' \u25BE');
        });
    }

    var ns = (root.j0 && typeof root.j0.ns === 'function') ? root.j0.ns('ai0.inspectorActions') : {};
    ns.handleIconSelected = handleIconSelected;
    ns.handleRootToggleChange = handleRootToggleChange;
    ns.initViewToggles = initViewToggles;
    ns.initWherePathToggle = initWherePathToggle;
})();