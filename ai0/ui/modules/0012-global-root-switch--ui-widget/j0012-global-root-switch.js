(function () {
    'use strict';

    const root = typeof globalThis !== 'undefined' ? globalThis : {};
    if (!root.j0 || !root.j0.bus || typeof root.j0.bus.on !== 'function') {
        return;
    }

    function isSafeNavHref(href) {
        if (typeof href !== 'string' || href === '') {
            return false;
        }
        if (/^\s*[a-zA-Z][a-zA-Z0-9+.-]*:/.test(href)) {
            return /^https?:\/\//i.test(href);
        }
        return true;
    }

    root.j0.bus.on('j0:dropdown:change', function (payload) {
        if (!payload || payload.id !== 'ai0-global-root') {
            return;
        }
        if (isSafeNavHref(payload.href) && root.location) {
            root.location.href = payload.href;
        }
    });
})();