/* PATH: j0/src/0500-ui-patterns/j0020-switcher.js */
(function () {
    'use strict';

    globalThis.j0.ui = globalThis.j0.ui || {};

    globalThis.j0.ui.switchPane = function (scope, key) {
        const container = (typeof scope === 'string')
            ? document.querySelector(`[data-j0-pane-group="${scope}"]`)
            : scope;

        if (!container) {
            if (globalThis.j0?.logger) globalThis.j0.logger.warn(`[j0ui:Switcher] Scope not found:`, scope);
            return;
        }

        container.querySelectorAll('[data-j0-panel]').forEach(panel => {
            const parentGroup = panel.closest('[data-j0-pane-group]');
            if (parentGroup === container) {
                const isTarget = panel.getAttribute('data-j0-panel') === key;
                panel.classList.toggle('j0ui-active', isTarget);
            }
        });
    };

    globalThis.j0.ui.activateItem = function (group, item) {
        if (!group || !item) return;
        group.querySelectorAll('[data-j0-target]').forEach(t => t.classList.remove('j0ui-active'));
        item.classList.add('j0ui-active');
    };

    document.addEventListener('click', (e) => {
        const trigger = e.target.closest('[data-j0-target]');
        if (!trigger) return;
        
        const tabGroup = trigger.closest('[data-j0-tab-group]');
        if (!tabGroup) return;

        const key = trigger.getAttribute('data-j0-target');
        globalThis.j0.ui.activateItem(tabGroup, trigger);

        const groupRef = tabGroup.getAttribute('data-j0-tab-group');
        const scopeEl = tabGroup.closest('j0-window, j0-mount, body');
        
        const paneGroup = groupRef
            ? scopeEl.querySelector(`[data-j0-pane-group="${groupRef}"]`)
            : tabGroup.closest('[data-j0-pane-group]') || tabGroup.parentElement;

        globalThis.j0.ui.switchPane(paneGroup, key);
    });

    if (globalThis.j0?.logger) globalThis.j0.logger.log('[j0ui:Switcher] initialized.');
})();