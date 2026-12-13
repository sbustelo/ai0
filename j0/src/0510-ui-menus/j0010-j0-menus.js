(function () {
    'use strict';

    const root = typeof globalThis !== 'undefined' ? globalThis : {};
    if (typeof document === 'undefined' || !root.j0 || !root.j0.bus) {
        return;
    }

    const j0 = root.j0;

    const ITEM_SEL = '[role^="menuitem"]';
    const OPEN_DELAY_MS = 75;
    const SIBLING_CLOSE_MS = 120;
    const OUTSIDE_CLOSE_MS = 180;
    const SUBMENU_OVERLAP = 2;
    const SUBMENU_ALIGN = 4;
    let stack = [];
    let openTimer = null;
    let closeTimer = null;
    let closeDepth = 0;

    function clearTimers() {
        clearTimeout(openTimer);
        clearTimeout(closeTimer);
        closeTimer = null;
    }

    function isOpen(el) {
        return el.getAttribute('data-j0-floater') === 'open';
    }

    function truncate(depth, restoreFocus) {
        const closing = stack.slice(depth);
        const lostFocus = restoreFocus && closing.some(function (entry) {
            return entry.submenu.contains(document.activeElement);
        });
        stack = stack.slice(0, depth);
        closing.reverse().forEach(function (entry) {
            entry.trigger.setAttribute('aria-expanded', 'false');
            j0.ui.floatClose(entry.submenu);
        });
        if (lostFocus) {
            closing[closing.length - 1].trigger.focus();
        }
    }

    function placeSubmenu(trigger, submenu, parent) {
        const rect = trigger.getBoundingClientRect();
        const chain = [stack.length > 0 ? stack[0].parent : parent].concat(stack.map(function (entry) {
            return entry.submenu;
        }));
        const opts = { trigger: trigger, keepAncestors: chain.filter(isOpen), noFlip: true };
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
        if (!submenu || !parent) {
            return;
        }
        const level = stack.findIndex(function (entry) {
            return entry.submenu === parent;
        }) + 1;
        clearTimers();
        if (!stack[level] || stack[level].submenu !== submenu) {
            truncate(level, false);
            placeSubmenu(trigger, submenu, parent);
            stack.push({ trigger: trigger, submenu: submenu, parent: parent });
            trigger.setAttribute('aria-haspopup', 'menu');
            trigger.setAttribute('aria-expanded', 'true');
        }
        const first = byKeyboard ? submenu.querySelector('[role^="menuitem"]:not([aria-disabled="true"])') : null;
        if (first) {
            first.focus();
        }
    }

    function withinEntry(entry, event) {
        const inSafe = typeof j0.ui.inSubmenuSafeZone === 'function'
            && j0.ui.inSubmenuSafeZone(event.clientX, event.clientY, entry.submenu);
        return entry.trigger.contains(event.target) || entry.submenu.contains(event.target) || inSafe;
    }

    document.addEventListener('click', function (event) {
        const trigger = event.target.closest('[data-j0-submenu-trigger]');
        if (trigger) {
            event.preventDefault();
            openSubmenu(trigger, event.detail === 0);
        }
    });

    document.addEventListener('pointerover', function (event) {
        const trigger = event.target.closest('[data-j0-submenu-trigger]');
        if (!trigger || event.pointerType === 'touch') {
            return;
        }
        clearTimers();
        if (!stack.some(function (entry) { return entry.trigger === trigger; })) {
            openTimer = setTimeout(function () {
                openSubmenu(trigger, false);
            }, OPEN_DELAY_MS);
        }
    });

    document.addEventListener('pointermove', function (event) {
        if (stack.length === 0) {
            return;
        }
        const keep = stack.reduce(function (acc, entry, index) {
            return withinEntry(entry, event) ? index + 1 : acc;
        }, 0);
        if (keep === stack.length) {
            clearTimeout(closeTimer);
            closeTimer = null;
            return;
        }
        closeDepth = keep;
        if (!closeTimer) {
            const first = stack[keep];
            const naive = first.submenu.getAttribute('data-j0-safezone') === 'off';
            const delay = naive ? 0 : (first.parent.contains(event.target) ? SIBLING_CLOSE_MS : OUTSIDE_CLOSE_MS);
            closeTimer = setTimeout(function () {
                closeTimer = null;
                truncate(closeDepth, true);
            }, delay);
        }
    }, { capture: true, passive: true });

    document.addEventListener('keydown', function (event) {
        const item = event.target.closest ? event.target.closest(ITEM_SEL) : null;
        const panel = item ? item.closest('[role="menu"]') : null;
        const level = panel ? stack.findIndex(function (entry) { return entry.submenu === panel; }) : -1;
        if (item && event.key === 'ArrowRight' && item.hasAttribute('data-j0-submenu-trigger')) {
            event.preventDefault();
            openSubmenu(item, true);
        } else if (level !== -1 && (event.key === 'ArrowLeft' || event.key === 'Escape')) {
            event.preventDefault();
            event.stopPropagation();
            const trigger = stack[level].trigger;
            truncate(level, false);
            trigger.focus();
        }
    }, true);

    j0.bus.on('ui:floater:close', function (payload) {
        const target = payload && payload.target;
        const index = stack.findIndex(function (entry) {
            return entry.submenu === target || entry.parent === target;
        });
        if (index !== -1) {
            clearTimers();
            truncate(index, false);
        }
    });
})();