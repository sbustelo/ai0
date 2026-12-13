(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || typeof j0.ns !== 'function' || !j0.vfs) {
        return;
    }
    const ns = j0.ns('vfs.internal');
    if (!ns.errors || !ns.path || !ns.codec || !ns.hash || !ns.remoteHttp || ns.remote) {
        return;
    }

    const { VfsError } = ns.errors;
    const DEFAULT_CAPS = {
        sync: false,
        binary: true,
        rev: true,
        changes: false,
        persistent: true,
        ssr: false,
        mtime: true,
        caseSensitive: true,
        emptyDirs: false,
        transactional: false,
        watch: false,
        move: false,
        maxValueBytes: null,
        maxTotalBytes: null
    };

    function pickDefined(obj) {
        const out = {};
        Object.keys(obj).forEach((key) => {
            if (obj[key] !== undefined) {
                out[key] = obj[key];
            }
        });
        return out;
    }

    function create(options = {}) {
        if (!options || typeof options !== 'object') {
            throw new TypeError('[vfs.remote] Options object is required.');
        }
        const transport = options.transport || ns.remoteHttp.create(options);
        if (!transport || typeof transport.call !== 'function') {
            throw new TypeError('[vfs.remote] transport must expose call(op, args, body).');
        }
        const channel = typeof options.channel === 'string' && options.channel !== '' ? options.channel : 'default';
        const caps = Object.freeze(Object.assign({}, DEFAULT_CAPS, options.caps || {}));

        async function stat(path) {
            const p = ns.path.norm(path);
            const reply = await transport.call('stat', { channel, path: p });
            return reply.data;
        }

        async function read(path, as = 'text') {
            const p = ns.path.norm(path);
            const ctx = { op: 'read', path: p };
            const reply = await transport.call('read', { channel, path: p });
            if (reply.data === null) {
                return null;
            }
            const bytes = reply.body instanceof Uint8Array ? reply.body : new Uint8Array(0);
            const data = ns.codec.fromBytes(bytes, reply.data.mime, as, ctx);
            return { data, stat: reply.data };
        }

        async function write(path, data, opts = {}) {
            const p = ns.path.norm(path);
            const ctx = { op: 'write', path: p };
            if (opts.ifRev !== undefined && !caps.rev) {
                throw new VfsError('EUNSUPPORTED', 'Backend does not support revisions.', Object.assign({ unmet: ['rev'] }, ctx));
            }
            const encoded = await ns.codec.toBytesAsync(data, opts.mime, ctx);
            const meta = ns.codec.cleanMeta(opts.meta, ctx);
            const args = pickDefined({
                channel,
                path: p,
                ifRev: opts.ifRev,
                mime: encoded.mime,
                meta,
                opId: opts.opId,
                alg: 'crc32',
                checksum: ns.hash.crc32Hex(encoded.bytes)
            });
            const reply = await transport.call('write', args, encoded.bytes);
            return reply.data;
        }

        async function remove(path, opts = {}) {
            const p = ns.path.norm(path, { trailing: true });
            const ctx = { op: 'remove', path: p };
            if (opts.recursive && opts.ifRev !== undefined) {
                throw new VfsError('EINVAL', 'recursive remove cannot carry ifRev.', ctx);
            }
            if (opts.ifRev !== undefined && !caps.rev) {
                throw new VfsError('EUNSUPPORTED', 'Backend does not support revisions.', Object.assign({ unmet: ['rev'] }, ctx));
            }
            const args = pickDefined({ channel, path: p, ifRev: opts.ifRev, recursive: opts.recursive, opId: opts.opId });
            const reply = await transport.call('remove', args);
            return typeof reply.data === 'number' ? reply.data : 0;
        }

        async function list(dir, opts = {}) {
            const p = ns.path.norm(dir, { trailing: true });
            const ctx = { op: 'list', path: p };
            if (opts.since !== undefined && !caps.changes) {
                throw new VfsError('EUNSUPPORTED', 'Backend does not support change feeds.', Object.assign({ unmet: ['changes'] }, ctx));
            }
            const args = pickDefined({
                channel,
                path: p,
                cursor: opts.cursor,
                limit: opts.limit,
                since: opts.since,
                recursive: opts.recursive,
                hidden: opts.hidden
            });
            const reply = await transport.call('list', args);
            return reply.data;
        }

        return Object.freeze({ kind: 'remote', caps, probe: () => ({ ok: true }), stat, read, write, remove, list });
    }

    ns.remote = Object.freeze({ create });
    ns.backends.remote = create;
    j0.vfs.remote = create;
})();