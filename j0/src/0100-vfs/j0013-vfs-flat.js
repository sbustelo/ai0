(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || typeof j0.ns !== 'function') {
        return;
    }
    const ns = j0.ns('vfs.internal');
    if (!ns.errors || !ns.path || !ns.codec || !ns.listing || !ns.flatCore || !ns.flatMutate || ns.flat) {
        return;
    }

    const { VfsError } = ns.errors;
    const { norm } = ns.path;
    const { toBytes, toBytesAsync, fromBytes } = ns.codec;
    const core = ns.flatCore;
    const mutate = ns.flatMutate;

    function statSync(medium, caps, path) {
        const p = norm(path);
        const rec = medium.get(p);
        if (rec !== null) {
            return core.statOf(caps, p, rec);
        }
        return core.isDir(medium, p) ? { path: p, kind: 'dir' } : null;
    }

    function readSync(medium, caps, path, as) {
        core.checkMode(as, path);
        const p = norm(path);
        const rec = medium.get(p);
        if (rec === null && core.isDir(medium, p)) {
            throw new VfsError('EISDIR', 'Path is a directory.', core.ctx('read', p));
        }
        if (rec === null) {
            return null;
        }
        const data = fromBytes(rec.bytes, rec.mime, as, core.ctx('read', p));
        return { data, stat: core.statOf(caps, p, rec) };
    }

    function gate(caps, data, path) {
        if (!caps.binary && core.isBinaryInput(data)) {
            throw core.unsupported('binary', path, 'write');
        }
    }

    function writeSync(medium, caps, path, data, opts) {
        const p = norm(path);
        const o = opts || {};
        gate(caps, data, p);
        return mutate.commit(medium, caps, p, toBytes(data, o.mime, core.ctx('write', p)), o);
    }

    async function writeAsync(medium, caps, path, data, opts) {
        const p = norm(path);
        const o = opts || {};
        gate(caps, data, p);
        const enc = await toBytesAsync(data, o.mime, core.ctx('write', p));
        return mutate.commit(medium, caps, p, enc, o);
    }

    function removeSync(medium, caps, path, opts) {
        return mutate.removeNodes(medium, caps, norm(path, { trailing: true }), opts || {});
    }

    function listSync(medium, caps, dir, opts) {
        const d = norm(dir, { trailing: true });
        if (medium.get(d) !== null) {
            throw new VfsError('ENOTDIR', 'Path is a file.', core.ctx('list', d));
        }
        const stats = medium.paths().map((p) => core.statOf(caps, p, medium.get(p)));
        return ns.listing.run(stats, d, opts);
    }

    function hasFile(medium, path) {
        if (typeof medium.has === 'function') {
            return Boolean(medium.has(path));
        }
        return (medium.get(path) ?? null) !== null;
    }

    // The root is always a directory, so the medium is never asked about '/'.
    // A medium may return undefined for a miss and any iterable from paths(); the engine always sees null and arrays.
    function normalize(medium) {
        ['get', 'put', 'del', 'paths'].forEach((name) => {
            if (!medium || typeof medium[name] !== 'function') {
                throw new TypeError('[vfs.flat] medium.' + name + ' is required.');
            }
        });
        return {
            get: (path) => (path === '/' ? null : medium.get(path) ?? null),
            has: (path) => path !== '/' && hasFile(medium, path),
            put: (path, rec) => medium.put(path, rec),
            del: (path) => medium.del(path),
            paths: () => Array.from(medium.paths()),
            nextRev: () => medium.nextRev()
        };
    }

    function build(medium, options) {
        const caps = Object.freeze(Object.assign({}, core.BASE_CAPS, (options || {}).caps));
        if (caps.rev && (!medium || typeof medium.nextRev !== 'function')) {
            throw new TypeError('[vfs.flat] caps.rev needs medium.nextRev().');
        }
        const m = normalize(medium);
        const probe = () => (typeof medium.probe === 'function' ? medium.probe() : { ok: true });
        const twins = {
            statSync: (path) => statSync(m, caps, path),
            readSync: (path, as) => readSync(m, caps, path, as),
            writeSync: (path, data, o) => writeSync(m, caps, path, data, o),
            removeSync: (path, o) => removeSync(m, caps, path, o),
            listSync: (dir, o) => listSync(m, caps, dir, o)
        };
        const asyncOf = (fn) => async (...args) => fn(...args);
        return Object.freeze(Object.assign({ caps, probe }, twins, {
            stat: asyncOf(twins.statSync),
            read: asyncOf(twins.readSync),
            write: (path, data, o) => writeAsync(m, caps, path, data, o),
            remove: asyncOf(twins.removeSync),
            list: asyncOf(twins.listSync)
        }));
    }

    ns.flat = Object.freeze({ build });
})();