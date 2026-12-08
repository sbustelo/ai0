// PATH: j0/src/0500-ui-patterns/j0505c-drag-motion.js
(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || !j0.ui) {
        return;
    }

    const MOMENTUM_WINDOW_MS = 80;
    const MOMENTUM_DECAY = 0.92;
    const NAV_KEYS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'];

    function velocityTracker() {
        const samples = [];
        return {
            track(x, y, t) {
                samples.push({ x, y, t });
                const cutoff = t - MOMENTUM_WINDOW_MS;
                while (samples.length > 1 && samples[0].t < cutoff) {
                    samples.shift();
                }
            },
            velocity() {
                if (samples.length < 2) {
                    return { vx: 0, vy: 0 };
                }
                const a = samples[0];
                const b = samples[samples.length - 1];
                const dt = b.t - a.t;
                return dt > 0 ? { vx: (b.x - a.x) / dt, vy: (b.y - a.y) / dt } : { vx: 0, vy: 0 };
            }
        };
    }

    function runMomentum(velTracker, startPct, boundsObj, buildCtx, onMomentum, origEvent) {
        const vel = velTracker.velocity();
        let vx = vel.vx;
        let vy = vel.vy;
        let px = startPct.x;
        let py = startPct.y;

        function decay() {
            if (Math.abs(vx) < 0.0001 && Math.abs(vy) < 0.0001) {
                return;
            }
            px = Math.max(0, Math.min(1, px + vx));
            py = Math.max(0, Math.min(1, py + vy));
            vx *= MOMENTUM_DECAY;
            vy *= MOMENTUM_DECAY;
            const b = boundsObj.get();
            const mc = buildCtx(b.minX + px * (b.maxX - b.minX), b.minY + py * (b.maxY - b.minY), origEvent);
            onMomentum(mc);
            requestAnimationFrame(decay);
        }

        requestAnimationFrame(decay);
    }

    function stepFromKey(e, pctX, pctY) {
        if (!NAV_KEYS.includes(e.key)) {
            return null;
        }
        const step = e.shiftKey ? 0.1 : 0.01;
        let nx = pctX;
        let ny = pctY;
        if (e.key === 'ArrowLeft') { nx = Math.max(0, nx - step); }
        if (e.key === 'ArrowRight') { nx = Math.min(1, nx + step); }
        if (e.key === 'ArrowUp') { ny = Math.max(0, ny - step); }
        if (e.key === 'ArrowDown') { ny = Math.min(1, ny + step); }
        if (e.key === 'Home') { nx = 0; }
        if (e.key === 'End') { nx = 1; }
        if (e.key === 'PageUp') { ny = Math.max(0, ny - 0.1); }
        if (e.key === 'PageDown') { ny = Math.min(1, ny + 0.1); }
        return { nx, ny };
    }

    function buildCtx(el, boundsObj, options, startClientX, startClientY, startValue, cancelFn, clientX, clientY, event) {
        const dom = j0.ui._dragDom;
        const scale = dom.cssScale(el.parentElement || el);
        const x = options.axis === 'y' ? (startClientX / scale.x) : (clientX / scale.x);
        const y = options.axis === 'x' ? (startClientY / scale.y) : (clientY / scale.y);
        const clamped = (options.clamp || ((cx, cy) => boundsObj.clamp(cx, cy)))(x, y);
        const b = boundsObj.get();
        const pct = {
            x: dom.snapValue(Math.max(0, Math.min(1, (clamped.x - b.minX) / ((b.maxX - b.minX) || 1))), options.snap),
            y: dom.snapValue(Math.max(0, Math.min(1, (clamped.y - b.minY) / ((b.maxY - b.minY) || 1))), options.snap)
        };
        return {
            el,
            x: clamped.x,
            y: clamped.y,
            dx: clamped.x - startClientX / scale.x,
            dy: clamped.y - startClientY / scale.y,
            pct,
            value: options.transform(pct, { el, event }),
            startValue,
            originalEvent: event,
            cancel: cancelFn
        };
    }

    function applyKeyStep(e, el, boundsObj, options, currentCtx, startValue, makeCtx) {
        const pctX = currentCtx ? currentCtx.pct.x : 0;
        const pctY = currentCtx ? currentCtx.pct.y : 0;
        const next = stepFromKey(e, pctX, pctY);
        if (!next) {
            return null;
        }
        e.preventDefault();
        const b = boundsObj.get();
        const resolvedStart = startValue || options.transform({ x: pctX, y: pctY }, { el, event: e });
        const ctx = makeCtx(
            b.minX + next.nx * ((b.maxX - b.minX) || 1),
            b.minY + next.ny * ((b.maxY - b.minY) || 1),
            e,
            resolvedStart
        );
        if (options.onMove) {
            options.onMove(ctx);
        }
        const val = typeof ctx.value === 'number' ? ctx.value : ctx.pct.x;
        el.setAttribute('aria-valuenow', String(parseFloat(val.toFixed(4))));
        return { ctx, startValue: resolvedStart };
    }

    j0.ui._dragMotion = {
        velocityTracker,
        runMomentum,
        stepFromKey,
        buildCtx,
        applyKeyStep
    };
})();