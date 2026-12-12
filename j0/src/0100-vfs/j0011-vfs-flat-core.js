(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || typeof j0.ns !== 'function') {
        return;
    }
    const ns = j0.ns('vfs.internal');
    if (!ns.errors || !ns.codec || ns.flatCore) {
        return;
    }

    const { VfsError } = ns.errors;
    const { MODES, isBlob } = ns.codec;
    const BASE_CAPS = Object.freeze({
        sync: true,
        binary: false,
        rev: false,
        changes: false,
        persistent: false,
        ssr: false,
        mtime: false,
        caseSensitive: true,
        emptyDirs: false,
        transactional: false,
        watch: false,
        move: false,
        maxValueBytes: null,
        maxTotalBytes: null
    });
    const clone = (value) => JSON.parse(JSON.stringify(value));

    function ctx(op, path) {
        return { op, path: typeof path === 'string' ? path : '' };
    }

    function isBinaryInput(data) {
        const tag = Object.prototype.toString.call(data);
        return ArrayBuffer.isView(data) || tag === '[object ArrayBuffer]' || isBlob(data);
    }

    function unsupported(what, path, op) {
        return new VfsError('EUNSUPPORTED', 'Backend does not support ' + what + '.', { path, op, unmet: [what] });
    }

    function statOf(caps, path, rec) {
        const stat = { path, kind: 'file', size: rec.bytes.length, mime: rec.mime, meta: clone(rec.meta) };
        if (caps.mtime) {
            stat.mtime = rec.mtime;
        }
        if (caps.rev) {
            stat.rev = rec.rev;
        }
        return stat;
    }

    function childPaths(medium, path) {
        const prefix = path === '/' ? '/' : path + '/';
        return medium.paths().filter((candidate) => candidate.startsWith(prefix));
    }

    function isDir(medium, path) {
        return path === '/' || childPaths(medium, path).length > 0;
    }

    function checkMode(as, path) {
        if (!MODES.includes(as)) {
            throw new VfsError('EINVAL', 'Unknown read mode: ' + String(as), ctx('read', path));
        }
    }

    function checkIfRev(caps, ifRev, path, op) {
        if (ifRev === undefined) {
            return;
        }
        if (!caps.rev) {
            throw unsupported('rev', path, op);
        }
        if (ifRev !== null && typeof ifRev !== 'string') {
            throw new VfsError('EINVAL', 'ifRev must be undefined, null or a string.', ctx(op, path));
        }
    }

    ns.flatCore = Object.freeze({
        BASE_CAPS, ctx, isBinaryInput, unsupported, statOf, childPaths, isDir, checkMode, checkIfRev
    });
})();