import test from 'node:test';
import assert from 'node:assert/strict';
import { teeWorld, plainMedium } from './support.mjs';
import { conformance } from './conformance.mjs';
import { fakeStorage, fakeTarget } from './fake-storage.mjs';
import { fakeDocument } from './fake-cookie.mjs';

const ns = teeWorld().j0.ns('vfs.internal');
const { backends, flat, errors } = ns;
const tee = ns.tee.create;
const { VfsError } = errors;
const E = (code) => ({ name: 'VfsError', code });
const mem = (options) => backends.memory(options);
const local = (prefix = 'j0v:') => backends.webStorage('local', { prefix, storage: fakeStorage(), target: {} });
const THEME = { short: 't', encode: (v) => ({ dark: 'd', light: 'l' })[v], decode: (c) => ({ d: 'dark', l: 'light' })[c] };
const paths = (res) => res.entries.map((entry) => entry.path);
const text = async (layer, path) => (await layer.read(path, 'text')).data;

function breakable(layer) {
    const gate = { broken: false };
    const down = () => {
        if (gate.broken) {
            throw new VfsError('EIO', 'layer down', { reason: 'down' });
        }
    };
    const wrapped = { caps: layer.caps, probe: layer.probe };
    for (const op of ['stat', 'read', 'write', 'remove', 'list']) {
        wrapped[op] = async (...args) => { down(); return layer[op](...args); };
        wrapped[op + 'Sync'] = (...args) => { down(); return layer[op + 'Sync'](...args); };
    }
    return { layer: wrapped, gate };
}

function counted(layer) {
    const writes = [];
    const wrapped = { ...layer };
    wrapped.write = async (path, ...rest) => { writes.push(path); return layer.write(path, ...rest); };
    return { layer: wrapped, writes };
}

const pair = (options, make = mem) => () => tee([make(), make()], options);
const limitedPair = (options) => (maxValueBytes, maxTotalBytes) => tee([mem({ maxValueBytes, maxTotalBytes }), mem({ maxValueBytes, maxTotalBytes })], options);
const textLayer = (caps) => flat.build(plainMedium(), caps === undefined ? undefined : { caps });

conformance('tee ack all', { make: pair(), limited: limitedPair() });
conformance('tee ack primary', { make: pair({ ack: 'primary' }), limited: limitedPair({ ack: 'primary' }) });
conformance('tee ack any', { make: pair({ ack: 'any' }), limited: limitedPair({ ack: 'any' }) });
conformance('tee text-only', {
    make: () => tee([textLayer(), textLayer()]),
    limited: (v, t) => tee([textLayer({ maxValueBytes: v, maxTotalBytes: t }), textLayer({ maxValueBytes: v, maxTotalBytes: t })])
});

test('caps follow the durability rule of the ack mode', () => {
    const cases = [
        ['all', [mem(), local()], { persistent: true, rev: false }],
        ['primary', [mem(), local()], { persistent: false, rev: true }],
        ['any', [mem(), local()], { persistent: false, rev: false }],
        ['primary', [local(), mem()], { persistent: true, rev: false }],
        ['any', [local(), local('j0v:b:')], { persistent: true, rev: false }]
    ];
    cases.forEach(([ack, layers, expected]) => {
        const { caps } = tee(layers, { ack });
        assert.deepEqual([caps.persistent, caps.rev], [expected.persistent, expected.rev], ack);
        assert.deepEqual([caps.sync, caps.binary, caps.mtime, caps.changes, caps.transactional, caps.watch], [true, false, true, false, false, false]);
    });
    assert.equal(Object.isFrozen(tee([mem(), mem()]).caps), true);
});

test('caps of the ui profile: cookie first means SSR-readable, text-only and without mtime', () => {
    const cookie = backends.cookie({ map: { '/theme': THEME }, document: fakeDocument(), path: '/', secure: false });
    const rule = (ack) => tee([cookie, local()], { ack }).caps;
    assert.deepEqual([rule('primary').ssr, rule('all').ssr, rule('any').ssr], [true, true, false]);
    assert.deepEqual([rule('primary').mtime, rule('primary').binary, rule('primary').maxTotalBytes], [false, false, 3800]);
    assert.equal(tee([mem({ maxValueBytes: 9 }), mem({ maxValueBytes: 4 })]).caps.maxValueBytes, 4);
});

