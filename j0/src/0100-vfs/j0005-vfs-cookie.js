// PATH: j0/src/0100-vfs/j0005-vfs-cookie.js
(function () {
    'use strict';

    if (!globalThis.j0) {
        return;
    }

    const j0 = globalThis.j0;

    function readUiCookie(uiSyncMap) {
        if (typeof document === 'undefined') {
            return {};
        }
        const match = document.cookie.match(/(?:^|;\s*)j0_ui=([^;]+)/);
        if (!match) {
            return {};
        }
        const decoded = decodeURIComponent(match[1]);
        const state = {};
        decoded.split('|').forEach((pair) => {
            const idx = pair.indexOf(':');
            if (idx <= 0) {
                return;
            }
            const shortKey = pair.slice(0, idx);
            const rawVal = pair.slice(idx + 1);
            uiSyncMap.forEach((spec, fullKey) => {
                if (spec.shortKey === shortKey) {
                    state[fullKey] = spec.decode(rawVal);
                }
            });
        });
        return state;
    }

    function writeUiCookie(uiSyncMap, getFn) {
        if (typeof document === 'undefined') {
            return;
        }
        const parts = [];
        uiSyncMap.forEach((spec, fullKey) => {
            const val = getFn(fullKey, null);
            if (val !== null) {
                const encoded = spec.encode(val);
                if (encoded !== null && encoded !== undefined && encoded !== '') {
                    parts.push(spec.shortKey + ':' + encoded);
                }
            }
        });
        const base = j0.basePath || '/';
        const maxAge = parts.length > 0 ? 31536000 : 0;
        const attrs = [
            'j0_ui=' + encodeURIComponent(parts.join('|')),
            'path=' + base,
            'max-age=' + maxAge,
            'SameSite=Lax'
        ];
        document.cookie = attrs.join('\x3b ');
    }

    j0._vfsCookie = {
        read: readUiCookie,
        write: writeUiCookie
    };
})();