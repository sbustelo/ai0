(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || typeof j0.ns !== 'function') {
        return;
    }
    const ns = j0.ns('vfs.internal');
    if (!ns.errors || ns.idbTx) {
        return;
    }

    const { VfsError } = ns.errors;
    const DB_VERSION = 1;

    function unavailable() {
        const info = { unmet: ['indexedDB'], reason: 'idb-unavailable' };
        return new VfsError('EUNSUPPORTED', 'IndexedDB is unavailable.', info);
    }

    // nodes: metadata only (listing never reads bytes). data: the bytes. sys: the revision counter.
    function upgrade(db) {
        db.createObjectStore('nodes', { keyPath: 'path' });
        db.createObjectStore('data');
        db.createObjectStore('sys', { keyPath: 'key' });
    }

    function openDb(name) {
        return new Promise((resolve, reject) => {
            const factory = globalThis.indexedDB;
            if (!factory) {
                reject(unavailable());
                return;
            }
            let req = null;
            try {
                req = factory.open(name, DB_VERSION);
            } catch (err) {
                reject(err);
                return;
            }
            req.onupgradeneeded = () => upgrade(req.result);
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
        });
    }

    function request(req) {
        return new Promise((resolve, reject) => {
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
        });
    }

    function abortQuietly(tx) {
        try {
            tx.abort();
            return true;
        } catch (err) {
            return false;
        }
    }

    // Runs fn(tx) and commits only if it resolves. Any throw aborts the transaction, so a failed write leaves no trace.
    // fn may await IDB requests only: any other await lets the transaction auto-commit.
    async function transact(db, stores, mode, fn) {
        const tx = db.transaction(stores, mode);
        const finished = new Promise((resolve, reject) => {
            tx.oncomplete = () => resolve();
            tx.onabort = () => reject(tx.error || new Error('Transaction aborted.'));
        });
        finished.catch(() => false);
        let outcome = null;
        try {
            outcome = await fn(tx);
        } catch (err) {
            abortQuietly(tx);
            throw err;
        }
        await finished;
        return outcome;
    }

    // Keys under `path/`. The upper bound is the character after "/", so no sibling can fall inside the range.
    function subtreeRange(path) {
        if (path === '/') {
            return null;
        }
        return globalThis.IDBKeyRange.bound(path + '/', path + '0', false, true);
    }

    ns.idbTx = Object.freeze({ openDb, request, transact, subtreeRange });
})();