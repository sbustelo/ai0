(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || typeof j0.ns !== 'function') {
        return;
    }
    const ns = j0.ns('vfs.internal');
    if (!ns.errors || !ns.mirrorJournal || !ns.mirrorConflict || ns.mirrorSync) {
        return;
    }

    const J = ns.mirrorJournal;
    const { applyRemoteToNear, resolveConflict } = ns.mirrorConflict;

    async function pushItem(env, item) {
        const { op, path, baseRev, opId } = item.entry;
        if (op === 'remove') {
            if (baseRev !== null) {
                await env.far.remove(path, { ifRev: baseRev, opId });
            }
            await env.near.batch([{ op: 'remove', path: item.key }, { op: 'remove', path: J.revPath(path) }]);
            env.setState(path, 'synced');
            return;
        }
        const local = await env.near.read(path, 'bytes');
        if (!local) {
            await env.near.remove(item.key);
            env.setState(path, 'synced');
            return;
        }
        const st = await env.far.write(path, local.data, { ifRev: baseRev, mime: local.stat.mime, meta: local.stat.meta, opId });
        await env.near.batch([{ op: 'remove', path: item.key }, { op: 'write', path: J.revPath(path), data: st.rev }]);
        env.setState(path, 'synced');
    }

    async function runSeed(env) {
        if (!env.seed || (await J.isSeeded(env.near))) {
            return;
        }
        const localPage = await env.near.list('/', { recursive: true, limit: 5000 });
        const pending = new Set((await J.listOutbox(env.near)).map((it) => it.entry.path));
        const farList = await env.far.list('/', { recursive: true, limit: 5000 });
        const farPaths = new Set(farList.entries.map((e) => e.path));
        let seq = await J.nextSeq(env.near);
        let bytes = 0;
        const maxBytes = typeof env.maxBytes === 'number' ? env.maxBytes : Infinity;
        for (let i = 0; i < localPage.entries.length; i++) {
            const e = localPage.entries[i];
            if (pending.has(e.path) || farPaths.has(e.path)) {
                continue;
            }
            if (bytes + (e.size || 0) > maxBytes) {
                continue;
            }
            bytes += e.size || 0;
            const entry = J.buildEntry(seq++, 'write', e.path, null, env.genOpId(), env.clientId);
            await env.near.write(J.seqPath(entry.seq), entry);
            env.setState(e.path, 'pending');
        }
        await J.markSeeded(env.near);
    }

    async function fetchPullPage(env) {
        const since = await J.getCheckpoint(env.near);
        try {
            return await env.far.list('/', { since: since || undefined, recursive: true, limit: 5000 });
        } catch (err) {
            if (err && err.code === 'ESTALE') {
                await J.setCheckpoint(env.near, null);
                return env.far.list('/', { recursive: true, limit: 5000 });
            }
            throw err;
        }
    }

    async function applyPullEntry(env, e) {
        if (e.deleted) {
            if ((await env.near.remove(e.path)) > 0) {
                env.hooks.changed(e.path, 'remove', 'sync');
            }
            await J.setKnownRev(env.near, e.path, null);
            return 1;
        }
        if ((await J.getKnownRev(env.near, e.path)) === e.rev) {
            return 0;
        }
        await applyRemoteToNear(env, e.path, e);
        env.hooks.changed(e.path, 'write', 'sync');
        env.setState(e.path, 'synced');
        return 1;
    }

    async function pull(env) {
        const pending = new Set((await J.listOutbox(env.near)).map((it) => it.entry.path));
        const page = await fetchPullPage(env);
        let applied = 0;
        for (let i = 0; i < page.entries.length; i++) {
            if (!pending.has(page.entries[i].path)) {
                applied += await applyPullEntry(env, page.entries[i]);
            }
        }
        if (typeof page.checkpoint === 'string') {
            await J.setCheckpoint(env.near, page.checkpoint);
        }
        return applied;
    }

    function handleTransportError(env, err, pushed, path) {
        if (err && err.code === 'EPERM' && (err.status === 401 || err.reason === 'auth-required')) {
            env.suspended = true;
            env.hooks.authRequired();
            return { pushed, pulled: 0, suspended: true };
        }
        if (err && err.code === 'EOFFLINE') {
            return { pushed, pulled: 0, offline: true };
        }
        if (path) {
            env.setState(path, 'error');
        }
        env.hooks.syncError((err && err.code) || 'EIO', String((err && err.message) || err));
        throw err;
    }

    async function handlePushError(env, item, err, pushed) {
        if (err && err.code === 'ECONFLICT') {
            await resolveConflict(env, item, err);
            return null;
        }
        return handleTransportError(env, err, pushed, item.entry.path);
    }

    async function drainOnce(env) {
        // @j0:flow
        if (env.suspended) {
            return { pushed: 0, pulled: 0, suspended: true };
        }
        try {
            await runSeed(env);
        } catch (err) {
            return handleTransportError(env, err, 0, null);
        }
        const items = await J.listOutbox(env.near);
        env.hooks.syncing(items.length);
        let pushed = 0;
        for (let i = 0; i < items.length; i++) {
            try {
                await pushItem(env, items[i]);
                pushed += 1;
            } catch (err) {
                const stop = await handlePushError(env, items[i], err, pushed);
                if (stop !== null) {
                    return stop;
                }
                pushed += 1;
            }
        }
        try {
            const pulled = await pull(env);
            env.hooks.synced(pushed + pulled);
            return { pushed, pulled };
        } catch (err) {
            return handleTransportError(env, err, pushed, null);
        }
    }

    async function withLeader(env, fn) {
        const nav = globalThis.navigator;
        if (nav && nav.locks && typeof nav.locks.request === 'function') {
            return nav.locks.request('j0-vfs-mirror:' + env.lockName, fn);
        }
        const prev = env.inFlight || Promise.resolve();
        const next = prev.then(fn, fn);
        env.inFlight = next.catch(() => false);
        return next;
    }

    ns.mirrorSync = Object.freeze({ flush: (env) => withLeader(env, () => drainOnce(env)) });
})();