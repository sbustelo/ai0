/* PATH: j0/src/0500-ui-patterns/j0010-emitter.js */
(function () {
    'use strict';

    function _parseActionPayload(trigger, action, e) {
        const payload = { trigger, originalEvent: e };
        const raw = trigger.getAttribute('data-j0-payload');
        if (!raw) {
            return payload;
        }
        try {
            Object.assign(payload, JSON.parse(raw));
        } catch (err) {
            globalThis.j0?.logger?.warn(`[j0ui:Emitter] Invalid JSON payload in "${action}":`, raw);
        }
        return payload;
    }

    function _emit(trigger, e) {
        if (e.type === 'touchend' && e.cancelable) {
            e.preventDefault();
        }
        const now = Date.now();
        if (now - parseInt(trigger.getAttribute('data-j0-last-emit') || '0', 10) < 50) {
            return;
        }
        trigger.setAttribute('data-j0-last-emit', now.toString());

        if (trigger.classList.contains('is-disabled') || trigger.hasAttribute('disabled')) {
            globalThis.j0?.logger?.warn(`[j0ui:Emitter] Ignored by is-disabled: "${trigger.getAttribute('data-j0-action')}"`);
            return;
        }
        const action = trigger.getAttribute('data-j0-action');
        if (!action) {
            return;
        }
        const payload = _parseActionPayload(trigger, action, e);
        // @ai0-audit-ignore-next-line: dynamic-bus-event (declarative data-j0-action dispatcher)
        globalThis.j0.bus.emit(action, payload);
        globalThis.j0?.logger?.log(`[j0ui:Emitter] → "${action}"`, payload);
    }

    document.addEventListener('touchend', (e) => {
        const trigger = e.target.closest('[data-j0-action]');
        if (trigger) _emit(trigger, e);
    });

    document.addEventListener('click', (e) => {
        const trigger = e.target.closest('[data-j0-action]');
        if (trigger) _emit(trigger, e);
    });
})();