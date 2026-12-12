import test from 'node:test';
import assert from 'node:assert/strict';
import { flatWorld } from './support.mjs';

const { flat } = flatWorld().j0.ns('vfs.internal');
const E = (code) => ({ name: 'VfsError', code });
const text = (rec) => new TextDecoder().decode(rec.bytes);

// A medium whose stored value for '/bad' cannot be decoded: get() throws, has() still answers.
function poisoned() {
    const files = new Map([['/bad', { bytes: new Uint8Array(1), mime: 'text/plain', meta: {} }]]);
    const reads = [];
    let counter = 0;
    const medium = {
        get(path) {
            reads.push(path);
            if (path === '/bad') {
                throw new Error('decode failed');
            }
            return files.get(path);
        },
        has: (path) => files.has(path),
        put: (path, rec) => { files.set(path, rec); },
        del: (path) => { files.delete(path); },
        paths: () => files.keys(),
        nextRev: () => String(++counter)
    };
    return { files, reads, medium };
}

test('an unconditional write replaces an undecodable value without reading it', async () => {
    const { files, reads, medium } = poisoned();
    const b = flat.build(medium);
    assert.equal((await b.write('/bad', 'fresh')).size, 5);
    assert.equal(text(files.get('/bad')), 'fresh');
    assert.equal(reads.includes('/bad'), false);
});

test('an unconditional remove deletes an undecodable value without reading it', async () => {
    const { files, reads, medium } = poisoned();
    const b = flat.build(medium);
    assert.equal(await b.remove('/bad'), 1);
    assert.equal(files.has('/bad'), false);
    assert.equal(reads.includes('/bad'), false);
});

test('an undecodable ancestor is a file, not a decode error', async () => {
    const { medium } = poisoned();
    const b = flat.build(medium);
    await assert.rejects(b.write('/bad/child', 'x'), E('ENOTDIR'));
});

test('conditional operations still need the stored value', async () => {
    const { medium } = poisoned();
    const b = flat.build(medium, { caps: { rev: true } });
    await assert.rejects(b.write('/bad', 'x', { ifRev: null }), /decode failed/);
    await assert.rejects(b.remove('/bad', { ifRev: '1' }), /decode failed/);
});