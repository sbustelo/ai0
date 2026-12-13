import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld } from '../harness.mjs';
import { ROUTER_FILES } from './support.mjs';

function makeEventTarget() {
    const map = new Map();
    return {
        addEventListener(type, fn, opts) {
            const list = map.get(type) || [];
            list.push({ fn, once: Boolean(opts && opts.once) });
            map.set(type, list);
        },
        removeEventListener(type, fn) {
            const list = map.get(type) || [];
            map.set(type, list.filter((entry) => entry.fn !== fn));
        },
        dispatch(type, evt = {}) {
            const list = (map.get(type) || []).slice();
            list.forEach((entry) => {
                if (entry.once) {
                    this.removeEventListener(type, entry.fn);
                }
                entry.fn(evt);
            });
        },
        count(type) {
            return (map.get(type) || []).length;
        }
    };
}

function makeFakeDoc() {
    const doc = makeEventTarget();
    const clicks = [];
    doc.clicks = clicks;
    doc.createElement = (tag) => {
        const el = makeEventTarget();
        el.tagName = tag.toUpperCase();
        el.click = () => clicks.push(el);
        return el;
    };
    return doc;
}

function makeWorld(globals = {}) {
    return createWorld({ only: ROUTER_FILES, extra: ['0100-vfs--io'], globals });
}

test('I05: save with a Blob opens picker directly and writes via createWritable', async () => {
    const written = [];
    const handle = {
        async createWritable() {
            return {
                async write(blob) { written.push(await blob.text()); },
                async close() { written.push('CLOSED'); },
                async abort() { written.push('ABORTED'); }
            };
        }
    };
    let pickerArg = null;
    const world = makeWorld({
        showSaveFilePicker: async (opts) => { pickerArg = opts; return handle; }
    });
    const res = await world.j0.vfs.io.save(new Blob(['hello']), { name: 'note.txt' });
    assert.deepEqual(res, { via: 'picker', handle, bytes: 5 });
    assert.equal(pickerArg.suggestedName, 'note.txt');
    assert.deepEqual(written, ['hello', 'CLOSED']);
});

test('I05: async producer falls back to download when userActivation is inactive', async () => {
    const doc = makeFakeDoc();
    let pickerCalls = 0;
    const revoked = [];
    const world = makeWorld({
        document: doc,
        URL: { createObjectURL: () => 'blob:fake-1', revokeObjectURL: (u) => revoked.push(u) },
        navigator: { userActivation: { isActive: false } },
        showSaveFilePicker: async () => { pickerCalls += 1; return {}; }
    });
    const res = await world.j0.vfs.io.save(async () => new Blob(['async']), { name: 'out.txt' });
    assert.deepEqual(res, { via: 'download', handle: null, bytes: 5 });
    assert.equal(pickerCalls, 0);
    assert.equal(doc.clicks.length, 1);
    assert.equal(doc.clicks[0].download, 'out.txt');
    assert.deepEqual(revoked, ['blob:fake-1']);
});

test('I05: producer failure, cancelled picker and write failure leave original untouched', async () => {
    let pickerCalls = 0;
    const worldErr = makeWorld({
        showSaveFilePicker: async () => { pickerCalls += 1; return {}; }
    });
    await assert.rejects(worldErr.j0.vfs.io.save(async () => { throw new Error('boom'); }), /boom/);
    assert.equal(pickerCalls, 0);

    const abortErr = Object.assign(new Error('cancelled'), { name: 'AbortError' });
    const worldCancel = makeWorld({
        showSaveFilePicker: async () => { throw abortErr; }
    });
    assert.equal(await worldCancel.j0.vfs.io.save(new Blob(['x']), { name: 'a.txt' }), null);

    let aborted = false;
    const worldWriteFail = makeWorld({
        showSaveFilePicker: async () => ({
            async createWritable() {
                return {
                    async write() { throw new Error('disk full'); },
                    async close() {},
                    async abort() { aborted = true; }
                };
            }
        })
    });
    await assert.rejects(worldWriteFail.j0.vfs.io.save(new Blob(['x']), { name: 'a.txt' }), { name: 'VfsError', code: 'EIO' });
    assert.equal(aborted, true);
});

test('I06: drop captures items synchronously before await and root cancels unowned file drops', async () => {
    const doc = makeFakeDoc();
    const zone = makeEventTarget();
    zone.ownerDocument = doc;
    const world = makeWorld({ document: doc });

    let received = null;
    const done = new Promise((resolve) => {
        const off = world.j0.vfs.io.drop(zone, (items) => {
            received = items;
            off();
            resolve();
        });
    });

    const fakeFile = Object.assign(new Blob(['{"a":1}'], { type: 'application/json' }), { name: 'data.json' });
    const items = [{ kind: 'file', getAsFile: () => fakeFile }];
    let prevented = false;
    let stopped = false;
    const evt = {
        dataTransfer: { types: ['Files'], items },
        preventDefault: () => { prevented = true; },
        stopPropagation: () => { stopped = true; }
    };
    zone.dispatch('drop', evt);
    // Simulate browser clearing DataTransfer synchronously after dispatch returns.
    items.length = 0;
    await done;

    assert.equal(prevented, true);
    assert.equal(stopped, true);
    assert.equal(received.length, 1);
    assert.equal(received[0].name, 'data.json');
    assert.equal(received[0].kind, 'json');
    assert.equal(received[0].source, 'drop');
    assert.equal(zone.count('drop'), 0);

    let rootFilePrevented = false;
    doc.dispatch('drop', { dataTransfer: { types: ['Files'] }, preventDefault: () => { rootFilePrevented = true; } });
    assert.equal(rootFilePrevented, true);

    let rootTextPrevented = false;
    doc.dispatch('drop', { dataTransfer: { types: ['text/plain'] }, preventDefault: () => { rootTextPrevented = true; } });
    assert.equal(rootTextPrevented, false);
});

test('pick uses showOpenFilePicker, returns [] on cancel, and falls back to file input', async () => {
    const file = Object.assign(new Blob(['PK\x03\x04'], { type: 'application/octet-stream' }), { name: 'arc.bin' });
    const handle = { async getFile() { return file; } };
    const w1 = makeWorld({ showOpenFilePicker: async () => [handle] });
    const picked = await w1.j0.vfs.io.pick();
    assert.equal(picked.length, 1);
    assert.equal(picked[0].kind, 'zip');
    assert.equal(picked[0].handle, handle);

    const w2 = makeWorld({ showOpenFilePicker: async () => { throw Object.assign(new Error('x'), { name: 'AbortError' }); } });
    assert.deepEqual(await w2.j0.vfs.io.pick(), []);

    const doc = makeFakeDoc();
    const w3 = makeWorld({ document: doc });
    const pending = w3.j0.vfs.io.pick({ accept: '.txt' });
    const input = doc.clicks[0];
    input.files = [Object.assign(new Blob(['hi'], { type: 'text/plain' }), { name: 'a.txt' })];
    input.dispatch('change');
    const fallbackItems = await pending;
    assert.equal(fallbackItems.length, 1);
    assert.equal(fallbackItems[0].kind, 'text');
    assert.equal(fallbackItems[0].handle, null);
});