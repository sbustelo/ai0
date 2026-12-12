// PATH: ai0/j0/src/0500-ui-patterns/j0506-floater.js
(function () {
    'use strict';

    const root = typeof globalThis !== 'undefined' ? globalThis : {};
    if (!root.j0 || !root.j0.bus) {
        return;
    }

    const j0 = root.j0;
    j0.ui = j0.ui || {};

    const activeFloaters = new Set();
    const VIEWPORT_MARGIN = 8;
    const TRIGGER_GAP = 4;

    function clampPosition(el, rawX, rawY) {
        const vw = typeof window !== 'undefined' ? window.innerWidth : 1024;
        const vh = typeof window !== 'undefined' ? window.innerHeight : 768;
        const rect = el.getBoundingClientRect();
        const width = rect.width || 180;
        const height = rect.height || 80;

        const maxX = Math.max(VIEWPORT_MARGIN, vw - width - VIEWPORT_MARGIN);
        const maxY = Math.max(VIEWPORT_MARGIN, vh - height - VIEWPORT_MARGIN);

        return {
            x: Math.max(VIEWPORT_MARGIN, Math.min(rawX, maxX)),
            y: Math.max(VIEWPORT_MARGIN, Math.min(rawY, maxY))
        };
    }

    function teleportToBody(el) {
        if (typeof document !== 'undefined' && document.body && el.parentElement !== document.body) {
            document.body.appendChild(el);
        }
    }

    function adaptFor(el, trigger, canFlip) {
        const adapt = j0.ui.floatAdapt;
        if (adapt) {
            adapt.apply(el, trigger);
        }
        return adapt && trigger && canFlip ? adapt.flipY(el, trigger, TRIGGER_GAP, VIEWPORT_MARGIN) : null;
    }

    function closeOne(el) {
        if (!activeFloaters.has(el)) {
            return;
        }
        el.setAttribute('data-j0-hidden', 'true');
        el.setAttribute('data-j0-floater', 'closed');
        activeFloaters.delete(el);
        j0.bus.emit('ui:floater:close', { target: el });
    }

    function isProtected(el, exceptEl, keepAncestors) {
        const pinned = el.getAttribute('data-j0-float-mode') === 'pinned';
        return pinned || el === exceptEl || (Array.isArray(keepAncestors) && keepAncestors.indexOf(el) !== -1);
    }

    function closeAll(exceptEl, keepAncestors) {
        activeFloaters.forEach(function (el) {
            if (isProtected(el, exceptEl, keepAncestors)) {
                return;
            }
            closeOne(el);
        });
    }

    function openAt(el, x, y, opts) {
        if (!el) {
            return;
        }
        j0.bus.emit('ui:dismiss', { source: el, keepAncestors: opts && opts.keepAncestors ? opts.keepAncestors : null });
        teleportToBody(el);
        el.setAttribute('data-j0-hidden', 'false');
        el.setAttribute('data-j0-floater', 'open');

        const trigger = opts && opts.trigger ? opts.trigger : null;
        const flipY = adaptFor(el, trigger, !(opts && opts.noFlip));
        let targetY = flipY === null ? y : flipY;
        const headerEl = el.firstElementChild;
        if (flipY === null && headerEl && headerEl.classList.contains('j0-menu-header')) {
            const padTop = parseFloat(getComputedStyle(el).paddingTop) || 0;
            let offset = padTop + headerEl.getBoundingClientRect().height;
            const nextEl = headerEl.nextElementSibling;
            if (nextEl && nextEl.getAttribute('role') === 'separator') {
                const sepStyle = getComputedStyle(nextEl);
                offset += nextEl.getBoundingClientRect().height
                    + (parseFloat(sepStyle.marginTop) || 0)
                    + (parseFloat(sepStyle.marginBottom) || 0);
            }
            targetY = y - offset;
        }

        const pos = clampPosition(el, x, targetY);
        el.style.setProperty('--j0-float-x', pos.x + 'px');
        el.style.setProperty('--j0-float-y', pos.y + 'px');
        activeFloaters.add(el);
        j0.bus.emit('ui:floater:open', { target: el, trigger: trigger, x: pos.x, y: pos.y });
    }

    function openForTrigger(trigger, el) {
        if (!trigger || !el) {
            return;
        }
        const rect = trigger.getBoundingClientRect();
        openAt(el, rect.left, rect.bottom + TRIGGER_GAP, { trigger: trigger });
    }

    j0.ui.floatAt = openAt;
    j0.ui.floatOpen = openForTrigger;
    j0.ui.floatClose = closeOne;
    j0.ui.floatCloseAll = function () {
        closeAll(null);
    };

    j0.bus.on('ui:dismiss', function (payload) {
        const exceptEl = payload && payload.source ? payload.source : null;
        closeAll(exceptEl, payload && payload.keepAncestors ? payload.keepAncestors : null);
    });

    if (typeof document !== 'undefined') {
        document.addEventListener('click', function (event) {
            const trigger = event.target.closest('[data-j0-float]');
            if (trigger) {
                const targetId = trigger.getAttribute('data-j0-float');
                const panel = targetId ? document.querySelector('[data-j0-float-id="' + targetId + '"]') : null;
                if (panel) {
                    event.preventDefault();
                    if (activeFloaters.has(panel)) {
                        closeAll(null);
                        closeOne(panel);
                    } else {
                        openForTrigger(trigger, panel);
                    }
                }
                return;
            }

            if (activeFloaters.size === 0) {
                return;
            }
            const insideFloater = event.target.closest('[data-j0-floater="open"]');
            if (!insideFloater) {
                j0.bus.emit('ui:dismiss', {});
            }
        });

        document.addEventListener('keydown', function (event) {
            if (event.key === 'Escape' && activeFloaters.size > 0) {
                j0.bus.emit('ui:dismiss', {});
            }
        });
    }

    if (j0.logger && typeof j0.logger.log === 'function') {
        j0.logger.log('[j0ui:Floater] initialized.');
    }
})();