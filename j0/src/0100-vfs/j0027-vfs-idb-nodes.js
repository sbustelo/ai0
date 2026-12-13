(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || typeof j0.ns !== 'function') {
        return;
    }
    const ns = j0.ns('vfs.internal');
    if (!ns.errors || !ns.path || !ns.idbTx || ns.idbNodes) {
        return;
    }

    const { VfsError } = ns.errors;
    const { request, subtreeRange } = ns.idbTx;
    const { parent } = ns.path;

    function statOf(rec) {
        return {
            path: rec.path,
            kind: 'file',
            size: rec.size,
            mime: rec.mime,
            mtime: rec.mtime,
            rev: rec.rev,
            meta: JSON.parse(JSON.stringify(rec.meta))
        };
    }

    async function hasChildren(nodes, path) {
        const keys = await request(nodes.getAllKeys(subtreeRange(path), 1));
        return keys.length > 0;
    }

    async function isDir(nodes, path) {
        return path === '/' || hasChildren(nodes, path);
    }

    function conflict(path, rec, op) {
        const current = rec === undefined ? null : statOf(rec);
        return new VfsError('ECONFLICT', 'Revision does not match the current value.', { path, op, current });
    }

    function checkRevision(path, rec, ifRev, op) {
        if (ifRev === undefined) {
            return;
        }
        const stale = ifRev === null ? rec !== undefined : (rec === undefined || rec.rev !== ifRev);
        if (stale) {
            throw conflict(path, rec, op);
        }
    }

    function checkRevArg(ifRev, ctx, allowNull) {
        const valid = ifRev === undefined || typeof ifRev === 'string' || (allowNull && ifRev === null);
        if (!valid) {
            const shape = allowNull ? 'undefined, null or a string.' : 'undefined or a string.';
            throw new VfsError('EINVAL', 'ifRev must be ' + shape, ctx);
        }
    }

    async function assertWritable(nodes, path) {
        const ctx = { op: 'write', path };
        if (path === '/') {
            throw new VfsError('EISDIR', 'Path is a directory.', ctx);
        }
        let dir = parent(path);
        while (dir !== '/') {
            if ((await request(nodes.count(dir))) > 0) {
                throw new VfsError('ENOTDIR', 'An ancestor is a file: ' + dir, ctx);
            }
            dir = parent(dir);
        }
        if (await hasChildren(nodes, path)) {
            throw new VfsError('EISDIR', 'Path is a directory.', ctx);
        }
    }

    // One counter per database, incremented inside the same transaction as the write.
    async function nextRev(sys) {
        const row = await request(sys.get('rev'));
        const value = (row === undefined ? 0 : row.value) + 1;
        await request(sys.put({ key: 'rev', value }));
        return String(value);
    }

    async function commit(tx, path, enc, meta, ifRev) {
        const nodes = tx.objectStore('nodes');
        await assertWritable(nodes, path);
        checkRevision(path, await request(nodes.get(path)), ifRev, 'write');
        const rev = await nextRev(tx.objectStore('sys'));
        const rec = { path, size: enc.bytes.length, mime: enc.mime, mtime: Date.now(), rev, meta };
        await request(nodes.put(rec));
        await request(tx.objectStore('data').put(enc.bytes, path));
        return statOf(rec);
    }

    async function removeTree(nodes, data, path, recursive) {
        const range = subtreeRange(path);
        const keys = await request(nodes.getAllKeys(range));
        if (keys.length > 0 && !recursive) {
            throw new VfsError('ENOTEMPTY', 'Directory is not empty.', { op: 'remove', path });
        }
        if (keys.length === 0) {
            return 0;
        }
        const pending = range === null ? [nodes.clear(), data.clear()] : [nodes.delete(range), data.delete(range)];
        await Promise.all(pending.map(request));
        return keys.length;
    }

    async function erase(tx, path, opts) {
        const nodes = tx.objectStore('nodes');
        const data = tx.objectStore('data');
        const rec = await request(nodes.get(path));
        checkRevision(path, rec, opts.ifRev, 'remove');
        if (rec !== undefined) {
            await Promise.all([request(nodes.delete(path)), request(data.delete(path))]);
            return 1;
        }
        return removeTree(nodes, data, path, opts.recursive === true);
    }

    async function commitBatch(tx, prepared) {
        const results = [];
        for (let i = 0; i < prepared.length; i++) {
            const item = prepared[i];
            if (item.op === 'write') {
                results.push(await commit(tx, item.path, item.enc, item.meta, item.ifRev));
            } else {
                results.push(await erase(tx, item.path, item.opts));
            }
        }
        return results;
    }

    ns.idbNodes = Object.freeze({ statOf, isDir, checkRevArg, commit, erase, commitBatch });
})();