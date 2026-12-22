import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createWorld } from '../harness.mjs';
import { ROUTER_FILES } from './support.mjs';

const CLI = fileURLToPath(new URL('../php/vfs-remote-cli.php', import.meta.url));
const PHP_BIN = [process.env.PHP_BIN, '/opt/homebrew/bin/php', '/usr/local/bin/php', '/usr/bin/php']
    .find((bin) => typeof bin === 'string' && bin !== '' && existsSync(bin)) || 'php';

function runPhpBatch(root, requests) {
    let out;
    try {
        out = execFileSync(PHP_BIN, [CLI], { input: JSON.stringify({ root, requests }), encoding: 'utf8' });
    } catch (err) {
        const detail = String((err && (err.stderr || err.stdout || err.message)) || err).trim();
        console.error('[vfs-remote-cli] ' + detail);
        throw new Error('PHP bridge failed: ' + detail);
    }
    return JSON.parse(out).results;
}

function makeBridgeFetch(root) {
    return async (url, init = {}) => {
        const parsed = new URL('http://local' + url);
        const query = Object.fromEntries(parsed.searchParams.entries());
        const headers = init.headers || {};
        const contentType = headers['Content-Type'] || headers['content-type'] || '';
        const bodyBase64 = init.body ? Buffer.from(init.body).toString('base64') : '';
        const [res] = runPhpBatch(root, [{ method: init.method || 'GET', query, contentType, bodyBase64 }]);
        const raw = Buffer.from(res.bodyBase64, 'base64');
        return {
            status: res.status,
            headers: { get: (k) => (k.toLowerCase() === 'content-type' ? res.contentType : null) },
            text: async () => raw.toString('utf8'),
            arrayBuffer: async () => raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)
        };
    };
}

function makeWorld(root, csrf = 'valid-csrf') {
    const world = createWorld({ only: ROUTER_FILES, extra: ['0100-vfs--remote'] });
    world.j0.QA = true;
    const fetch = makeBridgeFetch(root);
    const auth = () => ({ args: { csrf } });
    return { world, fetch, auth };
}

test('N07: FsStore atomic write, sha1 rev, binary read and CAS conflict via PHP HTTP bridge', async () => {
    const root = mkdtempSync(join(tmpdir(), 'j0-vfs-fs-'));
    try {
        const { world, fetch, auth } = makeWorld(root);
        const { vfs } = world.j0;
        vfs.mount('disk', vfs.remote({ endpoint: '/vfs.php', channel: 'files', fetch, auth }));

        const first = await vfs.write('disk:/allowed/hello.txt', 'hola', { ifRev: null });
        assert.equal(first.stat.rev, '99800b85d3383e3a2fb45eb7d0066a4879a9dad0');
        assert.equal(await vfs.read('disk:/allowed/hello.txt', 'text'), 'hola');

        await assert.rejects(
            vfs.write('disk:/allowed/hello.txt', 'otro', { ifRev: 'deadbeef' }),
            (e) => e.name === 'VfsError' && e.code === 'ECONFLICT' && e.current.rev === first.stat.rev
        );

        const second = await vfs.write('disk:/allowed/hello.txt', 'mundo', { ifRev: first.stat.rev });
        assert.notEqual(second.stat.rev, first.stat.rev);
        const listed = await vfs.list('disk:/allowed');
        assert.deepEqual(listed.entries.map((e) => e.path), ['/allowed/hello.txt']);
        assert.equal(await vfs.remove('disk:/allowed/hello.txt', { ifRev: second.stat.rev }), 1);
    } finally {
        rmSync(root, { recursive: true, force: true });
    }
});

test('N05: traversal, symlink escape, read-only channel, ACL and CSRF fail closed', async () => {
    const root = mkdtempSync(join(tmpdir(), 'j0-vfs-acl-'));
    const outside = mkdtempSync(join(tmpdir(), 'j0-vfs-out-'));
    try {
        writeFileSync(join(outside, 'secret.txt'), 'top-secret');
        symlinkSync(join(outside, 'secret.txt'), join(root, 'escape.txt'));

        const { world, fetch, auth } = makeWorld(root);
        const { vfs } = world.j0;
        vfs.mount('files', vfs.remote({ endpoint: '/vfs.php', channel: 'files', fetch, auth }));
        vfs.mount('ro', vfs.remote({ endpoint: '/vfs.php', channel: 'ro', fetch, auth }));
        vfs.mount('badcsrf', vfs.remote({ endpoint: '/vfs.php', channel: 'files', fetch, auth: () => ({ args: { csrf: 'nope' } }) }));

        await assert.rejects(vfs.write('files:/forbidden.txt', 'x'), { name: 'VfsError', code: 'EPERM' });
        await assert.rejects(vfs.write('ro:/allowed/a.txt', 'x'), { name: 'VfsError', code: 'EPERM' });
        await assert.rejects(vfs.stat('badcsrf:/allowed/a.txt'), { name: 'VfsError', code: 'EPERM' });
        await assert.rejects(vfs.read('ro:/escape.txt', 'text'), { name: 'VfsError', code: 'EPERM' });

        const [rawTraversal] = runPhpBatch(root, [{
            method: 'GET',
            query: { op: 'read', a: JSON.stringify({ channel: 'ro', path: '/allowed/../../etc/passwd', csrf: 'valid-csrf' }) }
        }]);
        assert.equal(rawTraversal.status, 400);
        assert.equal(JSON.parse(Buffer.from(rawTraversal.bodyBase64, 'base64').toString('utf8')).error.code, 'EINVAL');
    } finally {
        rmSync(root, { recursive: true, force: true });
        rmSync(outside, { recursive: true, force: true });
    }
});

test('JsonFileStore validates JSON, enforces ifRev and caches opId idempotently', async () => {
    const root = mkdtempSync(join(tmpdir(), 'j0-vfs-json-'));
    try {
        const { world, fetch, auth } = makeWorld(root);
        const { vfs } = world.j0;
        vfs.mount('seq', vfs.remote({ endpoint: '/vfs.php', channel: 'seq', fetch, auth }));

        await assert.rejects(vfs.write('seq:/sequences.json', '{not-json'), { name: 'VfsError', code: 'EINVAL' });
        assert.equal(await vfs.stat('seq:/sequences.json'), null);

        const created = await vfs.write('seq:/sequences.json', { frames: [1, 2] }, { ifRev: null });
        assert.equal(created.stat.mime, 'application/json');
        assert.deepEqual(await vfs.read('seq:/sequences.json', 'json'), { frames: [1, 2] });

        const args = JSON.stringify({ channel: 'seq', path: '/sequences.json', ifRev: created.stat.rev, opId: 'app-seq-1-abcd1234', csrf: 'valid-csrf' });
        const frame = world.j0.ns('vfs.internal').remoteFrame.encodeFrame(JSON.parse(args), new TextEncoder().encode('{"frames":[3]}'));
        const req = { method: 'POST', query: { op: 'write' }, contentType: 'application/x-j0-frame', bodyBase64: Buffer.from(frame).toString('base64') };
        const [r1, r2] = runPhpBatch(root, [req, req]);
        assert.equal(r1.status, 200);
        assert.equal(r2.status, 200);
        assert.equal(r1.bodyBase64, r2.bodyBase64);
    } finally {
        rmSync(root, { recursive: true, force: true });
    }
});