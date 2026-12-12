(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || typeof j0.ns !== 'function') {
        return;
    }
    const ns = j0.ns('vfs.internal');
    if (!ns.errors || !ns.path || !ns.registry || !ns.events || ns.ops) {
        return;
    }

    const { VfsError, wrap } = ns.errors;
    // Infrastructure failures raise storage-error. Logical ones (conflict, shape, validation) do not.
    const INFRA = new Set(['EQUOTA', 'EIO', 'EPERM', 'ECORRUPT', 'EOFFLINE', 'EINTEGRITY', 'EPROTOCOL']);

    function annotate(err, ctx) {
        const out = wrap(err, ctx);
        out.mount = out.mount || ctx.mount;
        out.path = out.path || ctx.path;
        out.op = out.op || ctx.op;
        return out;
    }

    async function resolve(spec, op, parseOptions) {
        const parsed = ns.path.parseSpec(spec, parseOptions);
        const ctx = { mount: parsed.mount, path: parsed.path, op };
        const entry = ns.registry.get(parsed.mount, op);
        await entry.ready;
        if (entry.state !== 'ok') {
            const message = 'Mount "' + ctx.mount + '" is unavailable: ' + entry.reason + '.';
            throw new VfsError('EUNSUPPORTED', message, Object.assign({ unmet: ['available'], reason: entry.reason }, ctx));
        }
        return { entry, ctx };
    }

    async function run(target, args) {
        const { entry, ctx } = target;
        try {
            return await entry.backend[ctx.op](...args);
        } catch (err) {
            const out = annotate(err, ctx);
            if (INFRA.has(out.code)) {
                ns.events.storageError(out, ctx);
            }
            throw out;
        }
    }

    function guardReserved(ctx) {
        if (ctx.path === '/.j0' || ctx.path.startsWith('/.j0/')) {
            throw new VfsError('EPERM', 'Path is reserved for the VFS: ' + ctx.path, ctx);
        }
    }

    async function stat(spec) {
        const target = await resolve(spec, 'stat');
        return run(target, [target.ctx.path]);
    }

    async function read(spec, as = 'text', options) {
        const target = await resolve(spec, 'read');
        const res = await run(target, [target.ctx.path, as]);
        if (res === null) {
            return null;
        }
        return options && options.withStat === true ? res : res.data;
    }

    async function write(spec, data, options) {
        const target = await resolve(spec, 'write');
        guardReserved(target.ctx);
        const o = options || {};
        const stat = await run(target, [target.ctx.path, data, { ifRev: o.ifRev, mime: o.mime, meta: o.meta }]);
        ns.events.changed(target.ctx.mount, target.ctx.path, 'write', 'local');
        return { stat, receipt: null };
    }

    async function remove(spec, options) {
        const target = await resolve(spec, 'remove', { trailing: true });
        guardReserved(target.ctx);
        const o = options || {};
        const count = await run(target, [target.ctx.path, { ifRev: o.ifRev, recursive: o.recursive }]);
        if (count > 0) {
            ns.events.changed(target.ctx.mount, target.ctx.path, 'remove', 'local');
        }
        return count;
    }

    async function list(spec, options) {
        const target = await resolve(spec, 'list', { trailing: true });
        const o = options || {};
        const page = { cursor: o.cursor, limit: o.limit, since: o.since, recursive: o.recursive, hidden: o.hidden };
        return run(target, [target.ctx.path, page]);
    }

    ns.ops = Object.freeze({ stat, read, write, remove, list });
})();