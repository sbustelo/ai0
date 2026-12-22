(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || typeof j0.ns !== 'function' || !j0.vfs) {
        return;
    }
    const ns = j0.ns('vfs.internal');
    const needs = ['errors', 'path', 'opId', 'mirrorJournal', 'mirrorSync', 'registry'];
    if (needs.some((name) => !ns[name]) || ns.mirror) {
        return;
    }

    const { VfsError } = ns.errors;
    const noop = () => {};
    const POLICIES = ['ask', 'remote', 'local', 'lww'];

    function checkDeps(near, far, onConflict) {
        if (!near || !near.caps || !near.caps.transactional || typeof near.batch !== 'function') {
            throw new VfsError('EUNSUPPORTED', 'mirror near backend must be transactional.', { op: 'mirror', unmet: ['transactional'] });
        }
        if (!far || !far.caps || !far.caps.rev || !far.caps.changes) {
            const unmet = [];
            if (!far || !far.caps || !far.caps.rev) {
                unmet.push('rev');
            }
            if (!far || !far.caps || !far.caps.changes) {
                unmet.push('changes');
            }
            throw new VfsError('EUNSUPPORTED', 'mirror far backend requires rev and changes.', { op: 'mirror', unmet });
        }
        if (typeof onConflict !== 'function' && !POLICIES.includes(onConflict)) {
            throw new TypeError('[vfs.mirror] Invalid onConflict policy.');
        }
    }

    function bindReconnect(env) {
        // @j0:io
        const onErr = (err) => {
            if (err && err.code === 'EOFFLINE') {
                return;
            }
            if (j0.logger && typeof j0.logger.warn === 'function') {
                j0.logger.warn('[vfs.mirror] Reconnect flush failed.', err);
            }
        };
        const onOnline = () => {
            env.suspended = false;
            ns.mirrorSync.flush(env).catch(onErr);
        };
        const onVis = () => {
            const doc = globalThis.document;
            if (!doc || doc.visibilityState === 'visible') {
                ns.mirrorSync.flush(env).catch(onErr);
            }
        };
        const hasWin = typeof globalThis.addEventListener === 'function';
        const doc = globalThis.document;
        if (hasWin) {
            globalThis.addEventListener('online', onOnline);
        }
        if (doc && typeof doc.addEventListener === 'function') {
            doc.addEventListener('visibilitychange', onVis);
        }
        return () => {
            if (hasWin && typeof globalThis.removeEventListener === 'function') {
                globalThis.removeEventListener('online', onOnline);
            }
            if (doc && typeof doc.removeEventListener === 'function') {
                doc.removeEventListener('visibilitychange', onVis);
            }
        };
    }

    function makeHooks() {
        return {
            mount: 'mirror', degraded: noop, changed: noop, conflict: noop,
            authRequired: noop, syncState: noop, syncing: noop, synced: noop, syncError: noop
        };
    }

    function makeEnv(options, states, hooks) {
        return {
            near: options.near,
            far: options.far,
            onConflict: options.onConflict === undefined ? 'ask' : options.onConflict,
            seed: Boolean(options.seed),
            maxBytes: options.maxBytes === undefined ? null : options.maxBytes,
            clientId: options.clientId || ns.opId.random8(),
            lockName: options.lockName || 'mirror',
            suspended: false,
            inFlight: null,
            hooks,
            genOpId: () => ns.opId.generate(hooks.mount),
            setState(path, state) {
                states.set(path, state);
                hooks.syncState(path, state);
            }
        };
    }

    function makeBackend(env, states, hooks) {
        const backend = {
            kind: 'mirror',
            caps: Object.freeze(Object.assign({}, env.near.caps)),
            probe: () => env.near.probe(),
            stat: (path) => env.near.stat(path),
            read: (path, as) => env.near.read(path, as),
            list: (dir, opts) => env.near.list(dir, opts),
            write: (path, data, opts = {}) => ns.mirrorJournal.enqueueWrite(env, ns.path.norm(path), data, opts),
            remove: (path, opts = {}) => ns.mirrorJournal.enqueueRemove(env, ns.path.norm(path, { trailing: true }), opts),
            flush: () => ns.mirrorSync.flush(env),
            resume() {
                env.suspended = false;
                return ns.mirrorSync.flush(env);
            },
            nodeState: (path) => states.get(ns.path.norm(path)) || 'synced',
            attach(given) {
                Object.assign(hooks, given || {});
                if (given && given.mount) {
                    env.lockName = given.mount;
                }
                return bindReconnect(env);
            }
        };
        if (typeof env.near.watch === 'function') {
            backend.watch = (cb) => env.near.watch(cb);
        }
        return Object.freeze(backend);
    }

    function create(options = {}) {
        const { near, far, onConflict = 'ask' } = options;
        checkDeps(near, far, onConflict);
        const states = new Map();
        const hooks = makeHooks();
        return makeBackend(makeEnv(options, states, hooks), states, hooks);
    }

    const syncApi = Object.freeze({
        state(spec) {
            const parsed = ns.path.parseSpec(spec);
            const entry = ns.registry.get(parsed.mount, 'sync.state');
            return typeof entry.backend.nodeState === 'function' ? entry.backend.nodeState(parsed.path) : 'synced';
        },
        flush(mount) {
            const entry = ns.registry.get(mount, 'sync.flush');
            if (typeof entry.backend.flush !== 'function') {
                throw new VfsError('EUNSUPPORTED', 'Mount is not a mirror.', { mount, op: 'sync.flush' });
            }
            return entry.backend.flush();
        }
    });

    ns.mirror = Object.freeze({ create });
    j0.vfs.mirror = create;
    j0.vfs.sync = syncApi;
})();