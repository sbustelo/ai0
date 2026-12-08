// PATH: j0/src/0510-ui-menus/j0005-j0-dropdowns.js
(function () {
    'use strict';

    const root = typeof globalThis !== 'undefined' ? globalThis : {};
    if (typeof document === 'undefined') {
        return;
    }

    root.j0 = root.j0 || {};
    root.j0.ui = root.j0.ui || {};

    let activeDropdownTrigger = null;
    let activeDropdownMenu = null;

    function closeActiveDropdown() {
        if (activeDropdownMenu) {
            activeDropdownMenu.setAttribute('data-j0-hidden', 'true');
        }
        if (activeDropdownTrigger) {
            activeDropdownTrigger.setAttribute('aria-expanded', 'false');
        }
        activeDropdownTrigger = null;
        activeDropdownMenu = null;
    }

    function openDropdown(triggerEl, menuEl) {
        if (activeDropdownMenu && activeDropdownMenu !== menuEl) {
            closeActiveDropdown();
        }
        if (menuEl.parentNode !== document.body) {
            document.body.appendChild(menuEl);
        }
        const tRect = triggerEl.getBoundingClientRect();
        menuEl.style.minWidth = Math.max(260, Math.round(tRect.width)) + 'px';
        menuEl.setAttribute('data-j0-hidden', 'false');
        triggerEl.setAttribute('aria-expanded', 'true');

        const mRect = menuEl.getBoundingClientRect();
        const vw = root.innerWidth || document.documentElement.clientWidth;
        const vh = root.innerHeight || document.documentElement.clientHeight;

        let left = tRect.left;
        if (left + mRect.width > vw - 8) {
            left = Math.max(8, vw - mRect.width - 8);
        }
        let top = tRect.bottom + 4;
        if (top + mRect.height > vh - 8 && tRect.top - mRect.height - 4 > 8) {
            top = tRect.top - mRect.height - 4;
        }

        menuEl.style.left = Math.round(left) + 'px';
        menuEl.style.top = Math.round(top) + 'px';
        activeDropdownTrigger = triggerEl;
        activeDropdownMenu = menuEl;
    }

    function toggleDropdownFromTrigger(ddTrigger, event) {
        event.preventDefault();
        event.stopPropagation();
        const ddId = ddTrigger.getAttribute('data-j0-dropdown-trigger') || '';
        const ddMenu = document.querySelector('[data-j0-dropdown-menu="' + ddId + '"]');
        if (!ddMenu) {
            return;
        }
        const isOpen = activeDropdownMenu === ddMenu && ddMenu.getAttribute('data-j0-hidden') === 'false';
        if (isOpen) {
            closeActiveDropdown();
            return;
        }
        openDropdown(ddTrigger, ddMenu);
    }

    function selectDropdownOption(ddOption) {
        const val = ddOption.getAttribute('data-j0-value') || '';
        const href = ddOption.getAttribute('data-j0-href') || '';
        const menuWrap = ddOption.closest('[data-j0-dropdown-menu]');
        const ddId = menuWrap ? (menuWrap.getAttribute('data-j0-dropdown-menu') || '') : '';
        closeActiveDropdown();
        if (root.j0 && root.j0.bus && typeof root.j0.bus.emit === 'function') {
            root.j0.bus.emit('j0:dropdown:change', { id: ddId, value: val, href: href });
        }
        if (href !== '') {
            root.location.href = href;
        }
    }

    function handleClick(event) {
        const ddTrigger = event.target.closest('[data-j0-dropdown-trigger]');
        if (ddTrigger) {
            toggleDropdownFromTrigger(ddTrigger, event);
            return true;
        }
        const ddOption = event.target.closest('[data-j0-dropdown-option]');
        if (ddOption) {
            selectDropdownOption(ddOption);
            return true;
        }
        const outsideMenu = activeDropdownMenu && !activeDropdownMenu.contains(event.target);
        const outsideTrigger = !activeDropdownTrigger || !activeDropdownTrigger.contains(event.target);
        if (outsideMenu && outsideTrigger) {
            closeActiveDropdown();
        }
        return false;
    }

    root.addEventListener('resize', closeActiveDropdown);
    root.j0.ui._dropdowns = {
        close: closeActiveDropdown,
        handleClick: handleClick
    };
})();