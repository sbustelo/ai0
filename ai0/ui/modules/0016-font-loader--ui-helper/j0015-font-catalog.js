// PATH: ai0/ui/modules/0016-font-loader--ui-helper/j0015-font-catalog.js
(function () {
    'use strict';

    const root = typeof globalThis !== 'undefined' ? globalThis : {};
    const FALLBACK_SANS = "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";
    const FALLBACK_MONO = "ui-monospace, 'SF Mono', Menlo, Monaco, Consolas, monospace";
    const GENERICS = new Set([
        'system-ui', '-apple-system', 'sans-serif', 'serif', 'monospace',
        'ui-sans-serif', 'ui-serif', 'ui-monospace', 'cursive', 'fantasy'
    ]);

    function googleEntry(name, kind, range) {
        const generic = kind === 'serif' ? 'serif' : (kind === 'mono' ? 'monospace' : 'sans-serif');
        return {
            name: name,
            kind: kind,
            family: "'" + name + "', " + generic,
            url: 'https://fonts.googleapis.com/css2?family=' + name.trim().replace(/\s+/g, '+') + ':wght@' + range + '&display=swap'
        };
    }

    const CATALOG = [
        {
            group: 'System',
            items: [
                { name: 'System UI', kind: 'sans', family: FALLBACK_SANS },
                { name: 'System Mono', kind: 'mono', family: FALLBACK_MONO },
                { name: 'Georgia', kind: 'serif', family: "Georgia, 'Times New Roman', serif" },
                { name: 'Verdana', kind: 'sans', family: 'Verdana, Geneva, sans-serif' }
            ]
        },
        {
            group: 'Google Fonts (variable)',
            items: [
                googleEntry('Inter', 'sans', '100..900'),
                googleEntry('Public Sans', 'sans', '100..900'),
                googleEntry('Roboto Flex', 'sans', '100..1000'),
                googleEntry('Open Sans', 'sans', '300..800'),
                googleEntry('Source Sans 3', 'sans', '200..900'),
                googleEntry('DM Sans', 'sans', '100..1000'),
                googleEntry('Manrope', 'sans', '200..800'),
                googleEntry('Plus Jakarta Sans', 'sans', '200..800'),
                googleEntry('Figtree', 'sans', '300..900'),
                googleEntry('Lexend', 'sans', '100..900'),
                googleEntry('Space Grotesk', 'sans', '300..700'),
                googleEntry('JetBrains Mono', 'mono', '100..800'),
                googleEntry('Fira Code', 'mono', '300..700'),
                googleEntry('IBM Plex Mono', 'mono', '300..700'),
                googleEntry('Merriweather', 'serif', '300..900')
            ]
        }
    ];

    function findInCatalog(name) {
        const clean = String(name || '').trim().toLowerCase();
        for (let i = 0; i < CATALOG.length; i++) {
            const items = CATALOG[i].items;
            for (let k = 0; k < items.length; k++) {
                if (items[k].name.toLowerCase() === clean) {
                    return items[k];
                }
            }
        }
        return null;
    }

    const ns = root.j0 && typeof root.j0.ns === 'function' ? root.j0.ns('ai0.fontsCatalog') : {};
    Object.assign(ns, {
        CATALOG: CATALOG,
        FALLBACK_SANS: FALLBACK_SANS,
        FALLBACK_MONO: FALLBACK_MONO,
        GENERICS: GENERICS,
        findInCatalog: findInCatalog
    });
})();