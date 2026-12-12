import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld } from '../harness.mjs';
import { ROUTER_FILES, routerWorld, recordEvents, plainMedium } from './support.mjs';

const E = (code) => ({ name: 'VfsError', code });
const paths = (res) => res.entries.map((entry) => entry.path);

function fresh() {
    const world = routerWorld();
    return { world, vfs: world.j0.vfs, ns: world.j0.ns('vfs.internal'), ev: recordEvents(world) };
}

test('the public surface is registered as the vfs service', () => {
    const { world, vfs } = fresh();
    ['mount', 'unmount', 'mounts', 'ready', 'caps', 'stat', 'read', 'write', 'remove', 'list'].forEach((name) => {
        assert.equal(typeof vfs[name], 'function', name);
    });
    assert.equal(typeof vfs.backends.memory, 'function');
    assert.equal(typeof vfs.path.norm, 'function');
    assert.equal(vfs.hash.crc32('123456789'), 0xcbf43926);
    assert.equal(world.j0.get('vfs'), vfs);
    assert.ok(new vfs.VfsError('EIO') instanceof Error);
});

test('mount registers synchronously and unmount removes', () => {
    const { vfs, ev } = fresh();
    vfs.mount('mem', vfs.backends.memory());
    const [entry] = vfs.mounts();
    assert.deepEqual([entry.name, entry.state, entry.caps.rev], ['mem', 'ok', true]);
    assert.deepEqual(ev.take(), [['mounted', { mount: 'mem' }]]);
    vfs.unmount('mem');
    assert.deepEqual(vfs.mounts(), []);
    assert.deepEqual(ev.take(), [['unmounted', { mount: 'mem' }]]);
});

test('mount validates name, backend and options and leaves no trace on failure', () => {
    const { vfs, ev } = fresh();
    const mem = vfs.backends.memory();
    ['', 'Bad', '1x', 'a_b', null, undefined, 5].forEach((name) => assert.throws(() => vfs.mount(name, mem), E('EINVAL')));
    const broken = [null, {}, { ...mem, read: undefined }, { ...mem, probe: undefined }, { ...mem, caps: null }, { ...mem, listSync: undefined }];
    broken.forEach((backend) => assert.throws(() => vfs.mount('x', backend), E('EINVAL')));
    vfs.mount('x', mem);
    assert.throws(() => vfs.mount('x', vfs.backends.memory()), E('EEXIST'));
    [['on'], ['strict'], ['nope'], [null]].forEach(([receipts]) => {
        assert.throws(() => vfs.mount('y', mem, { receipts }), (e) => e.code === 'EUNSUPPORTED' && e.unmet[0] === 'receipts');
    });
    assert.deepEqual(vfs.mounts().map((m) => m.name), ['x']);
    vfs.mount('y', mem, { receipts: 'off' });
    assert.deepEqual(ev.take().map(([, payload]) => payload.mount), ['x', 'y']);
    assert.equal(vfs.path.isMount(null), false);
});

test('unknown mounts fail with ENOMOUNT and the mount name', async () => {
    const { vfs } = fresh();
    assert.throws(() => vfs.unmount('nope'), (e) => e.code === 'ENOMOUNT' && e.mount === 'nope');
    assert.throws(() => vfs.caps('nope'), E('ENOMOUNT'));
    await assert.rejects(vfs.ready('nope'), E('ENOMOUNT'));
    for (const op of ['stat', 'read', 'remove', 'list']) {
        await assert.rejects(vfs[op]('nope:/a'), (e) => e.code === 'ENOMOUNT' && e.mount === 'nope', op);
    }
    await assert.rejects(vfs.write('nope:/a', 'x'), E('ENOMOUNT'));
    vfs.mount('m', vfs.backends.memory());
    vfs.unmount('m');
    await assert.rejects(vfs.stat('m:/a'), E('ENOMOUNT'));
});

