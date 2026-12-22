// PATH: ai0/ui/modules/0085-settings-typography--ui-widget/j0085-settings-typography.js
(function () {
    'use strict';

    const root = typeof globalThis !== 'undefined' ? globalThis : {};
    const store = (root.j0 && typeof root.j0.ns === 'function') ? root.j0.ns('ai0.typoStore') : null;
    const menuMod = (root.j0 && typeof root.j0.ns === 'function') ? root.j0.ns('ai0.typoMenu') : null;
    if (typeof document === 'undefined' || !store || !menuMod || typeof store.applyAllFromLocal !== 'function' || typeof menuMod.pickFont !== 'function') {
        return;
    }
    const KEYS = store.KEYS;

    function handleComboClick(combo, target) {
        const slot = combo.getAttribute('data-ai0-font-combo') || 'ui';
        const menu = combo.querySelector('[data-ai0-font-menu]');
        const pickBtn = target.closest('[data-ai0-font-pick]');
        if (pickBtn) {
            if (menu) { menu.setAttribute('data-j0-hidden', 'true'); }
            menuMod.pickFont(slot, pickBtn.getAttribute('data-ai0-font-pick') || '');
            return;
        }
        if (target.closest('[data-ai0-font-reset]')) {
            const key = slot === 'listing' ? KEYS.listing : KEYS.ui;
            store.writePrefLocal(key, null);
            store.applyFontVar(slot, null);
            const statusEl = document.querySelector('[data-ai0-font-status="' + slot + '"]');
            if (statusEl) { statusEl.textContent = ''; }
            const payload = {};
            payload[key] = { value: null, updatedAt: Date.now() };
            store.pushPrefsToDisk(payload);
            if (menu) { menu.setAttribute('data-j0-hidden', 'true'); }
            return;
        }
        if (target.closest('[data-ai0-font-input]')) {
            menuMod.renderFontMenu(combo, '');
        }
    }

    function saveSliderPref(key, rawVal, applyFn) {
        const val = parseInt(rawVal, 10);
        store.writePrefLocal(key, val);
        applyFn(val);
        const payload = {};
        payload[key] = { value: val, updatedAt: Date.now() };
        store.pushPrefsToDisk(payload);
    }

    document.addEventListener('click', function (ev) {
        const combo = ev.target.closest ? ev.target.closest('[data-ai0-font-combo]') : null;
        document.querySelectorAll('[data-ai0-font-menu]').forEach(function (m) {
            if (!combo || !combo.contains(m)) {
                m.setAttribute('data-j0-hidden', 'true');
            }
        });
        if (combo) {
            handleComboClick(combo, ev.target);
            return;
        }
        if (ev.target.closest && ev.target.closest('[data-ai0-action="typography:reset"]')) {
            const now = Date.now();
            const payload = {};
            Object.keys(KEYS).forEach(function (k) {
                store.writePrefLocal(KEYS[k], null);
                payload[KEYS[k]] = { value: null, updatedAt: now };
            });
            document.querySelectorAll('[data-ai0-font-status]').forEach(function (el) { el.textContent = ''; });
            store.applyAllFromLocal();
            store.pushPrefsToDisk(payload);
        }
    });

    document.addEventListener('input', function (ev) {
        const t = ev.target;
        if (!t || !t.closest) {
            return;
        }
        const fontInput = t.closest('[data-ai0-font-input]');
        if (fontInput) {
            const combo = fontInput.closest('[data-ai0-font-combo]');
            if (combo) { menuMod.renderFontMenu(combo, fontInput.value); }
            return;
        }
        const sizeSlider = t.closest('[data-ai0-root-size]');
        if (sizeSlider) {
            saveSliderPref(KEYS.size, sizeSlider.value, store.applySize);
            return;
        }
        const weightSlider = t.closest('[data-ai0-weight-normal]');
        if (weightSlider) {
            saveSliderPref(KEYS.weight, weightSlider.value, store.applyWeight);
        }
    });

    document.addEventListener('keydown', function (ev) {
        const fontInput = ev.target.closest ? ev.target.closest('[data-ai0-font-input]') : null;
        if (!fontInput) {
            return;
        }
        const combo = fontInput.closest('[data-ai0-font-combo]');
        if (ev.key === 'Escape' && combo) {
            combo.querySelector('[data-ai0-font-menu]')?.setAttribute('data-j0-hidden', 'true');
        } else if (ev.key === 'Enter' && combo && fontInput.value.trim()) {
            ev.preventDefault();
            combo.querySelector('[data-ai0-font-menu]')?.setAttribute('data-j0-hidden', 'true');
            menuMod.pickFont(combo.getAttribute('data-ai0-font-combo') || 'ui', fontInput.value.trim());
        }
    });

    store.applyAllFromLocal();
    store.reconcileWithDisk();
})();