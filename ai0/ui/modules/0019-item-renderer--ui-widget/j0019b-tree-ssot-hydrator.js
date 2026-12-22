// PATH: ai0/ui/modules/0019-item-renderer--ui-widget/j0019b-tree-ssot-hydrator.js
(function () {
    'use strict';

    var root = typeof globalThis !== 'undefined' ? globalThis : {};
    var helper = (root.j0 && typeof root.j0.ns === 'function') ? root.j0.ns('ai0.treeSsot') : null;
    if (typeof document === 'undefined' || !helper || typeof helper.nodeToDescriptor !== 'function') {
        return;
    }
    var isConfigured = false;

    function getItemRenderer() {
        return (root.j0 && typeof root.j0.optional === 'function') ? root.j0.optional('itemRenderer') : null;
    }

    function ensureConfigured() {
        if (isConfigured) {
            return true;
        }
        var renderer = getItemRenderer();
        if (!renderer) {
            return false;
        }
        var payload = helper.readBootPayload();
        if (payload && payload.fs_items) {
            var baseUrl = payload.icons_web_base || '';
            renderer.configure(
                payload.fs_items,
                payload.build || null,
                function (ref) {
                    return /^(https?:|\/|data:)/i.test(ref) ? ref : (baseUrl + ref);
                },
                payload.frames || null
            );
            isConfigured = true;
        }
        return true;
    }

    function hydrateRootHeader() {
        var renderer = getItemRenderer();
        if (!renderer || typeof renderer.renderIconOnly !== 'function') {
            return;
        }
        var toolbar = document.querySelector('.j0ui-tree-toolbar--root[data-j0-tree-node]');
        var slot = toolbar && toolbar.querySelector('.j0ui-root-header-name > .j0ui-icon-slot');
        if (slot) {
            helper.mountRenderedContent(slot, renderer.renderIconOnly(helper.nodeToDescriptor(toolbar)));
        }
    }

    function isVisibleTreeChild(li) {
        return li.hasAttribute('data-j0-tree-node')
            && li.getAttribute('data-j0-view-hidden') !== 'true'
            && li.getAttribute('data-j0-hidden') !== 'true';
    }

    function hydrateListContainer(ulEl, showTargets, force) {
        var renderer = getItemRenderer();
        if (!renderer || !ulEl) {
            return;
        }
        var children = Array.from(ulEl.children).filter(isVisibleTreeChild);
        if (!children.length) {
            return;
        }
        if (force || ulEl.getAttribute('data-j0-ssot-hydrated') !== '1') {
            var rendered = renderer.renderList(children.map(helper.nodeToDescriptor), {
                showTargets: Boolean(showTargets),
                hideSyncCol: true,
                rowGuide: 'lines'
            });
            children.forEach(function (li, idx) {
                var labelEl = li.querySelector(':scope > .j0ui-tree-row > .j0ui-tree-label');
                if (labelEl && rendered[idx]) {
                    helper.mountRenderedContent(labelEl, rendered[idx]);
                }
            });
            ulEl.setAttribute('data-j0-ssot-hydrated', '1');
        }
        children.forEach(function (li) {
            if (li.getAttribute('data-j0-collapsed') === 'false') {
                var subBranch = li.querySelector(':scope > .j0ui-tree-branch');
                if (subBranch) {
                    hydrateListContainer(subBranch, showTargets, force);
                }
            }
        });
    }

    function hydrateAllTrees(force) {
        if (!ensureConfigured()) {
            return;
        }
        hydrateRootHeader();
        document.querySelectorAll('[data-j0-tree-root]').forEach(function (treeRoot) {
            if (!treeRoot.hasAttribute('data-j0-ssot-ready')) {
                helper.applyStoredVisibilityFilters(treeRoot);
            }
            hydrateListContainer(treeRoot, true, Boolean(force));
            treeRoot.setAttribute('data-j0-ssot-ready', 'true');
        });
    }

    function hydrateSingleRel(rel) {
        if (!ensureConfigured()) {
            return;
        }
        if (!rel) {
            hydrateRootHeader();
            return;
        }
        var nodes = Array.from(document.querySelectorAll('[data-j0-tree-root] [data-j0-tree-node]'));
        var node = nodes.find(function (n) {
            return (n.getAttribute('data-j0-node-path') || '') === rel;
        });
        if (node && node.parentElement) {
            hydrateListContainer(node.parentElement, true, true);
        }
    }

    function renderDescriptorIconHtml(descriptor) {
        var renderer = ensureConfigured() ? getItemRenderer() : null;
        if (!renderer || typeof renderer.renderIconOnly !== 'function') {
            return '';
        }
        return renderer.renderIconOnly(descriptor || {});
    }

    function bindHydratorEvents() {
        document.addEventListener('click', function (e) {
            var toggle = e.target.closest('[data-j0-tree-toggle]');
            if (toggle) {
                var li = toggle.closest('[data-j0-tree-node]');
                setTimeout(function () {
                    var branch = (li && li.getAttribute('data-j0-collapsed') === 'false')
                        ? li.querySelector(':scope > .j0ui-tree-branch')
                        : null;
                    if (branch) {
                        hydrateListContainer(branch, true, false);
                    }
                }, 0);
                return;
            }
            if (e.target.closest('[data-j0-action="tree-toggle-all"]')) {
                setTimeout(function () {
                    hydrateAllTrees(false);
                }, 0);
            }
        });
        if (!root.j0.bus || typeof root.j0.bus.on !== 'function') {
            return;
        }
        root.j0.bus.on('ai0:tree:swapped', function () {
            isConfigured = false;
            hydrateAllTrees(true);
        });
        root.j0.bus.on('ai0:files:search', function () {
            setTimeout(function () {
                hydrateAllTrees(false);
            }, 0);
        });
        root.j0.bus.on('ai0:tree:visual-changed', function (payload) {
            if (!payload) {
                return;
            }
            if (payload.kind === 'icon' || payload.kind === 'project-root' || payload.kind === 'note') {
                hydrateSingleRel(typeof payload.rel === 'string' ? payload.rel : '');
            } else if (payload.kind === 'visibility') {
                hydrateAllTrees(true);
            }
        });
    }

    var hydratorApi = {
        ensureReady: function () {
            hydrateAllTrees(false);
        },
        resetAndHydrate: function () {
            isConfigured = false;
            if (document.querySelector('script[data-j0-ssot-boot]')) {
                hydrateAllTrees(true);
            }
        },
        hydrateAllTrees: hydrateAllTrees,
        nodeToDescriptor: helper.nodeToDescriptor,
        renderDescriptorIconHtml: renderDescriptorIconHtml
    };
    if (root.j0 && typeof root.j0.provide === 'function') {
        root.j0.provide('treeSsotHydrator', hydratorApi, { tier: 'core' });
    }

    bindHydratorEvents();
    if (document.querySelector('script[data-j0-ssot-boot]')) {
        hydrateAllTrees(false);
    }
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', function () {
            hydrateAllTrees(false);
        });
    }
})();