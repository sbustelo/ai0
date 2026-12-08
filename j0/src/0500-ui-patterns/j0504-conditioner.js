/* PATH: j0/src/0500-ui-patterns/j0040-conditioner.js */
(function () {
    'use strict';

    if (!globalThis.j0?.bus) {
        console.error('[j0ui:Conditioner] requires globalThis.j0.bus.');
        return;
    }

    globalThis.j0.ui = globalThis.j0.ui || {};

    const _state = new Map();

    function _eval(condStr) {
        if (!condStr) return false;
        return condStr.trim().split(/\s+/).some(cond => {
            const sep = cond.indexOf(':');
            if (sep === -1) return false;
            const canal = cond.slice(0, sep);
            const valor = cond.slice(sep + 1);
            return _state.get(canal) === valor;
        });
    }

    function _apply(el) {
        const showWhen   = el.getAttribute('data-j0-show-when');
        const hideWhen   = el.getAttribute('data-j0-hide-when');
        const enableWhen = el.getAttribute('data-j0-enable-when');

        if (showWhen !== null) {
            const visible = _eval(showWhen);
            el.style.display = visible ? '' : 'none';
            el.setAttribute('aria-hidden', visible ? 'false' : 'true');
        }

        if (hideWhen !== null) {
            const hide = _eval(hideWhen);
            el.style.display = hide ? 'none' : '';
            el.setAttribute('aria-hidden', hide ? 'true' : 'false');
        }

        if (enableWhen !== null) {
            const enabled = _eval(enableWhen);
            el.toggleAttribute('disabled', !enabled);
            el.style.pointerEvents = enabled ? '' : 'none';
            el.style.opacity = enabled ? '' : '0.4';
        }
    }

    function _updateAll(scope) {
        const root = scope || document;
        root.querySelectorAll('[data-j0-show-when],[data-j0-hide-when],[data-j0-enable-when]')
            .forEach(_apply);
    }

    globalThis.j0.ui.setState = function (canal, valor) {
        _state.set(canal, valor);
        globalThis.j0.bus.emit('state:set', { canal, valor });
        // @ai0-audit-ignore-next-line: dynamic-bus-event (conditioner state channel broadcast)
        globalThis.j0.bus.emit(`state:${canal}`, { valor });
        _updateAll();
        globalThis.j0.logger?.log(`[j0ui:Conditioner] ${canal} → ${valor}`);
    };

    globalThis.j0.ui.getState = function (canal) {
        return _state.get(canal);
    };

    globalThis.j0.bus.on('state:set', ({ canal, valor }) => {
        if (_state.get(canal) === valor) return; 
        _state.set(canal, valor);
        _updateAll();
    });

    globalThis.j0.bus.on('system:ready', () => {
        _updateAll();
    });

    globalThis.j0.logger?.log('[j0ui:Conditioner] initialized.');
})();