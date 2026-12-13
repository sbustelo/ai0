(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || typeof j0.ns !== 'function') {
        return;
    }
    const ns = j0.ns('vfs.internal');
    const needs = ['errors', 'path', 'codec', 'teeState', 'teeDrive'];
    if (needs.some((name) => !ns[name]) || ns.teeRead) {
        return;
    }

    const { VfsError } = ns.errors;
    const { norm } = ns.path;
    const { MODES, fromBytes } = ns.codec;
    const { degradable, aggregate } = ns.teeState;
    const { call } = ns.teeDrive;
    const encoder = new TextEncoder();

    // One layer, one read. A broken medium is recorded and skipped. Anything else is the caller's mistake.
    function* attempt(env, index, op, args) {
        try {
            const value = yield call(index, op, args);
            env.state.worked(index, op);
            return { value, hit: value !== null, err: null };
        } catch (err) {
            if (!degradable(err)) {
                throw err;
            }
            env.state.failed(index, op, err);
            return { value: null, hit: false, err };
        }
    }

    // Visits layers in read order. Without `all` it stops at the first hit.
    function* visit(env, op, args, all) {
        const results = new Array(env.layers.length).fill(null);
        for (const index of env.order) {
            results[index] = yield* attempt(env, index, op, args);
            if (results[index].hit && !all) {
                break;
            }
        }
        return results;
    }

    // The winning layer, or -1 for a clean miss. A miss next to a broken layer is an error: the data may live there.
    function winner(env, results, ctx) {
        const win = env.order.find((i) => results[i] !== null && results[i].hit);
        if (win !== undefined) {
            return win;
        }
        const failed = env.order.filter((i) => results[i] !== null && results[i].err !== null);
        if (failed.length > 0) {
            const failures = failed.map((i) => ({ index: i, err: results[i].err }));
            throw aggregate(failures, { ctx, message: 'No layer could read the path.' });
        }
        return -1;
    }

    function* stat(env, path) {
        const p = norm(path);
        const results = yield* visit(env, 'stat', [p], false);
        const win = winner(env, results, { op: 'stat', path: p });
        return win < 0 ? null : results[win].value;
    }

    function same(a, b) {
        if (typeof a === 'string' || typeof b === 'string') {
            return a === b;
        }
        return a.length === b.length && a.every((byte, i) => byte === b[i]);
    }

    function needsRepair(win, other) {
        if (other === null) {
            return false;
        }
        if (other.err !== null) {
            return other.err.code === 'ECORRUPT';
        }
        return !other.hit || !same(win.value.data, other.value.data);
    }

    // Best effort: a layer that refuses the copy keeps its own state, and the explicit write path reports it.
    function* heal(env, path, winIndex, results) {
        const win = results[winIndex];
        const targets = env.order.filter((i) => i !== winIndex && needsRepair(win, results[i]));
        const opts = { mime: win.value.stat.mime, meta: win.value.stat.meta };
        for (const index of targets) {
            try {
                yield call(index, 'write', [path, win.value.data, opts]);
            } catch (err) {
                continue;
            }
        }
    }

    function convert(res, raw, as, ctx) {
        if (raw === as) {
            return res;
        }
        const bytes = raw === 'text' ? encoder.encode(res.data) : res.data;
        return { data: fromBytes(bytes, res.stat.mime, as, ctx), stat: res.stat };
    }

    function* read(env, path, as) {
        if (!MODES.includes(as)) {
            throw new VfsError('EINVAL', 'Unknown read mode: ' + String(as), { op: 'read' });
        }
        const p = norm(path);
        const ctx = { op: 'read', path: p };
        const raw = env.repair ? env.raw : as;
        const results = yield* visit(env, 'read', [p, raw], env.repair);
        const win = winner(env, results, ctx);
        if (win < 0) {
            return null;
        }
        if (env.repair) {
            yield* heal(env, p, win, results);
        }
        return convert(results[win].value, raw, as, ctx);
    }

    ns.teeRead = Object.freeze({ flows: { stat, read } });
})();