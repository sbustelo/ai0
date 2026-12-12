import test from 'node:test';
import assert from 'node:assert/strict';
import { memoryWorld } from './support.mjs';
import { conformance } from './conformance.mjs';

const { backends } = memoryWorld().j0.ns('vfs.internal');

conformance('memory', {
    make: () => backends.memory(),
    limited: (maxValueBytes, maxTotalBytes) => backends.memory({ maxValueBytes, maxTotalBytes })
});

test('memory declares RAM semantics', () => {
    const { caps } = backends.memory();
    assert.deepEqual(
        [caps.sync, caps.binary, caps.rev, caps.mtime, caps.persistent, caps.ssr, caps.changes, caps.transactional],
        [true, true, true, true, false, false, false, false]
    );
    assert.deepEqual([caps.maxValueBytes, caps.maxTotalBytes], [null, null]);
});

test('memory limits are validated and optional', () => {
    assert.equal(backends.memory({ maxValueBytes: 5 }).caps.maxValueBytes, 5);
    assert.equal(backends.memory({ maxTotalBytes: null }).caps.maxTotalBytes, null);
    for (const bad of [0, -1, 1.5, '5', NaN]) {
        assert.throws(() => backends.memory({ maxValueBytes: bad }), TypeError);
        assert.throws(() => backends.memory({ maxTotalBytes: bad }), TypeError);
    }
    assert.doesNotThrow(() => backends.memory({ unknown: true }));
});

test('instances are isolated and revs are counted per instance', async () => {
    const a = backends.memory();
    const b = backends.memory();
    assert.equal((await a.write('/x', '1')).rev, '1');
    assert.equal((await a.write('/x', '2')).rev, '2');
    assert.equal(await b.stat('/x'), null);
    assert.equal((await b.write('/y', '1')).rev, '1');
});

test('stored bytes are isolated from callers in both directions', async () => {
    const b = backends.memory();
    const src = Uint8Array.of(1, 2, 3);
    await b.write('/f', src);
    src[0] = 99;
    const first = (await b.read('/f', 'bytes')).data;
    first[1] = 99;
    assert.deepEqual(Array.from((await b.read('/f', 'bytes')).data), [1, 2, 3]);
});