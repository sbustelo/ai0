// PATH: ai0/ui/modules/0085-settings-typography--ui-widget/j0084-typography-store.js
(function () {
    'use strict';

    const root = typeof globalThis !== 'undefined' ? globalThis : {};
    if (typeof document === 'undefined') {
        return;
    }

    const docEl = document.documentElement;
    const KEYS = {
        ui: 'ai0_font_ui',
        listing: 'ai0_font_listing',
        size: 'ai0_root_size',
        weight: 'ai0_weight_normal'
    };

    function getLocalTs(key) {
        try {
            const raw = root.localStorage ? root.localStorage.getItem('__j0t_' + key) : null;
            return raw ? parseInt(raw, 10) || 0 : 0;
        } catch (e) {
            return 0;
        }
    }

    function readPref(key) {
        if (!root.j0 || !root.j0.vfs || typeof root.j0.vfs.kv !== 'function') {
            return null;
        }
        const raw = root.j0.vfs.kv().get(key, null);
        if (raw === null || raw === '') {
            return null;
        }
        try {
            return JSON.parse(raw);
        } catch (e) {
            return raw;
        }
    }

    function writePrefLocal(key, value) {
        if (!root.j0 || !root.j0.vfs || typeof root.j0.vfs.kv !== 'function') {
            return;
        }
        const kv = root.j0.vfs.kv();
        if (value === null || value === '') {
            kv.remove(key);
        } else {
            kv.set(key, typeof value === 'object' ? JSON.stringify(value) : String(value));
        }
    }

    function pushPrefsToDisk(patchMap) {
        const apiUrl = docEl.getAttribute('data-ai0-prefs-api') || '';
        if (!apiUrl || typeof fetch !== 'function') {
            return;
        }
        fetch(apiUrl, {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ prefs: patchMap })
        }).catch(function () { /* non-blocking disk sync */ });
    }

    function applyFontVar(slot, entry) {
        const varName = slot === 'listing' ? '--ai0-font-listing' : '--ipax-font-ui';
        if (entry && entry.family) {
            if (entry.url && root.ai0 && root.ai0.fonts) {
                root.ai0.fonts.loadSheet(entry.url);
            }
            docEl.style.setProperty(varName, entry.family);
        } else {
            docEl.style.removeProperty(varName);
        }
        const combo = document.querySelector('[data-ai0-font-combo="' + slot + '"]');
        const input = combo ? combo.querySelector('[data-ai0-font-input]') : null;
        if (input) {
            input.value = entry && entry.name ? entry.name : '';
        }
    }

    function applyRangeVar(val, min, max, fallback, cssVar, unit, sliderSel, readoutSel) {
        const num = parseInt(String(val || ''), 10);
        const valid = num >= min && num <= max;
        if (valid) {
            docEl.style.setProperty(cssVar, num + unit);
        } else {
            docEl.style.removeProperty(cssVar);
        }
        const shown = valid ? num : fallback;
        const slider = document.querySelector(sliderSel);
        const readout = document.querySelector(readoutSel);
        if (slider) { slider.value = String(shown); }
        if (readout) { readout.textContent = shown + unit; }
    }

    function applySize(val) {
        applyRangeVar(val, 12, 22, 16, '--ipax-0-root-size', 'px', '[data-ai0-root-size]', '[data-ai0-size-readout]');
    }

    function applyWeight(val) {
        applyRangeVar(val, 200, 600, 400, '--ipax-0-weight-normal', '', '[data-ai0-weight-normal]', '[data-ai0-weight-readout]');
    }

    function applyAllFromLocal() {
        applyFontVar('ui', readPref(KEYS.ui));
        applyFontVar('listing', readPref(KEYS.listing));
        applySize(readPref(KEYS.size));
        applyWeight(readPref(KEYS.weight));
    }

    function reconcileWithDisk() {
        const apiUrl = docEl.getAttribute('data-ai0-prefs-api') || '';
        if (!apiUrl || typeof fetch !== 'function') {
            return;
        }
        fetch(apiUrl, { credentials: 'same-origin' })
            .then(function (r) { return r.ok ? r.json() : null; })
            .then(function (data) {
                if (!data || !data.ok || !data.prefs || typeof data.prefs !== 'object') {
                    return;
                }
                const toPush = {};
                let hasPush = false;
                Object.keys(KEYS).forEach(function (k) {
                    const key = KEYS[k];
                    const localVal = readPref(key);
                    const localTs = getLocalTs(key);
                    const remote = data.prefs[key];
                    const remoteTs = remote && typeof remote.updatedAt === 'number' ? remote.updatedAt : 0;
                    if (remote && remoteTs > localTs) {
                        writePrefLocal(key, remote.value);
                    } else if (localVal !== null && localTs > remoteTs) {
                        toPush[key] = { value: localVal, updatedAt: localTs };
                        hasPush = true;
                    }
                });
                applyAllFromLocal();
                if (hasPush) {
                    pushPrefsToDisk(toPush);
                }
            })
            .catch(function () { /* offline or unavailable */ });
    }

    const ns = (root.j0 && typeof root.j0.ns === 'function') ? root.j0.ns('ai0.typoStore') : {};
    ns.KEYS = KEYS;
    ns.writePrefLocal = writePrefLocal;
    ns.pushPrefsToDisk = pushPrefsToDisk;
    ns.applyFontVar = applyFontVar;
    ns.applySize = applySize;
    ns.applyWeight = applyWeight;
    ns.applyAllFromLocal = applyAllFromLocal;
    ns.reconcileWithDisk = reconcileWithDisk;
})();