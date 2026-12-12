/*! j0 compiled */
;
/* === SOURCE: j0010-kernel.js === */
(function () {
    'use strict';

    const root = typeof globalThis !== 'undefined'
        ? globalThis
        : (typeof window !== 'undefined' ? window : (typeof self !== 'undefined' ? self : {}));

    root.j0 = root.j0 || {};
    const j0 = root.j0;

    if (j0.bus && j0.registry) {
        return;
    }

    class EventChannel {
        constructor(name = 'global') {
            this.name = name;
            this._handlers = new Map();
        }

        emit(action, payload = {}) {
            if (j0.QA && j0.bus && j0.bus.schema) {
                const contract = j0.bus.schema[action];
                if (contract) {
                    for (const [key, expectedType] of Object.entries(contract)) {
                        const actualType = typeof payload[key];
                        if (actualType !== expectedType) {
                            const msg = '[j0:bus:schema] Invalid payload on \'' + action + '\': \'' + key + '\' must be \'' + expectedType + '\', got \'' + actualType + '\'.';
                            j0.logger.error(msg);
                            throw new Error(msg);
                        }
                    }
                }
            }

            const set = this._handlers.get(action);
            if (!set || set.size === 0) {
                return;
            }

            new Set(set).forEach((fn) => {
                try {
                    fn(payload);
                } catch (err) {
                    const preview = fn.toString().substring(0, 60) + '...';
                    j0.logger.error('[j0:bus] Handler crash on \'' + this.name + ':' + action + '\' (' + preview + ')', err);
                    if (action !== 'j0:error' && j0.bus) {
                        j0.bus.emit('j0:error', { channel: this.name, action, error: String(err && err.message ? err.message : err) });
                    }
                }
            });
        }

        on(action, handler) {
            if (typeof handler !== 'function') {
                return () => {};
            }
            if (!this._handlers.has(action)) {
                this._handlers.set(action, new Set());
            }
            this._handlers.get(action).add(handler);
            return () => {
                this.off(action, handler);
            };
        }

        off(action, handler) {
            const set = this._handlers.get(action);
            if (!set) {
                return;
            }
            set.delete(handler);
            if (set.size === 0) {
                this._handlers.delete(action);
            }
        }

        once(action, handler) {
            const wrapper = (payload) => {
                this.off(action, wrapper);
                handler(payload);
            };
            return this.on(action, wrapper);
        }
    }

    const MAX_LOG_ENTRIES = 200;
    const logEntries = [];

    function recordLog(level, msg, data) {
        const entry = { level, msg: String(msg), data: data ?? null, ts: Date.now() };
        logEntries.push(entry);
        if (logEntries.length > MAX_LOG_ENTRIES) {
            logEntries.shift();
        }
        if (j0.bus && level !== 'silent') {
            j0.bus.emit('j0:log', { level, msg: entry.msg });
        }
        return entry;
    }

    j0.EventChannel = EventChannel;
    j0.bus = j0.bus || new EventChannel('global');
    j0.bus.schema = j0.bus.schema || {};
    j0.registry = j0.registry || new Map();

    j0.logger = j0.logger || {
        log(msg, data) {
            recordLog('info', msg, data);
            if (j0.QA || j0.env === 'local') {
                console.log('[j0] ' + msg, data ?? '');
            }
        },
        warn(msg, data) {
            recordLog('warn', msg, data);
            console.warn('[j0:warn] ' + msg, data ?? '');
        },
        error(msg, data) {
            recordLog('error', msg, data);
            console.error('[j0:error] ' + msg, data ?? '');
        },
        history() {
            return logEntries.slice();
        },
        clear() {
            logEntries.length = 0;
        }
    };

    j0.register = (name, instance) => {
        j0.registry.set(name, instance);
        j0.bus.emit('j0:module:registered', { name });
        return instance;
    };

    j0.get = (name) => j0.registry.get(name) ?? null;
    j0.has = (name) => j0.registry.has(name);

    j0.bus.schema['j0:module:registered'] = { name: 'string' };
    j0.bus.schema['j0:module:failed'] = { name: 'string', reason: 'string' };
    j0.bus.schema['j0:error'] = { channel: 'string', action: 'string', error: 'string' };
    j0.bus.schema['j0:log'] = { level: 'string', msg: 'string' };
})();
;
/* === SOURCE: j0015-lifecycle.js === */
// PATH: j0/src/0010-kernel/j0015-lifecycle.js
(function () {
    'use strict';

    const root = typeof globalThis !== 'undefined' ? globalThis : {};
    const j0 = root.j0;
    if (!j0 || !j0.bus || !j0.registry || typeof j0.when === 'function') {
        return;
    }

    const states = new Map();
    const waiters = new Set();

    j0.registry.forEach(function (_val, name) {
        states.set(name, 'ready');
    });

    function collectDeps(deps) {
        const out = {};
        for (let i = 0; i < deps.length; i++) {
            out[deps[i]] = j0.get(deps[i]);
        }
        return out;
    }

    function evaluateWaiter(entry) {
        if (entry.done) {
            return;
        }
        for (let i = 0; i < entry.deps.length; i++) {
            const name = entry.deps[i];
            if (states.get(name) === 'failed') {
                entry.done = true;
                waiters.delete(entry);
                if (typeof entry.onFail === 'function') {
                    entry.onFail({ name: name, reason: 'failed' });
                }
                return;
            }
            if (states.get(name) !== 'ready' && !j0.has(name)) {
                return;
            }
        }
        entry.done = true;
        waiters.delete(entry);
        entry.onReady(collectDeps(entry.deps));
    }

    function flushWaiters() {
        Array.from(waiters).forEach(evaluateWaiter);
    }

    function markReady(payload) {
        if (payload && typeof payload.name === 'string') {
            states.set(payload.name, 'ready');
            flushWaiters();
        }
    }

    j0.bus.on('j0:module:registered', markReady);
    j0.bus.on('j0:service:provided', markReady);

    j0.fail = function (name, reason) {
        if (typeof name !== 'string' || name === '') {
            return;
        }
        const msg = String(reason || 'failed');
        states.set(name, 'failed');
        j0.bus.emit('j0:module:failed', { name: name, reason: msg });
        flushWaiters();
    };

    j0.when = function (deps, onReady, onFail) {
        const list = Array.isArray(deps) ? deps.filter(Boolean) : (deps ? [String(deps)] : []);
        if (typeof onReady !== 'function') {
            return function () {};
        }
        const entry = { deps: list, onReady: onReady, onFail: onFail || null, done: false };
        waiters.add(entry);
        evaluateWaiter(entry);
        return function () {
            entry.done = true;
            waiters.delete(entry);
        };
    };

    j0.scope = function () {
        const cleanups = [];
        let disposed = false;

        function add(fn) {
            if (typeof fn !== 'function') {
                return fn;
            }
            if (disposed) {
                fn();
                return fn;
            }
            cleanups.push(fn);
            return fn;
        }

        return {
            add: add,
            // @ai0-audit-ignore-next-line: dynamic-bus-event (j0.scope generic bus wrapper)
            on: function (action, handler) { return add(j0.bus.on(action, handler)); },
            // @ai0-audit-ignore-next-line: dynamic-bus-event (j0.scope generic bus wrapper)
            once: function (action, handler) { return add(j0.bus.once(action, handler)); },
            when: function (deps, onReady, onFail) { return add(j0.when(deps, onReady, onFail)); },
            dispose: function () {
                if (disposed) {
                    return;
                }
                disposed = true;
                while (cleanups.length > 0) {
                    const fn = cleanups.pop();
                    try {
                        fn();
                    } catch (err) {
                        j0.logger.error('[j0:scope] Dispose error', err);
                    }
                }
            }
        };
    };
})();
;
/* === SOURCE: j0005-vfs-cookie.js === */
// PATH: j0/src/0100-vfs/j0005-vfs-cookie.js
(function () {
    'use strict';

    if (!globalThis.j0) {
        return;
    }

    const j0 = globalThis.j0;

    function readUiCookie(uiSyncMap) {
        if (typeof document === 'undefined') {
            return {};
        }
        const match = document.cookie.match(/(?:^|;\s*)j0_ui=([^;]+)/);
        if (!match) {
            return {};
        }
        const decoded = decodeURIComponent(match[1]);
        const state = {};
        decoded.split('|').forEach((pair) => {
            const idx = pair.indexOf(':');
            if (idx <= 0) {
                return;
            }
            const shortKey = pair.slice(0, idx);
            const rawVal = pair.slice(idx + 1);
            uiSyncMap.forEach((spec, fullKey) => {
                if (spec.shortKey === shortKey) {
                    state[fullKey] = spec.decode(rawVal);
                }
            });
        });
        return state;
    }

    function writeUiCookie(uiSyncMap, getFn) {
        if (typeof document === 'undefined') {
            return;
        }
        const parts = [];
        uiSyncMap.forEach((spec, fullKey) => {
            const val = getFn(fullKey, null);
            if (val !== null) {
                const encoded = spec.encode(val);
                if (encoded !== null && encoded !== undefined && encoded !== '') {
                    parts.push(spec.shortKey + ':' + encoded);
                }
            }
        });
        const base = j0.basePath || '/';
        const maxAge = parts.length > 0 ? 31536000 : 0;
        const attrs = [
            'j0_ui=' + encodeURIComponent(parts.join('|')),
            'path=' + base,
            'max-age=' + maxAge,
            'SameSite=Lax'
        ];
        document.cookie = attrs.join('\x3b ');
    }

    j0._vfsCookie = {
        read: readUiCookie,
        write: writeUiCookie
    };
})();
;
/* === SOURCE: j0010-vfs-core.js === */
// PATH: j0/src/0100-vfs/j0010-vfs-core.js
(function () {
    'use strict';

    if (!globalThis.j0 || !globalThis.j0.register || !globalThis.j0.bus) {
        return;
    }
    if (globalThis.j0.vfs && globalThis.j0.vfs.kv) {
        return;
    }

    const j0 = globalThis.j0;
    const drivers = new Map();
    const uiSyncMap = new Map();
    const memoryFallback = new Map();
    let activeMode = 'local';

    function reconcileUiSync() {
        const cookieHelper = j0._vfsCookie;
        if (!cookieHelper) {
            return;
        }
        const cookieValues = cookieHelper.read(uiSyncMap);
        Object.entries(cookieValues).forEach(([fullKey, val]) => {
            if (kv.get(fullKey, null) !== val) {
                try {
                    globalThis.localStorage.setItem(fullKey, String(val));
                } catch (e) {
                    memoryFallback.set(fullKey, String(val));
                }
            }
        });
    }

    function syncCookie() {
        if (j0._vfsCookie) {
            j0._vfsCookie.write(uiSyncMap, (k, d) => kv.get(k, d));
        }
    }

    function probePersistence() {
        try {
            const probeKey = '__j0_vfs_probe__';
            globalThis.localStorage.setItem(probeKey, '1');
            globalThis.localStorage.removeItem(probeKey);
            return true;
        } catch (e) {
            return false;
        }
    }

    const kv = {
        get(key, defaultValue = null, maxAgeMs = 0) {
            try {
                if (maxAgeMs > 0) {
                    const tsRaw = globalThis.localStorage.getItem('__j0t_' + key);
                    if (tsRaw && Date.now() - parseInt(tsRaw, 10) > maxAgeMs) {
                        kv.remove(key);
                        return defaultValue;
                    }
                }
                const val = globalThis.localStorage.getItem(key);
                return val !== null ? val : defaultValue;
            } catch (e) {
                return memoryFallback.has(key) ? memoryFallback.get(key) : defaultValue;
            }
        },

        set(key, value, options = {}) {
            const strVal = String(value);
            let persisted = true;
            try {
                globalThis.localStorage.setItem(key, strVal);
                globalThis.localStorage.setItem('__j0t_' + key, String(Date.now()));
            } catch (e) {
                persisted = false;
                memoryFallback.set(key, strVal);
                const reason = String((e && e.message) || e || 'storage-write-failed');
                if (e && (e.name === 'QuotaExceededError' || e.code === 22)) {
                    j0.bus.emit('j0:vfs:quota-exceeded', { key });
                }
                j0.bus.emit('j0:vfs:storage-error', { scope: 'kv', key, reason });
            }
            if (options.profile === 'ui-sync' || uiSyncMap.has(key)) {
                syncCookie();
            }
            j0.bus.emit('j0:vfs:changed', { scope: 'kv', key });
            return persisted;
        },

        remove(key) {
            try {
                globalThis.localStorage.removeItem(key);
                globalThis.localStorage.removeItem('__j0t_' + key);
            } catch (e) {
                memoryFallback.delete(key);
            }
            if (uiSyncMap.has(key)) {
                syncCookie();
            }
            j0.bus.emit('j0:vfs:changed', { scope: 'kv', key });
        }
    };

    const vfs = {
        kv,
        get: (key, def = null, maxAgeMs = 0) => kv.get(key, def, maxAgeMs),
        set: (key, val, opts = {}) => kv.set(key, val, opts),
        remove: (key) => kv.remove(key),

        registerUiSync(key, spec) {
            if (!key || !spec || !spec.shortKey) {
                return;
            }
            uiSyncMap.set(key, {
                shortKey: String(spec.shortKey),
                encode: typeof spec.encode === 'function' ? spec.encode : (v) => String(v),
                decode: typeof spec.decode === 'function' ? spec.decode : (v) => String(v)
            });
            reconcileUiSync();
        },

        registerDriver(name, driver) {
            drivers.set(name, driver);
            j0.bus.emit('j0:vfs:driver-registered', { name });
        },

        getDriver(name) {
            return drivers.get(name) ?? null;
        },

        isPersistent() {
            return probePersistence();
        },

        mode() {
            return activeMode;
        },

        setMode(nextMode) {
            if (activeMode === nextMode) {
                return;
            }
            activeMode = nextMode;
            j0.bus.emit('j0:vfs:mode-changed', { mode: activeMode });
        }
    };

    j0.bus.schema['j0:vfs:changed'] = { scope: 'string', key: 'string' };
    j0.bus.schema['j0:vfs:quota-exceeded'] = { key: 'string' };
    j0.bus.schema['j0:vfs:storage-error'] = { scope: 'string', key: 'string', reason: 'string' };
    j0.bus.schema['j0:vfs:driver-registered'] = { name: 'string' };
    j0.bus.schema['j0:vfs:mode-changed'] = { mode: 'string' };

    j0.vfs = vfs;
    j0.register('vfs', vfs);
})();
;
/* === SOURCE: j0018-vfs-idb-base.js === */
// PATH: j0/src/0100-vfs/j0018-vfs-idb-base.js
(function () {
    'use strict';

    if (!globalThis.j0) {
        return;
    }

    const DB_NAME = 'j0_vfs_store_v1';
    const DB_VERSION = 1;
    const STORE_BLOBS = 'blobs';
    const STORE_DOCS = 'docs';
    let dbPromise = null;

    function openDb() {
        if (dbPromise) {
            return dbPromise;
        }
        dbPromise = new Promise((resolve, reject) => {
            if (!globalThis.indexedDB) {
                reject(new Error('IndexedDB unavailable'));
                return;
            }
            const req = globalThis.indexedDB.open(DB_NAME, DB_VERSION);
            req.onupgradeneeded = (ev) => {
                const db = ev.target.result;
                if (!db.objectStoreNames.contains(STORE_BLOBS)) {
                    db.createObjectStore(STORE_BLOBS, { keyPath: 'hash' });
                }
                if (!db.objectStoreNames.contains(STORE_DOCS)) {
                    const docsStore = db.createObjectStore(STORE_DOCS, { keyPath: 'pk' });
                    docsStore.createIndex('by_collection', 'collection', { unique: false });
                }
            };
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
        });
        return dbPromise;
    }

    async function hashBlob(blob) {
        const buf = await blob.arrayBuffer();
        if (globalThis.crypto && globalThis.crypto.subtle) {
            const digest = await globalThis.crypto.subtle.digest('SHA-256', buf);
            return Array.from(new Uint8Array(digest))
                .map((b) => b.toString(16).padStart(2, '0'))
                .join('');
        }
        const bytes = new Uint8Array(buf);
        let h = 2166136261;
        for (let i = 0; i < bytes.length; i++) {
            h ^= bytes[i];
            h = Math.imul(h, 16777619);
        }
        return 'fnv1a_' + (h >>> 0).toString(16).padStart(8, '0') + '_' + bytes.length;
    }

    globalThis.j0._vfsIdbBase = {
        STORE_BLOBS,
        STORE_DOCS,
        openDb,
        hashBlob
    };
})();
;
/* === SOURCE: j0020-vfs-idb.js === */
// PATH: j0/src/0100-vfs/j0020-vfs-idb.js
(function () {
    'use strict';

    if (!globalThis.j0 || !globalThis.j0.vfs || !globalThis.j0._vfsIdbBase) {
        return;
    }

    const { STORE_BLOBS, STORE_DOCS, openDb, hashBlob } = globalThis.j0._vfsIdbBase;

    const idbDriver = {
        async putBlob(blob) {
            const hash = await hashBlob(blob);
            const db = await openDb();
            return new Promise((resolve, reject) => {
                const tx = db.transaction(STORE_BLOBS, 'readwrite');
                const store = tx.objectStore(STORE_BLOBS);
                const check = store.get(hash);
                check.onsuccess = () => {
                    if (!check.result) {
                        store.put({
                            hash,
                            blob,
                            type: blob.type || 'application/octet-stream',
                            size: blob.size || 0,
                            createdAt: Date.now()
                        });
                    }
                };
                tx.oncomplete = () => resolve(hash);
                tx.onerror = () => reject(tx.error);
            });
        },

        async getBlob(hash) {
            const db = await openDb();
            return new Promise((resolve, reject) => {
                const tx = db.transaction(STORE_BLOBS, 'readonly');
                const req = tx.objectStore(STORE_BLOBS).get(hash);
                req.onsuccess = () => resolve(req.result ? req.result.blob : null);
                req.onerror = () => reject(req.error);
            });
        },

        async removeBlob(hash) {
            const db = await openDb();
            return new Promise((resolve, reject) => {
                const tx = db.transaction(STORE_BLOBS, 'readwrite');
                tx.objectStore(STORE_BLOBS).delete(hash);
                tx.oncomplete = () => resolve(true);
                tx.onerror = () => reject(tx.error);
            });
        },

        async listBlobs() {
            const db = await openDb();
            return new Promise((resolve, reject) => {
                const tx = db.transaction(STORE_BLOBS, 'readonly');
                const req = tx.objectStore(STORE_BLOBS).getAllKeys();
                req.onsuccess = () => resolve(req.result || []);
                req.onerror = () => reject(req.error);
            });
        },

        async listDocs(collection) {
            const db = await openDb();
            return new Promise((resolve, reject) => {
                const tx = db.transaction(STORE_DOCS, 'readonly');
                const idx = tx.objectStore(STORE_DOCS).index('by_collection');
                const req = idx.getAll(IDBKeyRange.only(collection));
                req.onsuccess = () => {
                    const rows = (req.result || []).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
                    resolve(rows);
                };
                req.onerror = () => reject(req.error);
            });
        },

        async getDoc(collection, id) {
            const db = await openDb();
            return new Promise((resolve, reject) => {
                const tx = db.transaction(STORE_DOCS, 'readonly');
                const req = tx.objectStore(STORE_DOCS).get(`${collection}:${id}`);
                req.onsuccess = () => resolve(req.result || null);
                req.onerror = () => reject(req.error);
            });
        },

        async saveDoc(collection, doc) {
            const db = await openDb();
            const record = {
                pk: `${collection}:${doc.id}`,
                collection,
                id: doc.id,
                title: doc.title || 'Untitled',
                preview: doc.preview || '',
                meta: doc.meta || {},
                data: doc.data ?? null,
                blobs: Array.isArray(doc.blobs) ? doc.blobs : [],
                updatedAt: doc.updatedAt || Date.now(),
                dirty: Boolean(doc.dirty)
            };
            return new Promise((resolve, reject) => {
                const tx = db.transaction(STORE_DOCS, 'readwrite');
                tx.objectStore(STORE_DOCS).put(record);
                tx.oncomplete = () => resolve(record);
                tx.onerror = () => reject(tx.error);
            });
        },

        async removeDoc(collection, id) {
            const db = await openDb();
            return new Promise((resolve, reject) => {
                const tx = db.transaction(STORE_DOCS, 'readwrite');
                tx.objectStore(STORE_DOCS).delete(`${collection}:${id}`);
                tx.oncomplete = () => resolve(true);
                tx.onerror = () => reject(tx.error);
            });
        }
    };

    globalThis.j0.vfs.registerDriver('idb', idbDriver);
})();
;
/* === SOURCE: j0030-vfs-docs.js === */
// PATH: j0/src/0100-vfs/j0030-vfs-docs.js
(function () {
    'use strict';

    if (!globalThis.j0 || !globalThis.j0.vfs || !globalThis.j0.bus) {
        return;
    }

    const j0 = globalThis.j0;
    const vfs = j0.vfs;
    const memBlobs = new Map();
    const memDocs = new Map();

    function localDriver() {
        return vfs.getDriver('idb');
    }

    function remoteDriver() {
        return vfs.mode() === 'hybrid-sync' ? vfs.getDriver('remote') : null;
    }

    function generateId() {
        if (globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function') {
            return globalThis.crypto.randomUUID();
        }
        return 'doc_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
    }



    vfs.blobs = {
        async put(blob) {
            const idb = localDriver();
            const hash = idb ? await idb.putBlob(blob) : ('mem_' + Date.now() + '_' + memBlobs.size);
            if (!idb) {
                memBlobs.set(hash, blob);
                j0.bus.emit('j0:vfs:storage-error', { scope: 'blobs', key: hash, reason: 'idb-unavailable' });
            }
            j0.bus.emit('j0:vfs:changed', { scope: 'blobs', key: hash });
            return hash;
        },

        async get(hash) {
            const idb = localDriver();
            if (idb) {
                return idb.getBlob(hash);
            }
            return memBlobs.get(hash) ?? null;
        },

        async has(hash) {
            return (await vfs.blobs.get(hash)) !== null;
        },

        async remove(hash) {
            const idb = localDriver();
            const ok = idb ? await idb.removeBlob(hash) : memBlobs.delete(hash);
            j0.bus.emit('j0:vfs:changed', { scope: 'blobs', key: hash });
            return ok;
        },

        async list() {
            const idb = localDriver();
            return idb ? idb.listBlobs() : Array.from(memBlobs.keys());
        }
    };

    vfs.docs = {
        async list(collection = 'default') {
            const idb = localDriver();
            const localList = idb
                ? await idb.listDocs(collection)
                : Array.from(memDocs.values()).filter((d) => d.collection === collection);

            const remote = remoteDriver();
            if (!remote) {
                return localList;
            }
            return remote.mergeList(collection, localList);
        },

        async get(collection, id) {
            const idb = localDriver();
            const localDoc = idb ? await idb.getDoc(collection, id) : (memDocs.get(`${collection}:${id}`) ?? null);
            const remote = remoteDriver();
            if (localDoc || !remote) {
                return localDoc;
            }
            const fetched = await remote.get(collection, id);
            if (fetched && idb) {
                await idb.saveDoc(collection, Object.assign({}, fetched, { dirty: false }));
            }
            return fetched;
        },

        async save(collection, doc) {
            const id = doc.id || generateId();
            const remote = remoteDriver();
            const draft = Object.assign({}, doc, {
                id,
                updatedAt: Date.now(),
                dirty: Boolean(remote)
            });

            const idb = localDriver();
            const saved = idb
                ? await idb.saveDoc(collection, draft)
                : (() => {
                    memDocs.set(`${collection}:${id}`, Object.assign({ collection }, draft));
                    j0.bus.emit('j0:vfs:storage-error', {
                        scope: 'docs',
                        key: `${collection}:${id}`,
                        reason: 'idb-unavailable'
                    });
                    return memDocs.get(`${collection}:${id}`);
                })();

            j0.bus.emit('j0:vfs:changed', { scope: 'docs', key: `${collection}:${id}` });

            if (remote) {
                remote.push(collection, saved).catch((err) => {
                    if (!err || !err._vfsEmitted) {
                        j0.bus.emit('j0:vfs:sync-error', { message: String((err && err.message) || err) });
                    }
                });
            }
            return saved;
        },

        async remove(collection, id) {
            const idb = localDriver();
            if (idb) {
                await idb.removeDoc(collection, id);
            } else {
                memDocs.delete(`${collection}:${id}`);
            }
            j0.bus.emit('j0:vfs:changed', { scope: 'docs', key: `${collection}:${id}` });

            const remote = remoteDriver();
            if (remote) {
                await remote.remove(collection, id);
            }
            return true;
        }
    };
})();
;
/* === SOURCE: j0035-vfs-io.js === */
// PATH: j0/src/0100-vfs/j0035-vfs-io.js
(function () {
    'use strict';

    if (!globalThis.j0 || !globalThis.j0.vfs || !globalThis.j0.vfs.docs) {
        return;
    }

    const vfs = globalThis.j0.vfs;

    function generateId() {
        if (globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function') {
            return globalThis.crypto.randomUUID();
        }
        return 'doc_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
    }

    function blobToDataUrl(blob) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result));
            reader.onerror = () => reject(reader.error);
            reader.readAsDataURL(blob);
        });
    }

    vfs.docs.exportJson = async function (collection, id) {
        const doc = await vfs.docs.get(collection, id);
        if (!doc) {
            return null;
        }
        const embeddedBlobs = {};
        for (const hash of (doc.blobs || [])) {
            const blob = await vfs.blobs.get(hash);
            if (blob) {
                embeddedBlobs[hash] = await blobToDataUrl(blob);
            }
        }
        return { version: 1, collection, doc, blobs: embeddedBlobs };
    };

    vfs.docs.importJson = async function (collection, payload) {
        const parsed = typeof payload === 'string' ? JSON.parse(payload) : payload;
        if (!parsed || !parsed.doc) {
            throw new Error('Invalid VFS document payload.');
        }
        const hashMap = {};
        if (parsed.blobs && typeof parsed.blobs === 'object') {
            for (const [oldHash, dataUrl] of Object.entries(parsed.blobs)) {
                const res = await fetch(String(dataUrl));
                const blob = await res.blob();
                hashMap[oldHash] = await vfs.blobs.put(blob);
            }
        }
        const remappedBlobs = (parsed.doc.blobs || []).map((h) => hashMap[h] || h);
        return vfs.docs.save(collection, Object.assign({}, parsed.doc, {
            id: parsed.doc.id || generateId(),
            blobs: remappedBlobs
        }));
    };

    vfs.docs.syncOrphans = async function (collection = 'default') {
        const allHashes = await vfs.blobs.list();
        const docs = await vfs.docs.list(collection);
        const used = new Set();
        docs.forEach((d) => (d.blobs || []).forEach((h) => used.add(h)));
        return allHashes.filter((h) => !used.has(h));
    };
})();
;
/* === SOURCE: j0010-store.js === */
(function () {
    'use strict';

    const root = typeof globalThis !== 'undefined' ? globalThis : {};
    if (typeof document === 'undefined') {
        return;
    }

    const SPRITE_IDS = [
        'stand-se', 'stand-ne', 'stand-sw', 'stand-base',
        'walk-e-1', 'walk-e-2', 'walk-e-3', 'walk-e-4',
        'walk-n-1', 'walk-n-2', 'walk-s-1', 'walk-s-2',
        'step-e-1', 'step-e-2', 'climb-e-1', 'climb-e-2',
        'refill-e-1', 'refill-e-2', 'work-n-1', 'work-n-2',
        'splat-1', 'splat-2', 'tank', 'ladder', 'ladder-steel'
    ];

    const listeners = new Set();

    function emitState(payload) {
        if (root.j0 && root.j0.bus && typeof root.j0.bus.emit === 'function') {
            root.j0.bus.emit('pintor:state-update', payload);
            return;
        }
        listeners.forEach(function (fn) {
            fn(payload);
        });
    }

    function onState(handler) {
        if (root.j0 && root.j0.bus && typeof root.j0.bus.on === 'function') {
            return root.j0.bus.on('pintor:state-update', handler);
        }
        listeners.add(handler);
        return function () {
            listeners.delete(handler);
        };
    }

    function cloneObj(val) {
        return JSON.parse(JSON.stringify(val));
    }

    const DRAFT_KEY = 'pintor_sequences_draft';

    function readSeedBundle() {
        const node = document.querySelector('script[data-pintor-seed]');
        const empty = { data: { global_config: {}, sequences: {} }, hash: '' };
        if (!node) {
            return empty;
        }
        try {
            const parsed = JSON.parse(node.textContent || '{}');
            const data = parsed && typeof parsed === 'object' ? parsed : empty.data;
            return { data: data, hash: node.dataset.pintorSeedHash || '' };
        } catch (err) {
            return empty;
        }
    }

    const seed = readSeedBundle();
    let defaultData = seed.data;
    const syncMeta = {
        diskHash: seed.hash,
        baseHash: seed.hash,
        dirty: false,
        conflict: false,
        persistent: true,
        storageError: ''
    };

    function probeVfs() {
        const vfs = root.j0 && root.j0.vfs;
        if (!vfs || typeof vfs.set !== 'function') {
            syncMeta.persistent = false;
            syncMeta.storageError = 'j0.vfs not loaded';
            return null;
        }
        if (typeof vfs.isPersistent === 'function' && !vfs.isPersistent()) {
            syncMeta.persistent = false;
            syncMeta.storageError = 'localStorage unavailable (RAM only)';
        }
        return vfs;
    }

    function loadDraftData(fallback) {
        const vfs = probeVfs();
        const raw = vfs && typeof vfs.get === 'function' ? vfs.get(DRAFT_KEY) : null;
        if (typeof raw !== 'string' || raw === '') {
            return cloneObj(fallback);
        }
        try {
            const parsed = JSON.parse(raw);
            const draftData = parsed && parsed.data && parsed.data.sequences ? parsed.data : (parsed && parsed.sequences ? parsed : null);
            if (!draftData) {
                return cloneObj(fallback);
            }
            syncMeta.dirty = true;
            syncMeta.baseHash = typeof parsed.baseHash === 'string' ? parsed.baseHash : '';
            syncMeta.conflict = Boolean(syncMeta.diskHash && syncMeta.baseHash !== syncMeta.diskHash);
            return draftData;
        } catch (err) {
            return cloneObj(fallback);
        }
    }

    let masterData = loadDraftData(defaultData);

    const state = {
        mode: 1,
        seq: 'walk_e',
        fIdx: 0,
        z: 8,
        play: false,
        gx: 0,
        gy: 0,
        gz: 0,
        tick: 0,
        paint: 100,
        walked: 0,
        wall: new Array(12).fill(false)
    };

    function persistDraft() {
        syncMeta.dirty = true;
        const vfs = root.j0 && root.j0.vfs;
        if (!vfs || typeof vfs.set !== 'function') {
            syncMeta.persistent = false;
            syncMeta.storageError = 'j0.vfs not loaded';
            return false;
        }
        const ok = vfs.set(DRAFT_KEY, JSON.stringify({
            baseHash: syncMeta.baseHash,
            updatedAt: Date.now(),
            data: masterData
        }));
        if (!ok) {
            syncMeta.persistent = false;
            syncMeta.storageError = 'localStorage write failed (RAM only)';
        }
        return ok !== false;
    }

    function clearDraft() {
        if (root.j0 && root.j0.vfs && typeof root.j0.vfs.remove === 'function') {
            root.j0.vfs.remove(DRAFT_KEY);
        }
    }

    function forceRender() {
        emitState(state);
    }

    function set(patch) {
        Object.assign(state, patch);
        forceRender();
    }

    function setData(nextData, saveDraft) {
        masterData = nextData;
        if (saveDraft !== false) {
            persistDraft();
        }
        forceRender();
    }

    function markSaved(newHash) {
        defaultData = cloneObj(masterData);
        if (newHash) {
            syncMeta.diskHash = newHash;
        }
        syncMeta.baseHash = syncMeta.diskHash;
        syncMeta.dirty = false;
        syncMeta.conflict = false;
        clearDraft();
        forceRender();
    }

    function resetDefaultData() {
        masterData = cloneObj(defaultData);
        syncMeta.baseHash = syncMeta.diskHash;
        syncMeta.dirty = false;
        syncMeta.conflict = false;
        clearDraft();
        forceRender();
    }

    const ns = root.j0 && typeof root.j0.ns === 'function' ? root.j0.ns('pintor.store') : (root.PintorStore = {});
    Object.assign(ns, {
        SPRITE_IDS: SPRITE_IDS,
        get: function () { return state; },
        set: set,
        forceRender: forceRender,
        data: function () { return masterData; },
        setData: setData,
        persistDraft: persistDraft,
        markSaved: markSaved,
        syncInfo: function () { return syncMeta; },
        setConflict: function (diskHash) {
            if (diskHash) {
                syncMeta.diskHash = diskHash;
            }
            syncMeta.conflict = true;
            forceRender();
        },
        resetDefaultData: resetDefaultData,
        onState: onState
    });
})();
;
/* === SOURCE: j0020-render-stage.js === */
(function () {
    'use strict';

    const root = typeof globalThis !== 'undefined' ? globalThis : {};
    const store = root.j0 && typeof root.j0.ns === 'function' ? root.j0.ns('pintor.store') : root.PintorStore;
    if (typeof document === 'undefined' || !store) {
        return;
    }

    const TARGET_HOOK_MAP = {
        'actor-pivot': 'actor-body',
        'brush-offset': 'actor-brush',
        'tank-pivot': 'prop-tank',
        'ladder-pivot': 'prop-ladder',
        'actor-shadow': 'shadow-actor',
        'tank-shadow': 'shadow-tank',
        'ladder-shadow': 'shadow-ladder'
    };

    function applyTransform(el, transform, zoom) {
        if (!el || !transform) {
            return;
        }
        let x = transform.x !== undefined ? transform.x : 0;
        const y = transform.y !== undefined ? transform.y : 0;
        if (transform.flipX && transform.x_flip !== undefined) {
            x = transform.x_flip;
        } else if (transform.flipX) {
            x = -x;
        }
        el.style.setProperty('--px', (x * zoom) + 'px');
        el.style.setProperty('--py', (y * zoom) + 'px');

        const frame = el.classList.contains('pintor-frame') ? el : el.querySelector('.pintor-frame');
        if (frame) {
            frame.style.setProperty('--sx', transform.flipX ? '-1' : '1');
            frame.style.setProperty('--sy', transform.flipY ? '-1' : '1');
            frame.style.setProperty('--rot', (transform.rot || 0) + 'deg');
        }
    }

    function renderCollision(prop, cfg, zoom) {
        const col = document.querySelector('[data-pintor-col-' + prop + ']');
        if (!col || !cfg.collision) {
            return;
        }
        const b = cfg.collision;
        col.style.setProperty('--col-w', ((b.left + b.right) * zoom) + 'px');
        col.style.setProperty('--col-h', ((b.top + b.bottom) * zoom) + 'px');
        col.style.setProperty('--col-ox', (-b.left * zoom) + 'px');
        col.style.setProperty('--col-oy', (-b.top * zoom) + 'px');
    }

    function renderProp(prop, seq, data, zoom) {
        const el = document.querySelector('[data-pintor-prop-' + prop + ']');
        const shEl = document.querySelector('[data-pintor-shadow-' + prop + ']');
        const p = seq.meta && seq.meta.props ? seq.meta.props[prop] : null;
        if (!el) {
            return;
        }
        el.hidden = !p;
        if (shEl) {
            shEl.hidden = !p;
        }
        if (!p) {
            return;
        }
        const cfg = (data.global_config && data.global_config[prop]) || {};
        const cBottom = cfg.collision ? (cfg.collision.bottom || 0) : 0;
        el.style.setProperty('--tx', (p.x * zoom) + 'px');
        el.style.setProperty('--ty', (p.y * zoom) + 'px');
        el.style.setProperty('--ent-z', String(100 + Math.round(p.y) + cBottom));

        if (shEl && data.global_config && data.global_config[prop + '_shadow']) {
            const sh = data.global_config[prop + '_shadow'];
            shEl.style.setProperty('--tx', ((p.x + sh.x) * zoom) + 'px');
            shEl.style.setProperty('--ty', ((p.y + sh.y) * zoom) + 'px');
            shEl.style.setProperty('--sc', String(zoom));
        }

        const piv = document.querySelector('[data-pintor-' + prop + '-pivot]');
        if (piv && cfg.transform) {
            applyTransform(piv, Object.assign({}, cfg.transform, { flipX: Boolean(p.flipX) }), zoom);
        }
        renderCollision(prop, cfg, zoom);
    }

    function renderWall(st) {
        const strip = document.querySelector('[data-pintor-wall]');
        const tpl = document.querySelector('template[data-pintor-tpl="wall-seg"]');
        if (!strip || !tpl) {
            return;
        }
        strip.hidden = st.mode !== 3;
        if (st.mode !== 3) {
            return;
        }
        while (strip.children.length < st.wall.length) {
            strip.appendChild(tpl.content.firstElementChild.cloneNode(true));
        }
        for (let i = 0; i < st.wall.length; i++) {
            strip.children[i].classList.toggle('is-painted', Boolean(st.wall[i]));
        }
    }

    function highlightActiveTarget() {
        document.querySelectorAll('.is-active-target').forEach(function (el) {
            el.classList.remove('is-active-target');
        });
        const sel = document.querySelector('[data-pintor-target]');
        const hook = sel ? TARGET_HOOK_MAP[sel.value] : null;
        if (hook) {
            const targetEl = document.querySelector('[data-pintor-' + hook + ']');
            if (targetEl) {
                targetEl.classList.add('is-active-target');
            }
        }
    }

    function renderStage(st) {
        const data = store.data();
        const seq = data.sequences ? data.sequences[st.seq] : null;
        if (!seq || !seq.frames || !seq.frames.length) {
            return;
        }
        renderProp('tank', seq, data, st.z);
        renderProp('ladder', seq, data, st.z);
        renderWall(st);

        const axisX = document.querySelector('[data-pintor-axis-x]');
        const axisY = document.querySelector('[data-pintor-axis-y]');
        if (axisX) {
            axisX.hidden = st.mode !== 2;
        }
        if (axisY) {
            axisY.hidden = st.mode !== 2;
        }
        highlightActiveTarget();
    }

    const ns = root.j0 && typeof root.j0.ns === 'function' ? root.j0.ns('pintor.stage') : (root.PintorStage = {});
    Object.assign(ns, {
        applyTransform: applyTransform,
        highlightActiveTarget: highlightActiveTarget
    });

    store.onState(renderStage);
})();
;
/* === SOURCE: j0025-render-actor.js === */
(function () {
    'use strict';

    const root = typeof globalThis !== 'undefined' ? globalThis : {};
    const store = root.j0 && typeof root.j0.ns === 'function' ? root.j0.ns('pintor.store') : root.PintorStore;
    const stage = root.j0 && typeof root.j0.ns === 'function' ? root.j0.ns('pintor.stage') : root.PintorStage;
    if (typeof document === 'undefined' || !store || !stage) {
        return;
    }

    function renderBrush(brushCfg, zoom) {
        const brush = document.querySelector('[data-pintor-actor-brush]');
        if (!brush) {
            return;
        }
        if (!brushCfg || brushCfg.id === 'none') {
            brush.className = 'pintor-brush-hidden';
            return;
        }
        brush.className = 'pintor-frame pintor-actor-brush pintor-sprite-brush-' + brushCfg.id;
        brush.style.setProperty('--ent-z', String(brushCfg.bz || 1));
        stage.applyTransform(brush, brushCfg.transform, zoom);
    }

    function renderGhosts(st, seq) {
        const cont = document.querySelector('[data-pintor-onion]');
        const tpl = document.querySelector('template[data-pintor-tpl="ghost"]');
        if (!cont) {
            return;
        }
        cont.replaceChildren();
        if (st.mode !== 2 || !tpl || !tpl.content.firstElementChild) {
            return;
        }
        seq.frames.forEach(function (gf, idx) {
            const node = tpl.content.firstElementChild.cloneNode(true);
            const dx = (gf.delta && gf.delta.dx) || 0;
            const dy = (gf.delta && gf.delta.dy) || 0;
            const dz = (gf.delta && gf.delta.dz) || 0;
            node.dataset.frameIdx = String(idx);
            node.style.setProperty('--tx', (dx * st.z) + 'px');
            node.style.setProperty('--ty', ((dy - dz) * st.z) + 'px');
            node.style.setProperty('--ent-z', String(90 + Math.round(dy)));
            const bodyEl = node.querySelector('[data-pintor-ghost-body]');
            if (bodyEl) {
                bodyEl.className = 'pintor-frame pintor-sprite-' + gf.sprite;
            }
            stage.applyTransform(node.querySelector('[data-pintor-ghost-pivot]'), gf.body && gf.body.transform, st.z);
            cont.appendChild(node);
        });
    }

    function computeActorPose(st, frm) {
        const delta = frm.delta || {};
        const tr = frm.body ? frm.body.transform : null;
        const bodyLift = Math.max(0, Math.round(tr ? (tr.y || 0) : 0));
        const dz = delta.dz || 0;
        if (st.mode === 1) {
            return { lx: 0, ly: 0, lz: 0, zLift: Math.max(0, Math.round(dz)) + bodyLift };
        }
        const lz = (st.gz || 0) + dz;
        return {
            lx: st.gx + (delta.dx || 0),
            ly: st.gy + (delta.dy || 0),
            lz: lz,
            zLift: Math.max(0, Math.round(lz), Math.round(dz)) + bodyLift
        };
    }

    function renderShadow(data, pose, zoom) {
        const sh = document.querySelector('[data-pintor-shadow-actor]');
        if (!sh) {
            return;
        }
        const cfg = data.global_config && data.global_config.actor_shadow;
        const shCfg = cfg || { x: -2, y: 2 };
        sh.style.setProperty('--tx', ((pose.lx + shCfg.x) * zoom) + 'px');
        sh.style.setProperty('--ty', ((pose.ly + shCfg.y) * zoom) + 'px');
        sh.style.setProperty('--sc', String(zoom));
    }

    function renderActor(st) {
        const data = store.data();
        const seq = data.sequences ? data.sequences[st.seq] : null;
        if (!seq || !seq.frames || !seq.frames.length) {
            return;
        }
        const frm = seq.frames[st.fIdx] || seq.frames[0];
        const pose = computeActorPose(st, frm);
        const act = document.querySelector('[data-pintor-actor]');
        if (act) {
            act.style.setProperty('--tx', (pose.lx * st.z) + 'px');
            act.style.setProperty('--ty', ((pose.ly - pose.lz) * st.z) + 'px');
            act.style.setProperty('--ent-z', String(100 + Math.round(pose.ly) + pose.zLift));
        }
        const body = document.querySelector('[data-pintor-actor-body]');
        if (body) {
            body.className = 'pintor-frame pintor-sprite-' + frm.sprite;
        }
        stage.applyTransform(document.querySelector('[data-pintor-actor-pivot]'), frm.body && frm.body.transform, st.z);
        renderBrush(frm.brush, st.z);
        renderShadow(data, pose, st.z);
        const cross = document.querySelector('[data-pintor-actor-crosshair]');
        if (cross) {
            cross.hidden = st.mode === 3;
        }
        renderGhosts(st, seq);
    }

    store.onState(renderActor);
})();
;
/* === SOURCE: j0030-ui.js === */
(function () {
    'use strict';

    const root = typeof globalThis !== 'undefined' ? globalThis : {};
    const store = root.j0 && typeof root.j0.ns === 'function' ? root.j0.ns('pintor.store') : root.PintorStore;
    const stage = root.j0 && typeof root.j0.ns === 'function' ? root.j0.ns('pintor.stage') : root.PintorStage;
    if (typeof document === 'undefined' || !store || !stage) {
        return;
    }

    const MODE_HINTS = {
        1: '1. Taller: Origin pinned (0,0) · Drag or Arrows nudge target',
        2: '2. Coreo: Onion-skin active · Drag actor or ghosts for DX/DY',
        3: '3. Play: Arrows walk/climb · Space paints wall · Tank refills'
    };

    function q(attr) {
        return document.querySelector('[data-pintor-' + attr + ']');
    }

    function setText(attr, text) {
        const el = q(attr);
        if (el) {
            el.textContent = text;
        }
    }

    function sameOptions(sel, items) {
        return sel.options.length === items.length && items.every(function (val, idx) {
            return sel.options[idx].value === val;
        });
    }

    function fillSelect(sel, items, selected) {
        if (!sel || document.activeElement === sel) {
            return;
        }
        if (!sameOptions(sel, items)) {
            sel.replaceChildren();
            items.forEach(function (val) {
                const opt = document.createElement('option');
                opt.value = val;
                opt.textContent = val;
                sel.appendChild(opt);
            });
        }
        if (selected && items.includes(selected) && sel.value !== selected) {
            sel.value = selected;
        }
    }

    function syncSelectors(st) {
        const seqs = Object.keys(store.data().sequences || {});
        if (!seqs.length) {
            return;
        }
        if (!seqs.includes(st.seq)) {
            store.set({ seq: seqs[0], fIdx: 0, gx: 0, gy: 0, gz: 0 });
            return;
        }
        fillSelect(q('seq'), seqs, st.seq);
        const seq = store.data().sequences[st.seq];
        const frm = seq && seq.frames ? seq.frames[st.fIdx] : null;
        if (!frm) {
            return;
        }
        fillSelect(q('sprite'), store.SPRITE_IDS, frm.sprite);
        const tr = (frm.body && frm.body.transform) || {};
        if (q('rot')) {
            q('rot').value = String(tr.rot || 0);
        }
        if (q('flipx')) {
            q('flipx').checked = Boolean(tr.flipX);
        }
    }

    function bindModeButtons() {
        document.querySelectorAll('[data-pintor-mode]').forEach(function (btn) {
            btn.addEventListener('click', function () {
                const m = Number(btn.getAttribute('data-pintor-mode')) || 1;
                document.querySelectorAll('[data-pintor-mode]').forEach(function (b) {
                    b.classList.remove('is-active');
                });
                btn.classList.add('is-active');
                if (q('play-hud')) {
                    q('play-hud').hidden = m !== 3;
                }
                setText('status', MODE_HINTS[m] || '');
                store.set({ mode: m, gx: 0, gy: 0, gz: 0, play: false });
            });
        });
    }

    function bindStageControls() {
        q('seq').addEventListener('change', function (ev) {
            store.set({ seq: ev.target.value, fIdx: 0, gx: 0, gy: 0, gz: 0 });
        });
        q('target').addEventListener('change', function (ev) {
            stage.highlightActiveTarget();
            if (root.j0 && root.j0.bus) {
                root.j0.bus.emit('pintor:focus-target', { target: ev.target.value });
            }
        });
        q('zoom').addEventListener('change', function (ev) {
            const z = Math.max(1, Math.min(16, parseInt(ev.target.value, 10) || 8));
            document.querySelector('.pintor-stage').style.setProperty('--sandbox-zoom', String(z));
            store.set({ z: z });
        });
        q('bg').addEventListener('change', function (ev) {
            document.querySelector('.pintor-stage').setAttribute('data-stage-bg', ev.target.value);
        });
        q('theme').addEventListener('click', function () {
            const html = document.documentElement;
            const isDark = (html.getAttribute('data-ipax') || '').includes('mode:dark');
            html.setAttribute('data-ipax', (isDark ? 'mode:light' : 'mode:dark') + ' density:compact');
        });
    }

    function bindTransportControls() {
        q('prev').addEventListener('click', function () {
            const st = store.get();
            const len = store.data().sequences[st.seq].frames.length;
            store.set({ fIdx: (st.fIdx - 1 + len) % len });
        });
        q('next').addEventListener('click', function () {
            const st = store.get();
            const len = store.data().sequences[st.seq].frames.length;
            store.set({ fIdx: (st.fIdx + 1) % len });
        });
        q('reset').addEventListener('click', function () {
            store.set({ fIdx: 0, gx: 0, gy: 0, gz: 0, play: false, paint: 100, walked: 0, wall: new Array(12).fill(false) });
        });
        q('play').addEventListener('click', function () {
            store.set({ play: !store.get().play });
        });
    }

    function syncHudAndJson(st) {
        setText('frame-lbl', 'F: ' + st.fIdx);
        setText('hud-paint', st.paint + '%');
        setText('hud-wall', st.wall.filter(Boolean).length + '/' + st.wall.length);
        setText('hud-walked', Math.round(st.walked) + ' px');
        syncSelectors(st);
    }

    store.onState(syncHudAndJson);
    document.addEventListener('DOMContentLoaded', function () {
        bindModeButtons();
        bindStageControls();
        bindTransportControls();
        store.forceRender();
    });
})();
;
/* === SOURCE: j0035-ui-authoring.js === */
(function () {
    'use strict';

    const root = typeof globalThis !== 'undefined' ? globalThis : {};
    const store = root.j0 && typeof root.j0.ns === 'function' ? root.j0.ns('pintor.store') : root.PintorStore;
    if (typeof document === 'undefined' || !store) {
        return;
    }

    function q(attr) {
        return document.querySelector('[data-pintor-' + attr + ']');
    }

    function setStatus(msg, isError) {
        const el = q('status');
        if (!el) {
            return;
        }
        el.textContent = msg;
        el.classList.toggle('is-error', Boolean(isError));
    }

    function currentFrame() {
        const st = store.get();
        const seq = store.data().sequences[st.seq];
        return seq && seq.frames ? seq.frames[st.fIdx] : null;
    }

    function handleSaveResponse(status, out) {
        if (status === 409 || out.conflict) {
            store.setConflict(out.diskHash || '');
            setStatus('CONFLICT (409): disk changed. Click Save JSON again to overwrite or Reset to load disk.', true);
            return;
        }
        if (out.ok) {
            store.markSaved(out.hash || '');
            setStatus('Saved sequences.json (' + out.bytes + ' B)', false);
            return;
        }
        setStatus(out.error || ('Save failed (HTTP ' + status + ')'), true);
    }

    function saveSequencesToDisk() {
        const jed = root.j0 && typeof root.j0.ns === 'function' ? root.j0.ns('pintor.jsonEditor') : root.PintorJsonEditor;
        if (jed && typeof jed.hasError === 'function' && jed.hasError()) {
            setStatus('Cannot save: fix JSON syntax error first', true);
            return;
        }
        const info = store.syncInfo();
        let force = false;
        if (info.conflict) {
            if (!globalThis.confirm('Conflict: data/sequences.json changed on disk. Overwrite disk with your local draft?')) {
                setStatus('Save cancelled · Use Reset to load disk version', true);
                return;
            }
            force = true;
        }
        setStatus('Saving data/sequences.json...', false);
        fetch('php/save-sequences.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ baseHash: info.baseHash, force: force, data: store.data() })
        })
            .then(function (res) {
                return res.json().then(function (out) {
                    handleSaveResponse(res.status, out);
                });
            })
            .catch(function () {
                const ok = store.persistDraft();
                const msg = ok
                    ? 'Server unreachable · Draft kept in local VFS (NOT saved to disk)'
                    : 'ERROR: Server unreachable AND local VFS failed (RAM only!)';
                setStatus(msg, true);
            });
    }

    function mutateFrameList(action) {
        const st = store.get();
        const data = store.data();
        const frames = data.sequences[st.seq].frames;
        if (action === 'add') {
            const copy = JSON.parse(JSON.stringify(frames[st.fIdx] || frames[0]));
            frames.splice(st.fIdx + 1, 0, copy);
            store.setData(data);
            store.set({ fIdx: st.fIdx + 1 });
            return;
        }
        if (action === 'del' && frames.length > 1) {
            frames.splice(st.fIdx, 1);
            store.setData(data);
            store.set({ fIdx: Math.min(st.fIdx, frames.length - 1) });
        }
    }

    function cloneCurrentSequence() {
        const st = store.get();
        const data = store.data();
        const nextKey = st.seq + '_copy';
        data.sequences[nextKey] = JSON.parse(JSON.stringify(data.sequences[st.seq]));
        store.setData(data);
        store.set({ seq: nextKey, fIdx: 0 });
    }

    function bindFrameProps() {
        q('sprite').addEventListener('change', function (ev) {
            const frm = currentFrame();
            if (frm) {
                frm.sprite = ev.target.value;
                store.setData(store.data());
            }
        });
        q('rot').addEventListener('change', function (ev) {
            const frm = currentFrame();
            if (frm && frm.body && frm.body.transform) {
                frm.body.transform.rot = Number(ev.target.value) || 0;
                store.setData(store.data());
            }
        });
        q('flipx').addEventListener('change', function (ev) {
            const frm = currentFrame();
            if (frm && frm.body && frm.body.transform) {
                frm.body.transform.flipX = Boolean(ev.target.checked);
                store.setData(store.data());
            }
        });
    }

    function bindAuthoringButtons() {
        q('frame-add').addEventListener('click', function () {
            mutateFrameList('add');
        });
        q('frame-del').addEventListener('click', function () {
            mutateFrameList('del');
        });
        q('seq-clone').addEventListener('click', cloneCurrentSequence);
        q('save').addEventListener('click', saveSequencesToDisk);
        q('json-format').addEventListener('click', function () {
            const jed = root.j0 && typeof root.j0.ns === 'function' ? root.j0.ns('pintor.jsonEditor') : root.PintorJsonEditor;
            if (jed && typeof jed.format === 'function') {
                jed.format();
            }
            store.setData(store.data());
        });
        q('json-reset').addEventListener('click', function () {
            store.resetDefaultData();
            const jed = root.j0 && typeof root.j0.ns === 'function' ? root.j0.ns('pintor.jsonEditor') : root.PintorJsonEditor;
            if (jed && typeof jed.format === 'function') {
                jed.format();
            }
            setStatus('Reset to sequences.json seed', false);
        });
    }

    function reportInitialSyncState() {
        const info = store.syncInfo();
        if (!info.persistent) {
            setStatus('STORAGE ERROR: ' + info.storageError + ' — changes will be lost on reload!', true);
        } else if (info.conflict) {
            setStatus('CONFLICT: Local draft differs from disk. Save JSON to overwrite or Reset to load disk.', true);
        } else if (info.dirty) {
            setStatus('Restored unsaved local draft · Click Save JSON to write disk', false);
        }
    }

    if (root.j0 && root.j0.bus && typeof root.j0.bus.on === 'function') {
        root.j0.bus.on('j0:vfs:storage-error', function (payload) {
            const reason = payload && payload.reason ? payload.reason : 'write failed';
            setStatus('VFS ERROR (' + reason + ') · RAM only!', true);
        });
        root.j0.bus.on('j0:vfs:conflict', function (payload) {
            const col = payload && payload.collection ? payload.collection : 'remote';
            setStatus('VFS CONFLICT on ' + col + ' (HTTP 409)', true);
        });
    }

    document.addEventListener('DOMContentLoaded', function () {
        bindFrameProps();
        bindAuthoringButtons();
        reportInitialSyncState();
    });
})();
;
/* === SOURCE: j0037-json-range.js === */
(function () {
    'use strict';

    const root = typeof globalThis !== 'undefined' ? globalThis : {};
    const GLOBAL_TARGETS = new Set([
        'actor-shadow', 'tank-pivot', 'tank-shadow', 'ladder-pivot', 'ladder-shadow'
    ]);

    function countBrackets(line) {
        let delta = 0;
        let inStr = false;
        for (let i = 0; i < line.length; i++) {
            const ch = line[i];
            if (ch === '"' && line[i - 1] !== '\\') {
                inStr = !inStr;
            } else if (!inStr && (ch === '{' || ch === '[')) {
                delta++;
            } else if (!inStr && (ch === '}' || ch === ']')) {
                delta--;
            }
        }
        return delta;
    }

    function findBlockRange(lines, key, fromLine, toLine) {
        const rx = new RegExp('^\\s*"' + key + '"\\s*:');
        for (let i = fromLine; i <= toLine; i++) {
            if (!rx.test(lines[i])) {
                continue;
            }
            let depth = countBrackets(lines[i]);
            if (depth <= 0) {
                return { start: i, end: i };
            }
            for (let j = i + 1; j <= toLine; j++) {
                depth += countBrackets(lines[j]);
                if (depth <= 0) {
                    return { start: i, end: j };
                }
            }
            return { start: i, end: toLine };
        }
        return null;
    }

    function findArrayItemRange(lines, arrStart, arrEnd, targetIdx) {
        let depth = 0;
        let itemIdx = -1;
        let itemStart = -1;
        for (let i = arrStart + 1; i < arrEnd; i++) {
            const prev = depth;
            depth += countBrackets(lines[i]);
            if (prev === 0 && depth > 0) {
                itemIdx++;
                itemStart = i;
            } else if (prev > 0 && depth === 0 && itemIdx === targetIdx) {
                return { start: itemStart, end: i };
            }
        }
        return null;
    }

    function resolveGlobalRange(lines, tgt) {
        const max = lines.length - 1;
        const map = {
            'actor-shadow': ['actor_shadow', null, 'global_config.actor_shadow'],
            'tank-pivot': ['tank', 'transform', 'global_config.tank.transform'],
            'tank-shadow': ['tank_shadow', null, 'global_config.tank_shadow'],
            'ladder-pivot': ['ladder', 'transform', 'global_config.ladder.transform'],
            'ladder-shadow': ['ladder_shadow', null, 'global_config.ladder_shadow']
        };
        const spec = map[tgt] || map['actor-shadow'];
        const outer = findBlockRange(lines, spec[0], 0, max);
        if (!outer) {
            return { start: 0, end: Math.min(3, max), path: 'global_config' };
        }
        const inner = spec[1] ? findBlockRange(lines, spec[1], outer.start, outer.end) : null;
        const rng = inner || outer;
        return { start: rng.start, end: rng.end, path: spec[2] };
    }

    function resolveSeqRange(lines, st, tgt) {
        const max = lines.length - 1;
        const base = 'sequences.' + st.seq;
        const meta = findBlockRange(lines, 'meta', 0, max);
        const frames = findBlockRange(lines, 'frames', 0, max);
        const frameRng = frames ? findArrayItemRange(lines, frames.start, frames.end, st.fIdx) : null;
        if (tgt === 'stride' && meta) {
            const r = findBlockRange(lines, 'stride', meta.start, meta.end) || meta;
            return { start: r.start, end: r.end, path: base + '.meta.stride' };
        }
        if ((tgt === 'tank-position' || tgt === 'ladder-position') && meta) {
            const key = tgt === 'tank-position' ? 'tank' : 'ladder';
            const props = findBlockRange(lines, 'props', meta.start, meta.end) || meta;
            const sub = findBlockRange(lines, key, props.start, props.end) || props;
            return { start: sub.start, end: sub.end, path: base + '.meta.props.' + key };
        }
        const subMap = { 'actor-pivot': 'body', 'brush-offset': 'brush', 'actor-delta': 'delta' };
        if (frameRng && subMap[tgt]) {
            const sub = findBlockRange(lines, subMap[tgt], frameRng.start, frameRng.end) || frameRng;
            return { start: sub.start, end: sub.end, path: base + '.frames[' + st.fIdx + '].' + subMap[tgt] };
        }
        return frameRng
            ? { start: frameRng.start, end: frameRng.end, path: base + '.frames[' + st.fIdx + ']' }
            : { start: 0, end: max, path: base };
    }

    const ns = root.j0 && typeof root.j0.ns === 'function' ? root.j0.ns('pintor.jsonRange') : (root.PintorJsonRange = {});
    Object.assign(ns, {
        isGlobalTarget: function (tgt) { return GLOBAL_TARGETS.has(tgt); },
        resolveRange: function (lines, scope, st, tgt) {
            return scope === 'global' ? resolveGlobalRange(lines, tgt) : resolveSeqRange(lines, st, tgt);
        }
    });
})();
;
/* === SOURCE: j0038-json-editor.js === */
(function () {
    'use strict';

    const root = typeof globalThis !== 'undefined' ? globalThis : {};
    const store = root.j0 && typeof root.j0.ns === 'function' ? root.j0.ns('pintor.store') : root.PintorStore;
    const ranges = root.j0 && typeof root.j0.ns === 'function' ? root.j0.ns('pintor.jsonRange') : root.PintorJsonRange;
    if (typeof document === 'undefined' || !store || !ranges) {
        return;
    }

    const ed = { scope: 'seq', focusTarget: '', hasError: false, typing: false, lastKey: '' };

    function q(attr) {
        return document.querySelector('[data-pintor-' + attr + ']');
    }

    function makeSpan(cls, text) {
        const sp = document.createElement('span');
        sp.className = cls;
        sp.textContent = text;
        return sp;
    }

    function buildCodeLine(line, idx, isHl) {
        const row = document.createElement('div');
        row.className = isHl ? 'pintor-code-line is-hl' : 'pintor-code-line';
        row.dataset.line = String(idx);
        if (!line) {
            row.textContent = '\u00A0';
            return row;
        }
        const re = /("(?:\\.|[^"\\])*")(\s*:)?|\b(true|false|null)\b|(-?\d+(?:\.\d+)?)|([{}\[\],:])/g;
        let last = 0;
        let m;
        while ((m = re.exec(line)) !== null) {
            if (m.index > last) {
                row.appendChild(document.createTextNode(line.slice(last, m.index)));
            }
            if (m[1]) {
                row.appendChild(makeSpan(m[2] ? 'tok-key' : 'tok-str', m[1]));
                if (m[2]) {
                    row.appendChild(document.createTextNode(m[2]));
                }
            } else if (m[3]) {
                row.appendChild(makeSpan('tok-bool', m[3]));
            } else if (m[4]) {
                row.appendChild(makeSpan('tok-num', m[4]));
            } else {
                row.appendChild(makeSpan('tok-punct', m[5]));
            }
            last = re.lastIndex;
        }
        if (last < line.length) {
            row.appendChild(document.createTextNode(line.slice(last)));
        }
        return row;
    }

    function paintCodeLayers(raw, range) {
        const lines = raw.split('\n');
        const gutter = q('code-gutter');
        const back = q('code-backdrop');
        const pathEl = q('code-path');
        if (pathEl) {
            pathEl.textContent = range.path;
        }
        if (gutter) {
            const gf = document.createDocumentFragment();
            lines.forEach(function (_l, i) {
                const gl = document.createElement('div');
                gl.className = i >= range.start && i <= range.end ? 'pintor-code-gline is-hl' : 'pintor-code-gline';
                gl.textContent = String(i + 1);
                gf.appendChild(gl);
            });
            gutter.replaceChildren(gf);
        }
        if (back) {
            const bf = document.createDocumentFragment();
            lines.forEach(function (line, i) {
                bf.appendChild(buildCodeLine(line, i, i >= range.start && i <= range.end));
            });
            back.replaceChildren(bf);
        }
    }

    function syncScroll() {
        const input = q('json');
        const back = q('code-backdrop');
        const gutter = q('code-gutter');
        if (!input || !back || !gutter) {
            return;
        }
        back.scrollTop = input.scrollTop;
        back.scrollLeft = input.scrollLeft;
        gutter.scrollTop = input.scrollTop;
    }

    function scrollRangeIntoView(startLine, endLine) {
        const input = q('json');
        const back = q('code-backdrop');
        if (!input || !back) {
            return;
        }
        const firstEl = back.querySelector('[data-line="' + startLine + '"]');
        const lastEl = back.querySelector('[data-line="' + endLine + '"]');
        if (!firstEl || !lastEl) {
            return;
        }
        const top = firstEl.offsetTop - 8;
        const bottom = lastEl.offsetTop + lastEl.offsetHeight + 8;
        const viewH = input.clientHeight;
        if (top < input.scrollTop || bottom > input.scrollTop + viewH) {
            input.scrollTop = Math.max(0, top - Math.max(0, (viewH - (bottom - top)) / 2));
            syncScroll();
        }
    }

    function setErrorState(msg) {
        ed.hasError = Boolean(msg);
        const wrap = q('code-wrap');
        const errBox = q('code-error');
        const saveBtn = q('save');
        if (wrap) {
            wrap.classList.toggle('is-error', ed.hasError);
        }
        if (errBox) {
            errBox.hidden = !ed.hasError;
            errBox.textContent = msg ? ('JSON Error: ' + msg) : '';
        }
        if (saveBtn) {
            saveBtn.disabled = ed.hasError;
        }
    }

    function renderCodeEditor(st) {
        const input = q('json');
        if (!input) {
            return;
        }
        const scopeLbl = q('json-scope-lbl');
        if (scopeLbl) {
            scopeLbl.textContent = ed.scope === 'global' ? 'global_config' : ('seq: ' + st.seq);
        }
        const data = store.data();
        const obj = ed.scope === 'global' ? (data.global_config || {}) : ((data.sequences && data.sequences[st.seq]) || {});
        const raw = ed.typing ? input.value : JSON.stringify(obj, null, 2);
        if (!ed.typing && input.value !== raw) {
            input.value = raw;
            setErrorState('');
        }
        const range = ranges.resolveRange(raw.split('\n'), ed.scope, st, ed.focusTarget);
        paintCodeLayers(raw, range);
        const key = ed.scope + ':' + st.seq + ':' + range.start + ':' + range.end;
        if (!ed.typing && key !== ed.lastKey) {
            ed.lastKey = key;
            scrollRangeIntoView(range.start, range.end);
        }
    }

    function commitParsedJson(parsed) {
        const st = store.get();
        const data = store.data();
        if (ed.scope === 'global') {
            data.global_config = parsed;
        } else {
            if (!Array.isArray(parsed.frames) || !parsed.frames.length) {
                setErrorState('Sequence must define a non-empty "frames" array.');
                return;
            }
            data.sequences[st.seq] = parsed;
            if (st.fIdx >= parsed.frames.length) {
                store.set({ fIdx: parsed.frames.length - 1 });
            }
        }
        setErrorState('');
        store.setData(data);
    }

    function handleCodeInput() {
        const input = q('json');
        if (!input) {
            return;
        }
        ed.typing = true;
        const range = ranges.resolveRange(input.value.split('\n'), ed.scope, store.get(), ed.focusTarget);
        paintCodeLayers(input.value, range);
        syncScroll();
        try {
            const parsed = JSON.parse(input.value);
            if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
                setErrorState('Root value must be a JSON object.');
            } else {
                commitParsedJson(parsed);
            }
        } catch (err) {
            setErrorState(err && err.message ? err.message : 'Invalid JSON syntax');
        }
        ed.typing = false;
    }

    function bindCodeEvents() {
        const input = q('json');
        if (!input) {
            return;
        }
        input.addEventListener('input', handleCodeInput);
        input.addEventListener('scroll', syncScroll);
        input.addEventListener('keydown', function (ev) {
            if (ev.key === 'Tab') {
                ev.preventDefault();
                input.setRangeText('  ', input.selectionStart, input.selectionEnd, 'end');
                handleCodeInput();
            }
        });
        const scopeBtn = q('json-scope');
        if (scopeBtn) {
            scopeBtn.addEventListener('click', function () {
                ed.scope = ed.scope === 'seq' ? 'global' : 'seq';
                ed.lastKey = '';
                renderCodeEditor(store.get());
            });
        }
    }

    function focusTarget(tgt) {
        ed.focusTarget = tgt || '';
        ed.scope = ranges.isGlobalTarget(ed.focusTarget) ? 'global' : 'seq';
        ed.lastKey = '';
        renderCodeEditor(store.get());
    }

    if (root.j0 && root.j0.bus && typeof root.j0.bus.on === 'function') {
        root.j0.bus.on('pintor:focus-target', function (payload) {
            focusTarget(payload && payload.target ? payload.target : '');
        });
    }

    const ns = root.j0 && typeof root.j0.ns === 'function' ? root.j0.ns('pintor.jsonEditor') : (root.PintorJsonEditor = {});
    Object.assign(ns, {
        hasError: function () { return ed.hasError; },
        focusTarget: focusTarget,
        format: function () {
            ed.typing = false;
            ed.lastKey = '';
            setErrorState('');
            renderCodeEditor(store.get());
        }
    });

    store.onState(renderCodeEditor);
    document.addEventListener('DOMContentLoaded', function () {
        bindCodeEvents();
        renderCodeEditor(store.get());
    });
})();
;
/* === SOURCE: j0040-input.js === */
(function () {
    'use strict';

    const root = typeof globalThis !== 'undefined' ? globalThis : {};
    const store = root.j0 && typeof root.j0.ns === 'function' ? root.j0.ns('pintor.store') : root.PintorStore;
    const stage = root.j0 && typeof root.j0.ns === 'function' ? root.j0.ns('pintor.stage') : root.PintorStage;
    if (typeof document === 'undefined' || !store || !stage) {
        return;
    }

    const drag = { active: false, sx: 0, sy: 0, ox: 0, oy: 0, tgt: 'camera', fIdx: 0 };

    function resolveTargetRef(tgt, fIdx) {
        const st = store.get();
        const data = store.data();
        const seq = data.sequences[st.seq];
        const frm = seq.frames[fIdx] || seq.frames[0];
        const props = seq.meta && seq.meta.props ? seq.meta.props : {};
        const map = {
            'actor-pivot': { obj: frm.body.transform, kx: 'x', ky: 'y', invY: true },
            'brush-offset': { obj: frm.brush.transform, kx: 'x', ky: 'y', invY: true },
            'actor-delta': { obj: frm.delta, kx: 'dx', ky: 'dy', invY: false },
            'actor-shadow': { obj: data.global_config.actor_shadow, kx: 'x', ky: 'y', invY: false },
            'stride': { obj: seq.meta.stride, kx: 'x', ky: 'y', invY: false },
            'tank-position': props.tank ? { obj: props.tank, kx: 'x', ky: 'y', invY: false } : null,
            'tank-pivot': { obj: data.global_config.tank.transform, kx: 'x', ky: 'y', invY: true },
            'tank-shadow': { obj: data.global_config.tank_shadow, kx: 'x', ky: 'y', invY: false },
            'ladder-position': props.ladder ? { obj: props.ladder, kx: 'x', ky: 'y', invY: false } : null,
            'ladder-pivot': { obj: data.global_config.ladder.transform, kx: 'x', ky: 'y', invY: true },
            'ladder-shadow': { obj: data.global_config.ladder_shadow, kx: 'x', ky: 'y', invY: false }
        };
        return map[tgt] || null;
    }

    function panCamera(nx, ny) {
        const cam = document.querySelector('[data-pintor-camera]');
        if (!cam) {
            return;
        }
        cam.style.setProperty('--cam-x', nx + 'px');
        cam.style.setProperty('--cam-y', ny + 'px');
    }

    function nudgeTarget(dx, dy) {
        const sel = document.querySelector('[data-pintor-target]');
        const tgt = sel ? sel.value : 'camera';
        const st = store.get();
        if (tgt === 'camera') {
            const cam = document.querySelector('[data-pintor-camera]');
            const cx = cam ? parseFloat(cam.style.getPropertyValue('--cam-x')) || 0 : 0;
            const cy = cam ? parseFloat(cam.style.getPropertyValue('--cam-y')) || 0 : 0;
            panCamera(cx + dx * st.z * 2, cy + dy * st.z * 2);
            return;
        }
        const ref = resolveTargetRef(tgt, st.fIdx);
        if (!ref || !ref.obj) {
            return;
        }
        ref.obj[ref.kx] += dx;
        ref.obj[ref.ky] += ref.invY ? -dy : dy;
        store.persistDraft();
        store.forceRender();
    }

    function handleKeyDown(ev) {
        const tag = document.activeElement ? document.activeElement.tagName : '';
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
            return;
        }
        const st = store.get();
        const len = store.data().sequences[st.seq].frames.length;
        if (ev.key === '.') {
            store.set({ fIdx: (st.fIdx + 1) % len });
            return;
        }
        if (ev.key === ',') {
            store.set({ fIdx: (st.fIdx - 1 + len) % len });
            return;
        }
        if (st.mode === 3) {
            return;
        }
        const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
        const step = arrows[ev.key];
        if (step) {
            ev.preventDefault();
            nudgeTarget(step[0], step[1]);
        }
    }

    function handleMouseDown(ev) {
        const st = store.get();
        if (!ev.target.closest('.pintor-camera') || st.mode === 3) {
            return;
        }
        const jsonBox = document.querySelector('[data-pintor-json]');
        if (jsonBox && document.activeElement === jsonBox) {
            jsonBox.blur();
        }
        if (st.play) {
            store.set({ play: false });
        }
        const sel = document.querySelector('[data-pintor-target]');
        const clicked = ev.target.closest('[data-drag-target]');
        if (sel && clicked) {
            const nextTgt = clicked.dataset.dragTarget;
            if (!sel.value.startsWith(nextTgt.split('-')[0])) {
                sel.value = nextTgt;
                stage.highlightActiveTarget();
            }
        }
        drag.tgt = sel ? sel.value : 'camera';
        drag.active = true;
        drag.sx = ev.clientX;
        drag.sy = ev.clientY;
        const ghost = ev.target.closest('[data-drag-target="actor-delta"]');
        drag.fIdx = (drag.tgt === 'actor-delta' && ghost && ghost.dataset.frameIdx !== undefined)
            ? parseInt(ghost.dataset.frameIdx, 10)
            : st.fIdx;
        if (root.j0 && root.j0.bus) {
            root.j0.bus.emit('pintor:focus-target', {
                target: clicked ? clicked.dataset.dragTarget : drag.tgt,
                fIdx: drag.fIdx
            });
        }
        if (drag.tgt === 'camera') {
            const cam = document.querySelector('[data-pintor-camera]');
            drag.ox = cam ? parseFloat(cam.style.getPropertyValue('--cam-x')) || 0 : 0;
            drag.oy = cam ? parseFloat(cam.style.getPropertyValue('--cam-y')) || 0 : 0;
            return;
        }
        const ref = resolveTargetRef(drag.tgt, drag.fIdx);
        drag.ox = ref && ref.obj ? ref.obj[ref.kx] : 0;
        drag.oy = ref && ref.obj ? ref.obj[ref.ky] : 0;
    }

    function handleMouseMove(ev) {
        if (!drag.active) {
            return;
        }
        const dx = ev.clientX - drag.sx;
        const dy = ev.clientY - drag.sy;
        if (drag.tgt === 'camera') {
            panCamera(drag.ox + dx, drag.oy + dy);
            return;
        }
        const st = store.get();
        const ref = resolveTargetRef(drag.tgt, drag.fIdx);
        if (!ref || !ref.obj) {
            return;
        }
        const snX = Math.round(dx / st.z);
        const snY = Math.round(dy / st.z);
        ref.obj[ref.kx] = drag.ox + snX;
        ref.obj[ref.ky] = ref.invY ? drag.oy - snY : drag.oy + snY;
        store.persistDraft();
        if (drag.tgt === 'actor-delta') {
            store.set({ fIdx: drag.fIdx });
        } else {
            store.forceRender();
        }
    }

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', function () {
        drag.active = false;
    });
})();
;
/* === SOURCE: j0050-play-machine.js === */
(function () {
    'use strict';

    const root = typeof globalThis !== 'undefined' ? globalThis : {};
    const store = root.j0 && typeof root.j0.ns === 'function' ? root.j0.ns('pintor.store') : root.PintorStore;
    if (typeof document === 'undefined' || !store) {
        return;
    }

    function stepWalk(dir) {
        const st = store.get();
        const seqName = dir > 0 ? 'walk_e' : 'walk_w';
        const seq = store.data().sequences[seqName];
        if (!seq) {
            return;
        }
        const nextX = Math.max(-32, Math.min(184, st.gx + dir * 6));
        const dist = Math.abs(nextX - st.gx);
        const nextF = st.seq === seqName ? (st.fIdx + 1) % seq.frames.length : 0;
        if (nextX <= -8 && (st.gz || 0) <= 4 && st.paint < 100) {
            store.set({ gx: nextX, gz: 0, seq: 'refill_left', fIdx: 0, paint: 100, walked: st.walked + dist, play: false });
            return;
        }
        store.set({ gx: nextX, gz: 0, seq: seqName, fIdx: nextF, walked: st.walked + dist, play: false });
    }

    function stepClimb(dirZ) {
        const st = store.get();
        const seq = store.data().sequences.climb_left;
        if (!seq) {
            return;
        }
        const nextZ = Math.max(0, Math.min(24, (st.gz || 0) + dirZ * 4));
        const nextF = st.seq === 'climb_left' ? (st.fIdx + 1) % seq.frames.length : 0;
        store.set({
            gz: nextZ,
            seq: nextZ === 0 ? 'idle_se' : 'climb_left',
            fIdx: nextZ === 0 ? 0 : nextF,
            walked: st.walked + Math.abs(nextZ - (st.gz || 0)),
            play: false
        });
    }

    function stepPaint() {
        const st = store.get();
        const seq = store.data().sequences.work_n;
        if (!seq) {
            return;
        }
        if (st.paint <= 0) {
            store.set({ seq: 'idle_sw', fIdx: 0, play: false });
            return;
        }
        const segIdx = Math.max(0, Math.min(st.wall.length - 1, Math.floor((st.gx + 24) / 16)));
        const nextWall = st.wall.slice();
        nextWall[segIdx] = true;
        const nextF = st.seq === 'work_n' ? (st.fIdx + 1) % seq.frames.length : 0;
        store.set({
            seq: 'work_n',
            fIdx: nextF,
            paint: Math.max(0, st.paint - 15),
            wall: nextWall,
            play: false
        });
    }

    function handlePlayKey(ev) {
        const st = store.get();
        if (st.mode !== 3) {
            return;
        }
        const tag = document.activeElement ? document.activeElement.tagName : '';
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
            return;
        }
        if (ev.key === 'ArrowLeft') {
            ev.preventDefault();
            stepWalk(-1);
        } else if (ev.key === 'ArrowRight') {
            ev.preventDefault();
            stepWalk(1);
        } else if (ev.key === 'ArrowUp') {
            ev.preventDefault();
            stepClimb(1);
        } else if (ev.key === 'ArrowDown') {
            ev.preventDefault();
            stepClimb(-1);
        } else if (ev.key === ' ') {
            ev.preventDefault();
            stepPaint();
        }
    }

    function advanceTick(time) {
        const st = store.get();
        if (st.play && time - st.tick > 200) {
            const seq = store.data().sequences[st.seq];
            if (!seq || !Array.isArray(seq.frames) || seq.frames.length === 0) {
                store.set({ play: false, fIdx: 0, tick: time });
                root.requestAnimationFrame(advanceTick);
                return;
            }
            let nF = st.fIdx + 1;
            let nSeq = st.seq;
            let nx = st.gx;
            let ny = st.gy;
            let keepPlaying = true;
            if (nF >= seq.frames.length) {
                const an = seq.meta ? seq.meta.auto_next : st.seq;
                if (st.mode !== 3 || an === true || an === st.seq) {
                    nF = 0;
                    if (st.mode === 3 && seq.meta && seq.meta.stride) {
                        nx += seq.meta.stride.x || 0;
                        ny += seq.meta.stride.y || 0;
                    }
                } else if (an === false || an === '') {
                    nF = seq.frames.length - 1;
                    keepPlaying = false;
                } else {
                    nF = 0;
                    nSeq = an;
                }
            }
            store.set({ play: keepPlaying, fIdx: nF, seq: nSeq, gx: nx, gy: ny, tick: time });
        }
        root.requestAnimationFrame(advanceTick);
    }

    document.addEventListener('keydown', handlePlayKey);
    root.requestAnimationFrame(advanceTick);
})();
