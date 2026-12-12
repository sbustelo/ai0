import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld } from '../harness.mjs';

const errors = () => createWorld({ only: ['j0005-vfs-errors.js'] }).j0.ns('vfs.internal').errors;

test('VfsError carries context and extras', () => {
    const { VfsError } = errors();
    const err = new VfsError('ECONFLICT', 'stale', { mount: 'data', path: '/a', op: 'write', current: { rev: '2' } });
    assert.equal(err.name, 'VfsError');
    assert.ok(err instanceof Error);
    assert.deepEqual([err.code, err.mount, err.path, err.op, err.retryable], ['ECONFLICT', 'data', '/a', 'write', false]);
    assert.deepEqual(err.current, { rev: '2' });
    assert.equal('status' in err, false);
});

test('retryable defaults come from the code and can be overridden', () => {
    const { VfsError } = errors();
    assert.equal(new VfsError('EOFFLINE').retryable, true);
    assert.equal(new VfsError('EIO').retryable, false);
    assert.equal(new VfsError('EIO', 'x', { retryable: true }).retryable, true);
    assert.equal(new VfsError('EOFFLINE').message, 'EOFFLINE');
});

test('unknown codes are rejected and the table is complete', () => {
    const { VfsError, CODES } = errors();
    assert.throws(() => new VfsError('ENOPE'), TypeError);
    assert.equal(CODES.length, 18);
});

test('wrap maps DOM failures and passes VfsError through', () => {
    const { VfsError, wrap } = errors();
    const quota = Object.assign(new Error('full'), { name: 'QuotaExceededError' });
    const legacy = Object.assign(new Error('full'), { code: 22 });
    const denied = Object.assign(new Error('no'), { name: 'SecurityError' });
    assert.equal(wrap(quota, { op: 'write' }).code, 'EQUOTA');
    assert.equal(wrap(legacy).code, 'EQUOTA');
    assert.equal(wrap(denied).code, 'EPERM');
    const io = wrap(new Error('disk'), { mount: 'data' });
    assert.deepEqual([io.code, io.mount, io.message, io.cause.message], ['EIO', 'data', 'disk', 'disk']);
    const own = new VfsError('ENOENT');
    assert.equal(wrap(own), own);
    assert.equal(wrap('plain').code, 'EIO');
});