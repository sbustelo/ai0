// PATH: ai0/ui/modules/0060-dumper-controller--ui-widget/j0060-dumper-controller.js
(function () {
    'use strict';

    const root = typeof globalThis !== 'undefined' ? globalThis : {};
    const prefs = (root.j0 && typeof root.j0.ns === 'function') ? root.j0.ns('ai0.dumperPrefs') : null;
    if (typeof document === 'undefined' || !prefs || typeof prefs.savePrefs !== 'function') {
        return;
    }

    const dumperForm = document.querySelector('[data-j0-dumper-form]');
    if (!dumperForm) {
        return;
    }

    function drillIntoDir(event, shallowDir, row) {
        const node = shallowDir || row.closest('[data-j0-tree-node]');
        const rel = node ? node.getAttribute('data-j0-node-path') : '';
        const rootInput = document.querySelector('[data-j0-root-select]');
        const baseRoot = rootInput ? rootInput.value : (document.querySelector('input[name="browse_root"]')?.value || '');
        if (!rel || !baseRoot) {
            return;
        }
        event.preventDefault();
        event.stopPropagation();
        const cleanBase = baseRoot.replace(/\/+$/, '');
        const nextRoot = (cleanBase === '' ? '' : cleanBase) + '/' + rel.replace(/^\/+/, '');
        root.j0?.bus?.emit('dumper:root:drill', { root: nextRoot, rel: rel });
        prefs.navigateToRoot(nextRoot, !shallowDir);
    }

    function handleDblClick(event) {
        if (event.target.closest('input, button, a, [data-j0-row-menu-trigger], [data-j0-tree-toggle]')) {
            return;
        }
        const fileRow = event.target.closest('[data-j0-tree-node][data-j0-node-type="file"] > .j0ui-tree-row, .j0ui-shallow-item[data-j0-node-type="file"] > .j0ui-tree-row');
        if (fileRow) {
            const fileNode = fileRow.closest('[data-j0-node-path]');
            const fileRel = fileNode ? (fileNode.getAttribute('data-j0-node-path') || '') : '';
            if (fileRel !== '') {
                event.preventDefault();
                event.stopPropagation();
                root.j0?.bus?.emit('ai0:file:open-editor', { rel: fileRel });
            }
            return;
        }
        const shallowDir = event.target.closest('[data-j0-shallow-dir]');
        const row = shallowDir || event.target.closest('[data-j0-tree-node][data-j0-node-type="dir"] > .j0ui-tree-row');
        if (row) {
            drillIntoDir(event, shallowDir, row);
        }
    }

    function handleTabClick(tabBtn) {
        if (!root.j0 || !root.j0.vfs || typeof root.j0.vfs.kv !== 'function') {
            return;
        }
        const nextTab = tabBtn.getAttribute('data-j0-target');
        if (!nextTab) {
            return;
        }
        root.j0.vfs.kv().set('ai0_explorer_active_tab', nextTab);
        const url = new URL(root.location.href);
        if (url.searchParams.has('tab')) {
            url.searchParams.delete('tab');
            root.history.replaceState(null, '', url.toString());
        }
    }

    if (root.j0 && root.j0.bus && typeof root.j0.bus.on === 'function') {
        root.j0.bus.on('j0:dropdown:change', function (payload) {
            if (payload && payload.id === 'ai0-files-root' && payload.value) {
                root.j0?.bus?.emit('dumper:root:change', { root: payload.value });
                prefs.navigateToRoot(payload.value, false);
            }
        });
        root.j0.bus.on('system:ready', prefs.applySavedPrefs);
    }

    document.addEventListener('dblclick', handleDblClick);

    document.addEventListener('change', function (event) {
        if (event.target.closest('[data-j0-cat-check]')) {
            prefs.savePrefs();
        }
    });

    document.addEventListener('click', function (event) {
        const dumpBtn = event.target.closest('[data-j0-action="submit-dump"]');
        if (dumpBtn) {
            const compactToggle = document.querySelector('[data-j0-compact-toggle]');
            const compactInput = dumperForm.querySelector('[data-j0-compact-input]');
            if (compactInput && compactToggle) {
                compactInput.value = compactToggle.checked ? '1' : '0';
            }
            const symToggle = document.querySelector('[data-j0-resolve-symlinks-toggle]');
            const symInput = dumperForm.querySelector('[data-j0-symlinks-input]');
            if (symInput && symToggle) {
                symInput.value = symToggle.checked ? '1' : '0';
            }
            prefs.recordUiTrace(dumperForm);
            dumperForm.submit();
            return;
        }
        const tabBtn = event.target.closest('[data-j0-tab-group="explorer-workspace"] [data-j0-target]');
        if (tabBtn) {
            handleTabClick(tabBtn);
        }
    });

    dumperForm.addEventListener('submit', function () {
        prefs.recordUiTrace(dumperForm);
    });

    prefs.restoreActiveTab();
    prefs.applySavedPrefs();
})();