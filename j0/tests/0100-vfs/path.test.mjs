import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld } from '../harness.mjs';

const path = () => createWorld({ only: ['j0005-vfs-errors.js', 'j0007-vfs-path.js'] }).j0.ns('vfs.internal').path;
const rejects = (fn) => assert.throws(fn, { name: 'VfsError', code: 'EINVAL' });

test('norm accepts valid paths unchanged', () => {
    const { norm } = path();
    const valid = ['/', '/a', '/a/b.txt', '/with space/\u00e1\u00e9', '/a:b', '/x/' + 'a'.repeat(255), '/' + '\u00e9'.repeat(127)];
    valid.forEach((p) => assert.equal(norm(p), p));
});

test('norm rejects malformed paths', () => {
    const { norm } = path();
    const long = Array.from({ length: 6 }, () => 'a'.repeat(200)).join('/');
    const bad = ['', 'a', '//', '/a//b', '/a/', '/./a', '/a/..', '/a/../b', '/a\\b', '/a\u0000b', '/a\u001fb', '/a\u007fb',
        '/\ud800', '/\udc00x', '/' + 'a'.repeat(256), '/' + '\u00e9'.repeat(128), '/' + long];
    bad.forEach((p) => rejects(() => norm(p)));
    rejects(() => norm(null));
});

test('norm strips one trailing slash only when asked', () => {
    const { norm } = path();
    assert.equal(norm('/a/', { trailing: true }), '/a');
    assert.equal(norm('/', { trailing: true }), '/');
    rejects(() => norm('//', { trailing: true }));
    rejects(() => norm('/a//', { trailing: true }));
});

test('join, parent, base and ext', () => {
    const p = path();
    assert.equal(p.join('/a', 'b', '/c/'), '/a/b/c');
    assert.equal(p.join(), '/');
    assert.equal(p.join('', '/'), '/');
    rejects(() => p.join('a', '..'));
    assert.deepEqual(['/a/b', '/a', '/'].map((x) => p.parent(x)), ['/a', '/', '/']);
    assert.deepEqual(['/a/b.txt', '/'].map((x) => p.base(x)), ['b.txt', '']);
    assert.deepEqual(['/a/b.tar.gz', '/a/.gitignore', '/a/b'].map((x) => p.ext(x)), ['gz', '', '']);
});

test('under includes the directory itself and respects segment borders', () => {
    const { under } = path();
    assert.equal(under('/a/b', '/a'), true);
    assert.equal(under('/a', '/a'), true);
    assert.equal(under('/ab', '/a'), false);
    assert.equal(under('/x', '/'), true);
});

test('match implements * and ** over whole segments', () => {
    const { match } = path();
    const cases = [
        ['/img/**', '/img', true], ['/img/**', '/img/a/b.png', true], ['/img/**', '/imgs/a', false],
        ['/img/*', '/img/a', true], ['/img/*', '/img/a/b', false], ['/img/*', '/img', false],
        ['/**', '/', true], ['/**', '/a/b', true], ['/', '/', true], ['/', '/a', false],
        ['/a/**/c', '/a/c', true], ['/a/**/c', '/a/b/d/c', true], ['/a/**/c', '/a/b', false],
        ['/a/b', '/a/b', true], ['/A', '/a', false], ['/**/**/x', '/x', true]
    ];
    cases.forEach(([glob, p, expected]) => assert.equal(match(glob, p), expected, glob + ' vs ' + p));
});

test('match rejects partial wildcards and stays fast on repeated globs', () => {
    const { match } = path();
    rejects(() => match('/a/*.png', '/a/x.png'));
    rejects(() => match('/a/**b', '/a/b'));
    const deep = '/' + Array.from({ length: 200 }, () => 's').join('/');
    assert.equal(match('/**/**/**/**/**/s/**/x', deep), false);
});

test('parseSpec splits mount and path', () => {
    const { parseSpec } = path();
    assert.deepEqual(parseSpec('local:/a/b'), { mount: 'local', path: '/a/b' });
    assert.deepEqual(parseSpec('local'), { mount: 'local', path: '/' });
    assert.deepEqual(parseSpec('ui:/'), { mount: 'ui', path: '/' });
    assert.deepEqual(parseSpec('a:/b:/c'), { mount: 'a', path: '/b:/c' });
    assert.deepEqual(parseSpec('d:/x/', { trailing: true }), { mount: 'd', path: '/x' });
    assert.equal(parseSpec('a'.repeat(32) + ':/x').mount.length, 32);
});

test('parseSpec rejects invalid mounts and paths', () => {
    const { parseSpec } = path();
    const bad = ['', 'Local:/a', '1a:/x', 'a_b:/x', 'ui:', 'a'.repeat(33) + ':/x', ':/x', 'ok:/a/../b'];
    bad.forEach((s) => rejects(() => parseSpec(s)));
    rejects(() => parseSpec(null));
});