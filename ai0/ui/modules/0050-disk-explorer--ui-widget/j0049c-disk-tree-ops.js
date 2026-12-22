// PATH: ai0/ui/modules/0050-disk-explorer--ui-widget/j0049c-disk-tree-ops.js
(function () {
    'use strict';

    var root = typeof globalThis !== 'undefined' ? globalThis : {};
    if (typeof document === 'undefined') {
        return;
    }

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
        if (!targetEl) {
            return;
        }
        targetEl.textContent = '';
        targetEl.appendChild(buildIconElement(iconVal, iconUrl, cls));
    }

    function applyLiveIconUpdate(info) {
        if (!info || typeof info !== 'object') {
            return;
        }
        var rel = typeof info.rel === 'string' ? info.rel : '';
        var absPath = typeof info.absPath === 'string' ? info.absPath : '';
        var iconVal = info.icon || '';
        var iconUrl = info.iconUrl || '';
        if (rel === '') {
            replaceIconNode(document.querySelector('[data-j0-dropdown-trigger="ai0-files-root"] .j0ui-icon'), iconVal, iconUrl, 'j0ui-toolbar-icon');
        } else {
            document.querySelectorAll('[data-j0-tree-node], .j0ui-shallow-item').forEach(function (node) {
                if ((node.getAttribute('data-j0-node-path') || '') !== rel) {
                    return;
                }
                if (iconUrl || iconVal) {
                    node.setAttribute('data-j0-custom-icon', iconUrl || iconVal);
                } else {
                    node.removeAttribute('data-j0-custom-icon');
                }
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
        if (!nextRoot) {
            return;
        }
        if (vfsKey && root.j0 && root.j0.vfs && typeof root.j0.vfs.kv === 'function') {
            root.j0.vfs.kv().set(vfsKey, nextRoot);
        }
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
        if (!targetEl || !sourceEl) {
            return;
        }
        targetEl.textContent = '';
        Array.from(sourceEl.childNodes).forEach(function (ch) {
            targetEl.appendChild(ch.cloneNode(true));
        });
    }

    async function refreshTreeInPlace(selectRel, forceReveal) {
        var curTree = document.querySelector('[data-j0-tree-root]');
        if (!curTree) {
            root.location.reload();
            return;
        }
        var scrollY = curTree.scrollTop;
        try {
            var resp = await fetch(root.location.href, { credentials: 'same-origin', cache: 'no-store' });
            var doc = new DOMParser().parseFromString(await resp.text(), 'text/html');
            var nextTree = doc.querySelector('[data-j0-tree-root]');
            if (!nextTree) {
                root.location.reload();
                return;
            }
            swapContainerNodes(curTree, nextTree);
            if (forceReveal && selectRel) {
                revealForcedNode(curTree, selectRel);
            }
            curTree.scrollTop = scrollY;
            swapContainerNodes(document.querySelector('[data-j0-panel="purge"]'), doc.querySelector('[data-j0-panel="purge"]'));
            var nextStats = doc.querySelector('[data-j0-tree-stats]');
            var curStats = document.querySelector('[data-j0-tree-stats]');
            if (nextStats && curStats) {
                curStats.textContent = nextStats.textContent;
            }
            if (root.j0 && root.j0.bus && typeof root.j0.bus.emit === 'function') {
                root.j0.bus.emit('ai0:tree:swapped', { selectRel: selectRel || '', forceReveal: Boolean(forceReveal) });
            }
        } catch (err) {
            root.location.reload();
        }
    }

    function initRootSelects() {
        var rootSel = document.querySelector('[data-j0-root-select][data-j0-vfs-root-key]');
        if (!rootSel) {
            return;
        }
        var vfsKey = rootSel.getAttribute('data-j0-vfs-root-key') || '';
        var hasExplicit = new URL(root.location.href).searchParams.has('root');
        if (hasExplicit && vfsKey && root.j0 && root.j0.vfs && typeof root.j0.vfs.kv === 'function') {
            root.j0.vfs.kv().set(vfsKey, rootSel.value);
        } else if (!hasExplicit && vfsKey && root.j0 && root.j0.vfs && typeof root.j0.vfs.kv === 'function') {
            var saved = root.j0.vfs.kv().get(vfsKey, null);
            if (saved && saved !== rootSel.value) {
                navigateToRoot(saved, vfsKey);
                return;
            }
        }
        rootSel.addEventListener('change', function () {
            navigateToRoot(rootSel.value, vfsKey);
        });
        var subSel = document.querySelector('[data-j0-subdir-select]');
        if (subSel) {
            subSel.addEventListener('change', function () {
                if (subSel.value) {
                    navigateToRoot(subSel.value, vfsKey);
                }
            });
        }
    }

    var ns = (root.j0 && typeof root.j0.ns === 'function') ? root.j0.ns('ai0.diskTreeOps') : {};
    ns.applyLiveIconUpdate = applyLiveIconUpdate;
    ns.postAction = postAction;
    ns.refreshTreeInPlace = refreshTreeInPlace;
    ns.initRootSelects = initRootSelects;
})();