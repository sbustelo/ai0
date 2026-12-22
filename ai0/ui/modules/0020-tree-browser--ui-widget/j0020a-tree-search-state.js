// PATH: ai0/ui/modules/0020-tree-browser--ui-widget/j0020a-tree-search-state.js
(function () {
    'use strict';

    var root = typeof globalThis !== 'undefined' ? globalThis : {};
    var restorationPromises = new WeakMap();
    var restoringFlag = new WeakMap();

    function expKey(host) {
        var rk = host && host.getAttribute ? (host.getAttribute('data-j0-tree-root-key') || 'default') : 'default';
        return 'ai0_tree_expanded::' + rk;
    }

    function selKey(host) {
        var rk = host && host.getAttribute ? (host.getAttribute('data-j0-tree-root-key') || 'default') : 'default';
        return 'ai0_tree_selected::' + rk;
    }

    function saveSelectedState(host, relPath) {
        if (!host || restoringFlag.get(host) || !root.j0 || !root.j0.vfs || typeof root.j0.vfs.kv !== 'function') { return; }
        root.j0.vfs.kv().set(selKey(host), String(relPath || ''));
    }

    function saveExpandedState(host) {
        if (!host || restoringFlag.get(host) || !root.j0 || !root.j0.vfs || typeof root.j0.vfs.kv !== 'function') { return; }
        var expanded = [];
        host.querySelectorAll('[data-j0-tree-node][data-j0-node-type="dir"][data-j0-collapsed="false"]').forEach(function (node) {
            var branch = node.querySelector(':scope > .j0ui-tree-branch');
            var rel = node.getAttribute('data-j0-node-path');
            if (rel && branch && branch.children.length > 0) { expanded.push(rel); }
        });
        root.j0.vfs.kv().set(expKey(host), JSON.stringify(expanded));
    }

    function applyCollapsedStates(host, expandedSet) {
        host.querySelectorAll('[data-j0-tree-node][data-j0-node-type="dir"]').forEach(function (node) {
            var caret = node.querySelector(':scope > .j0ui-tree-row [data-j0-tree-toggle]');
            if (!caret) { return; }
            var branch = node.querySelector(':scope > .j0ui-tree-branch');
            var rel = node.getAttribute('data-j0-node-path') || '';
            var isOpen = Boolean(branch && branch.children.length > 0) && expandedSet.has(rel);
            node.setAttribute('data-j0-collapsed', isOpen ? 'false' : 'true');
            caret.textContent = isOpen ? '\u25BE' : '\u25B8';
        });
    }

    async function restoreExpandedState(host, ops) {
        if (!host || !root.j0 || !root.j0.vfs || typeof root.j0.vfs.kv !== 'function') { return; }
        var raw = root.j0.vfs.kv().get(expKey(host), null);
        if (!raw) {
            ops.syncCollapse(host);
            return;
        }
        var list = [];
        try {
            list = JSON.parse(raw);
        } catch (err) {
            return;
        }
        if (!Array.isArray(list) || list.length === 0) {
            ops.syncCollapse(host);
            return;
        }
        var clean = Array.from(new Set(list.filter(function (x) { return typeof x === 'string' && x.trim() !== ''; })))
            .sort(function (a, b) { return a.split('/').length - b.split('/').length; });
        var byDepth = new Map();
        clean.forEach(function (rel) {
            var d = rel.split('/').length;
            if (!byDepth.has(d)) { byDepth.set(d, []); }
            byDepth.get(d).push(rel);
        });
        restoringFlag.set(host, true);
        try {
            var depths = Array.from(byDepth.keys()).sort(function (a, b) { return a - b; });
            for (var i = 0; i < depths.length; i++) {
                await Promise.all(byDepth.get(depths[i]).map(async function (rel) {
                    var node = await ops.ensurePathLoaded(host, rel);
                    if (node && node.getAttribute('data-j0-node-type') === 'dir') { await ops.expandDirNode(host, node); }
                }));
            }
            applyCollapsedStates(host, new Set(clean));
        } finally {
            restoringFlag.set(host, false);
        }
        ops.reconcile(host);
        saveExpandedState(host);
    }

    function syncSearchDropdownItem(host, isSearching) {
        var ddSep = document.querySelector('[data-j0-search-dd-sep]');
        var ddItem = document.querySelector('[data-j0-search-dd-item]');
        var ddLabel = document.querySelector('[data-j0-search-dd-label]');
        var trigLbl = host.querySelector('[data-j0-root-header-label], [data-j0-dropdown-trigger="ai0-files-root"] .j0-dropdown-label');
        if (!ddItem) { return; }
        var title = (ddItem.getAttribute('data-j0-search-prefix') || 'Search in') + ' ' + (ddItem.getAttribute('data-j0-root-label') || '/');
        if (ddSep) { ddSep.setAttribute('data-j0-hidden', isSearching ? 'false' : 'true'); }
        ddItem.setAttribute('data-j0-hidden', isSearching ? 'false' : 'true');
        if (ddLabel) { ddLabel.textContent = title; }
        if (trigLbl) {
            if (!trigLbl.hasAttribute('data-j0-orig-label')) { trigLbl.setAttribute('data-j0-orig-label', trigLbl.textContent || ''); }
            trigLbl.textContent = isSearching ? title : (trigLbl.getAttribute('data-j0-orig-label') || '');
        }
    }

    function filterTreeBranch(ulEl, needle, counter) {
        var anyVis = false;
        Array.from(ulEl.children).forEach(function (li) {
            if (!li.hasAttribute('data-j0-tree-node')) { return; }
            var hit = (li.getAttribute('data-j0-node-name') || '').toLowerCase().includes(needle)
                || (li.getAttribute('data-j0-node-path') || '').toLowerCase().includes(needle);
            var childUl = li.querySelector(':scope > .j0ui-tree-branch');
            var childHit = childUl ? filterTreeBranch(childUl, needle, counter) : false;
            if (hit) {
                counter.hits += 1;
                li.setAttribute('data-j0-search-hit', 'true');
            } else {
                li.removeAttribute('data-j0-search-hit');
            }
            if (hit || childHit) {
                li.removeAttribute('data-j0-search-hidden');
                if (childHit) {
                    li.setAttribute('data-j0-collapsed', 'false');
                    var caret = li.querySelector(':scope > .j0ui-tree-row [data-j0-tree-toggle]');
                    if (caret) { caret.textContent = '\u25BE'; }
                }
                anyVis = true;
            } else { li.setAttribute('data-j0-search-hidden', 'true'); }
        });
        return anyVis;
    }

    async function materializeSearchAncestors(host, needle, ops) {
        var apiUrl = host.getAttribute('data-j0-api-url') || '';
        var browseRoot = host.getAttribute('data-j0-tree-root-key') || '';
        var treeRoot = host.querySelector('[data-j0-tree-root]');
        if (!apiUrl || !needle || !treeRoot) { return; }
        try {
            var body = JSON.stringify({ op: 'search', browse_root: browseRoot, rel_path: '', query: needle });
            var data = await (await fetch(apiUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body })).json();
            if (!data || !data.ok || !Array.isArray(data.ancestors)) { return; }
            for (var i = 0; i < data.ancestors.length; i++) {
                var ancRel = String(data.ancestors[i] || '');
                var ancNode = Array.from(treeRoot.querySelectorAll('[data-j0-tree-node]')).find(function (n) {
                    return (n.getAttribute('data-j0-node-path') || '') === ancRel;
                });
                if (ancNode && ancNode.getAttribute('data-j0-loaded') === 'false') { await ops.loadDirChildren(host, ancNode); }
            }
            if (host.getAttribute('data-j0-search-active') === 'true') { ops.applySearch(host, needle); }
        } catch (err) {
            return;
        }
    }

    function clearTreeSearch(host, bannerEl, ops) {
        host.removeAttribute('data-j0-search-active');
        host.removeAttribute('data-j0-search-remote-done');
        host.querySelectorAll('[data-j0-search-hidden], [data-j0-search-hit]').forEach(function (el) {
            el.removeAttribute('data-j0-search-hidden');
            el.removeAttribute('data-j0-search-hit');
        });
        if (bannerEl) {
            bannerEl.setAttribute('data-j0-hidden', 'true');
        }
        syncSearchDropdownItem(host, false);
        restoreExpandedState(host, ops);
        ops.reconcile(host);
    }

    function filterShallowList(shallowList, needle, counter) {
        shallowList.querySelectorAll('.j0ui-shallow-item').forEach(function (li) {
            var hit = (li.getAttribute('data-j0-node-name') || '').toLowerCase().includes(needle);
            if (hit) {
                counter.hits += 1;
                li.setAttribute('data-j0-search-hit', 'true');
                li.removeAttribute('data-j0-search-hidden');
            } else {
                li.removeAttribute('data-j0-search-hit');
                li.setAttribute('data-j0-search-hidden', 'true');
            }
        });
    }

    function applyTreeSearch(host, rawQuery, ops) {
        var needle = String(rawQuery || '').trim().toLowerCase();
        var bannerEl = host.querySelector('[data-j0-search-banner]');
        var bannerTextEl = host.querySelector('[data-j0-search-banner-text]');
        var treeRoot = host.querySelector('[data-j0-tree-root]');
        var shallowList = host.querySelector('.j0ui-shallow-list');
        if (needle === '') {
            clearTreeSearch(host, bannerEl, ops);
            return;
        }
        host.setAttribute('data-j0-search-active', 'true');
        var counter = { hits: 0 };
        if (treeRoot) {
            filterTreeBranch(treeRoot, needle, counter);
            ops.syncCollapse(host);
            var hydrator = (root.j0 && typeof root.j0.optional === 'function') ? root.j0.optional('treeSsotHydrator') : null;
            if (hydrator) {
                hydrator.hydrateAllTrees(false);
            }
        } else if (shallowList) {
            filterShallowList(shallowList, needle, counter);
        }
        if (bannerEl && bannerTextEl) {
            bannerTextEl.textContent = counter.hits + ' ' + (bannerEl.getAttribute('data-j0-label-matches') || 'matches for') + ' "' + String(rawQuery).trim() + '"';
            bannerEl.setAttribute('data-j0-hidden', 'false');
        }
        syncSearchDropdownItem(host, true);
        ops.syncSearchCheckboxes(host);
        if (host.getAttribute('data-j0-search-remote-done') !== needle) {
            host.setAttribute('data-j0-search-remote-done', needle);
            materializeSearchAncestors(host, needle, ops);
        }
    }

    var ns = (root.j0 && typeof root.j0.ns === 'function') ? root.j0.ns('ai0.treeSearchState') : {};
    Object.assign(ns, {
        selKey: selKey, restorationPromises: restorationPromises,
        saveSelectedState: saveSelectedState, saveExpandedState: saveExpandedState,
        restoreExpandedState: restoreExpandedState, applyTreeSearch: applyTreeSearch
    });
})();