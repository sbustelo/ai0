(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || typeof j0.ns !== 'function') {
        return;
    }
    const ns = j0.ns('vfs.internal');
    const needs = ['teeConfig', 'teeDrive', 'teeState', 'teeRead', 'teeList', 'teeWrite'];
    if (needs.some((name) => !ns[name]) || ns.tee) {
        return;
    }

    const OPS = ['stat', 'read', 'write', 'remove', 'list'];

    function probeSync(layer) {
        try {
            return layer.probe();
        } catch (err) {
            return { ok: false, reason: String((err && err.message) || err) };
        }
    }

    function probeAsync(layer) {
        return Promise.resolve().then(() => layer.probe()).catch((err) => ({ ok: false, reason: String((err && err.message) || err) }));
    }

    function probeOf(env) {
        const conclude = (results) => {
            const v = ns.teeConfig.verdict(results, env.ack);
            v.failed.forEach((index) => env.state.failed(index, 'probe', { code: 'EIO' }));
            return v.pass ? { ok: true } : { ok: false, reason: v.reason };
        };
        if (env.caps.sync) {
            return () => conclude(env.layers.map(probeSync));
        }
        return () => Promise.all(env.layers.map(probeAsync)).then(conclude);
    }

    function watchOf(layers) {
        return function watch(cb) {
            const offs = [];
            try {
                layers.filter((layer) => typeof layer.watch === 'function').forEach((layer) => offs.push(layer.watch(cb)));
            } catch (err) {
                offs.forEach((off) => off());
                throw err;
            }
            return () => offs.forEach((off) => off());
        };
    }

    // A chain that writes to every layer. Mount it like any backend: vfs.mount('ui', vfs.tee([cookie, local], opts)).
    function create(layers, options) {
        const cfg = ns.teeConfig.normalize(layers, options);
        const env = Object.assign({}, cfg, { state: ns.teeState.create() });
        const flows = Object.assign({}, ns.teeRead.flows, ns.teeList.flows, ns.teeWrite.flows);
        const backend = { caps: cfg.caps, probe: probeOf(env), attach: env.state.attach };
        OPS.forEach((op) => {
            backend[op] = (...args) => ns.teeDrive.runAsync(env.layers, flows[op](env, ...args));
            if (cfg.caps.sync) {
                backend[op + 'Sync'] = (...args) => ns.teeDrive.runSync(env.layers, flows[op](env, ...args));
            }
        });
        if (cfg.caps.watch) {
            backend.watch = watchOf(env.layers);
        }
        return Object.freeze(backend);
    }

    ns.tee = Object.freeze({ create });
})();