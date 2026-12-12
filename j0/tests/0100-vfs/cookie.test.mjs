import test from 'node:test';
import assert from 'node:assert/strict';
import { cookieWorld } from './support.mjs';
import { fakeDocument } from './fake-cookie.mjs';

const E = (code) => ({ name: 'VfsError', code });
const THEME = { short: 't', encode: (v) => ({ dark: 'd', light: 'l' })[v], decode: (c) => ({ d: 'dark', l: 'light' })[c] };
const MAP = { '/theme': THEME, '/lang': { short: 'l' } };
const { backends } = cookieWorld().j0.ns('vfs.internal');

function setup(extra = {}, docOptions = {}) {
    const doc = fakeDocument(docOptions);
    return { doc, b: backends.cookie({ map: MAP, document: doc, path: '/', secure: false, ...extra }) };
}

test('caps describe an SSR-readable, persistent, synchronous, text-only store', () => {
    const { b } = setup();
    const c = b.caps;
    assert.deepEqual(
        [c.sync, c.binary, c.rev, c.mtime, c.persistent, c.ssr, c.changes, c.watch, c.maxTotalBytes],
        [true, false, false, false, true, true, false, false, 3800]
    );
    assert.equal(Object.isFrozen(b), true);
    assert.equal(Object.isFrozen(b.caps), true);
    ['stat', 'read', 'write', 'remove', 'list', 'statSync', 'readSync', 'writeSync', 'removeSync', 'listSync', 'probe']
        .forEach((name) => assert.equal(typeof b[name], 'function', name));
});

test('the wire format is one percent-encoded cookie with short keys', async () => {
    const { doc, b } = setup();
    await b.write('/theme', 'dark');
    await b.write('/lang', 'es');
    assert.equal(doc.jar.get('j0_ui'), 't%3Ad%7Cl%3Aes');
    assert.equal(doc.sets.at(-1), 'j0_ui=t%3Ad%7Cl%3Aes; path=/; max-age=31536000; SameSite=Lax');
    const secure = setup({ secure: true, maxAge: 60, name: 'x_ui', path: '/app/' });
    await secure.b.write('/lang', 'en');
    assert.equal(secure.doc.sets.at(-1), 'x_ui=l%3Aen; path=/app/; max-age=60; SameSite=Lax; Secure');
});

test('values roundtrip through the codec and stat reports the decoded text', async () => {
    const { b } = setup();
    const w = await b.write('/theme', 'dark');
    assert.deepEqual(w, { path: '/theme', kind: 'file', size: 4, mime: 'text/plain', meta: {} });
    assert.deepEqual(await b.stat('/theme'), w);
    assert.deepEqual(await b.read('/theme', 'text'), { data: 'dark', stat: w });
    assert.deepEqual((await b.list('/')).entries, [w]);
    assert.equal(b.readSync('/theme', 'text').data, 'dark');
});

test('a cookie written by the server is read, and unknown pairs survive a write', async () => {
    const { doc, b } = setup();
    doc.jar.set('j0_ui', 't%3Al%7Cx%3A9');
    assert.equal((await b.read('/theme', 'text')).data, 'light');
    await b.write('/lang', 'es');
    assert.equal(doc.jar.get('j0_ui'), 't%3Al%7Cx%3A9%7Cl%3Aes');
    assert.deepEqual((await b.list('/')).entries.map((e) => e.path), ['/lang', '/theme']);
});

test('the key set is closed: writes outside the map fail, reads find nothing', async () => {
    const { doc, b } = setup();
    await assert.rejects(b.write('/other', 'x'), E('EINVAL'));
    await assert.rejects(b.write('/theme/x', 'x'), E('EINVAL'));
    assert.equal(doc.sets.length, 0);
    assert.equal(await b.read('/other', 'text'), null);
    assert.equal(await b.stat('/other'), null);
    assert.equal(await b.remove('/other'), 0);
    assert.deepEqual(await b.stat('/'), { path: '/', kind: 'dir' });
    assert.deepEqual(await b.list('/'), { entries: [], cursor: null });
});

