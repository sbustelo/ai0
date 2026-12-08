// PATH: j0/src/0500-ui-patterns/j0505-dragger.js
(function () {
    'use strict';

    if (!globalThis.j0?.bus) {
        console.error('[j0ui:Dragger] requires globalThis.j0.bus. Check load order.');
        return;
    }

    globalThis.j0.ui = globalThis.j0.ui || {};

    globalThis.j0.ui.dragBounds = {
        rect(el) {
            return {
                get() {
                    const r = el.getBoundingClientRect();
                    return { minX: r.left, maxX: r.right, minY: r.top, maxY: r.bottom };
                },
                contains(x, y) {
                    const b = this.get();
                    return x >= b.minX && x <= b.maxX && y >= b.minY && y <= b.maxY;
                },
                clamp(x, y) {
                    const b = this.get();
                    return {
                        x: Math.max(b.minX, Math.min(b.maxX, x)),
                        y: Math.max(b.minY, Math.min(b.maxY, y)),
                    };
                },
            };
        },
        circle(el) {
            return {
                get() {
                    const r  = el.getBoundingClientRect();
                    const cx = r.left + r.width  / 2;
                    const cy = r.top  + r.height / 2;
                    const radius = Math.min(r.width, r.height) / 2;
                    return { cx, cy, radius };
                },
                contains(x, y) {
                    const { cx, cy, radius } = this.get();
                    return Math.hypot(x - cx, y - cy) <= radius;
                },
                clamp(x, y) {
                    const { cx, cy, radius } = this.get();
                    const dist = Math.hypot(x - cx, y - cy);
                    if (dist <= radius) return { x, y };
                    const angle = Math.atan2(y - cy, x - cx);
                    return { x: cx + radius * Math.cos(angle), y: cy + radius * Math.sin(angle) };
                },
            };
        },
        viewport() {
            return {
                get() {
                    return { minX: 0, maxX: window.innerWidth, minY: 0, maxY: window.innerHeight };
                },
                contains(x, y) {
                    const b = this.get();
                    return x >= b.minX && x <= b.maxX && y >= b.minY && y <= b.maxY;
                },
                clamp(x, y) {
                    const b = this.get();
                    return {
                        x: Math.max(b.minX, Math.min(b.maxX, x)),
                        y: Math.max(b.minY, Math.min(b.maxY, y))
                    };
                }
            };
        }
    };

    globalThis.j0.ui.dragTransform = {
        cartesian: () => (pct) => ({ x: pct.x, y: pct.y }),
        axisX:     () => (pct) => pct.x,
        axisY:     () => (pct) => pct.y,
        polar:     () => (pct) => {
            const x = pct.x * 2 - 1;
            const y = pct.y * 2 - 1;
            return {
                angle:  Math.atan2(y, x),
                radius: Math.min(1, Math.hypot(x, y)),
            };
        },
    };

})();