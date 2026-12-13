import test from 'node:test';
import assert from 'node:assert/strict';
import { routerWorld, recordEvents, plainMedium } from './support.mjs';
import { fakeStorage } from './fake-storage.mjs';
import { fakeDocument } from './fake-cookie.mjs';

const THEME = { short: 't', encode: (v) => ({ dark: 'd', light: 'l' })[v], decode: (c) => ({ d: 'dark', l: 'light' })[c] };

function setup(storageOptions) {
    const world = routerWorld();
    const { vfs } = world.j0;
    const storage = fakeStorage(storageOptions);
    vfs.mount('prefs', vfs.backends.webStorage('local', { prefix: 'j0v:prefs:', storage, target: {} }));
    return { world, vfs, ns: world.j0.ns('vfs.internal'), storage, doc: fakeDocument(), ev: recordEvents(world), kv: vfs.kv() };
}

function mountUi({ vfs, doc, storage }, backupStorage = storage) {
    const cookie = vfs.backends.cookie({ map: { '/theme': THEME, '/lang': { short: 'l' } }, document: doc, path: '/', secure: false });
    const backup = vfs.backends.webStorage('local', { prefix: 'j0v:ui:', storage: backupStorage, target: {} });
    vfs.mount('ui', vfs.tee([cookie, backup], { ack: 'primary', readOrder: 'first', repair: true }));
    return vfs.kv('ui');
}

const errors = (ev) => ev.take().filter(([name]) => name === 'storage-error').map(([, p]) => [p.mount, p.code, p.op, p.path]);

test('get, set, has, keys and remove on the default prefs mount', () => {
    const { kv, ev } = setup();
    ev.take();
    assert.deepEqual([kv.get('a'), kv.get('a', 'd'), kv.has('a'), kv.keys()], [null, 'd', false, []]);
    assert.equal(kv.set('a', '1'), true);
    assert.deepEqual([kv.get('a'), kv.has('a'), kv.keys()], ['1', true, ['a']]);
    assert.equal(kv.remove('a'), true);
    assert.equal(kv.remove('a'), true);
    const change = (op) => ['changed', { mount: 'prefs', path: '/a', op, origin: 'local' }];
    assert.deepEqual(ev.take(), [change('write'), change('remove')]);
});

test('numbers and booleans are stored as strings and anything else is rejected', () => {
    const { kv, ev } = setup();
    ev.take();
    assert.equal(kv.set('n', 42), true);
    assert.equal(kv.set('b', false), true);
    assert.deepEqual([kv.get('n'), kv.get('b')], ['42', 'false']);
    ev.take();
    for (const bad of [{}, [], null, undefined, () => 1, Symbol('s'), 10n]) {
        assert.equal(kv.set('x', bad), false);
    }
    assert.equal(kv.has('x'), false);
    const seen = ev.take().filter(([name]) => name === 'storage-error').map(([, p]) => [p.code, p.reason]);
    assert.equal(seen.length, 7);
    assert.ok(seen.every(([code, reason]) => code === 'EINVAL' && reason === 'invalid-value'));
});

test('keys are encoded to one path segment and decoded back', () => {
    const { kv, storage } = setup();
    const key = 'ai0_tree::/Users/x y?';
    assert.equal(kv.set(key, 'v'), true);
    assert.equal(kv.get(key), 'v');
    assert.deepEqual(Array.from(storage.raw.keys()), ['j0v:prefs:/' + encodeURIComponent(key)]);
    kv.set('other', 'o');
    assert.deepEqual(kv.keys(), [key, 'other'].sort());
    assert.deepEqual(kv.keys('ai0_'), [key]);
    assert.deepEqual(kv.keys('zzz'), []);
});

test('invalid keys fail explicitly on every call', () => {
    const { kv, ev } = setup();
    ev.take();
    const bad = ['', '.', '..', 5, null, 'k'.repeat(300), '.j0'];
    bad.forEach((key) => {
        assert.equal(kv.set(key, 'x'), false);
        assert.equal(kv.get(key, 'd'), 'd');
        assert.equal(kv.has(key), false);
    });
    const codes = errors(ev).map(([, code]) => code);
    assert.equal(codes.length, bad.length * 3);
    assert.deepEqual(new Set(codes), new Set(['EINVAL', 'EPERM']));
    assert.deepEqual(setup().kv.keys(5), []);
});