test('construction rejects malformed input', () => {
    const a = mem();
    const b = mem();
    [undefined, null, 'x', [], [a]].forEach((layers) => assert.throws(() => tee(layers), TypeError));
    assert.throws(() => tee([a, {}]), TypeError);
    assert.throws(() => tee([a, null]), TypeError);
    assert.throws(() => tee([a, { ...b, read: undefined }]), TypeError);
    assert.throws(() => tee([a, { ...b, readSync: undefined }]), TypeError);
    assert.throws(() => tee([a, { ...b, kind: 'remote' }]), E('EINVAL'));
    ['x', '', null, 5].forEach((ack) => assert.throws(() => tee([a, b], { ack }), TypeError));
    ['yes', 1, null].forEach((repair) => assert.throws(() => tee([a, b], { repair }), TypeError));
    ['middle', [], [2], [0, 0], [0.5], 'first,last'].forEach((readOrder) => assert.throws(() => tee([a, b], { readOrder }), TypeError));
});

test('writes reach every layer and stat and read answer from the first', async () => {
    const a = mem();
    const b = mem();
    const t = tee([a, b]);
    const w = await t.write('/d/x', 'hi', { meta: { k: 1 } });
    assert.deepEqual([w.path, w.size, w.meta], ['/d/x', 2, { k: 1 }]);
    assert.equal(await text(a, '/d/x'), 'hi');
    assert.equal(await text(b, '/d/x'), 'hi');
    assert.deepEqual(await t.stat('/d/x'), await a.stat('/d/x'));
    assert.deepEqual(paths(await t.list('/d')), ['/d/x']);
});

test('ack all fails when any layer fails, keeps the primary written and says which layer', async () => {
    const { layer, gate } = breakable(mem());
    const primary = mem();
    const t = tee([primary, layer], { ack: 'all' });
    gate.broken = true;
    await assert.rejects(t.write('/a', 'x'),
        (e) => e.code === 'EIO' && e.op === 'write' && e.path === '/a' && e.layers.length === 1 && e.layers[0].index === 1);
    assert.equal(await text(primary, '/a'), 'x');
});

test('ack primary tolerates a broken secondary, reports it once and reports the recovery', async () => {
    const { layer, gate } = breakable(mem());
    const t = tee([mem(), layer], { ack: 'primary' });
    const seen = [];
    t.attach({ degraded: (info) => seen.push(info) });
    gate.broken = true;
    assert.equal((await t.write('/a', '1')).size, 1);
    await t.write('/a', '22');
    assert.deepEqual(seen, [{ layer: '1', op: 'write', code: 'EIO', recovered: false }]);
    gate.broken = false;
    await t.write('/a', '333');
    assert.deepEqual(seen.at(-1), { layer: '1', op: 'write', code: '', recovered: true });
    assert.equal(seen.length, 2);
});

test('ack any survives a broken primary and fails only when every layer fails', async () => {
    const first = breakable(mem());
    const second = mem();
    const t = tee([first.layer, second], { ack: 'any' });
    first.gate.broken = true;
    assert.equal((await t.write('/a', 'x')).size, 1);
    assert.equal(await text(second, '/a'), 'x');
    assert.equal((await t.read('/a', 'text')).data, 'x');
    const both = [breakable(mem()), breakable(mem())];
    both.forEach((b) => { b.gate.broken = true; });
    const dead = tee(both.map((b) => b.layer), { ack: 'any' });
    await assert.rejects(dead.write('/a', 'x'), (e) => e.code === 'EIO' && e.layers.length === 2);
});

test('a broken primary under ack all or primary stops the write before the other layers', async () => {
    for (const ack of ['all', 'primary']) {
        const first = breakable(mem());
        const second = mem();
        first.gate.broken = true;
        await assert.rejects(tee([first.layer, second], { ack }).write('/a', 'x'), E('EIO'), ack);
        assert.equal(await second.stat('/a'), null, ack);
    }
});

test('a logical refusal from the primary stops the write before any other layer', async () => {
    const a = mem();
    const b = mem();
    await a.write('/f', 'file');
    await assert.rejects(tee([a, b]).write('/f/x', 'y'), E('ENOTDIR'));
    assert.equal(await b.stat('/f/x'), null);
});

test('a logical refusal from a secondary is a failed layer, tolerated or fatal by ack', async () => {
    const b = mem();
    await b.write('/f', 'file');
    const tolerant = tee([mem(), b], { ack: 'primary' });
    const seen = [];
    tolerant.attach({ degraded: (info) => seen.push(info) });
    assert.equal((await tolerant.write('/f/x', 'y')).size, 1);
    assert.deepEqual(seen, [{ layer: '1', op: 'write', code: 'ENOTDIR', recovered: false }]);
    await assert.rejects(tee([mem(), b], { ack: 'all' }).write('/f/x', 'y'), (e) => e.code === 'ENOTDIR' && e.layers[0].index === 1);
});

