(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || typeof j0.ns !== 'function') {
        return;
    }
    const ns = j0.ns('vfs.internal');
    if (!ns.errors || !ns.path || !ns.events || ns.registry) {
        return;
    }

    const { VfsError } = ns.errors;
    const OPS = ['stat', 'read', 'write', 'remove', 'list'];
    const mounts = new Map();
    const connect = (entry) => ns.link && ns.link.connect(entry);
    const disconnect = (entry) => ns.link && ns.link.disconnect(entry);

    function invalid(message, name) {
        return new VfsError('EINVAL', message, { mount: typeof name === 'string' ? name : '', op: 'mount' });
    }

    function checkBackend(name, backend) {
        if (!backend || typeof backend !== 'object' || !backend.caps || typeof backend.caps !== 'object') {
            throw invalid('Backend needs a caps object.', name);
        }
        const needed = OPS.concat(['probe']);
        if (backend.caps.sync) {
            OPS.forEach((op) => needed.push(op + 'Sync'));
        }
        needed.forEach((member) => {
            if (typeof backend[member] !== 'function') {
                throw invalid('Backend is missing ' + member + '().', name);
            }
        });
    }

    const describe = (err) => String((err && err.message) || err || 'probe-failed');
    const outcome = (entry) => (entry.state === 'ok' ? { ok: true } : { ok: false, reason: entry.reason });

    function settle(entry, result) {
        const ok = Boolean(result && result.ok);
        entry.state = ok ? 'ok' : 'unavailable';
        entry.reason = ok ? '' : String((result && result.reason) || 'probe-failed');
        return outcome(entry);
    }

    function startProbe(entry) {
        let result;
        try {
            result = entry.backend.probe();
        } catch (err) {
            result = { ok: false, reason: describe(err) };
        }
        if (result && typeof result.then === 'function') {
            entry.state = 'probing';
            entry.ready = result.then(
                (value) => settle(entry, value),
                (err) => settle(entry, { ok: false, reason: describe(err) })
            );
            return;
        }
        entry.ready = Promise.resolve(settle(entry, result));
    }

    function get(name, op) {
        const entry = mounts.get(name);
        if (!entry) {
            throw new VfsError('ENOMOUNT', 'Unknown mount: ' + String(name), { mount: String(name), op: op || '' });
        }
        return entry;
    }

    function capsOf(entry) {
        const caps = Object.assign({}, entry.backend.caps);
        if (entry.state === 'unavailable') {
            caps.persistent = false;
        }
        return Object.freeze(caps);
    }

    function mount(name, backend, options) {
        if (typeof name !== 'string' || !ns.path.isMount(name)) {
            throw invalid('Invalid mount name.', name);
        }
        if (mounts.has(name)) {
            throw new VfsError('EEXIST', 'Mount already exists: ' + name, { mount: name, op: 'mount' });
        }
        checkBackend(name, backend);
        const receipts = (options || {}).receipts === undefined ? 'off' : options.receipts;
        if (receipts !== 'off') {
            throw new VfsError('EUNSUPPORTED', 'Receipts arrive with E2.', { mount: name, op: 'mount', unmet: ['receipts'] });
        }
        const entry = { name, backend, state: 'probing', reason: '', ready: null };
        mounts.set(name, entry);
        connect(entry);
        startProbe(entry);
        ns.events.mounted(name);
    }

    function unmount(name) {
        disconnect(get(name, 'unmount'));
        mounts.delete(name);
        ns.events.unmounted(name);
    }

    function list() {
        return Array.from(mounts.values()).map((entry) => ({ name: entry.name, caps: capsOf(entry), state: entry.state }));
    }

    async function ready(name) {
        return get(name, 'ready').ready;
    }

    function caps(spec) {
        return capsOf(get(ns.path.parseSpec(spec).mount, 'caps'));
    }

    ns.registry = Object.freeze({ mount, unmount, list, ready, caps, get });
})();