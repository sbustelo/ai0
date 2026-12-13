(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || typeof j0.ns !== 'function') {
        return;
    }
    const ns = j0.ns('vfs.internal');
    const needs = ['errors', 'idbTx', 'idbOps', 'idbChannel'];
    if (needs.some((name) => !ns[name]) || (ns.backends && ns.backends.idb)) {
        return;
    }

    const { wrap } = ns.errors;
    const { openDb, transact, request } = ns.idbTx;

    function opener(name) {
        let pending = null;
        const reset = () => {
            pending = null;
        };
        return function open() {
            if (pending === null) {
                pending = openDb(name).then((db) => {
                    db.onversionchange = () => {
                        db.close();
                        reset();
                    };
                    db.onclose = reset;
                    return db;
                }, (err) => {
                    reset();
                    throw err;
                });
            }
            return pending;
        };
    }

    async function probe(open) {
        try {
            const db = await open();
            await transact(db, ['sys'], 'readwrite', async (tx) => {
                const sys = tx.objectStore('sys');
                await request(sys.put({ key: 'probe', value: 1 }));
                await request(sys.delete('probe'));
            });
            return { ok: true };
        } catch (err) {
            return { ok: false, reason: String((err && (err.reason || err.name)) || 'idb-error') };
        }
    }

    function maxValueOf(options) {
        const value = options.maxValueBytes;
        if (value === undefined || value === null) {
            return null;
        }
        if (!Number.isInteger(value) || value < 1) {
            throw new TypeError('[vfs.idb] maxValueBytes must be null or a positive integer.');
        }
        return value;
    }

    function channelFactory(options) {
        const given = options.channel;
        if (given === undefined) {
            return ns.idbChannel.defaultFactory();
        }
        if (given !== null && typeof given !== 'function') {
            throw new TypeError('[vfs.idb] channel must be a function, null or undefined.');
        }
        return given;
    }

    function capsOf(maxValueBytes, canWatch) {
        return Object.freeze({
            sync: false, binary: true, rev: true, changes: false, persistent: true, ssr: false, mtime: true,
            caseSensitive: true, emptyDirs: false, transactional: true, watch: canWatch, move: false,
            maxValueBytes, maxTotalBytes: null
        });
    }

    function guard(op, fn) {
        return async (path, ...rest) => {
            try {
                return await fn(path, ...rest);
            } catch (err) {
                throw wrap(err, { op, path: typeof path === 'string' ? path : '' });
            }
        };
    }

    // One database per mount. Quota is the browser's: maxTotalBytes stays null and a full disk raises EQUOTA.
    function idb(options) {
        const o = options || {};
        if (typeof o.db !== 'string' || o.db === '') {
            throw new TypeError('[vfs.idb] db must be a non-empty string.');
        }
        const factory = channelFactory(o);
        const events = factory === null ? null : ns.idbChannel.create(factory, 'j0-vfs:' + o.db);
        const open = opener(o.db);
        const announce = events === null ? () => false : events.post;
        const env = { open, announce, maxValueBytes: maxValueOf(o) };
        const call = (op) => guard(op, (...args) => ns.idbOps[op](env, ...args));
        const backend = {
            caps: capsOf(env.maxValueBytes, events !== null),
            probe: () => probe(open),
            stat: call('stat'),
            read: call('read'),
            write: call('write'),
            remove: call('remove'),
            list: call('list'),
            batch: call('batch')
        };
        if (events !== null) {
            backend.watch = events.watch;
        }
        return Object.freeze(backend);
    }

    ns.backends = ns.backends || Object.create(null);
    ns.backends.idb = idb;
})();