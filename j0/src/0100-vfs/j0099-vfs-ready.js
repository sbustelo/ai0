(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || typeof j0.ns !== 'function' || typeof j0.register !== 'function' || !j0.vfs || j0.has('vfs')) {
        return;
    }

    const ns = j0.ns('vfs.internal');
    const required = ['errors', 'path', 'hash', 'events', 'registry', 'link', 'ops', 'tee', 'kv'];
    const missing = required.filter((name) => !ns[name]);
    if (missing.length > 0) {
        const reason = 'Missing vfs modules: ' + missing.join(', ');
        j0.logger.error('[vfs] ' + reason);
        if (typeof j0.fail === 'function') {
            j0.fail('vfs', reason);
        }
        return;
    }
    j0.register('vfs', j0.vfs);
})();