test('revisions are checked on the primary only and need ack primary', async () => {
    const a = mem();
    const b = mem();
    const t = tee([a, b], { ack: 'primary' });
    const one = await t.write('/k', '1', { ifRev: null });
    await assert.rejects(t.write('/k', '2', { ifRev: null }), (e) => e.code === 'ECONFLICT' && e.current.rev === one.rev);
    await t.write('/k', '2', { ifRev: one.rev });
    assert.equal(await text(b, '/k'), '2');
    await assert.rejects(tee([a, b]).write('/k', '3', { ifRev: one.rev }), (e) => e.code === 'EUNSUPPORTED' && e.unmet[0] === 'rev');
});

test('readOrder decides which diverged layer answers', async () => {
    const a = mem();
    const b = mem();
    await a.write('/k', 'A');
    await b.write('/k', 'B');
    const read = async (readOrder) => (await tee([a, b], { readOrder }).read('/k', 'text')).data;
    assert.deepEqual([await read(undefined), await read('first'), await read('last')], ['A', 'A', 'B']);
    assert.deepEqual([await read([1, 0]), await read([1]), await read([0])], ['B', 'B', 'A']);
});

test('a broken layer is skipped when another answers, and a miss next to it is an error', async () => {
    const { layer, gate } = breakable(mem());
    const b = mem();
    await b.write('/k', 'B');
    const t = tee([layer, b]);
    const seen = [];
    t.attach({ degraded: (info) => seen.push(info) });
    gate.broken = true;
    assert.equal((await t.read('/k', 'text')).data, 'B');
    await assert.rejects(t.read('/missing', 'text'), E('EIO'));
    await assert.rejects(t.stat('/missing'), E('EIO'));
    gate.broken = false;
    assert.equal(await t.read('/missing', 'text'), null);
    assert.deepEqual(seen.map((s) => [s.layer, s.recovered]), [['0', false], ['0', true]]);
});

test('repair copies the winning value into layers that miss or differ', async () => {
    const [a, b, c] = [mem(), mem(), mem()];
    await a.write('/k', 'A');
    await b.write('/k', 'old');
    assert.equal((await tee([a, b, c], { repair: true }).read('/k', 'text')).data, 'A');
    assert.equal(await text(b, '/k'), 'A');
    assert.equal(await text(c, '/k'), 'A');
});

test('repair leaves layers that already agree alone and heals only the lagging one', async () => {
    const a = counted(mem());
    const b = counted(mem());
    await a.layer.write('/k', 'same');
    await b.layer.write('/k', 'same');
    a.writes.length = 0;
    b.writes.length = 0;
    const t = tee([a.layer, b.layer], { repair: true });
    await t.read('/k', 'text');
    assert.deepEqual([a.writes, b.writes], [[], []]);
    await b.layer.write('/k', 'other');
    b.writes.length = 0;
    await t.read('/k', 'text');
    assert.deepEqual([a.writes, b.writes], [[], ['/k']]);
});

test('repair works on text-only layers and still honors the requested read mode', async () => {
    const storage = fakeStorage();
    const mk = (prefix) => backends.webStorage('local', { prefix, storage, target: {} });
    const [a, b] = [mk('a:'), mk('b:')];
    await a.write('/doc', { n: 1 });
    await b.write('/doc', { n: 2 });
    const t = tee([a, b], { repair: true });
    assert.equal(t.caps.binary, false);
    assert.deepEqual((await t.read('/doc', 'json')).data, { n: 1 });
    assert.deepEqual((await b.read('/doc', 'json')).data, { n: 1 });
    assert.equal((await b.stat('/doc')).mime, 'application/json');
});

test('the ui profile follows a cookie changed by the server and heals a damaged one', () => {
    const doc = fakeDocument();
    const storage = fakeStorage();
    const cookie = backends.cookie({ map: { '/theme': THEME, '/lang': { short: 'l' } }, document: doc, path: '/', secure: false });
    const backup = backends.webStorage('local', { prefix: 'j0v:ui:', storage, target: {} });
    const t = tee([cookie, backup], { ack: 'primary', readOrder: 'first', repair: true });
    t.writeSync('/theme', 'dark');
    assert.equal(doc.jar.get('j0_ui'), 't%3Ad');
    doc.jar.set('j0_ui', 't%3Al');
    assert.equal(t.readSync('/theme', 'text').data, 'light');
    assert.equal(JSON.parse(storage.getItem('j0v:ui:/theme')).v, 'light');
    doc.jar.set('j0_ui', 'garbage');
    assert.equal(t.readSync('/theme', 'text').data, 'light');
    assert.equal(doc.jar.get('j0_ui'), 't%3Al');
    assert.throws(() => t.writeSync('/other', 'x'), E('EINVAL'));
    assert.equal(storage.getItem('j0v:ui:/other'), null);
});