test('the five operations route to the mounted backend', async () => {
    const { vfs } = fresh();
    vfs.mount('a', vfs.backends.memory());
    vfs.mount('b', vfs.backends.memory());
    const w = await vfs.write('a:/d/x.txt', 'hi', { meta: { k: 1 } });
    assert.equal(w.receipt, null);
    assert.deepEqual([w.stat.path, w.stat.size, w.stat.meta], ['/d/x.txt', 2, { k: 1 }]);
    assert.equal(await vfs.read('a:/d/x.txt'), 'hi');
    assert.equal((await vfs.read('a:/d/x.txt', 'bytes')).length, 2);
    const withStat = await vfs.read('a:/d/x.txt', 'text', { withStat: true });
    assert.deepEqual([withStat.data, withStat.stat], ['hi', w.stat]);
    assert.deepEqual(await vfs.stat('a:/d'), { path: '/d', kind: 'dir' });
    assert.deepEqual(await vfs.stat('a'), { path: '/', kind: 'dir' });
    assert.deepEqual(paths(await vfs.list('a:/')), ['/d']);
    assert.deepEqual(paths(await vfs.list('a:/d/')), ['/d/x.txt']);
    assert.equal(await vfs.stat('b:/d/x.txt'), null);
    assert.equal(await vfs.read('a:/missing'), null);
    assert.equal(await vfs.read('a:/missing', 'text', { withStat: true }), null);
    assert.equal(await vfs.remove('a:/d/', { recursive: true }), 1);
    assert.equal(await vfs.stat('a:/d'), null);
});

test('ifRev, mime and meta travel to the backend and errors carry context', async () => {
    const { vfs } = fresh();
    vfs.mount('m', vfs.backends.memory());
    const one = (await vfs.write('m:/a', '1', { ifRev: null })).stat;
    await assert.rejects(vfs.write('m:/a', '2', { ifRev: null }),
        (e) => e.code === 'ECONFLICT' && e.current.rev === one.rev && e.mount === 'm' && e.path === '/a' && e.op === 'write');
    const two = (await vfs.write('m:/a', '2', { ifRev: one.rev, mime: 'text/x' })).stat;
    assert.equal(two.mime, 'text/x');
    await assert.rejects(vfs.remove('m:/a', { ifRev: one.rev }), E('ECONFLICT'));
    assert.equal(await vfs.remove('m:/a', { ifRev: two.rev }), 1);
});

test('changed fires after successful writes and removals only', async () => {
    const { vfs, ev } = fresh();
    vfs.mount('m', vfs.backends.memory());
    ev.take();
    await vfs.write('m:/d/a', 'x');
    await vfs.write('m:/d/b', 'x');
    assert.equal(await vfs.remove('m:/nope'), 0);
    assert.equal(await vfs.remove('m:/d', { recursive: true }), 2);
    await vfs.write('m:/f', 'x');
    await assert.rejects(vfs.write('m:/f/x', 'x'), E('ENOTDIR'));
    await vfs.read('m:/f');
    await vfs.list('m:/');
    await vfs.stat('m:/f');
    const changed = (path, op) => ['changed', { mount: 'm', path, op, origin: 'local' }];
    assert.deepEqual(ev.take(), [changed('/d/a', 'write'), changed('/d/b', 'write'), changed('/d', 'remove'), changed('/f', 'write')]);
});

test('infrastructure failures raise storage-error, logical ones do not', async () => {
    const { vfs, ev } = fresh();
    vfs.mount('m', vfs.backends.memory({ maxValueBytes: 3 }));
    ev.take();
    await assert.rejects(vfs.write('m:/a', 'toolong'), E('EQUOTA'));
    const [[name, payload], [quotaName, quota]] = ev.take();
    assert.deepEqual([name, payload.mount, payload.path, payload.op, payload.code], ['storage-error', 'm', '/a', 'write', 'EQUOTA']);
    assert.equal(typeof payload.reason, 'string');
    assert.deepEqual([quotaName, quota], ['quota-exceeded', { mount: 'm', path: '/a' }]);
    await vfs.write('m:/a', '1');
    await assert.rejects(vfs.write('m:/a', '2', { ifRev: null }), E('ECONFLICT'));
    await assert.rejects(vfs.write('m:/a/b', 'x'), E('ENOTDIR'));
    await assert.rejects(vfs.write('m:/b', undefined), E('EINVAL'));
    await assert.rejects(vfs.read('m:/', 'text'), E('EISDIR'));
    await assert.rejects(vfs.stat('m:/a//b'), E('EINVAL'));
    assert.deepEqual(ev.take().filter(([n]) => n === 'storage-error' || n === 'quota-exceeded'), []);
});

