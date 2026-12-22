// PATH: ai0/ui/modules/0060-dumper-controller--ui-widget/j0059-dumper-prefs.js
(function () {
    'use strict';

    const root = typeof globalThis !== 'undefined' ? globalThis : {};
    if (typeof document === 'undefined') {
        return;
    }

    const VFS_PREF_KEY = 'ai0_dumper_cat_prefs';
    const VFS_TRACE_KEY = 'ai0_dumper_last_ui_trace';

    function loadPrefs() {
        if (!root.j0 || !root.j0.vfs || typeof root.j0.vfs.kv !== 'function') {
            return null;
        }
        const raw = root.j0.vfs.kv().get(VFS_PREF_KEY, null);
        if (!raw) {
            return null;
        }
        try {
            return JSON.parse(raw);
        } catch (err) {
            root.j0?.bus?.emit('dumper:prefs:error', { error: String(err) });
            return null;
        }
    }

    function savePrefs() {
        if (!root.j0 || !root.j0.vfs || typeof root.j0.vfs.kv !== 'function') {
            return;
        }
        const prefs = {};
        document.querySelectorAll('[data-j0-cat-check]').forEach(function (cb) {
            const key = cb.getAttribute('data-j0-cat-check');
            if (key) {
                prefs[key] = cb.checked;
            }
        });
        root.j0.vfs.kv().set(VFS_PREF_KEY, JSON.stringify(prefs));
        root.j0?.bus?.emit('dumper:prefs:saved', { prefs: prefs });
    }

    function applySavedPrefs() {
        const prefs = loadPrefs();
        if (!prefs || typeof prefs !== 'object') {
            return;
        }
        let touched = false;
        Object.entries(prefs).forEach(function (entry) {
            const cb = document.querySelector('[data-j0-cat-check="' + entry[0] + '"]');
            const shouldInclude = Boolean(entry[1]);
            if (cb && cb.checked !== shouldInclude) {
                cb.checked = shouldInclude;
                cb.dispatchEvent(new Event('change', { bubbles: true }));
                touched = true;
            }
        });
        if (!touched) {
            root.j0?.bus?.emit('j0:tree:reconcile', {});
        }
    }

    function recordUiTrace(formEl) {
        const checkedFiles = [];
        if (formEl) {
            formEl.querySelectorAll('input[type="checkbox"][name="selected_files[]"]:checked').forEach(function (cb) {
                checkedFiles.push(cb.value);
            });
        }
        const trace = {
            ts: new Date().toISOString(),
            checked_count: checkedFiles.length,
            sample_paths: checkedFiles.slice(0, 25)
        };
        if (root.j0 && root.j0.vfs && typeof root.j0.vfs.kv === 'function') {
            root.j0.vfs.kv().set(VFS_TRACE_KEY, JSON.stringify(trace));
        }
        root.j0?.bus?.emit('dumper:dump:submit', trace);
    }

    function navigateToRoot(targetRoot, keepScan) {
        if (!targetRoot) {
            return;
        }
        const url = new URL(root.location.href);
        ['scope', 'root', 'nav', 'from', 'q'].forEach(function (k) {
            url.searchParams.delete(k);
        });
        if (!keepScan) {
            url.searchParams.delete('scan');
        }
        url.searchParams.set('browse', targetRoot);
        root.location.href = url.toString();
    }

    function restoreActiveTab() {
        const tabGroup = document.querySelector('[data-j0-tab-group="explorer-workspace"]');
        if (!tabGroup || tabGroup.getAttribute('data-j0-server-tab') !== '' || !root.j0 || !root.j0.vfs || typeof root.j0.vfs.kv !== 'function' || !root.j0.ui) {
            return;
        }
        const savedTab = root.j0.vfs.kv().get('ai0_explorer_active_tab', '');
        if (!savedTab || !['view', 'dump', 'purge', 'restore'].includes(savedTab)) {
            return;
        }
        const targetBtn = tabGroup.querySelector('[data-j0-target="' + savedTab + '"]');
        if (targetBtn && typeof root.j0.ui.activateItem === 'function' && typeof root.j0.ui.switchPane === 'function') {
            root.j0.ui.activateItem(tabGroup, targetBtn);
            root.j0.ui.switchPane('explorer-workspace', savedTab);
        }
    }

    const ns = (root.j0 && typeof root.j0.ns === 'function') ? root.j0.ns('ai0.dumperPrefs') : {};
    ns.savePrefs = savePrefs;
    ns.applySavedPrefs = applySavedPrefs;
    ns.recordUiTrace = recordUiTrace;
    ns.navigateToRoot = navigateToRoot;
    ns.restoreActiveTab = restoreActiveTab;
})();