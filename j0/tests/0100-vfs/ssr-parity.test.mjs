import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { cookieWorld } from './support.mjs';
import { fakeDocument } from './fake-cookie.mjs';

const RUNNER = fileURLToPath(new URL('../php/vfs-ssr-read.php', import.meta.url));
const PHP = process.env.PHP_BIN || 'php';
const version = spawnSync(PHP, ['-r', 'echo PHP_VERSION_ID;'], { encoding: 'utf8' });
const available = !version.error && version.status === 0 && Number(version.stdout) >= 80000;
const SKIP = available ? false : 'php CLI not found or older than 8.0 (set PHP_BIN to override)';

const { backends } = cookieWorld().j0.ns('vfs.internal');
const THEME = { short: 't', encode: (v) => ({ dark: 'd', light: 'l' })[v], decode: (c) => ({ d: 'dark', l: 'light' })[c] };
const JS_MAP = { '/theme': THEME, '/lang': { short: 'l' } };
const PHP_MAP = { t: { key: 'theme', values: { l: 'light', d: 'dark' } }, l: { key: 'lang' } };
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789._-';

function backendOver(doc) {
    return backends.cookie({ map: JS_MAP, document: doc, path: '/', secure: false });
}

function jsCookie(writes) {
    const doc = fakeDocument();
    const b = backendOver(doc);
    writes.forEach(([path, value]) => b.writeSync(path, value));
    return { raw: doc.jar.get('j0_ui') ?? '', b };
}

function ssr(raw, map = null) {
    const run = spawnSync(PHP, [RUNNER], { input: JSON.stringify({ raw, map }), encoding: 'utf8' });
    assert.equal(run.status, 0, run.stderr || run.stdout);
    const out = JSON.parse(run.stdout);
    return { state: Array.isArray(out.state) ? {} : out.state, attr: out.attr };
}

test('the default server map reads what the JS backend wrote', { skip: SKIP }, () => {
    for (const value of ['dark', 'light']) {
        const { raw } = jsCookie([['/theme', value]]);
        assert.equal(raw, 't%3A' + value[0]);
        const out = ssr(raw);
        assert.deepEqual(out.state, { theme: value });
        assert.equal(out.attr, value);
    }
});

test('a custom server map reads every key and agrees with the JS read', { skip: SKIP }, () => {
    const { raw, b } = jsCookie([['/theme', 'dark'], ['/lang', 'es-AR']]);
    assert.equal(raw, 't%3Ad%7Cl%3Aes-AR');
    const { state } = ssr(raw, PHP_MAP);
    assert.deepEqual(state, { theme: 'dark', lang: 'es-AR' });
    assert.equal(b.readSync('/theme', 'text').data, state.theme);
    assert.equal(b.readSync('/lang', 'text').data, state.lang);
});

test('every character of the wire alphabet survives the double decode', { skip: SKIP }, () => {
    for (const value of [ALPHABET.slice(0, 64), ALPHABET.slice(3)]) {
        assert.equal(value.length <= 64, true);
        const { raw } = jsCookie([['/lang', value]]);
        assert.equal(ssr(raw, PHP_MAP).state.lang, value);
    }
});

test('pairs the server map does not know are ignored', { skip: SKIP }, () => {
    const { raw } = jsCookie([['/theme', 'dark'], ['/lang', 'es']]);
    assert.deepEqual(ssr(raw).state, { theme: 'dark' });
});

test('no cookie renders nothing and the attribute falls back', { skip: SKIP }, () => {
    const out = ssr('');
    assert.deepEqual(out.state, {});
    assert.equal(out.attr, 'fallback');
});

test('duplicate keys resolve the same way on both sides: the last pair wins', { skip: SKIP }, () => {
    const doc = fakeDocument();
    doc.jar.set('j0_ui', 't%3Ad%7Ct%3Al');
    assert.equal(backendOver(doc).readSync('/theme', 'text').data, 'light');
    assert.equal(ssr('t%3Ad%7Ct%3Al').state.theme, 'light');
});

test('a hostile cookie reaches the page only through the escaped attribute', { skip: SKIP }, () => {
    const out = ssr('t%3A%2522%3E');
    assert.equal(out.state.theme, '">');
    assert.equal(out.attr, '&quot;&gt;');
});