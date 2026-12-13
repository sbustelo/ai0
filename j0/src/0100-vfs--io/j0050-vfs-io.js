(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || typeof j0.ns !== 'function' || !j0.vfs) {
        return;
    }
    const ns = j0.ns('vfs.internal');
    if (!ns.ioSniff || !ns.ioPack || j0.vfs.io) {
        return;
    }

    const api = {
        isZip: ns.ioSniff.isZip,
        pack: ns.ioPack.pack,
        unpack: ns.ioPack.unpack
    };
    if (ns.ioTransfer) {
        api.pick = ns.ioTransfer.pick;
        api.drop = ns.ioTransfer.drop;
        api.save = ns.ioTransfer.save;
    }

    j0.vfs.io = Object.freeze(api);
})();