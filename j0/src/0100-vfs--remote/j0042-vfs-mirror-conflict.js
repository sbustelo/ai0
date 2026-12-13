(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || typeof j0.ns !== 'function') {
        return;
    }
    const ns = j0.ns('vfs.internal');
    if (!ns.mirrorJournal || ns.mirrorConflict) {
        return;
    }

    const J = ns.mirrorJournal;

    async function applyRemoteToNear(env, path, remoteStat) {
        if (!remoteStat) {
            await env.near.remove(path);
            await J.setKnownRev(env.near, path, null);
            return;
        }
        const got = await env.far.read(path, 'bytes');
        if (!got) {
            await env.near.remove(path);
            await J.setKnownRev(env.near, path, null);
            return;
        }
        await env.near.write(path, got.data, { mime: got.stat.mime, meta: got.stat.meta });
        await J.setKnownRev(env.near, path, got.stat.rev);
    }

    async function resolveAsk(env, item, current) {
        const { path, baseRev } = item.entry;
        const local = await env.near.read(path, 'bytes');
        if (local) {
            const copy = J.conflictCopyPath(path, env.clientId);
            await env.near.write(copy, local.data, { mime: local.stat.mime, meta: local.stat.meta });
        }
        await applyRemoteToNear(env, path, current);
        await env.near.remove(item.key);
        env.setState(path, 'conflict');
        env.hooks.conflict(path, baseRev || '', current ? current.rev : '');
    }

    async function resolveFn(env, item, current) {
        const { path } = item.entry;
        const local = await env.near.read(path, 'bytes');
        const remote = current ? await env.far.read(path, 'bytes') : null;
        const merged = await env.onConflict(local, remote);
        if (merged === null || merged === undefined) {
            return false;
        }
        const st = await env.far.write(path, merged, { ifRev: current ? current.rev : null, opId: env.genOpId() });
        await env.near.batch([
            { op: 'write', path, data: merged },
            { op: 'write', path: J.revPath(path), data: st.rev },
            { op: 'remove', path: item.key }
        ]);
        env.setState(path, 'synced');
        return true;
    }

    async function resolveLocal(env, item, current) {
        const { path } = item.entry;
        const local = await env.near.read(path, 'bytes');
        if (local) {
            const st = await env.far.write(path, local.data, {
                ifRev: current ? current.rev : null,
                mime: local.stat.mime,
                meta: local.stat.meta,
                opId: env.genOpId()
            });
            await J.setKnownRev(env.near, path, st.rev);
        } else if (current) {
            await env.far.remove(path, { ifRev: current.rev, opId: env.genOpId() });
            await J.setKnownRev(env.near, path, null);
        }
        await env.near.remove(item.key);
        env.setState(path, 'synced');
    }

    async function resolveConflict(env, item, err) {
        const current = err.current || null;
        let policy = env.onConflict;
        if (typeof policy === 'function') {
            if (await resolveFn(env, item, current)) {
                return;
            }
            policy = 'ask';
        }
        if (policy === 'lww') {
            policy = !current || item.entry.ts >= (current.mtime || 0) ? 'local' : 'remote';
        }
        if (policy === 'remote') {
            await applyRemoteToNear(env, item.entry.path, current);
            await env.near.remove(item.key);
            env.setState(item.entry.path, 'synced');
            return;
        }
        if (policy === 'local') {
            await resolveLocal(env, item, current);
            return;
        }
        await resolveAsk(env, item, current);
    }

    ns.mirrorConflict = Object.freeze({ applyRemoteToNear, resolveConflict });
})();