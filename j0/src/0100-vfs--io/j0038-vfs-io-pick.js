(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || typeof j0.ns !== 'function') {
        return;
    }
    const ns = j0.ns('vfs.internal');
    if (!ns.errors || !ns.ioSniff || ns.ioPick) {
        return;
    }

    const { VfsError, wrap } = ns.errors;

    function isAbort(err) {
        return Boolean(err && err.name === 'AbortError');
    }

    async function pickWithDialog(options) {
        const pickerOpts = { multiple: Boolean(options.multiple) };
        if (Array.isArray(options.types)) {
            pickerOpts.types = options.types;
        }
        if (options.startIn) {
            pickerOpts.startIn = options.startIn;
        }
        let handles;
        try {
            handles = await globalThis.showOpenFilePicker(pickerOpts);
        } catch (err) {
            if (isAbort(err)) {
                return [];
            }
            throw wrap(err, { op: 'pick' });
        }
        const items = [];
        for (let i = 0; i < handles.length; i++) {
            const file = await handles[i].getFile();
            items.push(await ns.ioSniff.toIntakeItem(file, { source: 'pick', handle: handles[i] }));
        }
        return items;
    }

    function pickWithInput(options) {
        const doc = globalThis.document;
        if (!doc || typeof doc.createElement !== 'function') {
            return Promise.reject(new VfsError('EUNSUPPORTED', 'File picker is not available.', { op: 'pick' }));
        }
        const input = doc.createElement('input');
        input.type = 'file';
        input.multiple = Boolean(options.multiple);
        if (typeof options.accept === 'string' && options.accept !== '') {
            input.accept = options.accept;
        }
        return new Promise((resolve, reject) => {
            const finish = async () => {
                try {
                    const files = input.files ? Array.from(input.files) : [];
                    const items = [];
                    for (let i = 0; i < files.length; i++) {
                        items.push(await ns.ioSniff.toIntakeItem(files[i], { source: 'pick', handle: null }));
                    }
                    resolve(items);
                } catch (err) {
                    reject(wrap(err, { op: 'pick' }));
                }
            };
            input.addEventListener('change', finish, { once: true });
            input.addEventListener('cancel', () => resolve([]), { once: true });
            input.click();
        });
    }

    async function pick(options = {}) {
        if (typeof globalThis.showOpenFilePicker === 'function') {
            return pickWithDialog(options);
        }
        return pickWithInput(options);
    }

    ns.ioPick = Object.freeze({ pick });
})();