test('corrupt reads raise storage-error and still throw', async () => {
    const { vfs, ev } = fresh();
    vfs.mount('m', vfs.backends.memory());
    await vfs.write('m:/j', '{bad');
    ev.take();
    await assert.rejects(vfs.read('m:/j', 'json'), E('ECORRUPT'));
    const [[name, payload]] = ev.take();
    assert.deepEqual([name, payload.code, payload.op, payload.path, payload.mount], ['storage-error', 'ECORRUPT', 'read', '/j', 'm']);
});

test('foreign errors become EIO with context', async () => {
    const { vfs, ev } = fresh();
    const mem = vfs.backends.memory();
    vfs.mount('m', { ...mem, write: async () => { throw new Error('boom'); } });
    await assert.rejects(vfs.write('m:/a', 'x'),
        (e) => e.code === 'EIO' && e.mount === 'm' && e.path === '/a' && e.op === 'write' && e.cause.message === 'boom');
    assert.deepEqual(ev.take().map(([n]) => n), ['mounted', 'storage-error']);
});

test('an unavailable mount refuses operations without touching the backend', async () => {
    const { vfs, ns } = fresh();
    let touched = 0;
    const inner = ns.flat.build({ ...plainMedium(), probe: () => ({ ok: false, reason: 'blocked' }) }, { caps: { persistent: true } });
    vfs.mount('m', { ...inner, write: async (...args) => { touched++; return inner.write(...args); } });
    assert.deepEqual(await vfs.ready('m'), { ok: false, reason: 'blocked' });
    assert.equal(vfs.mounts()[0].state, 'unavailable');
    assert.equal(vfs.caps('m').persistent, false);
    for (const op of ['stat', 'read', 'remove', 'list']) {
        await assert.rejects(vfs[op]('m:/a'),
            (e) => e.code === 'EUNSUPPORTED' && e.reason === 'blocked' && e.unmet[0] === 'available' && e.mount === 'm', op);
    }
    await assert.rejects(vfs.write('m:/a', 'x'), E('EUNSUPPORTED'));
    assert.equal(touched, 0);
});

test('async probes keep the mount probing and operations wait for them', async () => {
    const { vfs, ns } = fresh();
    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    vfs.mount('m', ns.flat.build({ ...plainMedium(), probe: () => gate.then(() => ({ ok: true })) }, { caps: { sync: false } }));
    assert.equal(vfs.mounts()[0].state, 'probing');
    let done = false;
    const pending = vfs.write('m:/a', 'x').then((res) => { done = true; return res; });
    await new Promise((resolve) => setTimeout(resolve, 5));
    assert.equal(done, false);
    release();
    await pending;
    assert.equal(vfs.mounts()[0].state, 'ok');
    assert.deepEqual(await vfs.ready('m'), { ok: true });
});

test('probes that throw, reject or say nothing mark the mount unavailable', async () => {
    const { vfs, ns } = fresh();
    const probes = [
        [() => { throw new Error('threw'); }, 'threw'],
        [() => Promise.reject(new Error('rejected')), 'rejected'],
        [() => ({ ok: false }), 'probe-failed'],
        [() => undefined, 'probe-failed']
    ];
    for (const [index, [probe, reason]] of probes.entries()) {
        vfs.mount('p' + index, ns.flat.build({ ...plainMedium(), probe }));
        assert.deepEqual(await vfs.ready('p' + index), { ok: false, reason });
    }
    assert.deepEqual(vfs.mounts().map((m) => m.state), ['unavailable', 'unavailable', 'unavailable', 'unavailable']);
});

test('/.j0 is reserved for the VFS itself', async () => {
    const { vfs } = fresh();
    vfs.mount('m', vfs.backends.memory());
    await assert.rejects(vfs.write('m:/.j0/x', '1'), (e) => e.code === 'EPERM' && e.path === '/.j0/x');
    await assert.rejects(vfs.write('m:/.j0', '1'), E('EPERM'));
    await assert.rejects(vfs.remove('m:/.j0/x'), E('EPERM'));
    await assert.rejects(vfs.remove('m:/.j0/', { recursive: true }), E('EPERM'));
    assert.equal(await vfs.stat('m:/.j0/x'), null);
    assert.equal((await vfs.write('m:/.j0x', 'ok')).stat.path, '/.j0x');
    await vfs.write('m:/.cas/abc', 'blob');
    assert.deepEqual(paths(await vfs.list('m:/')), ['/.j0x']);
    assert.deepEqual(paths(await vfs.list('m:/', { hidden: true })), ['/.cas', '/.j0x']);
});

