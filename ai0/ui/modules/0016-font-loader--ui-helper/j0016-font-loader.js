// PATH: ai0/ui/modules/0016-font-loader--ui-helper/j0016-font-loader.js
(function () {
    'use strict';

    const root = typeof globalThis !== 'undefined' ? globalThis : {};
    const catMod = (root.j0 && typeof root.j0.ns === 'function') ? root.j0.ns('ai0.fontsCatalog') : null;
    if (typeof document === 'undefined' || !catMod || !catMod.GENERICS) {
        return;
    }
    const loadedUrls = new Set();

    function isInstalled(family) {
        const clean = String(family || '').trim().replace(/^['"]|['"]$/g, '');
        if (!clean || catMod.GENERICS.has(clean.toLowerCase())) {
            return true;
        }
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
            return false;
        }
        const sample = 'abcdefghijklmnopqrstuvwxyz0123456789';
        ctx.font = '72px monospace';
        const baseMono = ctx.measureText(sample).width;
        ctx.font = "72px '" + clean + "', monospace";
        const testMono = ctx.measureText(sample).width;
        ctx.font = '72px sans-serif';
        const baseSans = ctx.measureText(sample).width;
        ctx.font = "72px '" + clean + "', sans-serif";
        const testSans = ctx.measureText(sample).width;
        return baseMono !== testMono || baseSans !== testSans;
    }

    function loadSheet(url, timeoutMs) {
        const ms = typeof timeoutMs === 'number' && timeoutMs > 0 ? timeoutMs : 8000;
        return new Promise(function (resolve) {
            if (!url) {
                resolve(false);
                return;
            }
            if (loadedUrls.has(url)) {
                resolve(true);
                return;
            }
            const existing = document.head.querySelector('link[rel="stylesheet"][href="' + url + '"]');
            if (existing) {
                loadedUrls.add(url);
                resolve(true);
                return;
            }
            const link = document.createElement('link');
            let timer = 0;
            function finish(ok) {
                clearTimeout(timer);
                if (ok) {
                    loadedUrls.add(url);
                } else {
                    link.remove();
                }
                resolve(ok);
            }
            timer = setTimeout(function () { finish(false); }, ms);
            link.rel = 'stylesheet';
            link.href = url;
            link.onload = function () { finish(true); };
            link.onerror = function () { finish(false); };
            document.head.appendChild(link);
        });
    }

    function hasLoadedFace(name) {
        if (!document.fonts || typeof document.fonts.load !== 'function') {
            return Promise.resolve(true);
        }
        return document.fonts.load('16px "' + name + '"').then(
            function (faces) { return Array.isArray(faces) && faces.length > 0; },
            function () { return false; }
        );
    }

    function parseCandidates(input) {
        if (Array.isArray(input)) {
            return input.map(function (s) { return String(s || '').trim().replace(/^['"]|['"]$/g, ''); }).filter(Boolean);
        }
        if (typeof input === 'string') {
            return input.split(',').map(function (s) { return s.trim().replace(/^['"]|['"]$/g, ''); }).filter(Boolean);
        }
        return [];
    }

    async function resolveCatalogEntry(cat) {
        if (!cat.url || isInstalled(cat.name)) {
            return { ok: true, name: cat.name, family: cat.family, source: 'local', url: null };
        }
        const sheetOk = await loadSheet(cat.url);
        return sheetOk ? { ok: true, name: cat.name, family: cat.family, source: 'google', url: cat.url } : null;
    }

    async function resolveSingle(name, fallbackStack) {
        const parts = name.trim().split(/\s+/);
        while (parts.length > 0) {
            const probe = parts.join(' ');
            if (catMod.GENERICS.has(probe.toLowerCase())) {
                return { ok: true, name: probe, family: probe, source: 'generic', url: null };
            }
            const cat = catMod.findInCatalog(probe);
            if (cat) {
                const hit = await resolveCatalogEntry(cat);
                if (hit) {
                    return hit;
                }
                parts.pop();
                continue;
            }
            if (isInstalled(probe)) {
                return { ok: true, name: probe, family: "'" + probe + "', " + fallbackStack, source: 'local', url: null };
            }
            const url = 'https://fonts.googleapis.com/css2?family=' + probe.replace(/\s+/g, '+') + ':wght@300;400;500;600;700&display=swap';
            if (await loadSheet(url) && await hasLoadedFace(probe)) {
                return { ok: true, name: probe, family: "'" + probe + "', " + fallbackStack, source: 'google', url: url };
            }
            parts.pop();
        }
        return null;
    }

    async function load(input, options) {
        const opts = options && typeof options === 'object' ? options : {};
        const fallbackStack = opts.fallback === 'mono' ? catMod.FALLBACK_MONO : catMod.FALLBACK_SANS;
        const candidates = parseCandidates(input);
        for (let i = 0; i < candidates.length; i++) {
            const hit = await resolveSingle(candidates[i], fallbackStack);
            if (hit) {
                return hit;
            }
        }
        return { ok: false, name: '', family: '', source: 'none', url: null };
    }

    root.ai0 = root.ai0 || {};
    root.ai0.fonts = {
        CATALOG: catMod.CATALOG,
        load: load,
        loadSheet: loadSheet,
        isInstalled: isInstalled
    };
})();