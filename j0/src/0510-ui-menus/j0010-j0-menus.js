(function () {
    'use strict';

    const root = typeof globalThis !== 'undefined' ? globalThis : {};
    if (typeof document === 'undefined' || !root.j0 || !root.j0.bus) {
        return;
    }

    const j0 = root.j0;
    j0.ui = j0.ui || {};

    const ITEM_SEL = '[role^="menuitem"]';
    const OPEN_DELAY_MS = 75;
    const SIBLING_CLOSE_MS = 120;
    const OUTSIDE_CLOSE_MS = 180;
    const SUBMENU_OVERLAP = 2;
    const SUBMENU_ALIGN = 4;
    let active = null;
    let openTimer = null;
    let closeTimer = null;

    function clearTimers() {
        clearTimeout(openTimer);
        clearTimeout(closeTimer);
        openTimer = null;
        closeTimer = null;
    }

    function resetActive() {
        clearTimers();
        if (active) {
            active.trigger.setAttribute('aria-expanded', 'false');
        }
        active = null;
    }

    function closeSubmenu() {
        if (!active) {
            return;
        }
        const parent = active.parent;
        const sub = active.submenu;
        resetActive();
        if (parent.getAttribute('data-j0-floater') === 'open') {
            j0.bus.emit('ui:dismiss', { source: parent });
            return;
        }
        sub.setAttribute('data-j0-hidden', 'true');
        sub.setAttribute('data-j0-floater', 'closed');
        j0.bus.emit('ui:floater:close', { target: sub });
    }

    function placeSubmenu(trigger, submenu, parent) {
        const rect = trigger.getBoundingClientRect();
        const ancestors = parent.getAttribute('data-j0-floater') === 'open' ? [parent] : [];
        const opts = { trigger: trigger, keepAncestors: ancestors, noFlip: true };
        j0.ui.floatAt(submenu, rect.right - SUBMENU_OVERLAP, rect.top - SUBMENU_ALIGN, opts);
        const placed = submenu.getBoundingClientRect();
        if (placed.left < rect.right - SUBMENU_OVERLAP - 1) {
            j0.ui.floatAt(submenu, rect.left - placed.width + SUBMENU_OVERLAP, rect.top - SUBMENU_ALIGN, opts);
        }
    }

    function openSubmenu(trigger, byKeyboard) {
        const key = trigger.getAttribute('data-j0-submenu-trigger') || '';
        const submenu = key ? document.querySelector('[data-j0-submenu="' + key + '"]') : null;
        const parent = trigger.closest('[role="menu"]');
        if (!submenu || !parent || trigger.closest('[data-j0-submenu]')) {
            return;
        }
        if (!active || active.submenu !== submenu) {
            resetActive();
            placeSubmenu(trigger, submenu, parent);
            active = { trigger: trigger, submenu: submenu, parent: parent };
            trigger.setAttribute('aria-haspopup', 'menu');
            trigger.setAttribute('aria-expanded', 'true');
        }
        clearTimers();
        const first = byKeyboard ? submenu.querySelector('[role^="menuitem"]:not([aria-disabled="true"])') : null;
        if (first) {
            first.focus();
        }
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
            checked: item.getAttribute('aria-checked')
        });
        j0.ui.floatCloseAll();
    }

    document.addEventListener('click', function (event) {
        const trigger = event.target.closest('[data-j0-submenu-trigger]');
        const item = event.target.closest(ITEM_SEL);
        if (trigger) {
            event.preventDefault();
            openSubmenu(trigger, event.detail === 0);
        } else if (item) {
            activate(item);
        }
    });

    document.addEventListener('pointerover', function (event) {
        const trigger = event.target.closest('[data-j0-submenu-trigger]');
        if (!trigger || event.pointerType === 'touch') {
            return;
        }
        clearTimers();
        if (!active || active.trigger !== trigger) {
            openTimer = setTimeout(function () {
                openSubmenu(trigger, false);
            }, OPEN_DELAY_MS);
        }
    });

    document.addEventListener('pointermove', function (event) {
        if (!active) {
            return;
        }
        const target = event.target;
        const inSafe = typeof j0.ui.inSubmenuSafeZone === 'function' && j0.ui.inSubmenuSafeZone(event.clientX, event.clientY);
        if (active.trigger.contains(target) || active.submenu.contains(target) || inSafe) {
            clearTimeout(closeTimer);
            closeTimer = null;
        } else if (!closeTimer) {
            const naive = active.submenu.getAttribute('data-j0-safezone') === 'off';
            const delay = naive ? 0 : (active.parent.contains(target) ? SIBLING_CLOSE_MS : OUTSIDE_CLOSE_MS);
            closeTimer = setTimeout(closeSubmenu, delay);
        }
    }, { capture: true, passive: true });

    document.addEventListener('keydown', function (event) {
        const item = event.target.closest ? event.target.closest(ITEM_SEL) : null;
        const inSub = Boolean(item) && Boolean(item.closest('[data-j0-submenu]'));
        if (item && !inSub && event.key === 'ArrowRight' && item.hasAttribute('data-j0-submenu-trigger')) {
            event.preventDefault();
            openSubmenu(item, true);
        } else if (inSub && active && (event.key === 'ArrowLeft' || event.key === 'Escape')) {
            event.preventDefault();
            event.stopPropagation();
            const trigger = active.trigger;
            closeSubmenu();
            trigger.focus();
        }
    }, true);

    j0.bus.on('ui:floater:close', function (payload) {
        if (active && payload && (payload.target === active.submenu || payload.target === active.parent)) {
            resetActive();
        }
    });

    j0.ui.menus = {
        closeAll: function () {
            j0.ui.floatCloseAll();
        }
    };
})();