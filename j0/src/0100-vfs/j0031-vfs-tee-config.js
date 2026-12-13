(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || typeof j0.ns !== 'function') {
        return;
    }
    const ns = j0.ns('vfs.internal');
    if (!ns.errors || ns.teeConfig) {
        return;
    }

    const { VfsError } = ns.errors;
    const ACKS = ['all', 'primary', 'any'];
    const OPS = ['stat', 'read', 'write', 'remove', 'list', 'probe'];
    const SYNC_OPS = ['statSync', 'readSync', 'writeSync', 'removeSync', 'listSync'];
    const bad = (message) => new TypeError('[vfs.tee] ' + message);
    const every = (layers, key) => layers.every((layer) => layer.caps[key] === true);
    const some = (layers, key) => layers.some((layer) => layer.caps[key] === true);

    function checkLayer(layer, index) {
        if (!layer || typeof layer !== 'object' || !layer.caps || typeof layer.caps !== 'object') {
            throw bad('layer ' + index + ' needs a caps object.');
        }
        if (layer.kind === 'remote') {
            throw new VfsError('EINVAL', 'A remote backend cannot be a tee layer: use mirror.', { op: 'mount' });
        }
        const needed = layer.caps.sync ? OPS.concat(SYNC_OPS) : OPS;
        needed.forEach((member) => {
            if (typeof layer[member] !== 'function') {
                throw bad('layer ' + index + ' is missing ' + member + '().');
            }
        });
    }

    function limitOf(layers, key) {
        const values = layers.map((layer) => layer.caps[key]).filter((value) => Number.isInteger(value));
        return values.length === 0 ? null : Math.min(...values);
    }

    // What a successful write proves: every layer wrote (OR), the primary wrote, or only one is certain (AND).
    function guaranteed(layers, ack, key) {
        if (ack === 'all') {
            return some(layers, key);
        }
        return ack === 'primary' ? layers[0].caps[key] === true : every(layers, key);
    }

    function deriveCaps(layers, ack) {
        return Object.freeze({
            sync: every(layers, 'sync'),
            binary: every(layers, 'binary'),
            rev: ack === 'primary' && layers[0].caps.rev === true,
            changes: false,
            persistent: guaranteed(layers, ack, 'persistent'),
            ssr: guaranteed(layers, ack, 'ssr'),
            mtime: every(layers, 'mtime'),
            caseSensitive: every(layers, 'caseSensitive'),
            emptyDirs: every(layers, 'emptyDirs'),
            transactional: false,
            watch: some(layers, 'watch'),
            move: false,
            maxValueBytes: limitOf(layers, 'maxValueBytes'),
            maxTotalBytes: limitOf(layers, 'maxTotalBytes')
        });
    }

    function orderOf(readOrder, count) {
        const all = Array.from({ length: count }, (unused, index) => index);
        if (readOrder === undefined || readOrder === 'first') {
            return all;
        }
        if (readOrder === 'last') {
            return all.reverse();
        }
        const listed = Array.isArray(readOrder) && readOrder.length > 0;
        const valid = listed && new Set(readOrder).size === readOrder.length
            && readOrder.every((index) => Number.isInteger(index) && index >= 0 && index < count);
        if (!valid) {
            throw bad('readOrder must be "first", "last" or unique layer indexes.');
        }
        return readOrder.slice();
    }

    function normalize(layers, options) {
        if (!Array.isArray(layers) || layers.length < 2) {
            throw bad('needs an array of at least two layers.');
        }
        layers.forEach(checkLayer);
        const o = options || {};
        const ack = o.ack === undefined ? 'all' : o.ack;
        if (!ACKS.includes(ack)) {
            throw bad('ack must be "all", "primary" or "any".');
        }
        if (o.repair !== undefined && typeof o.repair !== 'boolean') {
            throw bad('repair must be a boolean.');
        }
        const caps = deriveCaps(layers, ack);
        const order = orderOf(o.readOrder, layers.length);
        return { layers: layers.slice(), ack, repair: o.repair === true, order, caps, raw: caps.binary ? 'bytes' : 'text' };
    }

    function verdict(results, ack) {
        const oks = results.map((result) => Boolean(result && result.ok));
        let pass = oks.some(Boolean);
        if (ack === 'all') {
            pass = oks.every(Boolean);
        }
        if (ack === 'primary') {
            pass = oks[0];
        }
        const failed = oks.map((ok, index) => (ok ? -1 : index)).filter((index) => index >= 0);
        const reason = failed.map((i) => String((results[i] && results[i].reason) || 'probe-failed')).join(',');
        return { pass, failed, reason };
    }

    ns.teeConfig = Object.freeze({ normalize, verdict });
})();