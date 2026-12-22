// PATH: ai0/ui/modules/0020-tree-browser--ui-widget/j0020b3-tree-loader.js
(function () {
    'use strict';

    var root = typeof globalThis !== 'undefined' ? globalThis : {};
    var tRec = (root.j0 && typeof root.j0.ns === 'function') ? root.j0.ns('ai0.treeReconcile') : null;
    var tDom = (root.j0 && typeof root.j0.ns === 'function') ? root.j0.ns('ai0.treeDom') : null;
    if (typeof document === 'undefined' || !tRec || !tDom || !tDom.buildLazyTreeNodeEl) {
        return;
    }

    var pendingLoads = new WeakMap();

    async function fetchBranchItems(apiUrl, browseRoot, relPath) {
        var body = JSON.stringify({ op: 'list_dir', browse_root: browseRoot, rel_path: relPath });
        var resp = await fetch(apiUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body });
        var data = await resp.json();
        return (data && data.ok && Array.isArray(data.items)) ? data.items : null;
    }

    function populateBranchItems(ulEl, items, forceState) {
        ulEl.textContent = '';
        var frag = document.createDocumentFragment();
        items.forEach(function (it) {
            frag.appendChild(tDom.buildLazyTreeNodeEl(it, forceState));
        });
        ulEl.appendChild(frag);
        var hydrator = (root.j0 && typeof root.j0.optional === 'function') ? root.j0.optional('treeSsotHydrator') : null;
        if (hydrator) {
            hydrator.hydrateAllTrees(false);
        }
    }

    async function loadDirChildren(host, dirNode) {
        if (!host || !dirNode || dirNode.getAttribute('data-j0-loaded') !== 'false') {
            return true;
        }
        if (pendingLoads.has(dirNode)) {
            return pendingLoads.get(dirNode);
        }
        var apiUrl = host.getAttribute('data-j0-api-url') || '';
        if (!apiUrl) {
            dirNode.setAttribute('data-j0-loaded', 'true');
            return false;
        }
        var task = (async function () {
            try {
                var browseRoot = host.getAttribute('data-j0-tree-root-key') || '';
                var relPath = dirNode.getAttribute('data-j0-node-path') || '';
                var items = await fetchBranchItems(apiUrl, browseRoot, relPath);
                if (!items) {
                    return false;
                }
                var branch = dirNode.querySelector(':scope > .j0ui-tree-branch') || document.createElement('ul');
                if (!branch.parentNode) {
                    branch.className = 'j0ui-tree-branch';
                    dirNode.appendChild(branch);
                }
                var parentCb = dirNode.querySelector(':scope > .j0ui-tree-row [data-j0-tree-check]');
                var fState = (dirNode.getAttribute('data-j0-user-toggled') === 'true' && parentCb) ? Boolean(parentCb.checked) : null;
                populateBranchItems(branch, items, fState);
                if (parentCb) {
                    parentCb.removeAttribute('name');
                }
                dirNode.setAttribute('data-j0-loaded', 'true');
                var tr = host.querySelector('[data-j0-tree-root]');
                if (tr) {
                    tRec.fileBoxesCache.delete(tr);
                }
                tRec.reconcileAncestors(host, dirNode);
                if (root.j0 && root.j0.bus) {
                    root.j0.bus.emit('ai0:tree:branch-loaded', { rel: relPath, dirNode: dirNode });
                }
                return true;
            } catch (err) {
                return false;
            } finally {
                pendingLoads.delete(dirNode);
            }
        })();
        pendingLoads.set(dirNode, task);
        return task;
    }

    async function reloadBranch(host, branchRel) {
        var apiUrl = host ? (host.getAttribute('data-j0-api-url') || '') : '';
        if (!host || !apiUrl) {
            return false;
        }
        var cleanRel = String(branchRel || '').replace(/^\/+|\/+$/g, '');
        var dirNode = cleanRel === '' ? null : (Array.from(host.querySelectorAll('[data-j0-tree-node][data-j0-node-type="dir"]')).find(function (n) {
            return (n.getAttribute('data-j0-node-path') || '') === cleanRel;
        }) || null);
        var targetUl = cleanRel === '' ? host.querySelector('[data-j0-tree-root]') : (dirNode ? dirNode.querySelector(':scope > .j0ui-tree-branch') : null);
        if (!targetUl && dirNode) {
            targetUl = document.createElement('ul');
            targetUl.className = 'j0ui-tree-branch';
            dirNode.appendChild(targetUl);
        }
        if (!targetUl) {
            return false;
        }
        try {
            var items = await fetchBranchItems(apiUrl, host.getAttribute('data-j0-tree-root-key') || '', cleanRel);
            if (!items) {
                return false;
            }
            populateBranchItems(targetUl, items, null);
            if (dirNode) {
                dirNode.setAttribute('data-j0-loaded', 'true');
            }
            var tr = host.querySelector('[data-j0-tree-root]');
            if (tr) {
                tRec.fileBoxesCache.delete(tr);
            }
            tRec.reconcileTree(host);
            tDom.syncRovingTabindex(tr, null);
            tDom.emitTreeChanged();
            return true;
        } catch (err) {
            return false;
        }
    }

    async function ensurePathLoaded(host, relPath) {
        var parts = String(relPath || '').trim().split('/').filter(Boolean);
        var acc = '';
        var curNode = null;
        for (var i = 0; i < parts.length; i++) {
            acc = acc === '' ? parts[i] : (acc + '/' + parts[i]);
            curNode = tDom.findDirectNodeByRel(host, acc);
            if (!curNode) {
                return null;
            }
            var needLoad = i < parts.length - 1
                && curNode.getAttribute('data-j0-node-type') === 'dir'
                && curNode.getAttribute('data-j0-loaded') === 'false';
            if (needLoad) {
                await loadDirChildren(host, curNode);
            }
        }
        return curNode;
    }

    async function expandDirNode(host, node) {
        if (!host || !node || node.getAttribute('data-j0-node-type') !== 'dir') {
            return false;
        }
        var caret = node.querySelector(':scope > .j0ui-tree-row [data-j0-tree-toggle]');
        if (!caret) {
            return false;
        }
        if (node.getAttribute('data-j0-loaded') === 'false') {
            node.setAttribute('data-j0-collapsed', 'false');
            caret.textContent = '\u25BE';
            await loadDirChildren(host, node);
        }
        var branch = node.querySelector(':scope > .j0ui-tree-branch');
        var hasKids = Boolean(branch && branch.children.length > 0);
        node.setAttribute('data-j0-collapsed', hasKids ? 'false' : 'true');
        caret.textContent = hasKids ? '\u25BE' : '\u25B8';
        return hasKids;
    }

    var ns = (root.j0 && typeof root.j0.ns === 'function') ? root.j0.ns('ai0.treeLoaderCore') : {};
    Object.assign(ns, {
        loadDirChildren: loadDirChildren,
        reloadBranch: reloadBranch,
        ensurePathLoaded: ensurePathLoaded,
        expandDirNode: expandDirNode
    });
})();