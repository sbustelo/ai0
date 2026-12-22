(function () {
    'use strict';

    const root = typeof globalThis !== 'undefined' ? globalThis : {};
    if (typeof document === 'undefined' || !root.j0 || !root.j0.bus) {
        return;
    }

    const j0 = root.j0;
    const PANEL_SEL = '[role="menu"], [role="listbox"]';
    const ITEM_SEL = '[role="menuitem"], [role="menuitemcheckbox"], [role="menuitemradio"], [role="option"]';
    const TRIGGER_SEL = '[aria-haspopup="menu"], [aria-haspopup="listbox"], [data-j0-dropdown-trigger], [data-j0-float]';
    const FREE_KEY_SEL = 'input, textarea, select, [contenteditable="true"], [data-j0-free-keys]';
    const TYPEAHEAD_MS = 500;
    const triggers = new WeakMap();
    const pendingFocus = new WeakMap();
    let typeBuffer = '';
    let typeTimer = null;

    function closestPanel(node) {
        return node && node.closest ? node.closest(PANEL_SEL) : null;
    }

    function closestStrip(node, panel) {
        const strip = node && node.closest ? node.closest('.j0-menu-strip') : null;
        return strip && closestPanel(strip) === panel ? strip : null;
    }

    function isFreeKeyTarget(node) {
        return Boolean(node && node.closest && node.closest(FREE_KEY_SEL));
    }

    function ownItems(panel) {
        return Array.from(panel.querySelectorAll(ITEM_SEL)).filter(function (el) {
            return closestPanel(el) === panel;
        });
    }

    function enabledItems(panel) {
        return ownItems(panel).filter(function (el) {
            return el.getAttribute('aria-disabled') !== 'true';
        });
    }

    function isSelected(el) {
        return el.getAttribute('aria-selected') === 'true' || el.getAttribute('data-j0-selected') === 'true';
    }

    function focusItem(panel, item, scroll) {
        ownItems(panel).forEach(function (el) {
            el.setAttribute('tabindex', el === item ? '0' : '-1');
        });
        item.focus({ preventScroll: !scroll });
    }

    function onOpen(payload) {
        const panel = payload && payload.target;
        if (!panel || !panel.matches(PANEL_SEL) || panel.hasAttribute('data-j0-submenu')) {
            return;
        }
        const trigger = payload.trigger || null;
        const list = enabledItems(panel);
        const wantsLast = Boolean(trigger) && pendingFocus.get(trigger) === 'last';
        if (trigger) {
            triggers.set(panel, trigger);
            trigger.setAttribute('aria-expanded', 'true');
            pendingFocus.delete(trigger);
        }
        const target = wantsLast ? list[list.length - 1] : (list.find(isSelected) || list[0]);
        if (target) {
            focusItem(panel, target, true);
        }
    }

    function onClose(payload) {
        const panel = payload && payload.target;
        const trigger = panel ? triggers.get(panel) : null;
        if (!trigger) {
            return;
        }
        triggers.delete(panel);
        trigger.setAttribute('aria-expanded', 'false');
        const active = document.activeElement;
        if (active && active.closest && active.closest('[data-j0-floater]')) {
            trigger.focus();
        }
    }

    function typeahead(key, list) {
        typeBuffer += key.toLowerCase();
        clearTimeout(typeTimer);
        typeTimer = setTimeout(function () {
            typeBuffer = '';
        }, TYPEAHEAD_MS);
        const start = Math.max(0, list.indexOf(document.activeElement)) + (typeBuffer.length === 1 ? 1 : 0);
        for (let i = 0; i < list.length; i += 1) {
            const candidate = list[(start + i) % list.length];
            if (candidate.textContent.trim().toLowerCase().indexOf(typeBuffer) === 0) {
                return candidate;
            }
        }
        return null;
    }

    function stripStep(key, panel, list) {
        const strip = closestStrip(document.activeElement, panel);
        if (!strip || (key !== 'ArrowLeft' && key !== 'ArrowRight')) {
            return null;
        }
        const items = list.filter(function (el) {
            return closestStrip(el, panel) === strip;
        });
        const idx = items.indexOf(document.activeElement);
        if (idx < 0 || items.length < 2) {
            return null;
        }
        const delta = key === 'ArrowRight' ? 1 : -1;
        return items[(idx + delta + items.length) % items.length];
    }

    function verticalStep(key, panel, list) {
        const rows = [];
        const seen = new Set();
        list.forEach(function (el) {
            const s = closestStrip(el, panel);
            if (!s) {
                rows.push({ strip: null, el: el });
            } else if (!seen.has(s)) {
                seen.add(s);
                rows.push({ strip: s, el: el });
            }
        });
        const active = document.activeElement;
        const activeStrip = closestStrip(active, panel);
        const idx = rows.findIndex(function (r) {
            return activeStrip ? r.strip === activeStrip : r.el === active;
        });
        const last = rows.length - 1;
        return key === 'ArrowDown' ? rows[idx < last ? idx + 1 : 0].el : rows[idx > 0 ? idx - 1 : last].el;
    }

    function nextItem(event, panel, list) {
        if (list.length === 0) {
            return null;
        }
        const horiz = stripStep(event.key, panel, list);
        if (horiz) {
            return horiz;
        }
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            return verticalStep(event.key, panel, list);
        }
        if (event.key === 'Home') {
            return list[0];
        }
        if (event.key === 'End') {
            return list[list.length - 1];
        }
        const isChar = event.key.length === 1 && event.key !== ' ' && !event.ctrlKey && !event.metaKey && !event.altKey;
        return isChar ? typeahead(event.key, list) : null;
    }

    function onPanelKey(event, panel) {
        if (event.key === 'Escape' && !panel.hasAttribute('data-j0-submenu')) {
            if (panel.getAttribute('data-j0-float-mode') !== 'pinned') {
                event.preventDefault();
                j0.ui.floatCloseAll();
            }
            return;
        }
        if (isFreeKeyTarget(event.target)) {
            return;
        }
        if (event.key === 'Tab') {
            j0.ui.floatCloseAll();
            return;
        }
        const next = nextItem(event, panel, enabledItems(panel));
        if (next) {
            event.preventDefault();
            event.stopPropagation();
            focusItem(panel, next, true);
        }
    }

    document.addEventListener('keydown', function (event) {
        const panel = closestPanel(event.target);
        if (panel && panel.getAttribute('data-j0-floater') === 'open') {
            onPanelKey(event, panel);
            return;
        }
        const trigger = event.target.closest ? event.target.closest(TRIGGER_SEL) : null;
        const isArrow = event.key === 'ArrowDown' || event.key === 'ArrowUp';
        if (!panel && trigger && isArrow && trigger.getAttribute('aria-expanded') !== 'true') {
            event.preventDefault();
            pendingFocus.set(trigger, event.key === 'ArrowUp' ? 'last' : 'first');
            trigger.click();
        }
    }, true);

    document.addEventListener('pointerover', function (event) {
        const item = event.target.closest ? event.target.closest(ITEM_SEL) : null;
        const panel = item ? closestPanel(item) : null;
        if (panel && panel.getAttribute('data-j0-floater') === 'open' && event.pointerType === 'mouse' && item.getAttribute('aria-disabled') !== 'true') {
            focusItem(panel, item, false);
        }
    });

    j0.bus.on('ui:floater:open', onOpen);
    j0.bus.on('ui:floater:close', onClose);
})();