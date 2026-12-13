(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || typeof j0.ns !== 'function') {
        return;
    }
    const ns = j0.ns('vfs.internal');
    if (!ns.errors || !ns.path || !ns.ioZipWrite || !ns.ioZipRead || ns.ioPack) {
        return;
    }

    const { VfsError } = ns.errors;
    const ON_EXISTS = ['error', 'rename', 'skip', 'overwrite'];
    const DEFAULT_MAX_BYTES = 256 * 1024 * 1024;
    const DEFAULT_MAX_ENTRIES = 10000;

    function positiveInt(value, label) {
        if (!Number.isInteger(value) || value <= 0) {
            throw new VfsError('EINVAL', label + ' must be a positive integer.', { op: 'unpack' });
        }
        return value;
    }

    async function listAll(spec) {
        const entries = [];
        let cursor = null;
        do {
            const page = await j0.vfs.list(spec, { recursive: true, limit: 5000, cursor });
            page.entries.forEach((entry) => entries.push(entry));
            cursor = page.cursor;
        } while (cursor !== null);
        return entries;
    }

    async function pack(spec, options = {}) {
        const format = options.format === undefined ? 'zip' : options.format;
        if (format !== 'zip') {
            throw new VfsError('EUNSUPPORTED', 'Unsupported pack format: ' + format, { op: 'pack' });
        }
        const parsed = ns.path.parseSpec(spec, { trailing: true });
        const rootSpec = parsed.mount + ':' + parsed.path;
        const st = await j0.vfs.stat(rootSpec);
        if (st && st.kind === 'file') {
            const bytes = await j0.vfs.read(rootSpec, 'bytes');
            const zip = ns.ioZipWrite.createZip([{ name: ns.path.base(parsed.path), bytes, mtime: st.mtime }]);
            return new Blob([zip], { type: 'application/zip' });
        }
        if (!st && parsed.path !== '/') {
            throw new VfsError('ENOENT', 'Source path does not exist.', { mount: parsed.mount, path: parsed.path, op: 'pack' });
        }
        const prefix = parsed.path === '/' ? '/' : parsed.path + '/';
        const listed = await listAll(rootSpec);
        const items = [];
        for (let i = 0; i < listed.length; i++) {
            const entry = listed[i];
            const bytes = await j0.vfs.read(parsed.mount + ':' + entry.path, 'bytes');
            items.push({ name: entry.path.slice(prefix.length), bytes, mtime: entry.mtime });
        }
        return new Blob([ns.ioZipWrite.createZip(items)], { type: 'application/zip' });
    }

    async function freeName(mount, target, claimed) {
        const dir = ns.path.parent(target);
        const base = ns.path.base(target);
        const dot = base.lastIndexOf('.');
        const stem = dot > 0 ? base.slice(0, dot) : base;
        const suffix = dot > 0 ? base.slice(dot) : '';
        for (let n = 1; n < 100000; n++) {
            const candidate = ns.path.join(dir, stem + ' (' + n + ')' + suffix);
            if (!claimed.has(candidate) && !(await j0.vfs.stat(mount + ':' + candidate))) {
                return candidate;
            }
        }
        throw new VfsError('EEXIST', 'Could not allocate unique name for ' + target, { mount, path: target, op: 'unpack' });
    }

    async function planWrites(mount, baseDir, files, onExists) {
        const planned = [];
        const claimed = new Set();
        let skipped = 0;
        for (let i = 0; i < files.length; i++) {
            const target = baseDir === '/' ? files[i].path : ns.path.join(baseDir, files[i].path);
            const exists = claimed.has(target) || Boolean(await j0.vfs.stat(mount + ':' + target));
            if (!exists || onExists === 'overwrite') {
                claimed.add(target);
                planned.push({ path: target, bytes: files[i].bytes });
            } else if (onExists === 'skip') {
                skipped += 1;
            } else if (onExists === 'rename') {
                const alt = await freeName(mount, target, claimed);
                claimed.add(alt);
                planned.push({ path: alt, bytes: files[i].bytes });
            } else {
                throw new VfsError('EEXIST', 'Target already exists: ' + target, { mount, path: target, op: 'unpack' });
            }
        }
        return { planned, skipped };
    }

    async function unpack(input, spec, options = {}) {
        const onExists = options.onExists === undefined ? 'error' : options.onExists;
        if (!ON_EXISTS.includes(onExists)) {
            throw new VfsError('EINVAL', 'Invalid onExists policy: ' + onExists, { op: 'unpack' });
        }
        const maxBytes = positiveInt(options.maxBytes === undefined ? DEFAULT_MAX_BYTES : options.maxBytes, 'maxBytes');
        const maxEntries = positiveInt(options.maxEntries === undefined ? DEFAULT_MAX_ENTRIES : options.maxEntries, 'maxEntries');
        const parsed = ns.path.parseSpec(spec, { trailing: true });
        const files = await ns.ioZipRead.readZip(input, { maxBytes, maxEntries });
        const { planned, skipped } = await planWrites(parsed.mount, parsed.path, files, onExists);
        const paths = [];
        for (let i = 0; i < planned.length; i++) {
            await j0.vfs.write(parsed.mount + ':' + planned[i].path, planned[i].bytes);
            paths.push(planned[i].path);
        }
        return { count: paths.length, skipped, paths };
    }

    ns.ioPack = Object.freeze({ pack, unpack });
})();