test('unknown, asynchronous and unavailable mounts fail explicitly, never silently', () => {
    const { vfs, ns, ev } = setup();
    ev.take();
    const nope = vfs.kv('nope');
    assert.equal(nope.get('k', 'd'), 'd');
    assert.deepEqual([nope.set('k', 'v'), nope.remove('k'), nope.has('k'), nope.keys()], [false, false, false, []]);
    vfs.mount('slow', ns.flat.build(plainMedium(), { caps: { sync: false } }));
    vfs.mount('dead', ns.flat.build({ ...plainMedium(), probe: () => ({ ok: false, reason: 'blocked' }) }));
    ev.take();
    assert.equal(vfs.kv('slow').set('k', 'v'), false);
    assert.equal(vfs.kv('dead').set('k', 'v'), false);
    assert.deepEqual(errors(ev), [['slow', 'EUNSUPPORTED', 'write', '/k'], ['dead', 'EUNSUPPORTED', 'write', '/k']]);
});

test('a full storage fails the write explicitly and nothing is kept in RAM', () => {
    const { kv, ev } = setup({ quota: 200 });
    assert.equal(kv.set('small', 'x'), true);
    ev.take();
    assert.equal(kv.set('big', 'y'.repeat(300)), false);
    const events = ev.take();
    assert.deepEqual(events.map(([name]) => name), ['storage-error', 'quota-exceeded']);
    assert.deepEqual([events[0][1].mount, events[0][1].code, events[0][1].path, events[0][1].op], ['prefs', 'EQUOTA', '/big', 'write']);
    assert.deepEqual([kv.get('big', 'none'), kv.has('big'), kv.get('small')], ['none', false, 'x']);
});

test('a damaged value reads as the default with an error and is only replaced by an explicit set', () => {
    const { kv, storage, ev } = setup();
    storage.setItem('j0v:prefs:/bad', 'not json');
    ev.take();
    assert.equal(kv.get('bad', 'd'), 'd');
    assert.deepEqual(errors(ev), [['prefs', 'ECORRUPT', 'read', '/bad']]);
    assert.equal(storage.getItem('j0v:prefs:/bad'), 'not json');
    assert.equal(kv.set('bad', 'ok'), true);
    assert.equal(kv.get('bad'), 'ok');
});

test('maxAge compares against mtime, never deletes and is validated', () => {
    const { kv, storage, ev } = setup();
    const old = { v: 'x', mime: 'text/plain', mtime: Date.now() - 10000, meta: {} };
    storage.setItem('j0v:prefs:/old', JSON.stringify(old));
    ev.take();
    assert.deepEqual([kv.get('old', 'd', { maxAge: 5000 }), kv.get('old', 'd', { maxAge: 60000 }), kv.get('old', 'd')], ['d', 'x', 'x']);
    assert.equal(kv.has('old'), true);
    assert.deepEqual(ev.take().filter(([name]) => name === 'storage-error'), []);
    for (const maxAge of [0, -1, '5', NaN, Infinity]) {
        assert.equal(kv.get('old', 'd', { maxAge }), 'd');
    }
    assert.equal(errors(ev).length, 5);
});

test('the ui profile writes the cookie and the backup, follows the server and keeps the key set closed', () => {
    const ctx = setup();
    const ui = mountUi(ctx);
    ctx.ev.take();
    assert.equal(ui.set('theme', 'dark'), true);
    assert.equal(ctx.doc.jar.get('j0_ui'), 't%3Ad');
    assert.equal(JSON.parse(ctx.storage.getItem('j0v:ui:/theme')).v, 'dark');
    assert.deepEqual(ctx.ev.take(), [['changed', { mount: 'ui', path: '/theme', op: 'write', origin: 'local' }]]);
    ctx.doc.jar.set('j0_ui', 't%3Al');
    assert.equal(ui.get('theme'), 'light');
    assert.equal(JSON.parse(ctx.storage.getItem('j0v:ui:/theme')).v, 'light');
    assert.deepEqual([ui.keys(), ui.has('theme')], [['theme'], true]);
    assert.equal(ui.set('other', 'x'), false);
    assert.equal(ctx.storage.getItem('j0v:ui:/other'), null);
    assert.deepEqual(errors(ctx.ev), [['ui', 'EINVAL', 'write', '/other']]);
    assert.equal(ui.get('theme', 'd', { maxAge: 1000 }), 'd');
    assert.equal(ui.remove('theme'), true);
    assert.deepEqual([ctx.doc.jar.has('j0_ui'), ctx.storage.getItem('j0v:ui:/theme')], [false, null]);
});

test('a backup layer that cannot store is reported as degraded while the write still succeeds', () => {
    const ctx = setup();
    const ui = mountUi(ctx, fakeStorage({ quota: 40 }));
    ctx.ev.take();
    assert.equal(ui.set('theme', 'dark'), true);
    const events = ctx.ev.take();
    assert.deepEqual(events.map(([name]) => name), ['degraded', 'changed']);
    assert.deepEqual(events[0][1], { mount: 'ui', layer: '1', op: 'write', code: 'EQUOTA', recovered: false });
    assert.equal(ctx.doc.jar.get('j0_ui'), 't%3Ad');
});