test('list merges layers, lets the read order win on duplicates and paginates the union', async () => {
    const [a, b] = [mem(), mem()];
    await a.write('/p/0', 'a');
    await a.write('/p/1', 'a');
    await b.write('/p/1', 'bbbb');
    await b.write('/p/2', 'b');
    const size = async (t) => (await t.list('/p')).entries.find((e) => e.path === '/p/1').size;
    assert.deepEqual(paths(await tee([a, b]).list('/p')), ['/p/0', '/p/1', '/p/2']);
    assert.deepEqual([await size(tee([a, b])), await size(tee([a, b], { readOrder: 'last' }))], [1, 4]);
    const first = await tee([a, b]).list('/p', { limit: 2 });
    assert.deepEqual([paths(first), first.cursor], [['/p/0', '/p/1'], '/p/1']);
    const second = await tee([a, b]).list('/p', { limit: 2, cursor: first.cursor });
    assert.deepEqual([paths(second), second.cursor], [['/p/2'], null]);
});

test('list reports a broken layer, fails only when all fail, and refuses a change feed', async () => {
    const { layer, gate } = breakable(mem());
    const b = mem();
    await b.write('/x', '1');
    const t = tee([layer, b]);
    const seen = [];
    t.attach({ degraded: (info) => seen.push(info) });
    gate.broken = true;
    assert.deepEqual(paths(await t.list('/')), ['/x']);
    assert.equal(seen.length, 1);
    const dead = breakable(mem());
    dead.gate.broken = true;
    gate.broken = true;
    await assert.rejects(tee([layer, dead.layer]).list('/'), E('EIO'));
    await assert.rejects(t.list('/', { since: 'x' }), (e) => e.code === 'EUNSUPPORTED' && e.unmet[0] === 'changes');
    await assert.rejects(t.list('/', { limit: 0 }), E('EINVAL'));
});

test('remove returns the largest count and applies revisions to the primary only', async () => {
    const [a, b] = [mem(), mem()];
    await b.write('/only-b', 'x');
    await a.write('/both', '1');
    await b.write('/both', '1');
    const t = tee([a, b], { ack: 'primary' });
    assert.equal(await t.remove('/only-b'), 1);
    const rev = (await a.stat('/both')).rev;
    await assert.rejects(t.remove('/both', { ifRev: 'nope' }), E('ECONFLICT'));
    assert.notEqual(await b.stat('/both'), null);
    assert.equal(await t.remove('/both', { ifRev: rev }), 1);
    assert.equal(await b.stat('/both'), null);
    await assert.rejects(t.remove('/x', { recursive: true, ifRev: rev }), E('EINVAL'));
});

test('probe follows the ack mode and reports the layers that failed', async () => {
    const ok = () => mem();
    const dead = () => ({ ...mem(), probe: () => ({ ok: false, reason: 'blocked' }) });
    const run = (layers, ack) => tee(layers, { ack }).probe();
    assert.deepEqual(run([ok(), ok()], 'all'), { ok: true });
    assert.deepEqual(run([ok(), dead()], 'all'), { ok: false, reason: 'blocked' });
    assert.deepEqual(run([ok(), dead()], 'primary'), { ok: true });
    assert.deepEqual(run([dead(), ok()], 'primary'), { ok: false, reason: 'blocked' });
    assert.deepEqual(run([dead(), ok()], 'any'), { ok: true });
    assert.deepEqual(run([dead(), dead()], 'any'), { ok: false, reason: 'blocked,blocked' });
    const t = tee([ok(), dead()], { ack: 'primary' });
    const seen = [];
    t.attach({ degraded: (info) => seen.push(info) });
    t.probe();
    assert.deepEqual(seen, [{ layer: '1', op: 'probe', code: 'EIO', recovered: false }]);
    const asyncLayer = () => flat.build(plainMedium(), { caps: { sync: false } });
    const pending = tee([asyncLayer(), asyncLayer()]).probe();
    assert.equal(typeof pending.then, 'function');
    assert.deepEqual(await pending, { ok: true });
});

test('watch merges the layers that can watch and unsubscribes all of them', () => {
    const storage = fakeStorage();
    const target = fakeTarget();
    const watching = backends.webStorage('local', { prefix: 't:', storage, target });
    const t = tee([mem(), watching]);
    assert.equal(t.caps.watch, true);
    const seen = [];
    const off = t.watch((event) => seen.push(event));
    target.fire({ storageArea: storage, key: 't:/a', newValue: '{}' });
    assert.deepEqual(seen, [{ op: 'write', path: '/a' }]);
    off();
    assert.equal(target.count(), 0);
    assert.equal('watch' in tee([mem(), mem()]), false);
});