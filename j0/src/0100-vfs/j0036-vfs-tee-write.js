(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || typeof j0.ns !== 'function') {
        return;
    }
    const ns = j0.ns('vfs.internal');
    const needs = ['errors', 'path', 'teeState', 'teeDrive'];
    if (needs.some((name) => !ns[name]) || ns.teeWrite) {
        return;
    }

    const { VfsError } = ns.errors;
    const { norm } = ns.path;
    const { degradable, aggregate } = ns.teeState;
    const { call, settle } = ns.teeDrive;
    const unconditional = (opts) => Object.assign({}, opts, { ifRev: undefined });

    function ackMet(env, indexes) {
        if (env.ack === 'all') {
            return indexes.length === env.layers.length;
        }
        return env.ack === 'primary' ? indexes.includes(0) : indexes.length > 0;
    }

    function guardRev(env, ifRev, ctx) {
        if (ifRev !== undefined && !env.caps.rev) {
            const info = Object.assign({ unmet: ['rev'] }, ctx);
            throw new VfsError('EUNSUPPORTED', 'Revisions need ack "primary" over a primary layer with rev.', info);
        }
    }

    // The primary goes first, so a refusal there stops the other layers from being written and creates no divergence.
    function* primary(env, op, args) {
        try {
            const value = yield call(0, op, args);
            return { index: 0, ok: true, value };
        } catch (err) {
            if (!degradable(err)) {
                throw err;
            }
            if (env.ack !== 'any') {
                env.state.failed(0, op, err);
                throw err;
            }
            return { index: 0, ok: false, error: err };
        }
    }

    function* secondaries(env, op, args) {
        const indexes = env.layers.map((layer, i) => i).slice(1);
        const settled = yield settle(indexes.map((i) => call(i, op, args)));
        return settled.map((outcome, k) => Object.assign({ index: indexes[k] }, outcome));
    }

    // Checks the ack over every outcome. There is no rollback: a failed layer is reported and the layers may diverge.
    function conclude(env, op, ctx, outcomes) {
        const ok = outcomes.filter((o) => o.ok);
        const failures = outcomes.filter((o) => !o.ok).map((o) => ({ index: o.index, err: o.error }));
        failures.forEach((f) => {
            if (!(f.err instanceof VfsError)) {
                throw f.err;
            }
        });
        failures.forEach((f) => env.state.failed(f.index, op, f.err));
        if (!ackMet(env, ok.map((o) => o.index))) {
            const message = 'The ' + op + ' did not reach the required layers (ack: ' + env.ack + ').';
            throw aggregate(failures, { ctx, message });
        }
        ok.forEach((o) => env.state.worked(o.index, op));
        return ok;
    }

    function* write(env, path, data, opts) {
        const p = norm(path);
        const o = opts || {};
        const ctx = { op: 'write', path: p };
        guardRev(env, o.ifRev, ctx);
        const first = yield* primary(env, 'write', [p, data, o]);
        const rest = yield* secondaries(env, 'write', [p, data, unconditional(o)]);
        return conclude(env, 'write', ctx, [first].concat(rest))[0].value;
    }

    function* remove(env, path, opts) {
        const p = norm(path, { trailing: true });
        const o = opts || {};
        const ctx = { op: 'remove', path: p };
        if (o.recursive === true && o.ifRev !== undefined) {
            throw new VfsError('EINVAL', 'recursive cannot be combined with ifRev.', ctx);
        }
        guardRev(env, o.ifRev, ctx);
        const first = yield* primary(env, 'remove', [p, o]);
        const rest = yield* secondaries(env, 'remove', [p, unconditional(o)]);
        const ok = conclude(env, 'remove', ctx, [first].concat(rest));
        return Math.max(...ok.map((outcome) => outcome.value));
    }

    ns.teeWrite = Object.freeze({ flows: { write, remove } });
})();