test('only plain text is accepted and nothing is silently dropped', async () => {
    const { doc, b } = setup();
    await assert.rejects(b.write('/lang', { a: 1 }), E('EUNSUPPORTED'));
    await assert.rejects(b.write('/lang', 'es', { meta: { k: 1 } }), E('EUNSUPPORTED'));
    await assert.rejects(b.write('/lang', 'es', { mime: 'text/x' }), E('EUNSUPPORTED'));
    await assert.rejects(b.write('/lang', new Blob(['x'])), (e) => e.code === 'EUNSUPPORTED' && e.unmet[0] === 'binary');
    await assert.rejects(b.write('/lang', 'es', { ifRev: null }), (e) => e.code === 'EUNSUPPORTED' && e.unmet[0] === 'rev');
    assert.equal(doc.sets.length, 0);
});

test('encoded values must stay in the safe wire alphabet', async () => {
    const { doc, b } = setup();
    for (const bad of ['', 'a b', 'x'.repeat(65), 'a|b', 'a:b', 'caf\u00e9', 'a%20b', 'a+b']) {
        await assert.rejects(b.write('/lang', bad), E('EINVAL'), JSON.stringify(bad));
    }
    await assert.rejects(b.write('/theme', 'blue'), E('EINVAL'));
    assert.equal(doc.sets.length, 0);
    for (const ok of ['es', 'es-AR', 'a.b_c-1', 'x'.repeat(64)]) {
        assert.equal((await b.write('/lang', ok)).size, ok.length);
    }
});

test('a throwing encoder is EINVAL and a bad decoder is ECORRUPT, both keeping the cause', async () => {
    const enc = setup({ map: { '/x': { short: 'x', encode() { throw new Error('nope'); } } } });
    await assert.rejects(enc.b.write('/x', 'v'), (e) => e.code === 'EINVAL' && e.cause.message === 'nope');
    const dec = setup({ map: { '/x': { short: 'x', decode() { throw new Error('bad'); } }, '/t': THEME } });
    dec.doc.jar.set('j0_ui', 'x%3A1');
    await assert.rejects(dec.b.read('/x', 'text'), (e) => e.code === 'ECORRUPT' && e.cause.message === 'bad');
    const { doc, b } = setup();
    doc.jar.set('j0_ui', 't%3Ax');
    await assert.rejects(b.read('/theme', 'text'), E('ECORRUPT'));
});

test('the budget is enforced on the encoded cookie and a failed write changes nothing', async () => {
    const keys = Array.from({ length: 60 }, (_, i) => 'k' + String(i).padStart(2, '0'));
    const map = Object.fromEntries(keys.map((k) => [`/${k}`, { short: k }]));
    const { doc, b } = setup({ map });
    const value = 'a'.repeat(64);
    let failure = null;
    let stored = 0;
    for (const key of keys) {
        try {
            await b.write('/' + key, value);
            stored++;
        } catch (err) {
            failure = err;
            break;
        }
    }
    assert.equal(failure.code, 'EQUOTA');
    assert.ok(stored > 40 && stored < 60, String(stored));
    assert.ok(('j0_ui=' + doc.jar.get('j0_ui')).length <= 3800);
    assert.equal((await b.read('/' + keys[stored - 1], 'text')).data, value);
    assert.equal(await b.stat('/' + keys[stored]), null);
});

test('a browser that keeps no cookie raises EIO and never reports success', async () => {
    const { doc, b } = setup({}, { blocked: true });
    await assert.rejects(b.write('/theme', 'dark'), (e) => e.code === 'EIO' && e.reason === 'cookie-write-blocked');
    assert.deepEqual(b.probe(), { ok: false, reason: 'cookie-write-blocked' });
    assert.equal(doc.jar.size, 0);
});

test('probe cleans up after itself and a missing document is reported', async () => {
    const { doc, b } = setup();
    assert.deepEqual(b.probe(), { ok: true });
    assert.equal(doc.jar.size, 0);
    const bare = backends.cookie({ map: MAP, path: '/', secure: false });
    assert.deepEqual(bare.probe(), { ok: false, reason: 'cookie-unavailable' });
    await assert.rejects(bare.read('/theme', 'text'), (e) => e.code === 'EUNSUPPORTED' && e.reason === 'cookie-unavailable');
    await assert.rejects(bare.write('/theme', 'dark'), E('EUNSUPPORTED'));
});

