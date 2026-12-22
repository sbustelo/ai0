// PATH: ai0/ui/modules/0018-omnibar--ui-widget/j0017-omnibar-helpers.js
(function () {
    'use strict';

    const root = typeof globalThis !== 'undefined' ? globalThis : {};
    if (typeof document === 'undefined') {
        return;
    }

    const COMMAND_HEADER_RE = /(?:^|\n)\s*===\s*(?:AI0|ROOT|PATCH|CREATE|MOVE|DISABLE|DISCARD|DUMP|TREE|AUDIT|GREP|MAP|FNBASE|FNDIFF|RESOLVE|RETRY_HUNK)(?=$|\s|:|===)/i;

    function initLangSwitcher() {
        const langSelect = document.querySelector('[data-j0-lang-select]');
        if (!langSelect) {
            return;
        }
        langSelect.addEventListener('change', function () {
            const nextLang = langSelect.value;
            if (!nextLang) {
                return;
            }
            if (root.j0 && root.j0.vfs && typeof root.j0.vfs.kv === 'function') {
                root.j0.vfs.kv('ui').set('lang', nextLang);
            }
            const nextUrl = new URL(root.location.href);
            nextUrl.searchParams.delete('tab');
            root.location.assign(nextUrl.toString());
        });
    }

    function detectIntent(rawText) {
        const text = String(rawText || '').trim();
        if (text === '') {
            return { kind: 'empty', value: '' };
        }
        if (COMMAND_HEADER_RE.test(text)) {
            return { kind: 'commands', value: text };
        }
        if (text.includes('/') || text.includes('\\') || text === '~' || text === '.' || text === '..') {
            return { kind: 'path', value: text };
        }
        return { kind: 'search', value: text };
    }

    function countCommandBlocks(rawCommands) {
        const matches = String(rawCommands || '').match(/(?:^|\n)\s*===\s*(?:PATCH|CREATE|MOVE|DISABLE|DISCARD|DUMP|TREE|AUDIT|GREP|MAP|FNBASE|FNDIFF|RESOLVE|RETRY_HUNK)(?=$|\s|:)/gi);
        return matches ? matches.length : 1;
    }

    function openLivePatcherTab() {
        const tabGroup = document.querySelector('[data-j0-tab-group="explorer-workspace"]');
        const tabBtn = tabGroup ? tabGroup.querySelector('[data-j0-target="patcher"]') : null;
        if (tabBtn && root.j0 && root.j0.ui && typeof root.j0.ui.activateItem === 'function' && typeof root.j0.ui.switchPane === 'function') {
            root.j0.ui.activateItem(tabGroup, tabBtn);
            root.j0.ui.switchPane('explorer-workspace', 'patcher');
        }
        if (root.j0 && root.j0.vfs && typeof root.j0.vfs.kv === 'function') {
            root.j0.vfs.kv().set('ai0_explorer_active_tab', 'patcher');
        }
    }

    function submitViaLivePatcher(rawCommands) {
        const liveForm = document.querySelector('form[data-j0-patcher-req]');
        const ta = liveForm ? liveForm.querySelector('textarea[name="commands"]') : null;
        if (!liveForm || !ta) {
            return false;
        }
        openLivePatcherTab();
        ta.value = rawCommands;
        const applyBtn = liveForm.querySelector('button[type="submit"][value="patcher_apply"]');
        const run = function () {
            if (typeof liveForm.requestSubmit === 'function') {
                liveForm.requestSubmit(applyBtn || undefined);
            } else {
                liveForm.submit();
            }
        };
        if (typeof root.requestAnimationFrame === 'function') {
            root.requestAnimationFrame(run);
        } else {
            setTimeout(run, 0);
        }
        return true;
    }

    function submitCommandsToPatcher(patcherUrl, rawCommands) {
        if (submitViaLivePatcher(rawCommands)) {
            return;
        }
        const form = document.createElement('form');
        form.method = 'post';
        form.action = patcherUrl;
        form.setAttribute('data-j0-hidden', 'true');

        const cmdField = document.createElement('textarea');
        cmdField.name = 'commands';
        cmdField.value = rawCommands;
        form.appendChild(cmdField);

        const actField = document.createElement('input');
        actField.type = 'hidden';
        actField.name = 'action';
        actField.value = 'patcher_apply';
        form.appendChild(actField);

        const tabField = document.createElement('input');
        tabField.type = 'hidden';
        tabField.name = 'active_tab';
        tabField.value = 'patcher';
        form.appendChild(tabField);

        document.body.appendChild(form);
        form.submit();
    }

    function emitSearch(query) {
        if (root.j0 && root.j0.bus && typeof root.j0.bus.emit === 'function') {
            root.j0.bus.emit('ai0:files:search', { query: query });
            return true;
        }
        return false;
    }

    function dispatchIntent(intent, cfg) {
        if (intent.kind === 'empty') {
            if (cfg.activeTool === 'files') {
                emitSearch('');
            }
            return;
        }
        if (intent.kind === 'commands' && cfg.patcherUrl !== '') {
            submitCommandsToPatcher(cfg.patcherUrl, intent.value);
            return;
        }
        if (intent.kind === 'path' && cfg.filesUrl !== '') {
            const targetUrl = new URL(cfg.filesUrl, root.location.href);
            targetUrl.searchParams.set('nav', intent.value);
            const curBrowse = document.querySelector('input[name="browse_root"]')?.value || '';
            if (curBrowse !== '') {
                targetUrl.searchParams.set('from', curBrowse);
            }
            root.location.href = targetUrl.toString();
            return;
        }
        const hasLiveTree = cfg.activeTool === 'files' && document.querySelector('[data-j0-tree-root], .j0ui-shallow-list') !== null;
        if (hasLiveTree && emitSearch(intent.value)) {
            const url = new URL(root.location.href);
            url.searchParams.set('q', intent.value);
            root.history.replaceState(null, '', url.toString());
            return;
        }
        if (cfg.filesUrl !== '') {
            const searchUrl = new URL(cfg.filesUrl, root.location.href);
            searchUrl.searchParams.set('q', intent.value);
            root.location.href = searchUrl.toString();
        }
    }

    const ns = root.j0 && typeof root.j0.ns === 'function' ? root.j0.ns('ai0.omnibar') : {};
    Object.assign(ns, {
        COMMAND_HEADER_RE: COMMAND_HEADER_RE,
        initLangSwitcher: initLangSwitcher,
        detectIntent: detectIntent,
        countCommandBlocks: countCommandBlocks,
        emitSearch: emitSearch,
        dispatchIntent: dispatchIntent
    });
})();