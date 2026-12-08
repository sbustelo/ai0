// PATH: j0/src/0500-ui-patterns/j0505d-draggable.js
(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || !j0.ui || !j0.ui._dragDom || !j0.ui._dragMotion) {
        return;
    }

    const dom = j0.ui._dragDom;
    const motion = j0.ui._dragMotion;

    j0.ui.draggable = function (el, opts = {}) {
        const options = Object.assign({
            axis: 'xy', bounds: 'parent', contains: null, clamp: null,
            transform: j0.ui.dragTransform.cartesian(), threshold: 4, snap: 0,
            ghost: false, momentum: false, enabled: () => true, cursor: null,
            onStart: null, onMove: null, onEnd: null, onCancel: null, onMomentum: null
        }, opts);

        let active = false;
        let cancelled = false;
        let startClientX = 0;
        let startClientY = 0;
        let ghostEl = null;
        let scrollCont = null;
        let velTracker = null;
        let startValue = null;
        let currentCtx = null;
        let rafScroll = null;
        const boundsObj = dom.resolveBounds(options.bounds, el);

        function cancelDrag() {
            cancelled = true;
        }

        function buildCtx(clientX, clientY, event, startOverride) {
            const sv = startOverride !== undefined ? startOverride : startValue;
            return motion.buildCtx(el, boundsObj, options, startClientX, startClientY, sv, cancelDrag, clientX, clientY, event);
        }

        function endDrag(e, isCancel) {
            if (!active) {
                return;
            }
            active = false;
            el.removeEventListener('pointermove', onPointerMove);
            el.removeEventListener('pointerup', onPointerUp);
            cancelAnimationFrame(rafScroll);
            dom.clearCursor();
            dom.removeGhost(ghostEl, el);
            ghostEl = null;
            if (isCancel && currentCtx) {
                if (options.onCancel) {
                    options.onCancel(currentCtx);
                }
            } else if (currentCtx) {
                if (options.onEnd) {
                    options.onEnd(currentCtx);
                }
                if (options.momentum && velTracker && options.onMomentum) {
                    motion.runMomentum(velTracker, currentCtx.pct, boundsObj, buildCtx, options.onMomentum, e);
                }
            }
            currentCtx = null;
            cancelled = false;
            startValue = null;
        }

        function onPointerMove(e) {
            if (!active) {
                return;
            }
            if (!currentCtx) {
                if (Math.hypot(e.clientX - startClientX, e.clientY - startClientY) < options.threshold) {
                    return;
                }
                currentCtx = buildCtx(startClientX, startClientY, e);
                startValue = currentCtx.value;
                currentCtx.startValue = startValue;
                if (!ghostEl && options.ghost) {
                    ghostEl = dom.createGhost(el);
                }
                dom.setCursor(options.cursor || (options.axis === 'x' ? 'ew-resize' : options.axis === 'y' ? 'ns-resize' : 'grabbing'));
                if (options.onStart) {
                    options.onStart(currentCtx);
                }
                if (cancelled) {
                    endDrag(e, true);
                    return;
                }
            }
            currentCtx = buildCtx(e.clientX, e.clientY, e);
            if (velTracker) {
                velTracker.track(e.clientX, e.clientY, e.timeStamp);
            }
            if (ghostEl) {
                ghostEl.style.left = currentCtx.x + 'px';
                ghostEl.style.top = currentCtx.y + 'px';
            }
            if (options.onMove) {
                options.onMove(currentCtx);
            }
            if (cancelled) {
                endDrag(e, true);
                return;
            }
            if (scrollCont) {
                cancelAnimationFrame(rafScroll);
                rafScroll = requestAnimationFrame(() => dom.autoScroll(scrollCont, e.clientX, e.clientY));
            }
        }

        function onPointerUp(e) {
            endDrag(e, false);
        }

        function onKeyDown(e) {
            if (e.key === 'Escape' && active) {
                endDrag(e, true);
                return;
            }
            const res = motion.applyKeyStep(e, el, boundsObj, options, currentCtx, startValue, buildCtx);
            if (res) {
                startValue = res.startValue;
                currentCtx = res.ctx;
            }
        }

        function onPointerDown(e) {
            if ((e.button !== 0 && e.pointerType === 'mouse') || !options.enabled()) {
                return;
            }
            e.preventDefault();
            active = true;
            cancelled = false;
            currentCtx = null;
            startClientX = e.clientX;
            startClientY = e.clientY;
            velTracker = options.momentum ? motion.velocityTracker() : null;
            scrollCont = dom.findScrollContainer(el);
            el.setPointerCapture(e.pointerId);
            el.addEventListener('pointermove', onPointerMove);
            el.addEventListener('pointerup', onPointerUp);
            el.addEventListener('pointercancel', (ev) => endDrag(ev, true), { once: true });
        }

        if (!el.hasAttribute('role')) { el.setAttribute('role', 'slider'); }
        if (!el.hasAttribute('tabindex')) { el.setAttribute('tabindex', '0'); }
        el.addEventListener('pointerdown', onPointerDown);
        el.addEventListener('keydown', onKeyDown);

        return {
            destroy() {
                el.removeEventListener('pointerdown', onPointerDown);
                el.removeEventListener('keydown', onKeyDown);
                if (active) {
                    endDrag(null, true);
                }
            }
        };
    };
})();