test('a damaged cookie is ECORRUPT on read, stat and list, and a write heals it', async () => {
    for (const raw of ['%E0%A4%A', 'garbage', 't%3Ad%7C']) {
        const { doc, b } = setup();
        doc.jar.set('j0_ui', raw);
        await assert.rejects(b.read('/theme', 'text'), E('ECORRUPT'), raw);
        await assert.rejects(b.stat('/lang'), E('ECORRUPT'), raw);
        await assert.rejects(b.list('/'), E('ECORRUPT'), raw);
        assert.throws(() => b.listSync('/'), E('ECORRUPT'), raw);
        await b.write('/theme', 'dark');
        assert.equal(doc.jar.get('j0_ui'), 't%3Ad');
        assert.equal((await b.read('/theme', 'text')).data, 'dark');
    }
});

test('removing a key keeps the others and removing the last one deletes the cookie', async () => {
    const { doc, b } = setup();
    await b.write('/theme', 'dark');
    await b.write('/lang', 'es');
    assert.equal(await b.remove('/theme'), 1);
    assert.equal(doc.jar.get('j0_ui'), 'l%3Aes');
    assert.equal(await b.remove('/theme'), 0);
    assert.equal(await b.remove('/lang'), 1);
    assert.equal(doc.jar.has('j0_ui'), false);
    assert.equal(doc.sets.at(-1), 'j0_ui=; path=/; max-age=0; SameSite=Lax');
    await b.write('/lang', 'es');
    assert.equal(await b.remove('/', { recursive: true }), 1);
    assert.equal(doc.jar.has('j0_ui'), false);
});

test('sync twins match the async calls', async () => {
    const { b } = setup();
    const w = b.writeSync('/theme', 'light');
    assert.deepEqual(w, await b.stat('/theme'));
    assert.equal(b.readSync('/theme', 'text').data, 'light');
    assert.deepEqual(b.listSync('/').entries.map((e) => e.path), ['/theme']);
    assert.equal(b.removeSync('/theme'), 1);
    assert.equal(b.statSync('/theme'), null);
    assert.throws(() => b.statSync('bad'), E('EINVAL'));
});

test('path defaults to j0.basePath and Secure follows the page protocol', async () => {
    const https = cookieWorld();
    https.j0.basePath = '/app/';
    https.location = { protocol: 'https:' };
    const doc = fakeDocument();
    const secure = https.j0.ns('vfs.internal').backends.cookie({ map: MAP, document: doc });
    await secure.write('/lang', 'es');
    assert.equal(doc.sets.at(-1), 'j0_ui=l%3Aes; path=/app/; max-age=31536000; SameSite=Lax; Secure');
    const plain = cookieWorld();
    plain.j0.basePath = 'app';
    const b = plain.j0.ns('vfs.internal').backends.cookie({ map: MAP, document: doc });
    await b.write('/lang', 'en');
    assert.equal(doc.sets.at(-1), 'j0_ui=l%3Aen; path=/; max-age=31536000; SameSite=Lax');
});

test('invalid configuration fails at construction', () => {
    const make = (extra) => () => backends.cookie({ map: MAP, document: fakeDocument(), ...extra });
    const spec = (value) => ({ '/a': value });
    const invalid = [
        { map: undefined }, { map: null }, { map: {} }, { map: [] },
        { map: { theme: { short: 't' } } }, { map: { '/': { short: 't' } } }, { map: { '/a//b': { short: 't' } } },
        { map: spec(null) }, { map: spec({}) }, { map: spec({ short: '' }) }, { map: spec({ short: 'a:b' }) },
        { map: spec({ short: 'x'.repeat(17) }) }, { map: spec({ short: 'a', encode: 'no' }) }, { map: spec({ short: 'a', decode: 5 }) },
        { map: { '/a': { short: 's' }, '/b': { short: 's' } } }, { map: { '/a': { short: 'a' }, '/a/b': { short: 'b' } } },
        { name: '' }, { name: 'a b' }, { name: 5 }, { path: 'x' }, { path: '/a;b' }, { path: '/a b' },
        { maxAge: 0 }, { maxAge: 1.5 }, { maxAge: '5' }
    ];
    invalid.forEach((extra) => assert.throws(make(extra), TypeError, JSON.stringify(extra)));
    assert.doesNotThrow(make({ map: { '/ab': { short: 'a' }, '/a': { short: 'b' } } }));
});