(function () {
    'use strict';

    const root = typeof globalThis !== 'undefined' ? globalThis : {};
    if (typeof document === 'undefined' || !root.j0 || !root.j0.bus) {
        return;
    }

    const j0 = root.j0;
    j0.ui = j0.ui || {};

    const ITEM_SEL = '[role^="menuitem"]';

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
        const item = event.target.closest(ITEM_SEL);
        if (item && !event.target.closest('[data-j0-submenu-trigger]')) {
            activate(item);
        }
    });

    j0.ui.menus = {
        closeAll: function () {
            j0.ui.floatCloseAll();
        }
    };
})();