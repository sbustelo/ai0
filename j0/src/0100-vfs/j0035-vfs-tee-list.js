(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || typeof j0.ns !== 'function') {
        return;
    }
    const ns = j0.ns('vfs.internal');
    const needs = ['errors', 'path', 'listing', 'teeState', 'teeDrive'];
    if (needs.some((name) => !ns[name]) || ns.teeList) {
        return;
    }

    const { VfsError } = ns.errors;
    const { norm } = ns.path;
    const { degradable, aggregate } = ns.teeState;
    const { call } = ns.teeDrive;

    function* pageAll(index, dir, opts) {
        const entries = [];
        let cursor = null;
        do {
            const page = yield call(index, 'list', [dir, { recursive: opts.recursive, hidden: opts.hidden, limit: 5000, cursor }]);
            entries.push(...page.entries);
            cursor = page.cursor;
        } while (cursor !== null);
        return entries;
    }

    function* collect(env, index, dir, opts) {
        try {
            const entries = yield* pageAll(index, dir, opts);
            env.state.worked(index, 'list');
            return { entries, err: null };
        } catch (err) {
            if (!degradable(err)) {
                throw err;
            }
            env.state.failed(index, 'list', err);
            return { entries: [], err };
        }
    }

    // The union of every layer, the first layer in read order winning on equal paths. A partial union is reported
    // through `degraded`. Only a total failure throws.
    function* list(env, dir, opts) {
        const d = norm(dir, { trailing: true });
        const o = opts || {};
        if (o.since !== undefined) {
            throw new VfsError('EUNSUPPORTED', 'A tee has no change feed.', { op: 'list', path: d, unmet: ['changes'] });
        }
        const page = ns.listing.options(o);
        const merged = new Map();
        const failures = [];
        for (const index of env.order) {
            const got = yield* collect(env, index, d, o);
            if (got.err !== null) {
                failures.push({ index, err: got.err });
            }
            got.entries.forEach((entry) => {
                if (!merged.has(entry.path)) {
                    merged.set(entry.path, entry);
                }
            });
        }
        if (failures.length === env.layers.length) {
            throw aggregate(failures, { ctx: { op: 'list', path: d }, message: 'No layer could list the path.' });
        }
        return ns.listing.page(Array.from(merged.values()), page);
    }

    ns.teeList = Object.freeze({ flows: { list } });
})();