(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || typeof j0.ns !== 'function') {
        return;
    }
    const ns = j0.ns('vfs.internal');
    if (!ns.ioSniff || ns.ioDrop) {
        return;
    }

    const guardedDocs = new WeakSet();

    function hasFiles(dt) {
        if (!dt || !dt.types) {
            return false;
        }
        const types = Array.from(dt.types);
        return types.includes('Files') || types.includes('application/x-moz-file');
    }

    function ensureRootGuard(el) {
        const doc = (el && el.ownerDocument) || globalThis.document;
        if (!doc || typeof doc.addEventListener !== 'function' || guardedDocs.has(doc)) {
            return;
        }
        guardedDocs.add(doc);
        const block = (evt) => {
            if (hasFiles(evt.dataTransfer)) {
                evt.preventDefault();
            }
        };
        doc.addEventListener('dragover', block);
        doc.addEventListener('drop', block);
    }

    // Synchronous snapshot of DataTransfer before the first await.
    function captureSync(dt) {
        if (!dt) {
            return [];
        }
        if (dt.items && dt.items.length > 0) {
            const out = [];
            for (let i = 0; i < dt.items.length; i++) {
                const item = dt.items[i];
                if (item.kind !== 'file') {
                    continue;
                }
                const entry = typeof item.webkitGetAsEntry === 'function' ? item.webkitGetAsEntry() : null;
                const handlePromise = typeof item.getAsFileSystemHandle === 'function'
                    ? item.getAsFileSystemHandle()
                    : null;
                const file = typeof item.getAsFile === 'function' ? item.getAsFile() : null;
                out.push({ file, entry, handlePromise });
            }
            return out;
        }
        return dt.files ? Array.from(dt.files).map((file) => ({ file, entry: null, handlePromise: null })) : [];
    }

    function readDirBatch(reader) {
        return new Promise((resolve, reject) => reader.readEntries(resolve, reject));
    }

    async function readEntryFiles(entry, prefix) {
        if (entry.isFile) {
            return new Promise((resolve, reject) => {
                entry.file((file) => resolve([{ file, path: prefix + entry.name }]), reject);
            });
        }
        if (!entry.isDirectory || typeof entry.createReader !== 'function') {
            return [];
        }
        const reader = entry.createReader();
        const nextPrefix = prefix + entry.name + '/';
        const collected = [];
        let batch = await readDirBatch(reader);
        while (batch && batch.length > 0) {
            for (let i = 0; i < batch.length; i++) {
                const nested = await readEntryFiles(batch[i], nextPrefix);
                nested.forEach((n) => collected.push(n));
            }
            batch = await readDirBatch(reader);
        }
        return collected;
    }

    async function resolveCaptured(captured) {
        const items = [];
        for (let i = 0; i < captured.length; i++) {
            const snap = captured[i];
            const handle = snap.handlePromise ? await snap.handlePromise : null;
            if (snap.entry && snap.entry.isDirectory) {
                const nested = await readEntryFiles(snap.entry, '');
                for (let k = 0; k < nested.length; k++) {
                    items.push(await ns.ioSniff.toIntakeItem(nested[k].file, {
                        path: nested[k].path,
                        source: 'drop',
                        handle: null
                    }));
                }
            } else if (snap.file) {
                items.push(await ns.ioSniff.toIntakeItem(snap.file, { source: 'drop', handle }));
            }
        }
        return items;
    }

    function drop(el, handler, options = {}) {
        if (!el || typeof el.addEventListener !== 'function') {
            throw new TypeError('[vfs.io.drop] Expected a DOM element.');
        }
        if (typeof handler !== 'function') {
            throw new TypeError('[vfs.io.drop] Expected a handler function.');
        }
        ensureRootGuard(el);
        const onDragOver = (evt) => {
            const files = hasFiles(evt.dataTransfer);
            if (files) {
                evt.preventDefault();
            }
            if (typeof options.onHover === 'function') {
                options.onHover(files, evt);
            }
        };
        const onDragLeave = (evt) => {
            if (typeof options.onHover === 'function') {
                options.onHover(false, evt);
            }
        };
        const onDrop = (evt) => {
            if (!hasFiles(evt.dataTransfer)) {
                return;
            }
            evt.preventDefault();
            if (typeof evt.stopPropagation === 'function') {
                evt.stopPropagation();
            }
            const captured = captureSync(evt.dataTransfer);
            resolveCaptured(captured)
                .then((items) => handler(items, evt))
                .catch((err) => {
                    if (j0.logger && typeof j0.logger.error === 'function') {
                        j0.logger.error('[vfs.io.drop] Failed to resolve dropped files.', err);
                    }
                });
        };
        el.addEventListener('dragover', onDragOver);
        el.addEventListener('dragleave', onDragLeave);
        el.addEventListener('drop', onDrop);
        return () => {
            el.removeEventListener('dragover', onDragOver);
            el.removeEventListener('dragleave', onDragLeave);
            el.removeEventListener('drop', onDrop);
        };
    }

    ns.ioDrop = Object.freeze({ drop, hasFiles, captureSync });
})();