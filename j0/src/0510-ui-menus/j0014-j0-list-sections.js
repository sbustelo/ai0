(function () {
    'use strict';

    const root = typeof globalThis !== 'undefined' ? globalThis : {};
    if (typeof document === 'undefined' || !root.j0 || !root.j0.bus) {
        return;
    }

    const j0 = root.j0;
    const SCOPE_SEL = '.j0-menu, .j0-submenu, .j0-dropdown-menu, .j0-list';

    function toggleSection(btn) {
        const key = btn.getAttribute('data-j0-section-toggle') || '';
        if (!key) {
            return;
        }
        const scope = btn.closest(SCOPE_SEL) || document;
        const section = scope.querySelector('[data-j0-section="' + key + '"]');
        if (!section) {
            return;
        }
        const expanded = btn.getAttribute('aria-expanded') !== 'true';
        btn.setAttribute('aria-expanded', expanded ? 'true' : 'false');
        if (expanded) {
            section.removeAttribute('data-j0-hidden');
        } else {
            section.setAttribute('data-j0-hidden', 'true');
        }
        j0.bus.emit('j0:list:section-toggle', { id: key, expanded: expanded });
    }

    document.addEventListener('click', function (event) {
        const btn = event.target.closest ? event.target.closest('[data-j0-section-toggle]') : null;
        if (btn && btn.getAttribute('aria-disabled') !== 'true') {
            event.preventDefault();
            toggleSection(btn);
        }
    });
})();