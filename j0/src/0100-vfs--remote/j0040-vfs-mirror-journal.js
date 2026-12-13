(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || typeof j0.ns !== 'function') {
        return;
    }
    const ns = j0.ns('vfs.internal');
    if (!ns.path || ns.mirrorJournal) {
        return;
    }

    const OUTBOX = '/.j0/outbox';
    const REVS = '/.j0/revs';
    const CHECKPOINT = '/.j0/checkpoint';
    const SEEDED = '/.j0/seeded';

    function seqPath(seq) {
        return OUTBOX + '/' + String(seq).padStart(12, '0');
    }

    function revPath(path) {
        return REVS + '/' + encodeURIComponent(path);
    }

    async function listOutbox(near) {
        const entries = [];
        let cursor = null;
        do {
            const page = await near.list(OUTBOX, { recursive: true, hidden: true, limit: 5000, cursor });
            for (let i = 0; i < page.entries.length; i++) {
                const res = await near.read(page.entries[i].path, 'json');
                if (res && res.data) {
                    entries.push({ key: page.entries[i].path, entry: res.data });
                }
            }
            cursor = page.cursor;
        } while (cursor !== null);
        entries.sort((a, b) => a.entry.seq - b.entry.seq);
        return entries;
    }

    async function nextSeq(near) {
        const items = await listOutbox(near);
        return items.length === 0 ? 1 : items[items.length - 1].entry.seq + 1;
    }

    async function findOutboxForPath(near, path) {
        const items = await listOutbox(near);
        return items.find((it) => it.entry.path === path) || null;
    }

    async function getKnownRev(near, path) {
        const res = await near.read(revPath(path), 'text');
        return res ? res.data : null;
    }

    async function setKnownRev(near, path, rev) {
        if (rev === null || rev === undefined) {
            await near.remove(revPath(path));
        } else {
            await near.write(revPath(path), String(rev));
        }
    }

    async function getCheckpoint(near) {
        const res = await near.read(CHECKPOINT, 'text');
        return res ? res.data : null;
    }

    async function setCheckpoint(near, cp) {
        if (cp === null || cp === undefined) {
            await near.remove(CHECKPOINT);
        } else {
            await near.write(CHECKPOINT, String(cp));
        }
    }

    async function isSeeded(near) {
        return (await near.stat(SEEDED)) !== null;
    }

    async function markSeeded(near) {
        await near.write(SEEDED, '1');
    }

    function conflictCopyPath(path, clientId, nowMs) {
        const dir = ns.path.parent(path);
        const base = ns.path.base(path);
        const dot = base.lastIndexOf('.');
        const stem = dot > 0 ? base.slice(0, dot) : base;
        const ext = dot > 0 ? base.slice(dot) : '';
        const day = new Date(nowMs || Date.now()).toISOString().slice(0, 10);
        const name = stem + ' (conflict ' + day + ' ' + clientId + ')' + ext;
        return ns.path.join(dir, name);
    }

    function buildEntry(seq, op, path, baseRev, opId, clientId) {
        return { seq, op, path, baseRev: baseRev === undefined ? null : baseRev, opId, clientId, ts: Date.now() };
    }

    async function enqueueWrite(env, path, data, opts) {
        const existing = await findOutboxForPath(env.near, path);
        const baseRev = existing ? existing.entry.baseRev : await getKnownRev(env.near, path);
        const seq = existing ? existing.entry.seq : await nextSeq(env.near);
        const opId = env.genOpId();
        const entry = buildEntry(seq, 'write', path, baseRev, opId, env.clientId);
        const batchOps = [
            { op: 'write', path, data, ifRev: opts.ifRev, mime: opts.mime, meta: opts.meta },
            { op: 'write', path: seqPath(seq), data: entry }
        ];
        const results = await env.near.batch(batchOps);
        env.setState(path, 'pending');
        return results[0];
    }

    async function enqueueRemove(env, path, opts) {
        const targets = [];
        const st = await env.near.stat(path);
        if (st && st.kind === 'file') {
            targets.push(path);
        } else if (st && st.kind === 'dir') {
            if (!opts.recursive) {
                return env.near.remove(path, opts);
            }
            const page = await env.near.list(path, { recursive: true, limit: 5000 });
            page.entries.forEach((e) => targets.push(e.path));
        }
        if (targets.length === 0) {
            return env.near.remove(path, opts);
        }
        let seq = await nextSeq(env.near);
        const batchOps = [{ op: 'remove', path, ifRev: opts.ifRev, recursive: opts.recursive }];
        for (let i = 0; i < targets.length; i++) {
            const p = targets[i];
            const existing = await findOutboxForPath(env.near, p);
            const baseRev = existing ? existing.entry.baseRev : await getKnownRev(env.near, p);
            const useSeq = existing ? existing.entry.seq : seq++;
            const entry = buildEntry(useSeq, 'remove', p, baseRev, env.genOpId(), env.clientId);
            batchOps.push({ op: 'write', path: seqPath(useSeq), data: entry });
        }
        const results = await env.near.batch(batchOps);
        targets.forEach((p) => env.setState(p, 'pending'));
        return results[0];
    }

    ns.mirrorJournal = Object.freeze({
        OUTBOX, REVS, seqPath, revPath, listOutbox, nextSeq, findOutboxForPath,
        getKnownRev, setKnownRev, getCheckpoint, setCheckpoint, isSeeded, markSeeded,
        conflictCopyPath, buildEntry, enqueueWrite, enqueueRemove
    });
})();