(function () {
    'use strict';

    const root = typeof globalThis !== 'undefined' ? globalThis : {};
    if (typeof document === 'undefined' || !root.j0 || !root.j0.bus) {
        return;
    }

    const j0 = root.j0;
    const OPTION_SEL = '[data-j0-dropdown-option]';
    let wasOpenOnCapture = false;

    function panelFor(trigger) {
        const key = trigger.getAttribute('data-j0-dropdown-trigger') || '';
        return key ? document.querySelector('[data-j0-dropdown-menu="' + key + '"]') : null;
    }

    function triggerFor(panel) {
        const key = panel.getAttribute('data-j0-dropdown-menu') || '';
        return key ? document.querySelector('[data-j0-dropdown-trigger="' + key + '"]') : null;
    }

    function isOpen(panel) {
        return Boolean(panel) && panel.getAttribute('data-j0-floater') === 'open';
    }

    function setSelected(option, on) {
        option.setAttribute('aria-selected', on ? 'true' : 'false');
        option.setAttribute('data-j0-selected', on ? 'true' : 'false');
    }

    function selectedOptions(panel) {
        return Array.from(panel.querySelectorAll(OPTION_SEL)).filter(function (option) {
            return option.getAttribute('data-j0-selected') === 'true';
        });
    }

    function ensureAria(trigger, panel) {
        if (!trigger.getAttribute('aria-haspopup')) {
            trigger.setAttribute('aria-haspopup', 'listbox');
        }
        if (!panel.getAttribute('role')) {
            panel.setAttribute('role', 'listbox');
        }
        panel.querySelectorAll(OPTION_SEL).forEach(function (option) {
            option.setAttribute('role', 'option');
            setSelected(option, option.getAttribute('data-j0-selected') === 'true');
        });
    }

    function optionText(option) {
        const label = option.querySelector('.j0-dropdown-label');
        return (label || option).textContent.trim();
    }

    function syncLabel(trigger, panel) {
        const label = trigger ? trigger.querySelector('.j0-dropdown-label') : null;
        if (!label || !trigger.hasAttribute('data-j0-dropdown-sync')) {
            return;
        }
        const texts = selectedOptions(panel).map(optionText);
        const placeholder = trigger.getAttribute('data-j0-placeholder') || '';
        label.textContent = texts.length > 0 ? texts.join(', ') : placeholder;
    }

    function onTrigger(event, trigger) {
        event.preventDefault();
        if (trigger.getAttribute('aria-disabled') === 'true') {
            return;
        }
        const panel = panelFor(trigger);
        if (!panel) {
            return;
        }
        if (wasOpenOnCapture) {
            j0.ui.floatCloseAll();
            return;
        }
        ensureAria(trigger, panel);
        j0.ui.floatOpen(trigger, panel);
    }

    function onOption(option) {
        const panel = option.closest('[data-j0-dropdown-menu]');
        if (!panel || option.getAttribute('aria-disabled') === 'true') {
            return;
        }
        const multi = panel.getAttribute('aria-multiselectable') === 'true';
        panel.querySelectorAll(OPTION_SEL).forEach(function (el) {
            if (multi && el === option) {
                setSelected(el, el.getAttribute('data-j0-selected') !== 'true');
            } else if (!multi) {
                setSelected(el, el === option);
            }
        });
        syncLabel(triggerFor(panel), panel);
        j0.bus.emit('j0:dropdown:change', {
            id: panel.getAttribute('data-j0-dropdown-menu') || '',
            value: option.getAttribute('data-j0-value') || '',
            href: option.getAttribute('data-j0-href') || '',
            values: selectedOptions(panel).map(function (el) {
                return el.getAttribute('data-j0-value') || '';
            })
        });
        if (!multi) {
            j0.ui.floatCloseAll();
        }
    }

    document.addEventListener('click', function (event) {
        const trigger = event.target.closest('[data-j0-dropdown-trigger]');
        wasOpenOnCapture = trigger ? isOpen(panelFor(trigger)) : false;
    }, true);

    document.addEventListener('click', function (event) {
        const trigger = event.target.closest('[data-j0-dropdown-trigger]');
        const option = event.target.closest(OPTION_SEL);
        if (trigger) {
            onTrigger(event, trigger);
        } else if (option) {
            onOption(option);
        }
    });
})();