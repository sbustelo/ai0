(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || typeof j0.ns !== 'function') {
        return;
    }
    const ns = j0.ns('vfs.internal');
    if (!ns.errors || ns.teeState) {
        return;
    }

    const { VfsError } = ns.errors;
    const MEDIUM_FAILURES = new Set(['EIO', 'EOFFLINE', 'EPERM', 'EQUOTA', 'ECORRUPT']);

    // A degradable failure is the medium misbehaving, not a bad call: the tee can keep serving from its other layers.
    function degradable(err) {
        if (!(err instanceof VfsError)) {
            return false;
        }
        return MEDIUM_FAILURES.has(err.code) || (err.code === 'EUNSUPPORTED' && typeof err.reason === 'string');
    }

    function aggregate(failures, info) {
        const codes = new Set(failures.map((f) => f.err.code));
        const code = codes.size === 1 ? failures[0].err.code : 'EIO';
        const layers = failures.map((f) => ({ index: f.index, code: f.err.code }));
        return new VfsError(code, info.message, Object.assign({}, info.ctx, { layers, cause: failures[0].err }));
    }

    // Tracks which layers are down so `degraded` fires once per transition, and once more when a layer recovers.
    function create() {
        const down = new Set();
        let hooks = null;
        const emit = (index, op, code, recovered) => {
            if (hooks !== null && typeof hooks.degraded === 'function') {
                hooks.degraded({ layer: String(index), op, code, recovered });
            }
        };
        return {
            attach(next) {
                hooks = next || null;
            },
            failed(index, op, err) {
                if (!down.has(index)) {
                    down.add(index);
                    emit(index, op, String(err.code || 'EIO'), false);
                }
            },
            worked(index, op) {
                if (down.delete(index)) {
                    emit(index, op, '', true);
                }
            }
        };
    }

    ns.teeState = Object.freeze({ degradable, aggregate, create });
})();