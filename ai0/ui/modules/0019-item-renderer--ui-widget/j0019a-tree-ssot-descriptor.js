// PATH: ai0/ui/modules/0019-item-renderer--ui-widget/j0019a-tree-ssot-descriptor.js
(function () {
    'use strict';

    var root = typeof globalThis !== 'undefined' ? globalThis : {};
    if (typeof document === 'undefined') {
        return;
    }

    function readBootPayload() {
        var el = document.querySelector('script[data-j0-ssot-boot]');
        if (!el) {
            return null;
        }
        try {
            return JSON.parse(el.textContent || '{}');
        } catch (err) {
            return null;
        }
    }

    function attrStr(nodeEl, attrName) {
        return nodeEl.getAttribute(attrName) || '';
    }

    function optVal(val) {
        return val || undefined;
    }

    function parseJsonAttr(nodeEl, attrName) {
        var raw = attrStr(nodeEl, attrName);
        if (!raw) {
            return null;
        }
        try {
            return JSON.parse(raw);
        } catch (err) {
            return null;
        }
    }

    function parseFrameAttr(rawFrame) {
        if (rawFrame === 'true') {
            return 'folder';
        }
        if (rawFrame !== '' && rawFrame !== 'false') {
            return rawFrame;
        }
        return false;
    }

    function nodeToDescriptor(nodeEl) {
        var hasAttr = attrStr(nodeEl, 'data-j0-has');
        return {
            name: attrStr(nodeEl, 'data-j0-node-name'),
            kind: attrStr(nodeEl, 'data-j0-node-type') === 'dir' ? 'dir' : 'file',
            has: hasAttr ? hasAttr.split(',').filter(Boolean) : [],
            icon: optVal(attrStr(nodeEl, 'data-j0-custom-icon')),
            customIconFrame: parseFrameAttr(attrStr(nodeEl, 'data-j0-custom-icon-frame')),
            transform: optVal(parseJsonAttr(nodeEl, 'data-j0-custom-icon-transform')),
            customIconBox: optVal(parseJsonAttr(nodeEl, 'data-j0-custom-icon-box')),
            customIconTint: optVal(parseJsonAttr(nodeEl, 'data-j0-custom-icon-tint')),
            note: optVal(attrStr(nodeEl, 'data-j0-note')),
            isRoot: attrStr(nodeEl, 'data-j0-project-root') === 'true',
            isSymlink: attrStr(nodeEl, 'data-j0-symlink') === 'true',
            isHidden: attrStr(nodeEl, 'data-j0-os-hidden') === 'true',
            labelColor: attrStr(nodeEl, 'data-j0-label-color')
        };
    }

    function applyStoredVisibilityFilters(treeRoot) {
        if (!treeRoot || !root.j0 || !root.j0.vfs || typeof root.j0.vfs.kv !== 'function') {
            return;
        }
        var kv = root.j0.vfs.kv();
        var showU = kv.get('ai0_view_show_underscore', '1') !== '0';
        var showD = kv.get('ai0_view_show_dot', '1') !== '0';
        treeRoot.querySelectorAll('[data-j0-tree-node]').forEach(function (node) {
            var name = attrStr(node, 'data-j0-node-name');
            var isForced = attrStr(node, 'data-j0-force-visible') === 'true';
            var isDot = name.charAt(0) === '.' || attrStr(node, 'data-j0-os-hidden') === 'true';
            var hideNode = !isForced && ((!showU && name.charAt(0) === '_') || (!showD && isDot));
            if (hideNode) {
                node.setAttribute('data-j0-view-hidden', 'true');
            } else {
                node.removeAttribute('data-j0-view-hidden');
            }
        });
    }

    function mountRenderedContent(targetEl, renderedOrHtml) {
        if (!targetEl) {
            return;
        }
        if (renderedOrHtml && typeof renderedOrHtml === 'object' && renderedOrHtml.node) {
            targetEl.replaceChildren(renderedOrHtml.node.cloneNode(true));
            return;
        }
        var html = (renderedOrHtml && typeof renderedOrHtml === 'object') ? renderedOrHtml.html : renderedOrHtml;
        var frag = document.createRange().createContextualFragment(String(html || ''));
        targetEl.replaceChildren(frag);
    }

    var ns = (root.j0 && typeof root.j0.ns === 'function') ? root.j0.ns('ai0.treeSsot') : {};
    Object.assign(ns, {
        readBootPayload: readBootPayload,
        nodeToDescriptor: nodeToDescriptor,
        applyStoredVisibilityFilters: applyStoredVisibilityFilters,
        mountRenderedContent: mountRenderedContent
    });
})();