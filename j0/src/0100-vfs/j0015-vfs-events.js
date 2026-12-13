(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || !j0.bus || typeof j0.ns !== 'function') {
        return;
    }
    const ns = j0.ns('vfs.internal');
    if (ns.events) {
        return;
    }

    const bus = j0.bus;
    const text = (value) => (typeof value === 'string' ? value : '');

    // Under j0.QA the bus checks typeof per field, so every field is always present (empty string when n/a).
    bus.schema['j0:vfs:mounted'] = { mount: 'string' };
    bus.schema['j0:vfs:unmounted'] = { mount: 'string' };
    bus.schema['j0:vfs:changed'] = { mount: 'string', path: 'string', op: 'string', origin: 'string' };
    bus.schema['j0:vfs:storage-error'] = { mount: 'string', path: 'string', op: 'string', code: 'string', reason: 'string' };
    bus.schema['j0:vfs:quota-exceeded'] = { mount: 'string', path: 'string' };
    bus.schema['j0:vfs:degraded'] = { mount: 'string', layer: 'string', op: 'string', code: 'string', recovered: 'boolean' };
    bus.schema['j0:vfs:conflict'] = { mount: 'string', path: 'string', expectedRev: 'string', currentRev: 'string' };
    bus.schema['j0:vfs:offline'] = { mount: 'string' };
    bus.schema['j0:vfs:online'] = { mount: 'string' };
    bus.schema['j0:vfs:auth-required'] = { mount: 'string' };

    function mounted(mount) {
        bus.emit('j0:vfs:mounted', { mount: text(mount) });
    }

    function unmounted(mount) {
        bus.emit('j0:vfs:unmounted', { mount: text(mount) });
    }

    function changed(mount, path, op, origin) {
        bus.emit('j0:vfs:changed', { mount: text(mount), path: text(path), op: text(op), origin: text(origin) });
    }

    function degraded(mount, info) {
        const i = info || {};
        const layer = text(i.layer);
        bus.emit('j0:vfs:degraded', { mount: text(mount), layer, op: text(i.op), code: text(i.code), recovered: i.recovered === true });
    }

    function storageError(err, context) {
        const ctx = context || {};
        const mount = text(err.mount) || text(ctx.mount);
        const path = text(err.path) || text(ctx.path);
        const op = text(err.op) || text(ctx.op);
        bus.emit('j0:vfs:storage-error', { mount, path, op, code: text(err.code), reason: text(err.message) });
        if (err.code === 'EQUOTA') {
            bus.emit('j0:vfs:quota-exceeded', { mount, path });
        }
    }

    function conflict(mount, path, expectedRev, currentRev) {
        bus.emit('j0:vfs:conflict', {
            mount: text(mount),
            path: text(path),
            expectedRev: text(expectedRev),
            currentRev: text(currentRev)
        });
    }

    function offline(mount) {
        bus.emit('j0:vfs:offline', { mount: text(mount) });
    }

    function online(mount) {
        bus.emit('j0:vfs:online', { mount: text(mount) });
    }

    function authRequired(mount) {
        bus.emit('j0:vfs:auth-required', { mount: text(mount) });
    }

    ns.events = Object.freeze({ mounted, unmounted, changed, storageError, degraded, conflict, offline, online, authRequired });
})();