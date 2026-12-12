import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld } from '../harness.mjs';

const listing = () => createWorld({ only: ['j0005-vfs-errors.js', 'j0009-vfs-listing.js'] }).j0.ns('vfs.internal').listing;
const file = (path, size = 1) => ({ path, kind: 'file', size });
const paths = (res) => res.entries.map((e) => e.path);
const many = (n) => Array.from({ length: n }, (_, i) => file('/p/' + String(i).padStart(2, '0')));
const TREE = [file('/a.txt'), file('/d/x'), file('/d/y'), file('/d/s/z'), file('/e/q'), file('/.j0/outbox/1'), file('/.cas/ab')];

test('root listing returns direct files and synthesized directories, hiding system paths', () => {
    const { run } = listing();
    const res = run(TREE, '/');
    assert.deepEqual(paths(res), ['/a.txt', '/d', '/e']);
    assert.deepEqual(res.entries.map((e) => e.kind), ['file', 'dir', 'dir']);
    assert.equal(res.cursor, null);
});

test('nested listing and recursive listing', () => {
    const { run } = listing();
    assert.deepEqual(paths(run(TREE, '/d')), ['/d/s', '/d/x', '/d/y']);
    const deep = run(TREE, '/d', { recursive: true });
    assert.deepEqual(paths(deep), ['/d/s/z', '/d/x', '/d/y']);
    assert.ok(deep.entries.every((e) => e.kind === 'file' && e.size === 1));
});

test('hidden entries appear only when asked', () => {
    const { run } = listing();
    assert.deepEqual(paths(run(TREE, '/', { hidden: true })), ['/.cas', '/.j0', '/a.txt', '/d', '/e']);
    assert.deepEqual(paths(run(TREE, '/', { hidden: true, recursive: true })),
        ['/.cas/ab', '/.j0/outbox/1', '/a.txt', '/d/s/z', '/d/x', '/d/y', '/e/q']);
    assert.deepEqual(paths(run(TREE, '/', { recursive: true })), ['/a.txt', '/d/s/z', '/d/x', '/d/y', '/e/q']);
});

test('missing directories and prefix lookalikes list as empty', () => {
    const { run } = listing();
    assert.deepEqual(run(TREE, '/nope'), { entries: [], cursor: null });
    assert.deepEqual(run([file('/ab/x')], '/a'), { entries: [], cursor: null });
    assert.deepEqual(run([], '/'), { entries: [], cursor: null });
});

test('pages are complete, ordered and end with a null cursor', () => {
    const { run } = listing();
    const stats = many(25);
    const seen = [];
    let cursor = null;
    let pages = 0;
    do {
        const res = run(stats, '/p', { limit: 10, cursor });
        seen.push(...paths(res));
        cursor = res.cursor;
        pages++;
    } while (cursor !== null);
    assert.equal(pages, 3);
    assert.deepEqual(seen, stats.map((s) => s.path));
});

test('an exact multiple of the limit ends without an empty page', () => {
    const { run } = listing();
    const first = run(many(20), '/p', { limit: 10 });
    const second = run(many(20), '/p', { limit: 10, cursor: first.cursor });
    assert.equal(second.entries.length, 10);
    assert.equal(second.cursor, null);
});

test('cursors are keys, so an unknown path still resumes', () => {
    const { run } = listing();
    assert.deepEqual(paths(run(many(5), '/p', { cursor: '/p/01x' })), ['/p/02', '/p/03', '/p/04']);
    assert.deepEqual(paths(run(many(5), '/p', { cursor: '/z' })), []);
});

test('limit is validated and capped', () => {
    const { run } = listing();
    [0, -1, 1.5, '5', NaN, null].forEach((limit) => assert.throws(() => run([], '/', { limit }), { code: 'EINVAL' }));
    const big = run(many(5003), '/p', { limit: 99999 });
    assert.equal(big.entries.length, 5000);
    assert.notEqual(big.cursor, null);
});

test('cursor must be a string or null', () => {
    const { run } = listing();
    assert.throws(() => run([], '/', { cursor: 5 }), { code: 'EINVAL' });
    assert.deepEqual(run([], '/', { cursor: null }), { entries: [], cursor: null });
});

test('flat stores reject change-feed requests', () => {
    const { run } = listing();
    assert.throws(() => run([], '/', { since: 'x' }),
        (e) => e.code === 'EUNSUPPORTED' && e.unmet[0] === 'changes' && e.op === 'list');
    assert.equal(run([], '/', { since: undefined }).cursor, null);
});

test('run leaves its input alone', () => {
    const { run } = listing();
    const stats = [file('/b'), file('/a')];
    const copy = JSON.parse(JSON.stringify(stats));
    run(stats, '/');
    assert.deepEqual(stats, copy);
});