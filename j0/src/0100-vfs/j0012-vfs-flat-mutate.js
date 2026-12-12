(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || typeof j0.ns !== 'function') {
        return;
    }
    const ns = j0.ns('vfs.internal');
    if (!ns.errors || !ns.path || !ns.codec || !ns.flatCore || ns.flatMutate) {
        return;
    }

    const { VfsError, wrap } = ns.errors;
    const { parent } = ns.path;
    const { cleanMeta } = ns.codec;
    const core = ns.flatCore;

    function conflict(caps, path, rec, op) {
        const current = rec ? core.statOf(caps, path, rec) : null;
        return new VfsError('ECONFLICT', 'Revision does not match the current value.', { path, op, current });
    }

    function checkRevision(caps, path, rec, ifRev) {
        if (ifRev === undefined) {
            return;
        }
        const stale = ifRev === null ? rec !== null : (rec === null || rec.rev !== ifRev);
        if (stale) {
            throw conflict(caps, path, rec, 'write');
        }
    }

    function checkShape(medium, path) {
        const c = core.ctx('write', path);
        let dir = parent(path);
        while (dir !== '/') {
            if (medium.has(dir)) {
                throw new VfsError('ENOTDIR', 'An ancestor is a file: ' + dir, c);
            }
            dir = parent(dir);
        }
        if (core.isDir(medium, path)) {
            throw new VfsError('EISDIR', 'Path is a directory.', c);
        }
    }

    function checkLimits(medium, caps, path, size) {
        const c = core.ctx('write', path);
        if (caps.maxValueBytes !== null && size > caps.maxValueBytes) {
            throw new VfsError('EQUOTA', 'Value exceeds the per-value limit.', c);
        }
        if (caps.maxTotalBytes === null) {
            return;
        }
        const used = medium.paths().reduce((sum, p) => (p === path ? sum : sum + medium.get(p).bytes.length), 0);
        if (used + size > caps.maxTotalBytes) {
            throw new VfsError('EQUOTA', 'Store capacity exceeded.', c);
        }
    }

    // Validation, shape, revision and limits all run before anything is stored, so a failed write leaves no trace.
    function commit(medium, caps, path, enc, opts) {
        const c = core.ctx('write', path);
        const meta = cleanMeta(opts.meta, c);
        core.checkIfRev(caps, opts.ifRev, path, 'write');
        checkShape(medium, path);
        const current = opts.ifRev === undefined ? null : medium.get(path);
        checkRevision(caps, path, current, opts.ifRev);
        checkLimits(medium, caps, path, enc.bytes.length);
        const next = { bytes: enc.bytes, mime: enc.mime, meta };
        if (caps.mtime) {
            next.mtime = Date.now();
        }
        if (caps.rev) {
            next.rev = medium.nextRev();
        }
        try {
            medium.put(path, next);
        } catch (err) {
            throw wrap(err, c);
        }
        return core.statOf(caps, path, next);
    }

    function removeFile(medium, caps, path, ifRev) {
        const rec = ifRev === undefined ? null : medium.get(path);
        if (ifRev !== undefined && rec.rev !== ifRev) {
            throw conflict(caps, path, rec, 'remove');
        }
        medium.del(path);
        return 1;
    }

    function removeTree(medium, path, recursive, c) {
        const children = core.childPaths(medium, path);
        if (children.length > 0 && !recursive) {
            throw new VfsError('ENOTEMPTY', 'Directory is not empty.', c);
        }
        children.forEach((child) => medium.del(child));
        return children.length;
    }

    function removeNodes(medium, caps, path, opts) {
        const c = core.ctx('remove', path);
        const ifRev = opts.ifRev;
        if (opts.recursive === true && ifRev !== undefined) {
            throw new VfsError('EINVAL', 'recursive cannot be combined with ifRev.', c);
        }
        core.checkIfRev(caps, ifRev, path, 'remove');
        if (ifRev === null) {
            throw new VfsError('EINVAL', 'ifRev must be a string when removing.', c);
        }
        if (medium.has(path)) {
            return removeFile(medium, caps, path, ifRev);
        }
        if (ifRev !== undefined) {
            throw conflict(caps, path, null, 'remove');
        }
        return removeTree(medium, path, opts.recursive === true, c);
    }

    ns.flatMutate = Object.freeze({ commit, removeNodes });
})();