test('specs and arguments are validated before reaching the backend', async () => {
    const { vfs, ev } = fresh();
    vfs.mount('m', vfs.backends.memory());
    ev.take();
    for (const bad of [null, 5, '', 'Bad:/a', 'm:', 'm:/a//b', 'm:/../x']) {
        await assert.rejects(vfs.stat(bad), E('EINVAL'), String(bad));
    }
    await assert.rejects(vfs.write('m:/a/', 'x'), E('EINVAL'));
    await assert.rejects(vfs.read('m:/a/'), E('EINVAL'));
    await assert.rejects(vfs.stat('m:/a/'), E('EINVAL'));
    await assert.rejects(vfs.read('m:/a', 'bad'), E('EINVAL'));
    assert.equal(await vfs.remove('m:/a/'), 0);
    assert.deepEqual(await vfs.list('m:/a/'), { entries: [], cursor: null });
    assert.deepEqual(ev.take(), []);
});

test('caps returns a frozen copy and accepts a spec with a path', () => {
    const { vfs } = fresh();
    vfs.mount('m', vfs.backends.memory({ maxValueBytes: 9 }));
    const caps = vfs.caps('m');
    assert.equal(Object.isFrozen(caps), true);
    assert.deepEqual([caps.rev, caps.binary, caps.maxValueBytes], [true, true, 9]);
    assert.deepEqual(vfs.caps('m:/any/path'), caps);
    assert.notEqual(vfs.caps('m'), caps);
    assert.throws(() => vfs.caps('m:/a//b'), E('EINVAL'));
});

test('remounting a name starts clean', async () => {
    const { vfs } = fresh();
    vfs.mount('m', vfs.backends.memory());
    await vfs.write('m:/a', 'x');
    vfs.unmount('m');
    vfs.mount('m', vfs.backends.memory());
    assert.equal(await vfs.stat('m:/a'), null);
});

test('event schemas are registered with string fields only', () => {
    const { world } = fresh();
    const schema = world.j0.bus.schema;
    assert.deepEqual(schema['j0:vfs:mounted'], { mount: 'string' });
    assert.deepEqual(schema['j0:vfs:unmounted'], { mount: 'string' });
    assert.deepEqual(schema['j0:vfs:changed'], { mount: 'string', path: 'string', op: 'string', origin: 'string' });
    assert.deepEqual(schema['j0:vfs:storage-error'], { mount: 'string', path: 'string', op: 'string', code: 'string', reason: 'string' });
    assert.deepEqual(schema['j0:vfs:quota-exceeded'], { mount: 'string', path: 'string' });
});

test('storage-error fills missing context with empty strings and merges the call context', () => {
    const { ns, ev } = fresh();
    const { VfsError } = ns.errors;
    ns.events.storageError(new VfsError('EIO', 'x'), {});
    ns.events.storageError(new VfsError('EQUOTA', 'q', { path: '/p' }), { mount: 'm', op: 'write' });
    assert.deepEqual(ev.take(), [
        ['storage-error', { mount: '', path: '', op: '', code: 'EIO', reason: 'x' }],
        ['storage-error', { mount: 'm', path: '/p', op: 'write', code: 'EQUOTA', reason: 'q' }],
        ['quota-exceeded', { mount: 'm', path: '/p' }]
    ]);
});

test('VfsError exposes reason only when given', () => {
    const { vfs } = fresh();
    assert.equal(new vfs.VfsError('EUNSUPPORTED', 'x', { reason: 'r' }).reason, 'r');
    assert.equal('reason' in new vfs.VfsError('EIO'), false);
});

test('a missing module fails loudly instead of registering a broken vfs', (t) => {
    t.mock.method(console, 'error', () => {});
    const world = createWorld({ only: ROUTER_FILES.filter((name) => name !== 'j0017-vfs-ops.js') });
    assert.equal(world.j0.has('vfs'), false);
    let failed = null;
    world.j0.when('vfs', () => {}, (info) => { failed = info; });
    assert.deepEqual(failed, { name: 'vfs', reason: 'failed' });
});