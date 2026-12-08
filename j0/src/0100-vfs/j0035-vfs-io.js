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