// PATH: j0/src/0510-ui-menus/j0008-j0-submenu-geom.js
(function () {
    'use strict';

    const root = typeof globalThis !== 'undefined' ? globalThis : {};
    if (typeof document === 'undefined') {
        return;
    }

    root.j0 = root.j0 || {};
    root.j0.ui = root.j0.ui || {};

    let safeZoneEl = null;

    function ensureSafeZone() {
        if (safeZoneEl) {
            return safeZoneEl;
        }
        const el = document.createElement('div');
        el.className = 'j0-submenu-safezone';
        el.setAttribute('data-j0-submenu-safezone', '');
        el.setAttribute('data-j0-hidden', 'true');
        document.body.appendChild(el);
        safeZoneEl = el;
        return el;
    }

    function getSafeZone() {
        return safeZoneEl;
    }

    function hideSafeZone() {
        if (safeZoneEl) {
            safeZoneEl.setAttribute('data-j0-hidden', 'true');
            safeZoneEl.style.clipPath = '';
        }
    }

    function updateTriangle(px, py, subRect) {
        const zone = ensureSafeZone();
        const isRight = subRect.left >= px;
        const cornerX = isRight ? subRect.left : subRect.right;
        const apexX = isRight ? (px - 12) : (px + 12);
        const pad = 4;
        const p1 = Math.round(apexX) + 'px ' + Math.round(py) + 'px';
        const p2 = Math.round(cornerX) + 'px ' + Math.round(subRect.top - pad) + 'px';
        const p3 = Math.round(cornerX) + 'px ' + Math.round(subRect.bottom + pad) + 'px';
        zone.style.clipPath = 'polygon(' + p1 + ', ' + p2 + ', ' + p3 + ')';
        zone.setAttribute('data-j0-hidden', 'false');
    }

    function positionSubmenu(triggerEl, submenuEl) {
        const tRect = triggerEl.getBoundingClientRect();
        submenuEl.setAttribute('data-j0-hidden', 'false');
        const sRect = submenuEl.getBoundingClientRect();
        const vw = root.innerWidth || document.documentElement.clientWidth;
        const vh = root.innerHeight || document.documentElement.clientHeight;

        let left = tRect.right - 2;
        if (left + sRect.width > vw - 8) {
            left = Math.max(8, tRect.left - sRect.width + 2);
        }
        let top = tRect.top - 4;
        if (top + sRect.height > vh - 8) {
            top = Math.max(8, vh - sRect.height - 8);
        }

        submenuEl.style.left = Math.round(left) + 'px';
        submenuEl.style.top = Math.round(top) + 'px';
        return submenuEl.getBoundingClientRect();
    }

    root.j0.ui._submenuGeom = {
        getSafeZone: getSafeZone,
        hideSafeZone: hideSafeZone,
        updateTriangle: updateTriangle,
        positionSubmenu: positionSubmenu
    };
})();