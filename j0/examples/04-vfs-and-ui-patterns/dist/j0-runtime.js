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
            try {
                globalThis.localStorage.setItem(key, strVal);
                globalThis.localStorage.setItem('__j0t_' + key, String(Date.now()));
            } catch (e) {
                memoryFallback.set(key, strVal);
                if (e && (e.name === 'QuotaExceededError' || e.code === 22)) {
                    j0.bus.emit('j0:vfs:quota-exceeded', { key });
                }
            }
            if (options.profile === 'ui-sync' || uiSyncMap.has(key)) {
                syncCookie();
            }
            j0.bus.emit('j0:vfs:changed', { scope: 'kv', key });
            return true;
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
                    return memDocs.get(`${collection}:${id}`);
                })();

            j0.bus.emit('j0:vfs:changed', { scope: 'docs', key: `${collection}:${id}` });

            if (remote) {
                remote.push(collection, saved).catch(() => {});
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
/* === SOURCE: j0501-emitter.js === */
/* PATH: j0/src/0500-ui-patterns/j0010-emitter.js */
(function () {
    'use strict';

    function _parseActionPayload(trigger, action, e) {
        const payload = { trigger, originalEvent: e };
        const raw = trigger.getAttribute('data-j0-payload');
        if (!raw) {
            return payload;
        }
        try {
            Object.assign(payload, JSON.parse(raw));
        } catch (err) {
            globalThis.j0?.logger?.warn(`[j0ui:Emitter] Invalid JSON payload in "${action}":`, raw);
        }
        return payload;
    }

    function _emit(trigger, e) {
        if (e.type === 'touchend' && e.cancelable) {
            e.preventDefault();
        }
        const now = Date.now();
        if (now - parseInt(trigger.getAttribute('data-j0-last-emit') || '0', 10) < 50) {
            return;
        }
        trigger.setAttribute('data-j0-last-emit', now.toString());

        if (trigger.classList.contains('is-disabled') || trigger.hasAttribute('disabled')) {
            globalThis.j0?.logger?.warn(`[j0ui:Emitter] Ignored by is-disabled: "${trigger.getAttribute('data-j0-action')}"`);
            return;
        }
        const action = trigger.getAttribute('data-j0-action');
        if (!action) {
            return;
        }
        const payload = _parseActionPayload(trigger, action, e);
        // @ai0-audit-ignore-next-line: dynamic-bus-event (declarative data-j0-action dispatcher)
        globalThis.j0.bus.emit(action, payload);
        globalThis.j0?.logger?.log(`[j0ui:Emitter] → "${action}"`, payload);
    }

    document.addEventListener('touchend', (e) => {
        const trigger = e.target.closest('[data-j0-action]');
        if (trigger) _emit(trigger, e);
    });

    document.addEventListener('click', (e) => {
        const trigger = e.target.closest('[data-j0-action]');
        if (trigger) _emit(trigger, e);
    });
})();
;
/* === SOURCE: j0502-switcher.js === */
/* PATH: j0/src/0500-ui-patterns/j0020-switcher.js */
(function () {
    'use strict';

    globalThis.j0.ui = globalThis.j0.ui || {};

    globalThis.j0.ui.switchPane = function (scope, key) {
        const container = (typeof scope === 'string')
            ? document.querySelector(`[data-j0-pane-group="${scope}"]`)
            : scope;

        if (!container) {
            if (globalThis.j0?.logger) globalThis.j0.logger.warn(`[j0ui:Switcher] Scope not found:`, scope);
            return;
        }

        container.querySelectorAll('[data-j0-panel]').forEach(panel => {
            const parentGroup = panel.closest('[data-j0-pane-group]');
            if (parentGroup === container) {
                const isTarget = panel.getAttribute('data-j0-panel') === key;
                panel.classList.toggle('j0ui-active', isTarget);
            }
        });
    };

    globalThis.j0.ui.activateItem = function (group, item) {
        if (!group || !item) return;
        group.querySelectorAll('[data-j0-target]').forEach(t => t.classList.remove('j0ui-active'));
        item.classList.add('j0ui-active');
    };

    document.addEventListener('click', (e) => {
        const trigger = e.target.closest('[data-j0-target]');
        if (!trigger) return;
        
        const tabGroup = trigger.closest('[data-j0-tab-group]');
        if (!tabGroup) return;

        const key = trigger.getAttribute('data-j0-target');
        globalThis.j0.ui.activateItem(tabGroup, trigger);

        const groupRef = tabGroup.getAttribute('data-j0-tab-group');
        const scopeEl = tabGroup.closest('j0-window, j0-mount, body');
        
        const paneGroup = groupRef
            ? scopeEl.querySelector(`[data-j0-pane-group="${groupRef}"]`)
            : tabGroup.closest('[data-j0-pane-group]') || tabGroup.parentElement;

        globalThis.j0.ui.switchPane(paneGroup, key);
    });

    if (globalThis.j0?.logger) globalThis.j0.logger.log('[j0ui:Switcher] initialized.');
})();
;
/* === SOURCE: j0503-binder.js === */
// PATH: j0/src/0500-ui-patterns/j0503-binder.js
(function () {
    'use strict';

    if (!globalThis.j0?.bus) {
        console.error('[j0ui:Binder] requires globalThis.j0.bus. Check load order.');
        return;
    }

    globalThis.j0.ui = globalThis.j0.ui || {};

    globalThis.j0.ui.bindTransforms = {
        length:   val => (val ?? '').length,
        percent:  val => Math.round(val * 100) + '%',
        round:    val => Math.round(val),
        abs:      val => Math.abs(val),
        invert:   val => 1 - val,
        bool:     val => val ? 'Enabled' : 'Disabled',
    };



    function _scale(el) {
        const s = parseFloat(el.getAttribute('data-j0-bind-scale'));
        return (isNaN(s) || s === 0) ? 1 : s;
    }

    function _precision(el) {
        const step = el.getAttribute('step');
        if (!step || step === 'any') return 6;
        const parts = step.split('.');
        return parts.length > 1 ? parts[1].length : 0;
    }

    function _getScope(el) {
        const attr = el.getAttribute('data-j0-bind-scope');
        if (attr === '' || attr === null) {
            return el.closest('[data-j0-bind-scope]') || document;
        }
        return { named: attr };
    }

    function _getSiblings(key, scope) {
        if (scope?.named) {
            const containers = document.querySelectorAll(`[data-j0-bind-scope="${scope.named}"]`);
            const result = [];
            containers.forEach(c => c.querySelectorAll(`[data-j0-bind="${key}"]`).forEach(el => result.push(el)));
            return result;
        }
        return Array.from(scope.querySelectorAll(`[data-j0-bind="${key}"]`));
    }

    function _read(el) {
        const scale = _scale(el);
        if (el.type === 'checkbox') return el.checked;
        if (el.type === 'radio') return el.checked ? el.value : null;
        if (el.matches('textarea, select')) return el.value;
        if (el.matches('input')) {
            const n = parseFloat(el.value);
            if (isNaN(n)) return null;
            return parseFloat((n / scale).toFixed(_precision(el)));
        }
        return null;
    }

    function _formatReadOnly(el, canonical, scale, transformKey) {
        if (transformKey) {
            const fn = globalThis.j0.ui.bindTransforms[transformKey];
            if (!fn) {
                globalThis.j0.logger?.warn(`[j0ui:Binder] unknown transform: "${transformKey}"`);
                return canonical;
            }
            return fn(canonical);
        }
        const decimals = parseInt(el.getAttribute('data-j0-bind-format') ?? '-1', 10);
        const scaled = (typeof canonical === 'number') ? canonical * scale : canonical;
        return (decimals >= 0 && typeof scaled === 'number') ? scaled.toFixed(decimals) : scaled;
    }

    function _writeControl(el, canonical, scale) {
        if (el.type === 'checkbox') {
            el.checked = !!canonical;
            return true;
        }
        if (el.type === 'radio') {
            el.checked = (el.value === String(canonical));
            return true;
        }
        if (el.matches('input, select, textarea')) {
            const native = (typeof canonical === 'string') ? canonical : canonical * scale;
            const formatted = (typeof native === 'number') ? parseFloat(native.toFixed(_precision(el))) : native;
            if (String(el.value) !== String(formatted)) {
                el.value = formatted;
            }
            return true;
        }
        return false;
    }

    function _write(el, canonical) {
        if (el === document.activeElement) {
            return;
        }
        const scale = _scale(el);
        if (_writeControl(el, canonical, scale)) {
            return;
        }
        const transformKey = el.getAttribute('data-j0-bind-transform');
        if (!transformKey && el.getAttribute('data-j0-bind-format') === null) {
            return;
        }
        const display = String(_formatReadOnly(el, canonical, scale, transformKey));
        if (el.tagName === 'OUTPUT') {
            el.value = display;
        } else {
            el.textContent = display;
        }
    }

    globalThis.j0.ui._binderIo = {
        scale: _scale,
        precision: _precision,
        getScope: _getScope,
        getSiblings: _getSiblings,
        read: _read,
        write: _write
    };
})();
;
/* === SOURCE: j0503b-binder-runtime.js === */
// PATH: j0/src/0500-ui-patterns/j0503b-binder-runtime.js
(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || !j0.bus || !j0.ui || !j0.ui._binderIo) {
        return;
    }

    const io = j0.ui._binderIo;
    const debounceMap = new Map();
    const lastVal = new Map();

    function propagate(source) {
        const canonical = io.read(source);
        if (canonical === null || lastVal.get(source) === canonical) {
            return;
        }
        lastVal.set(source, canonical);

        const key = source.getAttribute('data-j0-bind');
        const scope = io.getScope(source);
        io.getSiblings(key, scope).forEach((el) => {
            if (el !== source) {
                io.write(el, canonical);
            }
        });
        j0.bus.emit('bind:change', { key, val: canonical, source });
    }

    function propagateDebounced(source) {
        const ms = parseInt(source.getAttribute('data-j0-bind-debounce') ?? '0', 10);
        if (ms <= 0) {
            propagate(source);
            return;
        }
        clearTimeout(debounceMap.get(source));
        debounceMap.set(source, setTimeout(() => {
            debounceMap.delete(source);
            propagate(source);
        }, ms));
    }

    j0.ui.initBindings = function (container) {
        const root = container || document;
        const seen = new Set();

        root.querySelectorAll('[data-j0-bind]').forEach((el) => {
            const key = el.getAttribute('data-j0-bind');
            const scope = io.getScope(el);
            const scopeKey = scope && scope.named ? ('named:' + scope.named) : (scope === document ? 'doc' : scope);
            const groupKey = scopeKey + '::' + key;
            if (seen.has(groupKey)) {
                return;
            }
            seen.add(groupKey);

            const siblings = io.getSiblings(key, scope);
            const source = siblings.find((s) => {
                if (!s.matches('input, select, textarea')) {
                    return false;
                }
                const rect = s.getBoundingClientRect();
                return rect.width > 0 || rect.height > 0 || getComputedStyle(s).display !== 'none';
            }) || siblings.find((s) => s.matches('input, select, textarea'));

            if (!source) {
                return;
            }
            const canonical = io.read(source);
            if (canonical === null) {
                return;
            }
            siblings.forEach((sib) => {
                if (sib !== source) {
                    io.write(sib, canonical);
                }
            });
        });
    };

    j0.ui.bind = function (key, val, scopeRef) {
        let scope = document;
        if (typeof scopeRef === 'string') {
            scope = document.querySelector('[data-j0-bind-scope="' + scopeRef + '"]')
                || document.querySelector(scopeRef)
                || document;
        } else if (scopeRef) {
            scope = scopeRef;
        }

        const siblings = scope._named
            ? io.getSiblings(key, { named: scope._named })
            : Array.from(scope.querySelectorAll ? scope.querySelectorAll('[data-j0-bind="' + key + '"]') : []);

        siblings.forEach((el) => {
            if (el !== document.activeElement) {
                io.write(el, val);
            }
        });
        j0.bus.emit('bind:change', { key, val, source: null });
    };

    function onDomInput(e) {
        const el = e.target.closest('[data-j0-bind]');
        if (el && el.matches('input, select, textarea')) {
            propagateDebounced(el);
        }
    }

    document.addEventListener('input', onDomInput);
    document.addEventListener('change', onDomInput);

    j0.bus.on('window:close', ({ trigger }) => {
        const win = trigger && trigger.closest ? trigger.closest('j0-window') : null;
        if (!win) {
            return;
        }
        win.querySelectorAll('[data-j0-bind]').forEach((el) => {
            clearTimeout(debounceMap.get(el));
            debounceMap.delete(el);
            lastVal.delete(el);
        });
    });

    j0.bus.on('system:ready', () => {
        j0.ui.initBindings(document);
    });
})();
;
/* === SOURCE: j0504-conditioner.js === */
/* PATH: j0/src/0500-ui-patterns/j0040-conditioner.js */
(function () {
    'use strict';

    if (!globalThis.j0?.bus) {
        console.error('[j0ui:Conditioner] requires globalThis.j0.bus.');
        return;
    }

    globalThis.j0.ui = globalThis.j0.ui || {};

    const _state = new Map();

    function _eval(condStr) {
        if (!condStr) return false;
        return condStr.trim().split(/\s+/).some(cond => {
            const sep = cond.indexOf(':');
            if (sep === -1) return false;
            const canal = cond.slice(0, sep);
            const valor = cond.slice(sep + 1);
            return _state.get(canal) === valor;
        });
    }

    function _apply(el) {
        const showWhen   = el.getAttribute('data-j0-show-when');
        const hideWhen   = el.getAttribute('data-j0-hide-when');
        const enableWhen = el.getAttribute('data-j0-enable-when');

        if (showWhen !== null) {
            const visible = _eval(showWhen);
            el.style.display = visible ? '' : 'none';
            el.setAttribute('aria-hidden', visible ? 'false' : 'true');
        }

        if (hideWhen !== null) {
            const hide = _eval(hideWhen);
            el.style.display = hide ? 'none' : '';
            el.setAttribute('aria-hidden', hide ? 'true' : 'false');
        }

        if (enableWhen !== null) {
            const enabled = _eval(enableWhen);
            el.toggleAttribute('disabled', !enabled);
            el.style.pointerEvents = enabled ? '' : 'none';
            el.style.opacity = enabled ? '' : '0.4';
        }
    }

    function _updateAll(scope) {
        const root = scope || document;
        root.querySelectorAll('[data-j0-show-when],[data-j0-hide-when],[data-j0-enable-when]')
            .forEach(_apply);
    }

    globalThis.j0.ui.setState = function (canal, valor) {
        _state.set(canal, valor);
        globalThis.j0.bus.emit('state:set', { canal, valor });
        // @ai0-audit-ignore-next-line: dynamic-bus-event (conditioner state channel broadcast)
        globalThis.j0.bus.emit(`state:${canal}`, { valor });
        _updateAll();
        globalThis.j0.logger?.log(`[j0ui:Conditioner] ${canal} → ${valor}`);
    };

    globalThis.j0.ui.getState = function (canal) {
        return _state.get(canal);
    };

    globalThis.j0.bus.on('state:set', ({ canal, valor }) => {
        if (_state.get(canal) === valor) return; 
        _state.set(canal, valor);
        _updateAll();
    });

    globalThis.j0.bus.on('system:ready', () => {
        _updateAll();
    });

    globalThis.j0.logger?.log('[j0ui:Conditioner] initialized.');
})();
;
/* === SOURCE: j0505-dragger.js === */
// PATH: j0/src/0500-ui-patterns/j0505-dragger.js
(function () {
    'use strict';

    if (!globalThis.j0?.bus) {
        console.error('[j0ui:Dragger] requires globalThis.j0.bus. Check load order.');
        return;
    }

    globalThis.j0.ui = globalThis.j0.ui || {};

    globalThis.j0.ui.dragBounds = {
        rect(el) {
            return {
                get() {
                    const r = el.getBoundingClientRect();
                    return { minX: r.left, maxX: r.right, minY: r.top, maxY: r.bottom };
                },
                contains(x, y) {
                    const b = this.get();
                    return x >= b.minX && x <= b.maxX && y >= b.minY && y <= b.maxY;
                },
                clamp(x, y) {
                    const b = this.get();
                    return {
                        x: Math.max(b.minX, Math.min(b.maxX, x)),
                        y: Math.max(b.minY, Math.min(b.maxY, y)),
                    };
                },
            };
        },
        circle(el) {
            return {
                get() {
                    const r  = el.getBoundingClientRect();
                    const cx = r.left + r.width  / 2;
                    const cy = r.top  + r.height / 2;
                    const radius = Math.min(r.width, r.height) / 2;
                    return { cx, cy, radius };
                },
                contains(x, y) {
                    const { cx, cy, radius } = this.get();
                    return Math.hypot(x - cx, y - cy) <= radius;
                },
                clamp(x, y) {
                    const { cx, cy, radius } = this.get();
                    const dist = Math.hypot(x - cx, y - cy);
                    if (dist <= radius) return { x, y };
                    const angle = Math.atan2(y - cy, x - cx);
                    return { x: cx + radius * Math.cos(angle), y: cy + radius * Math.sin(angle) };
                },
            };
        },
        viewport() {
            return {
                get() {
                    return { minX: 0, maxX: window.innerWidth, minY: 0, maxY: window.innerHeight };
                },
                contains(x, y) {
                    const b = this.get();
                    return x >= b.minX && x <= b.maxX && y >= b.minY && y <= b.maxY;
                },
                clamp(x, y) {
                    const b = this.get();
                    return {
                        x: Math.max(b.minX, Math.min(b.maxX, x)),
                        y: Math.max(b.minY, Math.min(b.maxY, y))
                    };
                }
            };
        }
    };

    globalThis.j0.ui.dragTransform = {
        cartesian: () => (pct) => ({ x: pct.x, y: pct.y }),
        axisX:     () => (pct) => pct.x,
        axisY:     () => (pct) => pct.y,
        polar:     () => (pct) => {
            const x = pct.x * 2 - 1;
            const y = pct.y * 2 - 1;
            return {
                angle:  Math.atan2(y, x),
                radius: Math.min(1, Math.hypot(x, y)),
            };
        },
    };

})();
;
/* === SOURCE: j0505b-drag-dom.js === */
// PATH: j0/src/0500-ui-patterns/j0505b-drag-dom.js
(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || !j0.ui || !j0.ui.dragBounds) {
        return;
    }

    function cssScale(el) {
        const r = el.getBoundingClientRect();
        return {
            x: el.offsetWidth ? r.width / el.offsetWidth : 1,
            y: el.offsetHeight ? r.height / el.offsetHeight : 1
        };
    }

    function snapValue(val, snap) {
        if (!snap || snap === 0) {
            return val;
        }
        if (Array.isArray(snap)) {
            return snap.reduce((prev, cur) => (Math.abs(cur - val) < Math.abs(prev - val) ? cur : prev));
        }
        return Math.round(val / snap) * snap;
    }

    function setCursor(cursor) {
        document.documentElement.style.setProperty('cursor', cursor, 'important');
        document.documentElement.style.setProperty('user-select', cursor ? 'none' : '', 'important');
    }

    function clearCursor() {
        document.documentElement.style.removeProperty('cursor');
        document.documentElement.style.removeProperty('user-select');
    }

    function createGhost(el) {
        const rect = el.getBoundingClientRect();
        const ghost = el.cloneNode(true);
        Object.assign(ghost.style, {
            position: 'fixed',
            left: rect.left + 'px',
            top: rect.top + 'px',
            width: rect.width + 'px',
            height: rect.height + 'px',
            opacity: '0.5',
            pointerEvents: 'none',
            zIndex: '99999',
            boxSizing: 'border-box'
        });
        document.body.appendChild(ghost);
        el.style.opacity = '0.3';
        return ghost;
    }

    function removeGhost(ghost, el) {
        if (ghost) {
            ghost.remove();
        }
        if (el) {
            el.style.opacity = '';
        }
    }

    function findScrollContainer(el) {
        let p = el.parentElement;
        while (p && p !== document.body) {
            const st = getComputedStyle(p);
            if (/auto|scroll/.test(st.overflow + st.overflowX + st.overflowY)) {
                return p;
            }
            p = p.parentElement;
        }
        return null;
    }

    function autoScroll(container, clientX, clientY) {
        if (!container) {
            return;
        }
        const rect = container.getBoundingClientRect();
        const style = getComputedStyle(container);
        if (/auto|scroll/.test(style.overflowX || style.overflow)) {
            if (clientX < rect.left + 40) {
                container.scrollLeft -= 10;
            }
            if (clientX > rect.right - 40) {
                container.scrollLeft += 10;
            }
        }
        if (/auto|scroll/.test(style.overflowY || style.overflow)) {
            if (clientY < rect.top + 40) {
                container.scrollTop -= 10;
            }
            if (clientY > rect.bottom - 40) {
                container.scrollTop += 10;
            }
        }
    }

    function resolveBounds(bounds, el) {
        if (!bounds || bounds === 'parent') {
            return j0.ui.dragBounds.rect(el.parentElement);
        }
        if (bounds === 'viewport') {
            return j0.ui.dragBounds.viewport();
        }
        if (bounds instanceof Element) {
            return j0.ui.dragBounds.rect(bounds);
        }
        return bounds;
    }

    j0.ui._dragDom = {
        cssScale,
        snapValue,
        setCursor,
        clearCursor,
        createGhost,
        removeGhost,
        findScrollContainer,
        autoScroll,
        resolveBounds
    };
})();
;
/* === SOURCE: j0505c-drag-motion.js === */
// PATH: j0/src/0500-ui-patterns/j0505c-drag-motion.js
(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || !j0.ui) {
        return;
    }

    const MOMENTUM_WINDOW_MS = 80;
    const MOMENTUM_DECAY = 0.92;
    const NAV_KEYS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'];

    function velocityTracker() {
        const samples = [];
        return {
            track(x, y, t) {
                samples.push({ x, y, t });
                const cutoff = t - MOMENTUM_WINDOW_MS;
                while (samples.length > 1 && samples[0].t < cutoff) {
                    samples.shift();
                }
            },
            velocity() {
                if (samples.length < 2) {
                    return { vx: 0, vy: 0 };
                }
                const a = samples[0];
                const b = samples[samples.length - 1];
                const dt = b.t - a.t;
                return dt > 0 ? { vx: (b.x - a.x) / dt, vy: (b.y - a.y) / dt } : { vx: 0, vy: 0 };
            }
        };
    }

    function runMomentum(velTracker, startPct, boundsObj, buildCtx, onMomentum, origEvent) {
        const vel = velTracker.velocity();
        let vx = vel.vx;
        let vy = vel.vy;
        let px = startPct.x;
        let py = startPct.y;

        function decay() {
            if (Math.abs(vx) < 0.0001 && Math.abs(vy) < 0.0001) {
                return;
            }
            px = Math.max(0, Math.min(1, px + vx));
            py = Math.max(0, Math.min(1, py + vy));
            vx *= MOMENTUM_DECAY;
            vy *= MOMENTUM_DECAY;
            const b = boundsObj.get();
            const mc = buildCtx(b.minX + px * (b.maxX - b.minX), b.minY + py * (b.maxY - b.minY), origEvent);
            onMomentum(mc);
            requestAnimationFrame(decay);
        }

        requestAnimationFrame(decay);
    }

    function stepFromKey(e, pctX, pctY) {
        if (!NAV_KEYS.includes(e.key)) {
            return null;
        }
        const step = e.shiftKey ? 0.1 : 0.01;
        let nx = pctX;
        let ny = pctY;
        if (e.key === 'ArrowLeft') { nx = Math.max(0, nx - step); }
        if (e.key === 'ArrowRight') { nx = Math.min(1, nx + step); }
        if (e.key === 'ArrowUp') { ny = Math.max(0, ny - step); }
        if (e.key === 'ArrowDown') { ny = Math.min(1, ny + step); }
        if (e.key === 'Home') { nx = 0; }
        if (e.key === 'End') { nx = 1; }
        if (e.key === 'PageUp') { ny = Math.max(0, ny - 0.1); }
        if (e.key === 'PageDown') { ny = Math.min(1, ny + 0.1); }
        return { nx, ny };
    }

    function buildCtx(el, boundsObj, options, startClientX, startClientY, startValue, cancelFn, clientX, clientY, event) {
        const dom = j0.ui._dragDom;
        const scale = dom.cssScale(el.parentElement || el);
        const x = options.axis === 'y' ? (startClientX / scale.x) : (clientX / scale.x);
        const y = options.axis === 'x' ? (startClientY / scale.y) : (clientY / scale.y);
        const clamped = (options.clamp || ((cx, cy) => boundsObj.clamp(cx, cy)))(x, y);
        const b = boundsObj.get();
        const pct = {
            x: dom.snapValue(Math.max(0, Math.min(1, (clamped.x - b.minX) / ((b.maxX - b.minX) || 1))), options.snap),
            y: dom.snapValue(Math.max(0, Math.min(1, (clamped.y - b.minY) / ((b.maxY - b.minY) || 1))), options.snap)
        };
        return {
            el,
            x: clamped.x,
            y: clamped.y,
            dx: clamped.x - startClientX / scale.x,
            dy: clamped.y - startClientY / scale.y,
            pct,
            value: options.transform(pct, { el, event }),
            startValue,
            originalEvent: event,
            cancel: cancelFn
        };
    }

    function applyKeyStep(e, el, boundsObj, options, currentCtx, startValue, makeCtx) {
        const pctX = currentCtx ? currentCtx.pct.x : 0;
        const pctY = currentCtx ? currentCtx.pct.y : 0;
        const next = stepFromKey(e, pctX, pctY);
        if (!next) {
            return null;
        }
        e.preventDefault();
        const b = boundsObj.get();
        const resolvedStart = startValue || options.transform({ x: pctX, y: pctY }, { el, event: e });
        const ctx = makeCtx(
            b.minX + next.nx * ((b.maxX - b.minX) || 1),
            b.minY + next.ny * ((b.maxY - b.minY) || 1),
            e,
            resolvedStart
        );
        if (options.onMove) {
            options.onMove(ctx);
        }
        const val = typeof ctx.value === 'number' ? ctx.value : ctx.pct.x;
        el.setAttribute('aria-valuenow', String(parseFloat(val.toFixed(4))));
        return { ctx, startValue: resolvedStart };
    }

    j0.ui._dragMotion = {
        velocityTracker,
        runMomentum,
        stepFromKey,
        buildCtx,
        applyKeyStep
    };
})();
;
/* === SOURCE: j0505d-draggable.js === */
// PATH: j0/src/0500-ui-patterns/j0505d-draggable.js
(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || !j0.ui || !j0.ui._dragDom || !j0.ui._dragMotion) {
        return;
    }

    const dom = j0.ui._dragDom;
    const motion = j0.ui._dragMotion;

    j0.ui.draggable = function (el, opts = {}) {
        const options = Object.assign({
            axis: 'xy', bounds: 'parent', contains: null, clamp: null,
            transform: j0.ui.dragTransform.cartesian(), threshold: 4, snap: 0,
            ghost: false, momentum: false, enabled: () => true, cursor: null,
            onStart: null, onMove: null, onEnd: null, onCancel: null, onMomentum: null
        }, opts);

        let active = false;
        let cancelled = false;
        let startClientX = 0;
        let startClientY = 0;
        let ghostEl = null;
        let scrollCont = null;
        let velTracker = null;
        let startValue = null;
        let currentCtx = null;
        let rafScroll = null;
        const boundsObj = dom.resolveBounds(options.bounds, el);

        function cancelDrag() {
            cancelled = true;
        }

        function buildCtx(clientX, clientY, event, startOverride) {
            const sv = startOverride !== undefined ? startOverride : startValue;
            return motion.buildCtx(el, boundsObj, options, startClientX, startClientY, sv, cancelDrag, clientX, clientY, event);
        }

        function endDrag(e, isCancel) {
            if (!active) {
                return;
            }
            active = false;
            el.removeEventListener('pointermove', onPointerMove);
            el.removeEventListener('pointerup', onPointerUp);
            cancelAnimationFrame(rafScroll);
            dom.clearCursor();
            dom.removeGhost(ghostEl, el);
            ghostEl = null;
            if (isCancel && currentCtx) {
                if (options.onCancel) {
                    options.onCancel(currentCtx);
                }
            } else if (currentCtx) {
                if (options.onEnd) {
                    options.onEnd(currentCtx);
                }
                if (options.momentum && velTracker && options.onMomentum) {
                    motion.runMomentum(velTracker, currentCtx.pct, boundsObj, buildCtx, options.onMomentum, e);
                }
            }
            currentCtx = null;
            cancelled = false;
            startValue = null;
        }

        function onPointerMove(e) {
            if (!active) {
                return;
            }
            if (!currentCtx) {
                if (Math.hypot(e.clientX - startClientX, e.clientY - startClientY) < options.threshold) {
                    return;
                }
                currentCtx = buildCtx(startClientX, startClientY, e);
                startValue = currentCtx.value;
                currentCtx.startValue = startValue;
                if (!ghostEl && options.ghost) {
                    ghostEl = dom.createGhost(el);
                }
                dom.setCursor(options.cursor || (options.axis === 'x' ? 'ew-resize' : options.axis === 'y' ? 'ns-resize' : 'grabbing'));
                if (options.onStart) {
                    options.onStart(currentCtx);
                }
                if (cancelled) {
                    endDrag(e, true);
                    return;
                }
            }
            currentCtx = buildCtx(e.clientX, e.clientY, e);
            if (velTracker) {
                velTracker.track(e.clientX, e.clientY, e.timeStamp);
            }
            if (ghostEl) {
                ghostEl.style.left = currentCtx.x + 'px';
                ghostEl.style.top = currentCtx.y + 'px';
            }
            if (options.onMove) {
                options.onMove(currentCtx);
            }
            if (cancelled) {
                endDrag(e, true);
                return;
            }
            if (scrollCont) {
                cancelAnimationFrame(rafScroll);
                rafScroll = requestAnimationFrame(() => dom.autoScroll(scrollCont, e.clientX, e.clientY));
            }
        }

        function onPointerUp(e) {
            endDrag(e, false);
        }

        function onKeyDown(e) {
            if (e.key === 'Escape' && active) {
                endDrag(e, true);
                return;
            }
            const res = motion.applyKeyStep(e, el, boundsObj, options, currentCtx, startValue, buildCtx);
            if (res) {
                startValue = res.startValue;
                currentCtx = res.ctx;
            }
        }

        function onPointerDown(e) {
            if ((e.button !== 0 && e.pointerType === 'mouse') || !options.enabled()) {
                return;
            }
            e.preventDefault();
            active = true;
            cancelled = false;
            currentCtx = null;
            startClientX = e.clientX;
            startClientY = e.clientY;
            velTracker = options.momentum ? motion.velocityTracker() : null;
            scrollCont = dom.findScrollContainer(el);
            el.setPointerCapture(e.pointerId);
            el.addEventListener('pointermove', onPointerMove);
            el.addEventListener('pointerup', onPointerUp);
            el.addEventListener('pointercancel', (ev) => endDrag(ev, true), { once: true });
        }

        if (!el.hasAttribute('role')) { el.setAttribute('role', 'slider'); }
        if (!el.hasAttribute('tabindex')) { el.setAttribute('tabindex', '0'); }
        el.addEventListener('pointerdown', onPointerDown);
        el.addEventListener('keydown', onKeyDown);

        return {
            destroy() {
                el.removeEventListener('pointerdown', onPointerDown);
                el.removeEventListener('keydown', onKeyDown);
                if (active) {
                    endDrag(null, true);
                }
            }
        };
    };
})();
;
/* === SOURCE: j0505e-draggable-group.js === */
// PATH: j0/src/0500-ui-patterns/j0505e-draggable-group.js
(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || !j0.ui || !j0.ui.draggable) {
        return;
    }

    j0.ui.draggableGroup = function (elements, opts = {}) {
        const options = Object.assign({
            axis: 'x',
            bounds: 'parent',
            collide: 'push',
            snap: 0,
            onMove: null,
            onEnd: null
        }, opts);

        const prop = options.axis === 'x' ? 'left' : 'top';
        const positions = new Map();
        elements.forEach((el, i) => {
            const pct = parseFloat(el.style[prop]);
            positions.set(el, isNaN(pct) ? i / Math.max(1, elements.length - 1) : pct / 100);
        });

        const snapped = new Map();

        function moveNeighbor(neighbor, pct) {
            positions.set(neighbor, pct);
            neighbor.style[prop] = (pct * 100) + '%';
            if (options.onMove) {
                options.onMove({ el: neighbor, pct: { x: pct, y: 0 }, value: pct });
            }
        }

        function handlePush(newPct, prev, next, prevPct, nextPct) {
            if (newPct > nextPct && next) {
                moveNeighbor(next, newPct);
            }
            if (newPct < prevPct && prev) {
                moveNeighbor(prev, newPct);
            }
        }

        function handleSnap(el, idx, newPct, next, nextPct, origEvent) {
            const partner = snapped.get(el);
            if (partner) {
                const pIdx = elements.indexOf(partner);
                const clamped = pIdx < idx
                    ? Math.max(positions.get(elements[pIdx - 1] ?? null) ?? 0, newPct)
                    : Math.min(positions.get(elements[pIdx + 1] ?? null) ?? 1, newPct);
                moveNeighbor(partner, clamped);
            }
            if (Math.abs(newPct - nextPct) < 0.01 && next && !snapped.has(el)) {
                snapped.set(el, next);
                snapped.set(next, el);
                el.setAttribute('data-j0-drag-snapped', 'true');
                next.setAttribute('data-j0-drag-snapped', 'true');
            }
            if (origEvent && origEvent.altKey && snapped.has(el)) {
                const p = snapped.get(el);
                snapped.delete(el);
                snapped.delete(p);
                el.removeAttribute('data-j0-drag-snapped');
                if (p) { p.removeAttribute('data-j0-drag-snapped'); }
            }
        }

        const handles = elements.map((el, idx) => j0.ui.draggable(el, {
            axis: options.axis,
            bounds: options.bounds,
            snap: options.snap,
            transform: j0.ui.dragTransform.axisX(),
            enabled: () => true,

            onMove(ctx) {
                let newPct = ctx.pct.x;
                const prev = elements[idx - 1];
                const next = elements[idx + 1];
                const prevPct = prev ? positions.get(prev) : -Infinity;
                const nextPct = next ? positions.get(next) : Infinity;

                if (options.collide === 'stop') {
                    newPct = Math.max(prevPct, Math.min(nextPct, newPct));
                } else if (options.collide === 'push') {
                    handlePush(newPct, prev, next, prevPct, nextPct);
                } else if (options.collide === 'snap') {
                    handleSnap(el, idx, newPct, next, nextPct, ctx.originalEvent);
                }

                positions.set(el, newPct);
                el.style[prop] = (newPct * 100) + '%';
                el.setAttribute('aria-valuenow', newPct.toFixed(4));
                if (options.onMove) {
                    options.onMove({ el, pct: { x: newPct, y: 0 }, value: newPct, allPositions: Object.fromEntries(positions) });
                }
            },

            onEnd(ctx) {
                if (options.onEnd) {
                    options.onEnd({ el, pct: ctx.pct, value: ctx.value, allPositions: Object.fromEntries(positions) });
                }
            }
        }));

        return {
            getPositions: () => Object.fromEntries(positions),
            setPosition(el, pct) {
                positions.set(el, pct);
                el.style[prop] = (pct * 100) + '%';
            },
            destroy() {
                handles.forEach((h) => h.destroy());
            }
        };
    };
})();
;
/* === SOURCE: j0505f-drag-init.js === */
// PATH: j0/src/0500-ui-patterns/j0505f-drag-init.js
(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || !j0.bus || !j0.ui || !j0.ui.draggable) {
        return;
    }

    function emitBoundMove(target, value) {
        const key = target.getAttribute('data-j0-bind');
        if (key && j0.ui.bind) {
            j0.ui.bind(key, value, target.closest('[data-j0-bind-scope]') || document);
        }
    }

    function initGroupTrack(track) {
        if (track._j0DragHandle) {
            return;
        }
        const orderAttr = track.getAttribute('data-j0-drag-order');
        const thumbs = orderAttr
            ? orderAttr.split(',').map((k) => track.querySelector('[data-j0-bind="' + k.trim() + '"]')).filter(Boolean)
            : Array.from(track.querySelectorAll('[data-j0-draggable]'));
        if (thumbs.length < 2) {
            return;
        }
        track._j0DragHandle = j0.ui.draggableGroup(thumbs, {
            axis: track.getAttribute('data-j0-drag-axis') || 'x',
            collide: track.getAttribute('data-j0-drag-collide') || 'push',
            snap: parseFloat(track.getAttribute('data-j0-drag-snap') || '0'),
            bounds: track,
            onMove({ el, value }) { emitBoundMove(el, value); }
        });
    }

    function initSingleDraggable(el) {
        if (el._j0DraggableBound || el.closest('[data-j0-drag-group-container]')) {
            return;
        }
        el._j0DraggableBound = true;
        const axis = el.getAttribute('data-j0-drag-axis') || 'xy';
        const transform = axis === 'x'
            ? j0.ui.dragTransform.axisX()
            : (axis === 'y' ? j0.ui.dragTransform.axisY() : j0.ui.dragTransform.cartesian());
        j0.ui.draggable(el, {
            axis,
            ghost: el.hasAttribute('data-j0-drag-ghost'),
            snap: parseFloat(el.getAttribute('data-j0-drag-snap') || '0'),
            transform,
            onMove({ el: target, value }) { emitBoundMove(target, value); }
        });
    }

    function autoInit() {
        document.querySelectorAll('[data-j0-drag-group-container]').forEach(initGroupTrack);
        document.querySelectorAll('[data-j0-draggable]').forEach(initSingleDraggable);
    }

    j0.bus.on('system:ready', autoInit);

    j0.bus.on('dom:updated', ({ container }) => {
        if (container && container.querySelector('[data-j0-drag-group-container], [data-j0-draggable]')) {
            autoInit();
        }
    });

    j0.bus.on('window:close', ({ trigger }) => {
        const win = trigger && trigger.closest ? trigger.closest('j0-window') : null;
        if (!win) {
            return;
        }
        win.querySelectorAll('[data-j0-drag-group-container]').forEach((track) => {
            if (track._j0DragHandle) {
                track._j0DragHandle.destroy();
                track._j0DragHandle = null;
            }
        });
    });
})();
;
/* === SOURCE: j0506-floater.js === */
// PATH: ai0/j0/src/0500-ui-patterns/j0506-floater.js
(function () {
    'use strict';

    const root = typeof globalThis !== 'undefined' ? globalThis : {};
    if (!root.j0 || !root.j0.bus) {
        return;
    }

    const j0 = root.j0;
    j0.ui = j0.ui || {};

    const activeFloaters = new Set();
    const VIEWPORT_MARGIN = 8;

    function clampPosition(el, rawX, rawY) {
        const vw = typeof window !== 'undefined' ? window.innerWidth : 1024;
        const vh = typeof window !== 'undefined' ? window.innerHeight : 768;
        const rect = el.getBoundingClientRect();
        const width = rect.width || 180;
        const height = rect.height || 80;

        const maxX = Math.max(VIEWPORT_MARGIN, vw - width - VIEWPORT_MARGIN);
        const maxY = Math.max(VIEWPORT_MARGIN, vh - height - VIEWPORT_MARGIN);

        return {
            x: Math.max(VIEWPORT_MARGIN, Math.min(rawX, maxX)),
            y: Math.max(VIEWPORT_MARGIN, Math.min(rawY, maxY))
        };
    }

    function teleportToBody(el) {
        if (typeof document !== 'undefined' && document.body && el.parentElement !== document.body) {
            document.body.appendChild(el);
        }
    }

    function closeAll(exceptEl) {
        activeFloaters.forEach(function (el) {
            if (exceptEl && el === exceptEl) {
                return;
            }
            el.setAttribute('data-j0-hidden', 'true');
            el.setAttribute('data-j0-floater', 'closed');
            activeFloaters.delete(el);
        });
    }

    function openAt(el, x, y) {
        if (!el) {
            return;
        }
        j0.bus.emit('ui:dismiss', { source: el });
        teleportToBody(el);
        el.setAttribute('data-j0-hidden', 'false');
        el.setAttribute('data-j0-floater', 'open');

        let targetY = y;
        const headerEl = el.firstElementChild;
        if (headerEl && headerEl.classList.contains('j0-menu-header')) {
            const padTop = parseFloat(getComputedStyle(el).paddingTop) || 0;
            let offset = padTop + headerEl.getBoundingClientRect().height;
            const nextEl = headerEl.nextElementSibling;
            if (nextEl && nextEl.getAttribute('role') === 'separator') {
                const sepStyle = getComputedStyle(nextEl);
                offset += nextEl.getBoundingClientRect().height
                    + (parseFloat(sepStyle.marginTop) || 0)
                    + (parseFloat(sepStyle.marginBottom) || 0);
            }
            targetY = y - offset;
        }

        const pos = clampPosition(el, x, targetY);
        el.style.setProperty('--j0-float-x', pos.x + 'px');
        el.style.setProperty('--j0-float-y', pos.y + 'px');
        activeFloaters.add(el);
        j0.bus.emit('ui:floater:open', { target: el, x: pos.x, y: pos.y });
    }

    function openForTrigger(trigger, el) {
        if (!trigger || !el) {
            return;
        }
        const rect = trigger.getBoundingClientRect();
        openAt(el, rect.left, rect.bottom + 4);
    }

    j0.ui.floatAt = openAt;
    j0.ui.floatOpen = openForTrigger;
    j0.ui.floatCloseAll = function () {
        closeAll(null);
    };

    j0.bus.on('ui:dismiss', function (payload) {
        const exceptEl = payload && payload.source ? payload.source : null;
        closeAll(exceptEl);
    });

    if (typeof document !== 'undefined') {
        document.addEventListener('click', function (event) {
            const trigger = event.target.closest('[data-j0-float]');
            if (trigger) {
                const targetId = trigger.getAttribute('data-j0-float');
                const panel = targetId ? document.querySelector('[data-j0-float-id="' + targetId + '"]') : null;
                if (panel) {
                    event.preventDefault();
                    if (activeFloaters.has(panel)) {
                        closeAll(null);
                    } else {
                        openForTrigger(trigger, panel);
                    }
                }
                return;
            }

            if (activeFloaters.size === 0) {
                return;
            }
            const insideFloater = event.target.closest('[data-j0-floater="open"]');
            if (!insideFloater) {
                j0.bus.emit('ui:dismiss', {});
            }
        });

        document.addEventListener('keydown', function (event) {
            if (event.key === 'Escape' && activeFloaters.size > 0) {
                j0.bus.emit('ui:dismiss', {});
            }
        });
    }

    if (j0.logger && typeof j0.logger.log === 'function') {
        j0.logger.log('[j0ui:Floater] initialized.');
    }
})();
