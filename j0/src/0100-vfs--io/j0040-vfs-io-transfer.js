(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || typeof j0.ns !== 'function') {
        return;
    }
    const ns = j0.ns('vfs.internal');
    if (!ns.errors || !ns.ioPick || !ns.ioDrop || ns.ioTransfer) {
        return;
    }

    const { VfsError, wrap } = ns.errors;

    function isAbort(err) {
        return Boolean(err && err.name === 'AbortError');
    }

    function isUserActive() {
        const nav = globalThis.navigator;
        return Boolean(nav && nav.userActivation && nav.userActivation.isActive);
    }

    function toBlob(value, mime) {
        if (value instanceof Blob) {
            return value;
        }
        if (typeof value === 'string') {
            return new Blob([value], { type: mime || 'text/plain' });
        }
        if (ArrayBuffer.isView(value) || Object.prototype.toString.call(value) === '[object ArrayBuffer]') {
            return new Blob([value], { type: mime || 'application/octet-stream' });
        }
        throw new VfsError('EINVAL', 'Expected Blob, string, ArrayBuffer or typed array.', { op: 'save' });
    }



    async function safeAbort(writable) {
        if (!writable || typeof writable.abort !== 'function') {
            return;
        }
        try {
            await writable.abort();
        } catch (err) {
            return;
        }
    }

    async function saveViaPicker(blob, options) {
        const pickerOpts = {};
        if (typeof options.name === 'string' && options.name !== '') {
            pickerOpts.suggestedName = options.name;
        }
        if (Array.isArray(options.types)) {
            pickerOpts.types = options.types;
        }
        let handle;
        try {
            handle = await globalThis.showSaveFilePicker(pickerOpts);
        } catch (err) {
            if (isAbort(err)) {
                return null;
            }
            throw wrap(err, { op: 'save' });
        }
        const writable = await handle.createWritable();
        try {
            await writable.write(blob);
            await writable.close();
        } catch (err) {
            await safeAbort(writable);
            throw wrap(err, { op: 'save' });
        }
        return { via: 'picker', handle, bytes: blob.size };
    }

    function saveViaDownload(blob, options) {
        const doc = globalThis.document;
        const URLRef = globalThis.URL;
        if (!doc || typeof doc.createElement !== 'function' || !URLRef || typeof URLRef.createObjectURL !== 'function') {
            throw new VfsError('EUNSUPPORTED', 'Save download fallback is not available.', { op: 'save' });
        }
        const url = URLRef.createObjectURL(blob);
        const link = doc.createElement('a');
        link.href = url;
        link.download = options.name || 'download';
        link.click();
        if (typeof URLRef.revokeObjectURL === 'function') {
            URLRef.revokeObjectURL(url);
        }
        return { via: 'download', handle: null, bytes: blob.size };
    }

    async function save(source, options = {}) {
        const isProducer = typeof source === 'function';
        const raw = isProducer ? await source() : source;
        const blob = toBlob(raw, options.mime);
        const hasPicker = typeof globalThis.showSaveFilePicker === 'function';
        const usePicker = hasPicker && (!isProducer || isUserActive());
        if (usePicker) {
            return saveViaPicker(blob, options);
        }
        return saveViaDownload(blob, options);
    }

    ns.ioTransfer = Object.freeze({ pick: ns.ioPick.pick, drop: ns.ioDrop.drop, save });
})();