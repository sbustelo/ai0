(function () {
    'use strict';

    const root = typeof globalThis !== 'undefined' ? globalThis : {};
    if (typeof document === 'undefined' || !root.j0 || !root.j0.bus) {
        return;
    }

    const j0 = root.j0;
    j0.ui = j0.ui || {};

    const CONTEXT_CLASSES = ['ink-on-paper', 'paper-on-ink', 'accent-on-paper', 'paper-on-accent', 'accent-on-ink', 'ink-on-accent'];
    const CONTEXT_SELECTOR = '.' + CONTEXT_CLASSES.join(', .');
    const DENSITY_SELECTOR = '[data-ipax~="density:compact"], [data-ipax~="density:default"], [data-ipax~="density:mobile"]';
    const copies = new WeakMap();
    const openTargets = new Set();

    function isCopyable(name) {
        return CONTEXT_CLASSES.indexOf(name) !== -1 || name.indexOf('use-') === 0;
    }

    function tokensOf(el) {
        return (el.getAttribute('data-ipax') || '').split(/\s+/).filter(Boolean);
    }

    function isDensity(token) {
        return token.indexOf('density:') === 0;
    }

    function revert(panel) {
        const rec = copies.get(panel);
        if (!rec) {
            return;
        }
        rec.classes.forEach(function (name) {
            panel.classList.remove(name);
        });
        if (rec.ipax === null) {
            panel.removeAttribute('data-ipax');
        } else if (rec.ipax !== undefined) {
            panel.setAttribute('data-ipax', rec.ipax);
        }
        copies.delete(panel);
    }

    function copyContext(panel, source, rec) {
        const ctxEl = source.closest(CONTEXT_SELECTOR);
        const hasOwn = CONTEXT_CLASSES.some(function (name) {
            return panel.classList.contains(name);
        });
        if (!ctxEl || hasOwn) {
            return;
        }
        Array.from(ctxEl.classList).filter(isCopyable).forEach(function (name) {
            panel.classList.add(name);
            rec.classes.push(name);
        });
    }

    function copyDensity(panel, source, rec) {
        const densityEl = source.closest(DENSITY_SELECTOR);
        if (!densityEl || densityEl === document.documentElement || tokensOf(panel).some(isDensity)) {
            return;
        }
        const token = tokensOf(densityEl).find(isDensity);
        if (token) {
            rec.ipax = panel.getAttribute('data-ipax');
            panel.setAttribute('data-ipax', tokensOf(panel).concat(token).join(' '));
        }
    }

    function apply(panel, source) {
        revert(panel);
        if (!source) {
            panel.style.removeProperty('--j0-float-min-width');
            return;
        }
        const rec = { classes: [], ipax: undefined };
        copyContext(panel, source, rec);
        copyDensity(panel, source, rec);
        copies.set(panel, rec);
        panel.style.setProperty('--j0-float-min-width', Math.round(source.getBoundingClientRect().width) + 'px');
    }

    function flipY(panel, trigger, gap, margin) {
        const vh = root.innerHeight || document.documentElement.clientHeight;
        const tRect = trigger.getBoundingClientRect();
        const height = panel.getBoundingClientRect().height;
        const above = tRect.top - gap - height;
        const fitsBelow = tRect.bottom + gap + height <= vh - margin;
        if (fitsBelow || above < margin) {
            return null;
        }
        return above;
    }

    function closeIfOpen(event) {
        if (openTargets.size === 0) {
            return;
        }
        const target = event.target;
        if (target && target.nodeType === 1 && target.closest('[data-j0-floater="open"]')) {
            return;
        }
        if (typeof j0.ui.floatCloseAll === 'function') {
            j0.ui.floatCloseAll();
        }
    }

    j0.bus.on('ui:floater:open', function (payload) {
        if (payload && payload.target) {
            openTargets.add(payload.target);
        }
    });

    j0.bus.on('ui:floater:close', function (payload) {
        if (!payload || !payload.target) {
            return;
        }
        openTargets.delete(payload.target);
        if (payload.target.getAttribute('data-j0-floater') !== 'open') {
            revert(payload.target);
        }
    });

    document.addEventListener('scroll', closeIfOpen, { capture: true, passive: true });
    root.addEventListener('resize', closeIfOpen);

    j0.ui.floatAdapt = {
        apply: apply,
        revert: revert,
        flipY: flipY
    };
})();