// PATH: ai0/ui/modules/0020-tree-browser--ui-widget/j0020b2-tree-dom.js
(function () {
    'use strict';

    var root = typeof globalThis !== 'undefined' ? globalThis : {};
    var sState = (root.j0 && typeof root.j0.ns === 'function') ? root.j0.ns('ai0.treeSearchState') : null;
    if (typeof document === 'undefined' || !sState || !sState.saveSelectedState) {
        return;
    }

    function emitTreeChanged() {
        if (root.j0 && root.j0.bus) {
            root.j0.bus.emit('j0:tree:changed', {});
        }
    }

    function appendRowControls(li, item, hasChildren, rawRel, rawName, excluded) {
        var row = document.createElement('div');
        row.className = 'j0ui-tree-row';
        row.setAttribute('tabindex', '-1');
        if (hasChildren) {
            var caret = document.createElement('button');
            caret.type = 'button';
            caret.className = 'j0ui-tree-caret';
            caret.setAttribute('data-j0-tree-toggle', '');
            caret.textContent = '\u25B8';
            row.appendChild(caret);
        } else {
            var sp = document.createElement('span');
            sp.className = 'j0ui-tree-caret-spacer';
            row.appendChild(sp);
        }
        var cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.setAttribute('data-j0-tree-check', '');
        if (!item.is_dir || item.heavy || hasChildren) {
            cb.name = 'selected_files[]';
        }
        cb.value = rawRel;
        cb.checked = !excluded;
        var lbl = document.createElement('span');
        lbl.className = 'j0ui-tree-label';
        lbl.setAttribute('data-j0-tree-select', '');
        lbl.setAttribute('title', rawName);
        var menuBtn = document.createElement('button');
        menuBtn.type = 'button';
        menuBtn.className = 'j0ui-row-menu-trigger';
        menuBtn.setAttribute('data-j0-row-menu-trigger', '');
        menuBtn.setAttribute('aria-label', 'Item actions');
        menuBtn.textContent = '\u25BE';
        row.append(cb, lbl, menuBtn);
        li.appendChild(row);
    }

    function buildLazyTreeNodeEl(item, parentForceState) {
        var isDir = Boolean(item.is_dir);
        var hasChildren = isDir && Boolean(item.has_children);
        var rawName = String(item.name || '');
        var rawRel = String(item.rel || '');
        var excluded = parentForceState !== null ? !parentForceState : Boolean(item.excluded);
        var li = document.createElement('li');
        li.className = 'j0ui-tree-node';
        var attrMap = {
            'data-j0-label-color': item.color ? String(item.color) : '',
            'data-j0-project-root': item.is_project_root ? 'true' : '',
            'data-j0-symlink': item.is_symlink ? 'true' : '',
            'data-j0-os-hidden': item.os_hidden ? 'true' : '',
            'data-j0-dimmed': (rawName.startsWith('_') || rawName.startsWith('.')) ? 'true' : '',
            'data-j0-has': item.has ? String(item.has) : '',
            'data-j0-custom-icon': item.custom_icon ? String(item.custom_icon) : '',
            'data-j0-custom-icon-frame': item.custom_icon_frame ? String(item.custom_icon_frame) : '',
            'data-j0-custom-icon-transform': item.custom_icon_transform ? JSON.stringify(item.custom_icon_transform) : '',
            'data-j0-custom-icon-box': item.custom_icon_box ? JSON.stringify(item.custom_icon_box) : '',
            'data-j0-custom-icon-tint': item.custom_icon_tint ? JSON.stringify(item.custom_icon_tint) : '',
            'data-j0-note': item.note ? String(item.note) : ''
        };
        Object.keys(attrMap).forEach(function (k) {
            if (attrMap[k]) {
                li.setAttribute(k, attrMap[k]);
            }
        });
        li.setAttribute('data-j0-tree-node', '');
        li.setAttribute('data-j0-node-type', isDir ? 'dir' : 'file');
        li.setAttribute('data-j0-node-path', rawRel);
        li.setAttribute('data-j0-node-name', rawName);
        li.setAttribute('data-j0-cat', String(item.cat || 'none'));
        li.setAttribute('data-j0-excluded', excluded ? 'true' : 'false');
        li.setAttribute('data-j0-loaded', hasChildren ? 'false' : 'true');
        li.setAttribute('data-j0-collapsed', 'true');
        appendRowControls(li, item, hasChildren, rawRel, rawName, excluded);
        if (hasChildren) {
            var ul = document.createElement('ul');
            ul.className = 'j0ui-tree-branch';
            li.appendChild(ul);
        }
        return li;
    }

    function findDirectNodeByRel(host, relPath) {
        if (!host || !relPath) {
            return null;
        }
        return Array.from(host.querySelectorAll('[data-j0-tree-root] [data-j0-tree-node]')).find(function (n) {
            return (n.getAttribute('data-j0-node-path') || '') === relPath;
        }) || null;
    }

    function getVisibleTreeNodes(treeRoot) {
        var result = [];
        var walk = function (ulEl) {
            if (!ulEl) {
                return;
            }
            Array.from(ulEl.children).forEach(function (li) {
                if (!li.hasAttribute('data-j0-tree-node')) {
                    return;
                }
                var hidden = li.getAttribute('data-j0-hidden') === 'true'
                    || li.getAttribute('data-j0-view-hidden') === 'true'
                    || li.getAttribute('data-j0-search-hidden') === 'true';
                if (hidden) {
                    return;
                }
                result.push(li);
                if (li.getAttribute('data-j0-node-type') === 'dir' && li.getAttribute('data-j0-collapsed') === 'false') {
                    walk(li.querySelector(':scope > .j0ui-tree-branch'));
                }
            });
        };
        walk(treeRoot);
        return result;
    }

    function syncRovingTabindex(treeRoot, activeNode) {
        if (!treeRoot) {
            return;
        }
        treeRoot.querySelectorAll('.j0ui-tree-row[tabindex]').forEach(function (r) {
            r.setAttribute('tabindex', '-1');
        });
        var target = activeNode || treeRoot.querySelector('.j0ui-tree-node--selected') || getVisibleTreeNodes(treeRoot)[0] || null;
        var row = target ? target.querySelector(':scope > .j0ui-tree-row') : null;
        if (row) {
            row.setAttribute('tabindex', '0');
        }
    }

    function selectAndFocusTreeNode(host, node, smoothCenter) {
        if (!node) {
            return;
        }
        var treeRoot = host.querySelector('[data-j0-tree-root]');
        document.querySelectorAll('.j0ui-tree-node--selected').forEach(function (el) {
            el.classList.remove('j0ui-tree-node--selected');
        });
        node.classList.add('j0ui-tree-node--selected');
        sState.saveSelectedState(host, node.getAttribute('data-j0-node-path') || '');
        syncRovingTabindex(treeRoot, node);
        var row = node.querySelector(':scope > .j0ui-tree-row');
        if (row) {
            row.focus({ preventScroll: true });
            if (row.scrollIntoView) {
                var opts = smoothCenter
                    ? { behavior: 'smooth', block: 'center', inline: 'nearest' }
                    : { block: 'nearest', inline: 'nearest' };
                row.scrollIntoView(opts);
            }
        }
        if (root.j0 && root.j0.bus) {
            root.j0.bus.emit('j0:tree:select', {
                path: node.getAttribute('data-j0-node-path') || '',
                name: node.getAttribute('data-j0-node-name') || '',
                type: node.getAttribute('data-j0-node-type') || 'file'
            });
        }
    }

    var ns = (root.j0 && typeof root.j0.ns === 'function') ? root.j0.ns('ai0.treeDom') : {};
    Object.assign(ns, {
        emitTreeChanged: emitTreeChanged,
        buildLazyTreeNodeEl: buildLazyTreeNodeEl,
        findDirectNodeByRel: findDirectNodeByRel,
        getVisibleTreeNodes: getVisibleTreeNodes,
        syncRovingTabindex: syncRovingTabindex,
        selectAndFocusTreeNode: selectAndFocusTreeNode
    });
})();