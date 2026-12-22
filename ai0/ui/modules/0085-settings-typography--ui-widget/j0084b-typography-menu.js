// PATH: ai0/ui/modules/0085-settings-typography--ui-widget/j0084b-typography-menu.js
(function () {
    'use strict';

    const root = typeof globalThis !== 'undefined' ? globalThis : {};
    const store = (root.j0 && typeof root.j0.ns === 'function') ? root.j0.ns('ai0.typoStore') : null;
    if (typeof document === 'undefined' || !store || typeof store.writePrefLocal !== 'function') {
        return;
    }
    const KEYS = store.KEYS;
    const isEs = /^es\b/i.test(String(document.documentElement.lang || ''));
    function L(en, es) {
        return isEs ? es : en;
    }
    const SOURCE_LABELS = {
        local: L('local', 'local'),
        google: L('Google Fonts', 'Google Fonts'),
        generic: L('generic', 'sistema')
    };

    function renderFontMenu(combo, query) {
        const menu = combo.querySelector('[data-ai0-font-menu]');
        if (!menu || !root.ai0 || !root.ai0.fonts) {
            return;
        }
        const q = String(query || '').trim().toLowerCase();
        menu.textContent = '';
        const addBtn = function (label, attr, val) {
            const li = document.createElement('li');
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'j0ui-menu-item';
            btn.setAttribute(attr, val);
            btn.textContent = label;
            li.appendChild(btn);
            menu.appendChild(li);
        };
        if (!q) {
            addBtn(L('Default (reset)', 'Por defecto (restablecer)'), 'data-ai0-font-reset', '');
        }
        let exact = false;
        root.ai0.fonts.CATALOG.forEach(function (group) {
            const matches = group.items.filter(function (it) {
                if (it.name.toLowerCase() === q) { exact = true; }
                return !q || it.name.toLowerCase().indexOf(q) >= 0;
            });
            if (matches.length === 0) {
                return;
            }
            const titleLi = document.createElement('li');
            titleLi.className = 'j0ui-font-menu-title';
            titleLi.textContent = group.group;
            menu.appendChild(titleLi);
            matches.forEach(function (it) { addBtn(it.name, 'data-ai0-font-pick', it.name); });
        });
        if (q && !exact) {
            addBtn(L('Load "' + query.trim() + '" (Local / Google Fonts)', 'Cargar "' + query.trim() + '" (Local / Google Fonts)'), 'data-ai0-font-pick', query.trim());
        }
        menu.setAttribute('data-j0-hidden', 'false');
    }

    async function pickFont(slot, query) {
        const statusEl = document.querySelector('[data-ai0-font-status="' + slot + '"]');
        if (statusEl) { statusEl.textContent = L('Loading...', 'Cargando...'); }
        const res = await root.ai0.fonts.load(query, { fallback: slot === 'listing' ? 'mono' : 'sans' });
        if (!res.ok) {
            if (statusEl) { statusEl.textContent = L('Font not found.', 'Tipografía no encontrada.'); }
            return;
        }
        const entry = { name: res.name, family: res.family, url: res.url };
        const key = slot === 'listing' ? KEYS.listing : KEYS.ui;
        store.writePrefLocal(key, entry);
        store.applyFontVar(slot, entry);
        const payload = {};
        payload[key] = { value: entry, updatedAt: Date.now() };
        store.pushPrefsToDisk(payload);
        const sourceLabel = SOURCE_LABELS[res.source] || res.source;
        if (statusEl) { statusEl.textContent = L('Applied (' + sourceLabel + ').', 'Aplicada (' + sourceLabel + ').'); }
    }

    const ns = (root.j0 && typeof root.j0.ns === 'function') ? root.j0.ns('ai0.typoMenu') : {};
    ns.renderFontMenu = renderFontMenu;
    ns.pickFont = pickFont;
})();