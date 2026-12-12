import test from 'node:test';
import assert from 'node:assert/strict';
import { flatWorld } from './support.mjs';

const { flat } = flatWorld().j0.ns('vfs.internal');
const E = (code) => ({ name: 'VfsError', code });

// A medium that records every path it is asked about and refuses to answer for the root.
function guarded(seed = []) {
    const files = new Map(seed.map((path) => [path, { bytes: new Uint8Array(1), mime: 'text/plain', meta: {} }]));
    const asked = [];
    const trap = (path) => {
        asked.push(path);
        if (path === '/') {
            throw new Error('the engine asked the medium about the root');
        }
    };
    const medium = {
        get: (path) => { trap(path); return files.get(path); },
        has: (path) => { trap(path); return files.has(path); },
        put: (path, rec) => { files.set(path, rec); },
        del: (path) => { files.delete(path); },
        paths: () => files.keys()
    };
    return { files, asked, medium };
}

test('the root is a directory on every operation and the medium is never asked about it', async () => {
    const { asked, medium } = guarded(['/a', '/d/x']);
    const b = flat.build(medium);
    assert.deepEqual(await b.stat('/'), { path: '/', kind: 'dir' });
    assert.deepEqual((await b.list('/')).entries.map((e) => e.path), ['/a', '/d']);
    await assert.rejects(b.read('/', 'text'), E('EISDIR'));
    await assert.rejects(b.write('/', 'x'), E('EISDIR'));
    await assert.rejects(b.remove('/'), E('ENOTEMPTY'));
    assert.equal(asked.includes('/'), false);
});

test('removing the root recursively clears the store and an empty root removes nothing', async () => {
    const { files, asked, medium } = guarded(['/a', '/d/x']);
    const b = flat.build(medium);
    assert.equal(await b.remove('/', { recursive: true }), 2);
    assert.equal(files.size, 0);
    assert.equal(await b.remove('/'), 0);
    assert.equal(asked.includes('/'), false);
});

test('the sync twins behave the same', () => {
    const { asked, medium } = guarded(['/a']);
    const b = flat.build(medium);
    assert.deepEqual(b.statSync('/'), { path: '/', kind: 'dir' });
    assert.deepEqual(b.listSync('/').entries.map((e) => e.path), ['/a']);
    assert.throws(() => b.readSync('/', 'text'), E('EISDIR'));
    assert.equal(asked.includes('/'), false);
});