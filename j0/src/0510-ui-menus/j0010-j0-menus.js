// PATH: j0/src/0510-ui-menus/j0010-j0-menus.js
(function () {
    'use strict';

    const root = typeof globalThis !== 'undefined' ? globalThis : {};
    if (typeof document === 'undefined' || !root.j0 || !root.j0.ui || !root.j0.ui._submenuGeom) {
        return;
    }

    const geom = root.j0.ui._submenuGeom;
    const dropdowns = root.j0.ui._dropdowns;
    let activeTrigger = null;
    let activeSubmenu = null;
    let openTimer = null;
    let closeTimer = null;
    let lastPointer = { x: 0, y: 0 };

    function clearTimers() {
        if (openTimer) {
            clearTimeout(openTimer);
            openTimer = null;
        }
        if (closeTimer) {
            clearTimeout(closeTimer);
            closeTimer = null;
        }
    }

    function closeActiveSubmenu() {
        clearTimers();
        if (activeSubmenu) {
            activeSubmenu.setAttribute('data-j0-hidden', 'true');
        }
        activeTrigger = null;
        activeSubmenu = null;
        geom.hideSafeZone();
    }

    function openSubmenu(triggerEl, submenuEl) {
        if (activeSubmenu && activeSubmenu !== submenuEl) {
            activeSubmenu.setAttribute('data-j0-hidden', 'true');
        }
        activeTrigger = triggerEl;
        activeSubmenu = submenuEl;
        const subRect = geom.positionSubmenu(triggerEl, submenuEl);
        geom.updateTriangle(lastPointer.x, lastPointer.y, subRect);
    }

    document.addEventListener('pointermove', function (event) {
        lastPointer.x = event.clientX;
        lastPointer.y = event.clientY;
        if (!activeSubmenu || !activeTrigger || activeSubmenu.getAttribute('data-j0-hidden') !== 'false') {
            return;
        }
        const safeZone = geom.getSafeZone();
        const overTrigger = activeTrigger.contains(event.target);
        const overSubmenu = activeSubmenu.contains(event.target);
        const overZone = safeZone && event.target === safeZone;
        if (overTrigger) {
            geom.updateTriangle(event.clientX, event.clientY, activeSubmenu.getBoundingClientRect());
        } else if (!overSubmenu && !overZone && !closeTimer) {
            closeTimer = setTimeout(closeActiveSubmenu, 180);
        } else if ((overSubmenu || overZone) && closeTimer) {
            clearTimeout(closeTimer);
            closeTimer = null;
        }
    }, true);

    document.addEventListener('pointerover', function (event) {
        const trigger = event.target.closest('[data-j0-submenu-trigger]');
        if (trigger) {
            const subId = trigger.getAttribute('data-j0-submenu-trigger') || '';
            const submenu = document.querySelector('[data-j0-submenu="' + subId + '"]');
            if (activeTrigger === trigger && activeSubmenu === submenu && submenu && submenu.getAttribute('data-j0-hidden') === 'false') {
                clearTimers();
                return;
            }
            clearTimers();
            if (submenu) {
                openTimer = setTimeout(function () {
                    openSubmenu(trigger, submenu);
                }, 75);
            }
            return;
        }
        if (activeSubmenu && !activeSubmenu.contains(event.target) && event.target !== geom.getSafeZone()) {
            const otherItem = event.target.closest('[role="menuitem"]');
            if (otherItem && otherItem !== activeTrigger) {
                clearTimers();
                closeTimer = setTimeout(closeActiveSubmenu, 120);
            }
        }
    });

    document.addEventListener('click', function (event) {
        if (dropdowns && dropdowns.handleClick(event)) {
            return;
        }
        const trigger = event.target.closest('[data-j0-submenu-trigger]');
        if (trigger) {
            event.preventDefault();
            event.stopPropagation();
            clearTimers();
            const subId = trigger.getAttribute('data-j0-submenu-trigger') || '';
            const submenu = document.querySelector('[data-j0-submenu="' + subId + '"]');
            if (submenu) {
                openSubmenu(trigger, submenu);
            }
            return;
        }
        if (activeSubmenu && !activeSubmenu.contains(event.target) && (!activeTrigger || !activeTrigger.contains(event.target))) {
            closeActiveSubmenu();
        }
    }, true);

    document.addEventListener('keydown', function (event) {
        if (event.key === 'Escape') {
            closeActiveSubmenu();
            if (dropdowns) {
                dropdowns.close();
            }
        }
    });

    root.j0.ui.menus = {
        closeAll: function () {
            closeActiveSubmenu();
            if (dropdowns) {
                dropdowns.close();
            }
        }
    };
})();