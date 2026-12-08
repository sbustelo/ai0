// PATH: j0/src/0500-ui-patterns/j0503-binder.js
(function () {
    'use strict';

    if (!globalThis.j0?.bus) {
        console.error('[j0ui:Binder] requires globalThis.j0.bus. Check load order.');
        return;
    }

    globalThis.j0.ui = globalThis.j0.ui || {};

    globalThis.j0.ui.bindTransforms = {
        length:   val => (val ?? '').length,
        percent:  val => Math.round(val * 100) + '%',
        round:    val => Math.round(val),
        abs:      val => Math.abs(val),
        invert:   val => 1 - val,
        bool:     val => val ? 'Enabled' : 'Disabled',
    };



    function _scale(el) {
        const s = parseFloat(el.getAttribute('data-j0-bind-scale'));
        return (isNaN(s) || s === 0) ? 1 : s;
    }

    function _precision(el) {
        const step = el.getAttribute('step');
        if (!step || step === 'any') return 6;
        const parts = step.split('.');
        return parts.length > 1 ? parts[1].length : 0;
    }

    function _getScope(el) {
        const attr = el.getAttribute('data-j0-bind-scope');
        if (attr === '' || attr === null) {
            return el.closest('[data-j0-bind-scope]') || document;
        }
        return { named: attr };
    }

    function _getSiblings(key, scope) {
        if (scope?.named) {
            const containers = document.querySelectorAll(`[data-j0-bind-scope="${scope.named}"]`);
            const result = [];
            containers.forEach(c => c.querySelectorAll(`[data-j0-bind="${key}"]`).forEach(el => result.push(el)));
            return result;
        }
        return Array.from(scope.querySelectorAll(`[data-j0-bind="${key}"]`));
    }

    function _read(el) {
        const scale = _scale(el);
        if (el.type === 'checkbox') return el.checked;
        if (el.type === 'radio') return el.checked ? el.value : null;
        if (el.matches('textarea, select')) return el.value;
        if (el.matches('input')) {
            const n = parseFloat(el.value);
            if (isNaN(n)) return null;
            return parseFloat((n / scale).toFixed(_precision(el)));
        }
        return null;
    }

    function _formatReadOnly(el, canonical, scale, transformKey) {
        if (transformKey) {
            const fn = globalThis.j0.ui.bindTransforms[transformKey];
            if (!fn) {
                globalThis.j0.logger?.warn(`[j0ui:Binder] unknown transform: "${transformKey}"`);
                return canonical;
            }
            return fn(canonical);
        }
        const decimals = parseInt(el.getAttribute('data-j0-bind-format') ?? '-1', 10);
        const scaled = (typeof canonical === 'number') ? canonical * scale : canonical;
        return (decimals >= 0 && typeof scaled === 'number') ? scaled.toFixed(decimals) : scaled;
    }

    function _writeControl(el, canonical, scale) {
        if (el.type === 'checkbox') {
            el.checked = !!canonical;
            return true;
        }
        if (el.type === 'radio') {
            el.checked = (el.value === String(canonical));
            return true;
        }
        if (el.matches('input, select, textarea')) {
            const native = (typeof canonical === 'string') ? canonical : canonical * scale;
            const formatted = (typeof native === 'number') ? parseFloat(native.toFixed(_precision(el))) : native;
            if (String(el.value) !== String(formatted)) {
                el.value = formatted;
            }
            return true;
        }
        return false;
    }

    function _write(el, canonical) {
        if (el === document.activeElement) {
            return;
        }
        const scale = _scale(el);
        if (_writeControl(el, canonical, scale)) {
            return;
        }
        const transformKey = el.getAttribute('data-j0-bind-transform');
        if (!transformKey && el.getAttribute('data-j0-bind-format') === null) {
            return;
        }
        const display = String(_formatReadOnly(el, canonical, scale, transformKey));
        if (el.tagName === 'OUTPUT') {
            el.value = display;
        } else {
            el.textContent = display;
        }
    }

    globalThis.j0.ui._binderIo = {
        scale: _scale,
        precision: _precision,
        getScope: _getScope,
        getSiblings: _getSiblings,
        read: _read,
        write: _write
    };
})();