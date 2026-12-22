(function () {
    'use strict';

    const root = typeof globalThis !== 'undefined' ? globalThis : {};
    if (typeof document === 'undefined' || !root.j0 || !root.j0.bus) {
        return;
    }

    const j0 = root.j0;
    j0.ui = j0.ui || {};

    const ITEM_SEL = '[role^="menuitem"]';
    const ACT_SEL = '[role^="menuitem"], [data-j0-dropdown-option]';
    const TRIG_SEL = '[data-j0-dropdown-trigger], [data-j0-float]';
    const HOLD_MS = 250;
    let dragOpen = false;
    let downAt = 0;
    let suppressTrigger = null;
    let altHeld = false;

    function panelForTrigger(trigger) {
        const dd = trigger.getAttribute('data-j0-dropdown-trigger');
        if (dd) { return document.querySelector('[data-j0-dropdown-menu="' + dd + '"]'); }
        const fl = trigger.getAttribute('data-j0-float');
        return fl ? document.querySelector('[data-j0-float-id="' + fl + '"]') : null;
    }

    function applyAltLabels(scope, on) {
        scope.querySelectorAll('[data-j0-alt-label]').forEach(function (el) {
            if (on) {
                if (!el.hasAttribute('data-j0-orig-label')) {
                    el.setAttribute('data-j0-orig-label', el.textContent);
                }
                el.textContent = el.getAttribute('data-j0-alt-label');
                el.setAttribute('data-j0-alt-active', 'true');
            } else if (el.hasAttribute('data-j0-orig-label')) {
                el.textContent = el.getAttribute('data-j0-orig-label');
                el.removeAttribute('data-j0-orig-label');
                el.removeAttribute('data-j0-alt-active');
            }
        });
    }

    function syncAllAlt(on) {
        altHeld = on;
        document.querySelectorAll('[data-j0-floater="open"]').forEach(function (panel) {
            applyAltLabels(panel, on);
        });
    }

    function setChecked(item) {
        const role = item.getAttribute('role');
        if (role === 'menuitemcheckbox') {
            item.setAttribute('aria-checked', item.getAttribute('aria-checked') === 'true' ? 'false' : 'true');
        } else if (role === 'menuitemradio') {
            const scope = item.closest('[role="group"]') || item.closest('[role="menu"]');
            scope.querySelectorAll('[role="menuitemradio"]').forEach(function (el) {
                el.setAttribute('aria-checked', el === item ? 'true' : 'false');
            });
        }
    }

    function activate(item) {
        const menu = item.closest('[role="menu"]');
        if (!menu || item.getAttribute('aria-disabled') === 'true') {
            return;
        }
        setChecked(item);
        j0.bus.emit('j0:menu:action', {
            id: menu.getAttribute('data-j0-submenu') || menu.getAttribute('data-j0-float-id') || '',
            value: item.getAttribute('data-j0-value') || '',
            checked: item.getAttribute('aria-checked'),
            alt: altHeld
        });
        if (!item.hasAttribute('data-j0-stay-open') && menu.getAttribute('data-j0-float-mode') !== 'pinned') {
            j0.ui.floatCloseAll();
        }
    }

    document.addEventListener('pointerdown', function (event) {
        if (event.button !== 0 || event.pointerType === 'touch') {
            return;
        }
        const trigger = event.target.closest ? event.target.closest(TRIG_SEL) : null;
        if (!trigger || trigger.getAttribute('aria-disabled') === 'true' || trigger.closest('[role="menu"], [role="listbox"]')) {
            return;
        }
        const panel = panelForTrigger(trigger);
        if (!panel || panel.getAttribute('data-j0-floater') === 'open') {
            return;
        }
        trigger.click();
        if (panel.getAttribute('data-j0-floater') === 'open') {
            dragOpen = true;
            downAt = Date.now();
            suppressTrigger = trigger;
        }
    });

    document.addEventListener('pointerup', function (event) {
        if (!dragOpen) {
            return;
        }
        dragOpen = false;
        const item = event.target.closest ? event.target.closest(ACT_SEL) : null;
        if (item && !item.hasAttribute('data-j0-submenu-trigger') && item.getAttribute('aria-disabled') !== 'true') {
            suppressTrigger = null;
            item.click();
            return;
        }
        const held = Date.now() - downAt >= HOLD_MS;
        const onTrigger = event.target.closest && event.target.closest(TRIG_SEL) === suppressTrigger;
        if (held) {
            j0.ui.floatCloseAll();
        }
        if (!onTrigger) {
            suppressTrigger = null;
        }
    });

    document.addEventListener('click', function (event) {
        if (suppressTrigger && event.target.closest && event.target.closest(TRIG_SEL) === suppressTrigger) {
            event.preventDefault();
            event.stopImmediatePropagation();
            suppressTrigger = null;
            return;
        }
        const item = event.target.closest(ITEM_SEL);
        if (item && !event.target.closest('[data-j0-submenu-trigger], [data-j0-section-toggle]')) {
            activate(item);
        }
    }, true);

    document.addEventListener('keydown', function (e) { if (e.key === 'Alt' && !altHeld) { syncAllAlt(true); } });
    document.addEventListener('keyup', function (e) { if (e.key === 'Alt' && altHeld) { syncAllAlt(false); } });
    window.addEventListener('blur', function () {
        dragOpen = false;
        suppressTrigger = null;
        if (altHeld) { syncAllAlt(false); }
    });
    j0.bus.on('ui:floater:open', function (p) { if (altHeld && p && p.target) { applyAltLabels(p.target, true); } });
    j0.bus.on('ui:floater:close', function (p) { if (p && p.target) { applyAltLabels(p.target, false); } });

    j0.ui.menus = {
        closeAll: function () {
            j0.ui.floatCloseAll();
        }
    };
})();