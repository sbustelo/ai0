(function () {
    'use strict';

    const root = typeof globalThis !== 'undefined' ? globalThis : {};
    if (typeof document === 'undefined' || !root.j0 || !root.j0.bus) {
        return;
    }

    const j0 = root.j0;
    j0.ui = j0.ui || {};

    const CLIP_PROP = '--j0-safezone-clip';
    const APEX_OFFSET = 10;
    const ZONE_PAD = 4;
    const MIN_ADVANCE = 3;
    const POINTER_FRESH_MS = 250;
    const pointer = { x: 0, y: 0, t: -Infinity };
    let pairs = [];

    function isNaiveMode(sub) {
        return sub.getAttribute('data-j0-safezone') === 'off';
    }

    function pointInTriangle(px, py, ax, ay, bx, by, cx, cy) {
        const d1 = (px - bx) * (ay - by) - (ax - bx) * (py - by);
        const d2 = (px - cx) * (by - cy) - (bx - cx) * (py - cy);
        const d3 = (px - ax) * (cy - ay) - (cx - ax) * (py - ay);
        const hasNeg = d1 < 0 || d2 < 0 || d3 < 0;
        const hasPos = d1 > 0 || d2 > 0 || d3 > 0;
        return !(hasNeg && hasPos);
    }

    function updateClip(pair, px, py) {
        if (isNaiveMode(pair.sub)) {
            pair.geom = null;
            pair.sub.style.removeProperty(CLIP_PROP);
            return;
        }
        const rect = pair.sub.getBoundingClientRect();
        const isRight = rect.left >= px;
        const cornerX = Math.round(isRight ? rect.left : rect.right);
        const apexX = Math.round(isRight ? px - APEX_OFFSET : px + APEX_OFFSET);
        const apexY = Math.round(py);
        const topY = Math.round(rect.top - ZONE_PAD);
        const bottomY = Math.round(rect.bottom + ZONE_PAD);
        pair.geom = { isRight: isRight, originX: px, apexX: apexX, apexY: apexY, cornerX: cornerX, topY: topY, bottomY: bottomY };
        const points = [apexX + 'px ' + apexY + 'px', cornerX + 'px ' + topY + 'px', cornerX + 'px ' + bottomY + 'px'];
        pair.sub.style.setProperty(CLIP_PROP, 'polygon(' + points.join(', ') + ')');
    }

    function inZone(pair, px, py) {
        const g = pair.geom;
        if (!g || isNaiveMode(pair.sub)) {
            return false;
        }
        const advancing = g.isRight ? (px - g.originX >= MIN_ADVANCE) : (g.originX - px >= MIN_ADVANCE);
        return advancing && pointInTriangle(px, py, g.apexX, g.apexY, g.cornerX, g.topY, g.cornerX, g.bottomY);
    }

    j0.ui.inSubmenuSafeZone = function (px, py, sub) {
        return pairs.some(function (pair) {
            return (!sub || pair.sub === sub) && inZone(pair, px, py);
        });
    };

    j0.bus.on('ui:floater:open', function (payload) {
        const sub = payload && payload.target;
        if (!sub || !sub.hasAttribute('data-j0-submenu') || !payload.trigger) {
            return;
        }
        pairs = pairs.filter(function (pair) {
            return pair.sub !== sub;
        });
        const pair = { sub: sub, trigger: payload.trigger, geom: null };
        pairs.push(pair);
        if (performance.now() - pointer.t < POINTER_FRESH_MS) {
            updateClip(pair, pointer.x, pointer.y);
        } else {
            sub.style.removeProperty(CLIP_PROP);
        }
    });

    j0.bus.on('ui:floater:close', function (payload) {
        const sub = payload && payload.target;
        if (sub && pairs.some(function (pair) { return pair.sub === sub; })) {
            sub.style.removeProperty(CLIP_PROP);
            pairs = pairs.filter(function (pair) {
                return pair.sub !== sub;
            });
        }
    });

    document.addEventListener('pointermove', function (event) {
        pointer.x = event.clientX;
        pointer.y = event.clientY;
        pointer.t = performance.now();
        pairs.forEach(function (pair) {
            if (pair.trigger.contains(event.target) && pair.sub.getAttribute('data-j0-hidden') === 'false') {
                updateClip(pair, pointer.x, pointer.y);
            }
        });
    }, { capture: true, passive: true });
})();