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