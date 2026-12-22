// PATH: ai0/ui/modules/0070-files-inspector--ui-widget/j0068-inspector-ssot-header.js
(function () {
    'use strict';

    var root = typeof globalThis !== 'undefined' ? globalThis : {};

    function buildInspectorDescriptor(data, isDir) {
        var ssot = (data && data.ssot && typeof data.ssot === 'object') ? data.ssot : {};
        var hasCustom = Boolean(data.has_custom_icon || ssot.custom_icon);
        return {
            name: data.name || '/',
            kind: isDir ? 'dir' : 'file',
            has: Array.isArray(ssot.has) ? ssot.has : [],
            icon: hasCustom ? (ssot.custom_icon || data.root_icon_url || data.root_icon || '') : '',
            customIconFrame: hasCustom ? (ssot.custom_icon_frame || data.custom_icon_frame || '') : '',
            transform: hasCustom ? (ssot.custom_icon_transform || data.custom_icon_transform || null) : null,
            customIconBox: hasCustom ? (ssot.custom_icon_box || data.custom_icon_box || null) : null,
            customIconTint: hasCustom ? (ssot.custom_icon_tint || data.custom_icon_tint || null) : null,
            isRoot: Boolean(data.is_project_root),
            isSymlink: Boolean(data.is_symlink),
            isHidden: Boolean(ssot.is_hidden),
            labelColor: ssot.effective_color || ssot.color || '',
            note: data.note || ssot.note || ''
        };
    }

    function bindRawNameToggle(nameEl) {
        if (!nameEl || nameEl.hasAttribute('data-j0-raw-bound')) { return; }
        nameEl.setAttribute('data-j0-raw-bound', 'true');
        nameEl.addEventListener('click', function () {
            var showRaw = nameEl.getAttribute('data-j0-show-raw') !== 'true';
            nameEl.setAttribute('data-j0-show-raw', showRaw ? 'true' : 'false');
            if (showRaw) {
                nameEl._ssotNodes = Array.from(nameEl.childNodes);
                nameEl.textContent = nameEl.getAttribute('data-j0-raw-name') || '/';
                return;
            }
            if (!Array.isArray(nameEl._ssotNodes)) { return; }
            while (nameEl.firstChild) { nameEl.removeChild(nameEl.firstChild); }
            nameEl._ssotNodes.forEach(function (n) { nameEl.appendChild(n); });
        });
    }

    function mountSsotIcon(bigIconEl, rendered, data, isDir, syncFn) {
        if (!bigIconEl) { return; }
        if (typeof syncFn === 'function') { syncFn(bigIconEl, data, isDir); }
        while (bigIconEl.firstChild) { bigIconEl.removeChild(bigIconEl.firstChild); }
        var frame = (rendered && rendered.node) ? rendered.node.querySelector('.ai0i__frame') : null;
        if (frame) {
            bigIconEl.appendChild(frame);
            return;
        }
        bigIconEl.textContent = data.root_icon || '';
    }

    function mountSsotName(nameEl, rendered, data) {
        if (!nameEl) { return; }
        var nm = (rendered && rendered.node) ? rendered.node.querySelector('.ai0i__nm') : null;
        nameEl.setAttribute('data-j0-raw-name', data.name || '/');
        nameEl.setAttribute('data-j0-show-raw', 'false');
        while (nameEl.firstChild) { nameEl.removeChild(nameEl.firstChild); }
        if (nm) {
            nameEl.appendChild(nm);
        } else {
            nameEl.textContent = data.name || '/';
        }
        bindRawNameToggle(nameEl);
    }

    function renderSsotHeader(dom, data, isDir, syncFn) {
        var opt = (root.j0 && typeof root.j0.optional === 'function') ? root.j0.optional : null;
        var hydrator = opt ? opt('treeSsotHydrator') : null;
        if (hydrator && typeof hydrator.ensureReady === 'function') { hydrator.ensureReady(); }
        var renderer = opt ? opt('itemRenderer') : null;
        var rendered = (renderer && typeof renderer.renderHTML === 'function')
            ? renderer.renderHTML(buildInspectorDescriptor(data, isDir))
            : null;
        mountSsotIcon(dom.bigIcon, rendered, data, isDir, syncFn);
        mountSsotName(dom.nameText, rendered, data);
    }

    var ns = (root.j0 && typeof root.j0.ns === 'function') ? root.j0.ns('ai0.inspectorHeader') : {};
    ns.renderSsotHeader = renderSsotHeader;
})();