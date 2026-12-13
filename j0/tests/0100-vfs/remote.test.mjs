import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld } from '../harness.mjs';
import { ROUTER_FILES } from './support.mjs';

function remoteWorld() {
    const world = createWorld({ only: ROUTER_FILES, extra: ['0100-vfs--remote'] });
    world.j0.QA = true;
    return world;
}

function recordRemoteEvents(world) {
    const log = [];
    ['changed', 'storage-error', 'conflict', 'offline', 'online', 'auth-required'].forEach((name) => {
        world.j0.bus.on('j0:vfs:' + name, (payload) => log.push([name, payload]));
    });
    return { log, take: () => log.splice(0) };
}

function jsonRes(obj, status = 200) {
    return {
        status,
        headers: { get: (k) => (k.toLowerCase() === 'content-type' ? 'application/json' : null) },
        text: async () => JSON.stringify(obj)
    };
}

function frameRes(world, headerObj, bodyBytes, status = 200) {
    const { encodeFrame, FRAME_MIME } = world.j0.ns('vfs.internal').remoteFrame;
    const frame = encodeFrame(headerObj, bodyBytes);
    return {
        status,
        headers: { get: (k) => (k.toLowerCase() === 'content-type' ? FRAME_MIME : null) },
        arrayBuffer: async () => frame.buffer.slice(frame.byteOffset, frame.byteOffset + frame.byteLength)
    };
}

test('R05: remote backend is rejected inside tee with EINVAL', () => {
    const world = remoteWorld();
    const { vfs } = world.j0;
    const r = vfs.remote({ endpoint: '/api/vfs', fetch: async () => jsonRes({ ok: true, data: null }) });
    assert.throws(() => vfs.tee([vfs.backends.memory(), r]), { name: 'VfsError', code: 'EINVAL' });
    assert.throws(() => vfs.tee([r, vfs.backends.memory()]), { name: 'VfsError', code: 'EINVAL' });
});

test('N01: write/read binary frames and stale ifRev emits conflict event with current Stat', async () => {
    const world = remoteWorld();
    const events = recordRemoteEvents(world);
    const { decodeFrame } = world.j0.ns('vfs.internal').remoteFrame;
    const seen = [];
    const fetch = async (url, init) => {
        const op = new URL('http://x' + url).searchParams.get('op');
        seen.push({ op, method: init.method });
        if (op === 'write') {
            const { header, body } = decodeFrame(init.body, {}, 200);
            if (header.ifRev === 'stale-rev') {
                return jsonRes({
                    ok: false,
                    error: { code: 'ECONFLICT', message: 'rev mismatch', current: { path: '/s.json', kind: 'file', rev: 'rev-2' } }
                }, 409);
            }
            return jsonRes({ ok: true, data: { path: header.path, kind: 'file', size: body.length, mime: header.mime, rev: 'rev-1', mtime: 100 } });
        }
        if (op === 'read') {
            const bytes = new Uint8Array([1, 2, 3, 4]);
            return frameRes(world, { ok: true, data: { path: '/s.bin', kind: 'file', size: 4, mime: 'application/octet-stream', rev: 'rev-1' } }, bytes);
        }
        return jsonRes({ ok: true, data: null });
    };
    const { vfs } = world.j0;
    vfs.mount('disk', vfs.remote({ endpoint: '/api/vfs', channel: 'sprites', fetch }));
    const w = await vfs.write('disk:/s.json', { a: 1 }, { ifRev: null });
    assert.equal(w.stat.rev, 'rev-1');
    const bin = await vfs.read('disk:/s.bin', 'bytes');
    assert.deepEqual(bin, new Uint8Array([1, 2, 3, 4]));
    events.take();

    await assert.rejects(
        vfs.write('disk:/s.json', { a: 2 }, { ifRev: 'stale-rev' }),
        (e) => e.name === 'VfsError' && e.code === 'ECONFLICT' && e.current.rev === 'rev-2'
    );
    assert.deepEqual(events.take(), [['conflict', { mount: 'disk', path: '/s.json', expectedRev: 'stale-rev', currentRev: 'rev-2' }]]);
    assert.deepEqual(seen.map((s) => s.method), ['POST', 'GET', 'POST']);
});

