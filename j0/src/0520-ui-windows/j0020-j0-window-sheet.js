// PATH: j0/src/0520-ui-windows/j0020-j0-window-sheet.js
(function () {
    'use strict';

    const root = typeof globalThis !== 'undefined' ? globalThis : {};
    if (typeof document === 'undefined' || !root.j0 || !root.j0.bus || typeof root.j0.bus.on !== 'function') {
        return;
    }

    function findTemplate(templateId) {
        return templateId ? document.querySelector('[data-j0-template="' + templateId + '"]') : null;
    }

    function resolveSheetHost(opts, trigger) {
        return opts.targetHost || opts.targetWindow
            || (trigger && trigger.closest ? trigger.closest('[data-j0-sheet-host], j0-window') : null)
            || document.querySelector('[data-j0-sheet-host], j0-window');
    }

    function bindSheetActions(sheetNode, host) {
        sheetNode.addEventListener('click', function (ev) {
            if (ev.target === sheetNode) {
                root.j0.bus.emit('ui:sheet-close', { targetHost: host });
                return;
            }
            const actionTarget = ev.target.closest('[data-j0-action]');
            if (!actionTarget) {
                return;
            }
            const action = actionTarget.getAttribute('data-j0-action');
            if (!action) {
                return;
            }
            let actionPayload = {};
            const rawPayload = actionTarget.getAttribute('data-j0-payload');
            if (rawPayload) {
                try {
                    actionPayload = JSON.parse(rawPayload);
                } catch (err) {
                    actionPayload = {};
                }
            }
            actionPayload.trigger = actionTarget;
            actionPayload.targetHost = host;
            // @ai0-audit-ignore-next-line: dynamic-bus-event (declarative sheet action dispatcher)
            root.j0.bus.emit(action, actionPayload);
        });
    }

    root.j0.bus.on('ui:sheet-open', function (payload) {
        const opts = payload || {};
        const templateId = opts.templateId || '';
        const host = resolveSheetHost(opts, opts.trigger || null);
        const tpl = findTemplate(templateId);
        if (!host || !tpl || !tpl.content) { return; }
        root.j0.bus.emit('ui:dismiss', {});
        const existing = host.querySelector('.j0ui-window-sheet');
        if (existing) { existing.remove(); }
        host.classList.add('has-modal-overlay');
        const clone = tpl.content.cloneNode(true);
        if (typeof root.j0.hydrateFragment === 'function') {
            root.j0.hydrateFragment(clone, opts.props || {}, './');
        }
        let sheetNode = clone.querySelector('.j0ui-window-sheet');
        if (!sheetNode) {
            sheetNode = document.createElement('div');
            sheetNode.className = 'j0ui-window-sheet';
            sheetNode.appendChild(clone);
        }
        if (opts.placement) { sheetNode.setAttribute('data-j0-placement', opts.placement); }
        sheetNode.setAttribute('data-sheet-instance', templateId);
        sheetNode.classList.add('is-open');
        host.appendChild(sheetNode);
        bindSheetActions(sheetNode, host);
    });

    root.j0.bus.on('ui:sheet-close', function (payload) {
        const opts = payload || {};
        const trigger = opts.trigger || null;
        const host = opts.targetHost || opts.targetWindow
            || (trigger && trigger.closest ? trigger.closest('.has-modal-overlay') : null)
            || document.querySelector('.has-modal-overlay');
        if (!host) { return; }
        host.classList.remove('has-modal-overlay');
        const sel = opts.templateId
            ? '.j0ui-window-sheet[data-sheet-instance="' + opts.templateId + '"]'
            : '.j0ui-window-sheet';
        const sheet = host.querySelector(sel);
        if (sheet) {
            sheet.classList.remove('is-open');
            setTimeout(function () { if (sheet.parentNode) { sheet.parentNode.removeChild(sheet); } }, 200);
        }
    });

    document.addEventListener('click', function (ev) {
        const btn = ev.target.closest('[data-j0-sheet-open]');
        if (!btn) { return; }
        root.j0.bus.emit('ui:sheet-open', {
            templateId: btn.getAttribute('data-j0-sheet-open') || '',
            placement: btn.getAttribute('data-j0-sheet-placement') || 'top',
            trigger: btn
        });
    });

    document.addEventListener('keydown', function (ev) {
        if (ev.key === 'Escape' && document.querySelector('.j0ui-window-sheet.is-open')) {
            root.j0.bus.emit('ui:sheet-close', {});
        }
    });
})();