(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || !j0.vfs || typeof j0.vfs.mount !== 'function') {
        return;
    }

    const vfs = j0.vfs;
    const ns = typeof j0.ns === 'function' ? j0.ns('vfs.internal') : null;
    if (ns && ns.opId && typeof ns.opId.setAppId === 'function') {
        ns.opId.setAppId('ai0');
    }

    const mounted = new Set(vfs.mounts().map((m) => m.name));
    if (!mounted.has('ui')) {
        const uiMap = {
            '/theme': {
                short: 't',
                encode: (val) => (val === 'light' ? 'l' : 'd'),
                decode: (val) => (val === 'l' ? 'light' : 'dark')
            },
            '/lang': {
                short: 'l',
                encode: (val) => String(val),
                decode: (val) => String(val)
            }
        };
        const cookie = vfs.backends.cookie({ map: uiMap });
        const backup = vfs.backends.webStorage('local', { prefix: 'j0v:ui:' });
        vfs.mount('ui', vfs.tee([cookie, backup], { ack: 'primary', readOrder: 'first', repair: true }));
    }
    if (!mounted.has('prefs')) {
        vfs.mount('prefs', vfs.backends.webStorage('local', { prefix: 'j0v:prefs:' }));
    }
})();