test('N02: HTTP 500, HTML body, invalid JSON and timeout map to EPROTOCOL or EOFFLINE', async () => {
    const world = remoteWorld();
    const { vfs } = world.j0;
    const htmlRes = {
        status: 500,
        headers: { get: () => 'text/html' },
        text: async () => '<h1>500</h1>'
    };
    vfs.mount('html', vfs.remote({ endpoint: '/api', fetch: async () => htmlRes }));
    await assert.rejects(vfs.stat('html:/a'), (e) => e.code === 'EPROTOCOL' && e.status === 500);

    const badJson = {
        status: 200,
        headers: { get: () => 'application/json' },
        text: async () => '{broken'
    };
    vfs.mount('bad', vfs.remote({ endpoint: '/api', fetch: async () => badJson }));
    await assert.rejects(vfs.stat('bad:/a'), (e) => e.code === 'EPROTOCOL' && e.status === 200);

    const slowFetch = (_url, init) => new Promise((_res, reject) => {
        init.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
    });
    vfs.mount('slow', vfs.remote({ endpoint: '/api', timeout: 15, fetch: slowFetch }));
    await assert.rejects(vfs.stat('slow:/a'), { name: 'VfsError', code: 'EOFFLINE' });
});

test('N03: missing session (auth null) and HTTP 401 throw EPERM and emit auth-required', async () => {
    const world = remoteWorld();
    const events = recordRemoteEvents(world);
    const { vfs } = world.j0;
    let calls = 0;
    vfs.mount('noauth', vfs.remote({
        endpoint: '/api',
        auth: () => null,
        fetch: async () => { calls += 1; return jsonRes({ ok: true, data: null }); }
    }));
    await assert.rejects(vfs.stat('noauth:/a'), { name: 'VfsError', code: 'EPERM' });
    assert.equal(calls, 0);
    assert.equal(events.take().some(([name, p]) => name === 'auth-required' && p.mount === 'noauth'), true);

    vfs.mount('unauth', vfs.remote({
        endpoint: '/api',
        auth: () => ({ headers: { 'X-Test': '1' }, args: { csrf: 'tok' } }),
        fetch: async () => jsonRes({ ok: false, error: { code: 'EPERM', message: 'expired' } }, 401)
    }));
    await assert.rejects(vfs.stat('unauth:/a'), { name: 'VfsError', code: 'EPERM' });
    assert.equal(events.take().some(([name, p]) => name === 'auth-required' && p.mount === 'unauth'), true);
});

test('N04: offline write throws EOFFLINE, emits offline once, and emits online on recovery', async () => {
    const world = remoteWorld();
    const events = recordRemoteEvents(world);
    const { vfs } = world.j0;
    let down = true;
    vfs.mount('net', vfs.remote({
        endpoint: '/api',
        fetch: async () => {
            if (down) {
                throw new TypeError('Failed to fetch');
            }
            return jsonRes({ ok: true, data: { path: '/x', kind: 'file', size: 1, mime: 'text/plain', rev: 'r1' } });
        }
    }));
    await assert.rejects(vfs.write('net:/x', 'a'), { name: 'VfsError', code: 'EOFFLINE' });
    await assert.rejects(vfs.write('net:/x', 'a'), { name: 'VfsError', code: 'EOFFLINE' });
    const offlineEvents = events.take().filter(([name]) => name === 'offline');
    assert.equal(offlineEvents.length, 1);

    down = false;
    await vfs.write('net:/x', 'a');
    const recovered = events.take();
    assert.equal(recovered.some(([name, p]) => name === 'online' && p.mount === 'net'), true);
    assert.equal(recovered.some(([name, p]) => name === 'changed' && p.mount === 'net'), true);
});

test('GET args exceeding 1.5 KiB automatically switch to POST frame', async () => {
    const world = remoteWorld();
    const { vfs } = world.j0;
    let usedMethod = '';
    vfs.mount('big', vfs.remote({
        endpoint: '/api',
        auth: () => ({ args: { csrf: 'x'.repeat(1700) } }),
        fetch: async (_url, init) => {
            usedMethod = init.method;
            return jsonRes({ ok: true, data: null });
        }
    }));
    await vfs.stat('big:/a');
    assert.equal(usedMethod, 'POST');
});