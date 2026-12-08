// PATH: ai0/ui/modules/0018-omnibar--ui-widget/j0017-omnibar-helpers.js
(function () {
    'use strict';

    const root = typeof globalThis !== 'undefined' ? globalThis : {};
    if (typeof document === 'undefined') {
        return;
    }

    const COMMAND_HEADER_RE = /(?:^|\n)\s*===\s*(?:AI0(?:\s*:|\s*===)|ROOT:|PATCH:|CREATE:|MOVE:|DISABLE:|DISCARD:|DUMP:|TREE:)/i;

    function initLangSwitcher() {
        const langSelect = document.querySelector('[data-j0-lang-select]');
        if (!langSelect) {
            return;
        }
        if (root.j0 && root.j0.vfs && typeof root.j0.vfs.registerUiSync === 'function') {
            root.j0.vfs.registerUiSync('lang', {
                shortKey: 'l',
                encode: function (v) { return String(v); },
                decode: function (v) { return String(v); }
            });
        }
        langSelect.addEventListener('change', function () {
            const nextLang = langSelect.value;
            if (!nextLang) {
                return;
            }
            if (root.j0 && root.j0.vfs && typeof root.j0.vfs.set === 'function') {
                root.j0.vfs.set('lang', nextLang, { profile: 'ui-sync' });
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
        const matches = String(rawCommands || '').match(/(?:^|\n)\s*===\s*(?:PATCH|CREATE|MOVE|DISABLE|DISCARD|DUMP|TREE):/gi);
        return matches ? matches.length : 1;
    }

    function submitCommandsToPatcher(patcherUrl, rawCommands) {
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

    root.ai0 = root.ai0 || {};
    root.ai0._omnibar = {
        COMMAND_HEADER_RE: COMMAND_HEADER_RE,
        initLangSwitcher: initLangSwitcher,
        detectIntent: detectIntent,
        countCommandBlocks: countCommandBlocks,
        emitSearch: emitSearch,
        dispatchIntent: dispatchIntent
    };
})();