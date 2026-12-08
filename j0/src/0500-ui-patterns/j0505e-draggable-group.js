// PATH: j0/src/0500-ui-patterns/j0505e-draggable-group.js
(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || !j0.ui || !j0.ui.draggable) {
        return;
    }

    j0.ui.draggableGroup = function (elements, opts = {}) {
        const options = Object.assign({
            axis: 'x',
            bounds: 'parent',
            collide: 'push',
            snap: 0,
            onMove: null,
            onEnd: null
        }, opts);

        const prop = options.axis === 'x' ? 'left' : 'top';
        const positions = new Map();
        elements.forEach((el, i) => {
            const pct = parseFloat(el.style[prop]);
            positions.set(el, isNaN(pct) ? i / Math.max(1, elements.length - 1) : pct / 100);
        });

        const snapped = new Map();

        function moveNeighbor(neighbor, pct) {
            positions.set(neighbor, pct);
            neighbor.style[prop] = (pct * 100) + '%';
            if (options.onMove) {
                options.onMove({ el: neighbor, pct: { x: pct, y: 0 }, value: pct });
            }
        }

        function handlePush(newPct, prev, next, prevPct, nextPct) {
            if (newPct > nextPct && next) {
                moveNeighbor(next, newPct);
            }
            if (newPct < prevPct && prev) {
                moveNeighbor(prev, newPct);
            }
        }

        function handleSnap(el, idx, newPct, next, nextPct, origEvent) {
            const partner = snapped.get(el);
            if (partner) {
                const pIdx = elements.indexOf(partner);
                const clamped = pIdx < idx
                    ? Math.max(positions.get(elements[pIdx - 1] ?? null) ?? 0, newPct)
                    : Math.min(positions.get(elements[pIdx + 1] ?? null) ?? 1, newPct);
                moveNeighbor(partner, clamped);
            }
            if (Math.abs(newPct - nextPct) < 0.01 && next && !snapped.has(el)) {
                snapped.set(el, next);
                snapped.set(next, el);
                el.setAttribute('data-j0-drag-snapped', 'true');
                next.setAttribute('data-j0-drag-snapped', 'true');
            }
            if (origEvent && origEvent.altKey && snapped.has(el)) {
                const p = snapped.get(el);
                snapped.delete(el);
                snapped.delete(p);
                el.removeAttribute('data-j0-drag-snapped');
                if (p) { p.removeAttribute('data-j0-drag-snapped'); }
            }
        }

        const handles = elements.map((el, idx) => j0.ui.draggable(el, {
            axis: options.axis,
            bounds: options.bounds,
            snap: options.snap,
            transform: j0.ui.dragTransform.axisX(),
            enabled: () => true,

            onMove(ctx) {
                let newPct = ctx.pct.x;
                const prev = elements[idx - 1];
                const next = elements[idx + 1];
                const prevPct = prev ? positions.get(prev) : -Infinity;
                const nextPct = next ? positions.get(next) : Infinity;

                if (options.collide === 'stop') {
                    newPct = Math.max(prevPct, Math.min(nextPct, newPct));
                } else if (options.collide === 'push') {
                    handlePush(newPct, prev, next, prevPct, nextPct);
                } else if (options.collide === 'snap') {
                    handleSnap(el, idx, newPct, next, nextPct, ctx.originalEvent);
                }

                positions.set(el, newPct);
                el.style[prop] = (newPct * 100) + '%';
                el.setAttribute('aria-valuenow', newPct.toFixed(4));
                if (options.onMove) {
                    options.onMove({ el, pct: { x: newPct, y: 0 }, value: newPct, allPositions: Object.fromEntries(positions) });
                }
            },

            onEnd(ctx) {
                if (options.onEnd) {
                    options.onEnd({ el, pct: ctx.pct, value: ctx.value, allPositions: Object.fromEntries(positions) });
                }
            }
        }));

        return {
            getPositions: () => Object.fromEntries(positions),
            setPosition(el, pct) {
                positions.set(el, pct);
                el.style[prop] = (pct * 100) + '%';
            },
            destroy() {
                handles.forEach((h) => h.destroy());
            }
        };
    };
})();