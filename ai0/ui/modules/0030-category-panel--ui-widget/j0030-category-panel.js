// PATH: ai0-003/ui/modules/0030-category-panel--ui-widget/j0030-category-panel.js
(function () {
    'use strict';

    let syncRaf = 0;
    let cachedCatNodes = null;

    function getCategorizedNodes() {
        if (cachedCatNodes) {
            return cachedCatNodes;
        }
        const treeRoot = document.querySelector('[data-j0-tree-root]');
        const raw = treeRoot
            ? treeRoot.querySelectorAll('[data-j0-tree-node][data-j0-cat]')
            : document.querySelectorAll('[data-j0-tree-node][data-j0-cat]');
        cachedCatNodes = [];
        for (let i = 0; i < raw.length; i++) {
            const cat = raw[i].getAttribute('data-j0-cat');
            if (cat && cat !== 'none') {
                cachedCatNodes.push({ el: raw[i], cat: cat });
            }
        }
        return cachedCatNodes;
    }

    function syncCategoryControlsNow() {
        syncRaf = 0;
        const badges = document.querySelectorAll('[data-j0-cat-count]');
        if (badges.length === 0) {
            return;
        }
        const totals = Object.create(null);
        const excluded = Object.create(null);
        const nodes = getCategorizedNodes();

        for (let i = 0; i < nodes.length; i++) {
            const entry = nodes[i];
            totals[entry.cat] = (totals[entry.cat] || 0) + 1;
            if (entry.el.getAttribute('data-j0-excluded') === 'true') {
                excluded[entry.cat] = (excluded[entry.cat] || 0) + 1;
            }
        }

        badges.forEach(function (badge) {
            const catId = badge.getAttribute('data-j0-cat-count');
            const total = totals[catId] || 0;
            const totalExcluded = excluded[catId] || 0;
            const totalIncluded = total - totalExcluded;
            badge.textContent = String(totalExcluded);

            const catCheck = document.querySelector('[data-j0-cat-check="' + catId + '"]');
            if (catCheck) {
                const isEmpty = total === 0;
                catCheck.disabled = isEmpty;
                catCheck.checked = !isEmpty && totalExcluded === 0;
                catCheck.indeterminate = totalIncluded > 0 && totalExcluded > 0;
                const rowItem = catCheck.closest('.j0ui-cat-item');
                if (rowItem) {
                    rowItem.classList.toggle('j0ui-cat-item--empty', isEmpty);
                }
            }
        });
    }

    function syncCategoryControls() {
        if (syncRaf) {
            return;
        }
        if (typeof requestAnimationFrame === 'function') {
            syncRaf = requestAnimationFrame(syncCategoryControlsNow);
        } else {
            syncCategoryControlsNow();
        }
    }

    document.addEventListener('change', function (event) {
        const catCheck = event.target.closest('[data-j0-cat-check]');
        if (!catCheck) {
            return;
        }
        const catId = catCheck.getAttribute('data-j0-cat-check');
        const includeCategory = catCheck.checked;
        catCheck.indeterminate = false;
        const selector = '[data-j0-tree-node][data-j0-cat="' + catId + '"]';

        document.querySelectorAll(selector).forEach(function (node) {
            node.setAttribute('data-j0-excluded', includeCategory ? 'false' : 'true');
            node.querySelectorAll('[data-j0-tree-node]').forEach(function (descNode) {
                descNode.setAttribute('data-j0-excluded', includeCategory ? 'false' : 'true');
            });
            node.querySelectorAll('[data-j0-tree-check]').forEach(function (cb) {
                cb.checked = includeCategory;
                cb.indeterminate = false;
            });
        });

        if (globalThis.j0 && globalThis.j0.bus) {
            globalThis.j0.bus.emit('j0:tree:reconcile', {});
        } else {
            syncCategoryControls();
        }
    });

    if (globalThis.j0 && globalThis.j0.bus) {
        globalThis.j0.bus.on('ai0:tree:swapped', function () {
            cachedCatNodes = null;
            syncCategoryControls();
        });
        globalThis.j0.bus.on('ai0:tree:branch-loaded', function () {
            cachedCatNodes = null;
            syncCategoryControls();
        });
        globalThis.j0.bus.on('j0:tree:changed', syncCategoryControls);
    }

    syncCategoryControls();
})();