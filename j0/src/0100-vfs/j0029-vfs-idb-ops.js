(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || typeof j0.ns !== 'function') {
        return;
    }
    const ns = j0.ns('vfs.internal');
    const needs = ['errors', 'path', 'codec', 'listing', 'idbTx', 'idbNodes'];
    if (needs.some((name) => !ns[name]) || ns.idbOps) {
        return;
    }

    const { VfsError } = ns.errors;
    const { norm } = ns.path;
    const { toBytesAsync, fromBytes, cleanMeta, MODES } = ns.codec;
    const { request, transact, subtreeRange } = ns.idbTx;
    const nodes = ns.idbNodes;

    async function stat(env, path) {
        const p = norm(path);
        const db = await env.open();
        return transact(db, ['nodes'], 'readonly', async (tx) => {
            const store = tx.objectStore('nodes');
            const rec = await request(store.get(p));
            if (rec !== undefined) {
                return nodes.statOf(rec);
            }
            return (await nodes.isDir(store, p)) ? { path: p, kind: 'dir' } : null;
        });
    }

    async function load(tx, p) {
        const store = tx.objectStore('nodes');
        const rec = await request(store.get(p));
        if (rec === undefined) {
            if (await nodes.isDir(store, p)) {
                throw new VfsError('EISDIR', 'Path is a directory.', { op: 'read', path: p });
            }
            return null;
        }
        return { rec, bytes: await request(tx.objectStore('data').get(p)) };
    }

    async function read(env, path, as) {
        if (!MODES.includes(as)) {
            throw new VfsError('EINVAL', 'Unknown read mode: ' + String(as), { op: 'read' });
        }
        const p = norm(path);
        const db = await env.open();
        const found = await transact(db, ['nodes', 'data'], 'readonly', (tx) => load(tx, p));
        if (found === null) {
            return null;
        }
        const ctx = { op: 'read', path: p };
        if (!ArrayBuffer.isView(found.bytes)) {
            throw new VfsError('ECORRUPT', 'Stored record has no data.', ctx);
        }
        return { data: fromBytes(found.bytes, found.rec.mime, as, ctx), stat: nodes.statOf(found.rec) };
    }

    async function list(env, dir, opts) {
        const d = norm(dir, { trailing: true });
        const db = await env.open();
        const recs = await transact(db, ['nodes'], 'readonly', async (tx) => {
            const store = tx.objectStore('nodes');
            if (d !== '/' && (await request(store.count(d))) > 0) {
                throw new VfsError('ENOTDIR', 'Path is a file.', { op: 'list', path: d });
            }
            return request(store.getAll(subtreeRange(d)));
        });
        return ns.listing.run(recs.map(nodes.statOf), d, opts);
    }

    async function write(env, path, data, opts) {
        const p = norm(path);
        const o = opts || {};
        const ctx = { op: 'write', path: p };
        nodes.checkRevArg(o.ifRev, ctx, true);
        const meta = cleanMeta(o.meta, ctx);
        const enc = await toBytesAsync(data, o.mime, ctx);
        if (env.maxValueBytes !== null && enc.bytes.length > env.maxValueBytes) {
            throw new VfsError('EQUOTA', 'Value exceeds the per-value limit.', ctx);
        }
        const db = await env.open();
        const stat = await transact(db, ['nodes', 'data', 'sys'], 'readwrite', (tx) => nodes.commit(tx, p, enc, meta, o.ifRev));
        env.announce('write', p);
        return stat;
    }

    async function remove(env, path, opts) {
        const p = norm(path, { trailing: true });
        const o = opts || {};
        const ctx = { op: 'remove', path: p };
        if (o.recursive === true && o.ifRev !== undefined) {
            throw new VfsError('EINVAL', 'recursive cannot be combined with ifRev.', ctx);
        }
        nodes.checkRevArg(o.ifRev, ctx, false);
        const db = await env.open();
        const count = await transact(db, ['nodes', 'data'], 'readwrite', (tx) => nodes.erase(tx, p, o));
        if (count > 0) {
            env.announce('remove', p);
        }
        return count;
    }

    ns.idbOps = Object.freeze({ stat, read, list, write, remove });
})();