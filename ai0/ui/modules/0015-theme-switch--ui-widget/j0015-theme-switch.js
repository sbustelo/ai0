// PATH: ai0/ui/modules/0015-theme-switch--ui-widget/j0015-theme-switch.js
(function () {
    'use strict';

    const STORAGE_KEY = 'theme';
    const DEFAULT_THEME = 'dark';

    function normalizeTheme(value) {
        const clean = String(value || '').replace(/^mode:/, '').trim().split(/\s+/)[0];
        return clean === 'light' ? 'light' : 'dark';
    }

    function readDomMode() {
        const raw = document.documentElement.getAttribute('data-ipax') || '';
        const match = raw.match(/\bmode:(light|dark)\b/);
        return match ? match[1] : DEFAULT_THEME;
    }

    function setDomMode(theme) {
        const raw = document.documentElement.getAttribute('data-ipax') || '';
        const tokens = raw.split(/\s+/).filter(function (t) {
            return t !== '' && !t.startsWith('mode:');
        });
        tokens.unshift('mode:' + theme);
        document.documentElement.setAttribute('data-ipax', tokens.join(' '));
    }

    function syncSwitchAria(theme) {
        const isDark = theme === 'dark';
        document.querySelectorAll('[data-j0-action="ui:toggle-theme"]').forEach(function (el) {
            el.setAttribute('aria-checked', isDark ? 'true' : 'false');
        });
    }

    function applyTheme(rawTheme, persist) {
        const theme = normalizeTheme(rawTheme);
        setDomMode(theme);
        syncSwitchAria(theme);

        if (persist && globalThis.j0 && globalThis.j0.vfs) {
            globalThis.j0.vfs.set(STORAGE_KEY, theme, { profile: 'ui-sync' });
        }
    }

    if (globalThis.j0 && globalThis.j0.vfs) {
        globalThis.j0.vfs.registerUiSync(STORAGE_KEY, {
            shortKey: 't',
            encode: function (val) {
                return val === 'light' ? 'l' : 'd';
            },
            decode: function (val) {
                return val === 'l' ? 'light' : 'dark';
            }
        });

        const storedTheme = globalThis.j0.vfs.get(STORAGE_KEY, null);
        applyTheme(storedTheme !== null ? storedTheme : readDomMode(), false);
    } else {
        applyTheme(readDomMode(), false);
    }

    if (globalThis.j0 && globalThis.j0.bus) {
        globalThis.j0.bus.on('ui:toggle-theme', function () {
            const next = readDomMode() === 'dark' ? 'light' : 'dark';
            applyTheme(next, true);
        });

        globalThis.j0.bus.on('j0:vfs:changed', function (payload) {
            if (payload && payload.scope === 'kv' && payload.key === STORAGE_KEY && globalThis.j0.vfs) {
                const next = globalThis.j0.vfs.get(STORAGE_KEY, DEFAULT_THEME);
                applyTheme(next, false);
            }
        });
    }

    document.addEventListener('keydown', function (event) {
        if (event.key !== 'Enter' && event.key !== ' ') {
            return;
        }
        const trigger = event.target.closest('[role="switch"][data-j0-action="ui:toggle-theme"]');
        if (!trigger) {
            return;
        }
        event.preventDefault();
        if (globalThis.j0 && globalThis.j0.bus) {
            globalThis.j0.bus.emit('ui:toggle-theme', { trigger: trigger, originalEvent: event });
        }
    });
})();