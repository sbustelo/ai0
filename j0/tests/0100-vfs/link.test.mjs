import test from 'node:test';
import assert from 'node:assert/strict';
import { routerWorld, recordEvents, plainMedium } from './support.mjs';

const E = (code) => ({ name: 'VfsError', code });

function fresh() {
    const world = routerWorld();
    return { world, vfs: world.j0.vfs, ns: world.j0.ns('vfs.internal'), ev: recordEvents(world) };
}

function watching(ns) {
    const base = ns.flat.build(plainMedium());
    const state = { cb: null, offs: 0 };
    const backend = {
        ...base,
        caps: { ...base.caps, watch: true },
        watch(fn) {
            state.cb = fn;
            return () => { state.cb = null; state.offs++; };
        }
    };
    return { backend, state, emit: (event) => state.cb && state.cb(event) };
}

test('the facade exposes tee and kv and the service is registered', () => {
    const { world, vfs } = fresh();
    assert.equal(typeof vfs.tee, 'function');
    assert.equal(typeof vfs.kv, 'function');
    assert.equal(world.j0.get('vfs'), vfs);
});

test('external changes reach the bus with origin external until the mount is removed', () => {
    const { vfs, ns, ev } = fresh();
    const { backend, state, emit } = watching(ns);
    vfs.mount('m', backend);
    ev.take();
    emit({ op: 'write', path: '/a' });
    emit({ op: 'remove', path: '/' });
    const external = (op, path) => ['changed', { mount: 'm', path, op, origin: 'external' }];
    assert.deepEqual(ev.take(), [external('write', '/a'), external('remove', '/')]);
    vfs.unmount('m');
    assert.equal(state.offs, 1);
    emit({ op: 'write', path: '/b' });
    assert.deepEqual(ev.take().filter(([name]) => name === 'changed'), []);
});

test('a watch that throws is reported and the mount keeps working', async () => {
    const { vfs, ns, ev } = fresh();
    const base = ns.flat.build(plainMedium());
    vfs.mount('m', { ...base, caps: { ...base.caps, watch: true }, watch() { throw new Error('no channel'); } });
    const [, payload] = ev.take().find(([name]) => name === 'storage-error');
    assert.deepEqual([payload.mount, payload.op, payload.code], ['m', 'watch', 'EIO']);
    assert.equal((await vfs.write('m:/a', 'x')).stat.size, 1);
});

test('a chain reports a failing layer through the router before the mount event', () => {
    const { vfs, ns, ev } = fresh();
    const bad = ns.flat.build({ ...plainMedium(), probe: () => ({ ok: false, reason: 'blocked' }) });
    vfs.mount('t', vfs.tee([vfs.backends.memory(), bad], { ack: 'primary' }));
    assert.deepEqual(ev.take(), [
        ['degraded', { mount: 't', layer: '1', op: 'probe', code: 'EIO', recovered: false }],
        ['mounted', { mount: 't' }]
    ]);
    assert.equal(vfs.mounts()[0].state, 'ok');
});

test('a chain that needs every layer is an unavailable mount when one is dead', async () => {
    const { vfs, ns } = fresh();
    const bad = ns.flat.build({ ...plainMedium(), probe: () => ({ ok: false, reason: 'blocked' }) });
    vfs.mount('t', vfs.tee([vfs.backends.memory(), bad], { ack: 'all' }));
    assert.deepEqual(await vfs.ready('t'), { ok: false, reason: 'blocked' });
    await assert.rejects(vfs.write('t:/a', 'x'), (e) => e.code === 'EUNSUPPORTED' && e.reason === 'blocked');
});

test('failure and recovery of a layer travel through the bus once each', async () => {
    const { vfs, ev } = fresh();
    const inner = vfs.backends.memory();
    let down = false;
    const flaky = {
        ...inner,
        write: async (...args) => {
            if (down) {
                throw new vfs.VfsError('EIO', 'down');
            }
            return inner.write(...args);
        }
    };
    vfs.mount('t', vfs.tee([vfs.backends.memory(), flaky], { ack: 'primary' }));
    ev.take();
    down = true;
    await vfs.write('t:/a', '1');
    await vfs.write('t:/a', '2');
    down = false;
    await vfs.write('t:/a', '3');
    const seen = ev.take();
    assert.deepEqual(seen.map(([name]) => name), ['degraded', 'changed', 'changed', 'degraded', 'changed']);
    assert.deepEqual(seen[0][1], { mount: 't', layer: '1', op: 'write', code: 'EIO', recovered: false });
    assert.deepEqual(seen[3][1], { mount: 't', layer: '1', op: 'write', code: '', recovered: true });
});

test('a remote backend cannot be mounted as a layer', () => {
    const { vfs } = fresh();
    const remote = { ...vfs.backends.memory(), kind: 'remote' };
    assert.throws(() => vfs.tee([vfs.backends.memory(), remote]), E('EINVAL'));
});