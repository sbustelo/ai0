(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || typeof j0.ns !== 'function') {
        return;
    }
    const ns = j0.ns('vfs.internal');
    if (ns.teeDrive) {
        return;
    }

    // Flows are generators that yield layer calls. One flow runs unchanged over sync twins or async methods.
    const call = (index, op, args) => ({ index, op, args });
    const settle = (calls) => ({ settle: calls });

    function invokeSync(layers, c) {
        return layers[c.index][c.op + 'Sync'](...c.args);
    }

    function settleSync(layers, calls) {
        return calls.map((c) => {
            try {
                return { ok: true, value: invokeSync(layers, c) };
            } catch (error) {
                return { ok: false, error };
            }
        });
    }

    function runSync(layers, gen) {
        let step = gen.next();
        while (!step.done) {
            let out = null;
            let failure = null;
            try {
                out = step.value.settle ? settleSync(layers, step.value.settle) : invokeSync(layers, step.value);
            } catch (err) {
                failure = { err };
            }
            step = failure === null ? gen.next(out) : gen.throw(failure.err);
        }
        return step.value;
    }

    function invokeAsync(layers, c) {
        return Promise.resolve().then(() => layers[c.index][c.op](...c.args));
    }

    function settleAsync(layers, calls) {
        const wrap = (c) => invokeAsync(layers, c).then((value) => ({ ok: true, value }), (error) => ({ ok: false, error }));
        return Promise.all(calls.map(wrap));
    }

    async function runAsync(layers, gen) {
        let step = gen.next();
        while (!step.done) {
            let out = null;
            let failure = null;
            try {
                out = await (step.value.settle ? settleAsync(layers, step.value.settle) : invokeAsync(layers, step.value));
            } catch (err) {
                failure = { err };
            }
            step = failure === null ? gen.next(out) : gen.throw(failure.err);
        }
        return step.value;
    }

    ns.teeDrive = Object.freeze({ call, settle, runSync, runAsync });
})();