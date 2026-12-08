// PATH: ai0/ui/modules/0070-files-inspector--ui-widget/j0069-inspector-view.js
(function () {
    'use strict';

    var root = typeof globalThis !== 'undefined' ? globalThis : {};
    var VFS_SHOW_UNDERSCORE = 'ai0_view_show_underscore';
    var VFS_SHOW_DOT = 'ai0_view_show_dot';

    function formatBytes(bytes) {
        if (!bytes || bytes <= 0) {
            return '0 B';
        }
        if (bytes < 1024) {
            return bytes + ' B';
        }
        if (bytes < 1048576) {
            return (bytes / 1024).toFixed(1) + ' KB (' + bytes + ' B)';
        }
        return (bytes / 1048576).toFixed(2) + ' MB (' + bytes + ' B)';
    }

    function applyVisibilityFilters(silent) {
        var showU = document.querySelector('[data-j0-view-toggle="underscore"]');
        var showD = document.querySelector('[data-j0-view-toggle="dot"]');
        var allowU = showU ? showU.checked : true;
        var allowD = showD ? showD.checked : true;

        document.querySelectorAll('[data-j0-tree-root] [data-j0-tree-node]').forEach(function (node) {
            var name = node.getAttribute('data-j0-node-name') || '';
            var forced = node.getAttribute('data-j0-force-visible') === 'true';
            var hiddenAttr = name.startsWith('.') || node.getAttribute('data-j0-os-hidden') === 'true';
            var hideNode = !forced && ((!allowU && name.startsWith('_')) || (!allowD && hiddenAttr));
            if (hideNode) {
                node.setAttribute('data-j0-view-hidden', 'true');
            } else {
                node.removeAttribute('data-j0-view-hidden');
            }
        });

        if (!silent && root.j0 && root.j0.bus && typeof root.j0.bus.emit === 'function') {
            root.j0.bus.emit('ai0:tree:visual-changed', { kind: 'visibility' });
        }
    }

    function syncBigIconColorAndRoot(bigIconEl, data, isDirEditable) {
        var ssot = (data && data.ssot && typeof data.ssot === 'object') ? data.ssot : null;
        var effColor = ssot ? (ssot.effective_color || ssot.color || '') : '';
        if (effColor) {
            bigIconEl.setAttribute('data-j0-label-color', effColor);
        } else {
            bigIconEl.removeAttribute('data-j0-label-color');
        }
        bigIconEl.setAttribute('data-j0-project-root', (isDirEditable && data.is_project_root) ? 'true' : 'false');
    }

    function renderBigIcon(bigIconEl, data, isDirEditable) {
        if (!bigIconEl) { return; }
        syncBigIconColorAndRoot(bigIconEl, data, isDirEditable);
        var hydrator = root.j0 && root.j0.services && root.j0.services.treeSsotHydrator;
        if (hydrator && typeof hydrator.ensureReady === 'function') { hydrator.ensureReady(); }
        while (bigIconEl.firstChild) { bigIconEl.removeChild(bigIconEl.firstChild); }
        if (isDirEditable && data.root_icon_url) {
            var img = document.createElement('img');
            img.src = data.root_icon_url;
            img.alt = '';
            bigIconEl.appendChild(img);
            return;
        }
        bigIconEl.textContent = isDirEditable ? (data.root_icon || '') : '';
    }

    function renderWherePath(pathEl, data) {
        if (!pathEl) {
            return;
        }
        while (pathEl.firstChild) {
            pathEl.removeChild(pathEl.firstChild);
        }
        if (!data.marker_tag || !data.marker_dir) {
            pathEl.textContent = data.display_path || '/';
            return;
        }
        var tagBtn = document.createElement('button');
        tagBtn.type = 'button';
        tagBtn.className = 'j0ui-root-tag';
        tagBtn.setAttribute('data-j0-where-toggle', 'collapsed');
        tagBtn.setAttribute('data-j0-marker-tag', data.marker_tag);
        tagBtn.setAttribute('data-j0-marker-dir', data.marker_dir);
        if (data.marker_icon_url) {
            tagBtn.setAttribute('data-j0-marker-icon-url', data.marker_icon_url);
            var img = document.createElement('img');
            img.className = 'j0ui-tree-icon';
            img.src = data.marker_icon_url;
            img.alt = '';
            tagBtn.appendChild(img);
            tagBtn.appendChild(document.createTextNode(' \u25B8'));
        } else {
            tagBtn.textContent = data.marker_tag + ' \u25B8';
        }
        pathEl.appendChild(tagBtn);
        if (data.rel_from_marker) {
            var restSpan = document.createElement('span');
            restSpan.textContent = '/' + data.rel_from_marker;
            pathEl.appendChild(restSpan);
        }
    }

    function setToggleHidden(el, hidden) {
        if (el) {
            el.setAttribute('data-j0-hidden', hidden ? 'true' : 'false');
        }
    }

    function applyInspectorMetaRows(dom, data, isDir) {
        if (dom.nameText) { dom.nameText.textContent = data.name || '/'; }
        if (dom.kind) { dom.kind.textContent = data.is_symlink ? 'Symlink' : (isDir ? 'Folder' : 'File'); }
        renderWherePath(dom.path, data);
        if (dom.size) { dom.size.textContent = isDir ? '\u2014' : formatBytes(data.size); }
        if (dom.mtime) { dom.mtime.textContent = data.mtime_human || '\u2014'; }
        setToggleHidden(dom.itemsRow, !isDir);
        setToggleHidden(dom.items, !isDir);
        if (dom.items) { dom.items.textContent = String(data.direct_items || 0); }
        var hasCat = Boolean(data.cat && data.cat !== 'none');
        setToggleHidden(dom.catRow, !hasCat);
        setToggleHidden(dom.catVal, !hasCat);
        if (dom.catBadge) { dom.catBadge.textContent = hasCat ? (data.cat_label || data.cat) : ''; }
        setToggleHidden(dom.rootRow, !isDir);
        setToggleHidden(dom.rootVal, !isDir);
        if (dom.rootToggle) { dom.rootToggle.checked = Boolean(data.is_project_root); }
    }

    function renderInspectorData(dom, data) {
        var isDir = data.type === 'dir';
        setToggleHidden(dom.editNameBtn, Boolean(data.is_root_dir));
        setToggleHidden(dom.backRootBtn, Boolean(data.is_root_dir));
        if (dom.bigIconBtn) { dom.bigIconBtn.setAttribute('data-j0-editable', isDir ? 'true' : 'false'); }
        renderBigIcon(dom.bigIcon, data, isDir);
        applyInspectorMetaRows(dom, data, isDir);
        if (data.permissions && dom.permOwner && dom.permGroup && dom.permEveryone) {
            dom.permOwner.value = data.permissions.owner || 'rw';
            dom.permGroup.value = data.permissions.group || 'r';
            dom.permEveryone.value = data.permissions.everyone || 'r';
        }
        if (dom.previewSec && dom.previewBox) {
            var hasPreview = typeof data.preview === 'string';
            setToggleHidden(dom.previewSec, !hasPreview);
            dom.previewBox.textContent = hasPreview ? (data.preview + (data.truncated ? '\n\u2026' : '')) : '';
        }
    }

    root.ai0 = root.ai0 || {};
    root.ai0._inspectorView = {
        VFS_SHOW_UNDERSCORE: VFS_SHOW_UNDERSCORE,
        VFS_SHOW_DOT: VFS_SHOW_DOT,
        applyVisibilityFilters: applyVisibilityFilters,
        renderInspectorData: renderInspectorData
    };
})();