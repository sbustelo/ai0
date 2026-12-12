(function () {
    'use strict';

    const root = typeof globalThis !== 'undefined' ? globalThis : {};
    const store = root.j0 && typeof root.j0.ns === 'function' ? root.j0.ns('pintor.store') : root.PintorStore;
    if (typeof document === 'undefined' || !store) {
        return;
    }

    function q(attr) {
        return document.querySelector('[data-pintor-' + attr + ']');
    }

    function setStatus(msg, isError) {
        const el = q('status');
        if (!el) {
            return;
        }
        el.textContent = msg;
        el.classList.toggle('is-error', Boolean(isError));
    }

    function currentFrame() {
        const st = store.get();
        const seq = store.data().sequences[st.seq];
        return seq && seq.frames ? seq.frames[st.fIdx] : null;
    }

    function handleSaveResponse(resOk, status, out) {
        if (status === 409 || (out && out.conflict)) {
            store.setConflict((out && out.diskHash) || '');
            setStatus('CONFLICT (409): disk changed. Click Save JSON again to overwrite or Reset to load disk.', true);
            return;
        }
        if (resOk && out && out.ok === true && typeof out.hash === 'string' && out.hash !== '') {
            store.markSaved(out.hash);
            setStatus('Saved sequences.json (' + out.bytes + ' B · ' + out.hash.slice(0, 7) + ')', false);
            return;
        }
        const reason = out && out.error ? out.error : ('invalid response');
        setStatus('NOT SAVED (HTTP ' + status + '): ' + reason, true);
    }

    function saveSequencesToDisk() {
        const jed = root.j0 && typeof root.j0.ns === 'function' ? root.j0.ns('pintor.jsonEditor') : root.PintorJsonEditor;
        if (jed && typeof jed.hasError === 'function' && jed.hasError()) {
            setStatus('Cannot save: fix JSON syntax error first', true);
            return;
        }
        const info = store.syncInfo();
        let force = false;
        if (info.conflict) {
            if (!globalThis.confirm('Conflict: data/sequences.json changed on disk. Overwrite disk with your local draft?')) {
                setStatus('Save cancelled · Use Reset to load disk version', true);
                return;
            }
            force = true;
        }
        setStatus('Saving data/sequences.json...', false);
        fetch('php/save-sequences.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ baseHash: info.baseHash, force: force, data: store.data() })
        })
            .then(function (res) {
                return res.text().then(function (raw) {
                    let out = null;
                    try {
                        out = JSON.parse(raw);
                    } catch (err) {
                        out = null;
                    }
                    handleSaveResponse(res.ok, res.status, out);
                });
            })
            .catch(function (err) {
                const ok = store.persistDraft();
                const detail = err && err.message ? err.message : 'network error';
                const msg = ok
                    ? 'NOT SAVED (' + detail + ') · Draft only in local VFS'
                    : 'NOT SAVED (' + detail + ') AND local VFS failed (RAM only!)';
                setStatus(msg, true);
            });
    }

    function mutateFrameList(action) {
        const st = store.get();
        const data = store.data();
        const frames = data.sequences[st.seq].frames;
        if (action === 'add') {
            const copy = JSON.parse(JSON.stringify(frames[st.fIdx] || frames[0]));
            frames.splice(st.fIdx + 1, 0, copy);
            store.setData(data);
            store.set({ fIdx: st.fIdx + 1 });
            return;
        }
        if (action === 'del' && frames.length > 1) {
            frames.splice(st.fIdx, 1);
            store.setData(data);
            store.set({ fIdx: Math.min(st.fIdx, frames.length - 1) });
        }
    }

    function cloneCurrentSequence() {
        const st = store.get();
        const data = store.data();
        const nextKey = st.seq + '_copy';
        data.sequences[nextKey] = JSON.parse(JSON.stringify(data.sequences[st.seq]));
        store.setData(data);
        store.set({ seq: nextKey, fIdx: 0 });
    }

    function bindFrameProps() {
        q('sprite').addEventListener('change', function (ev) {
            const frm = currentFrame();
            if (frm) {
                frm.sprite = ev.target.value;
                store.setData(store.data());
            }
        });
        q('rot').addEventListener('change', function (ev) {
            const frm = currentFrame();
            if (frm && frm.body && frm.body.transform) {
                frm.body.transform.rot = Number(ev.target.value) || 0;
                store.setData(store.data());
            }
        });
        q('flipx').addEventListener('change', function (ev) {
            const frm = currentFrame();
            if (frm && frm.body && frm.body.transform) {
                frm.body.transform.flipX = Boolean(ev.target.checked);
                store.setData(store.data());
            }
        });
    }

    function bindAuthoringButtons() {
        q('frame-add').addEventListener('click', function () {
            mutateFrameList('add');
        });
        q('frame-del').addEventListener('click', function () {
            mutateFrameList('del');
        });
        q('seq-clone').addEventListener('click', cloneCurrentSequence);
        q('save').addEventListener('click', saveSequencesToDisk);
        q('json-format').addEventListener('click', function () {
            const jed = root.j0 && typeof root.j0.ns === 'function' ? root.j0.ns('pintor.jsonEditor') : root.PintorJsonEditor;
            if (jed && typeof jed.format === 'function') {
                jed.format();
            }
            store.setData(store.data());
        });
        q('json-reset').addEventListener('click', function () {
            store.resetDefaultData();
            const jed = root.j0 && typeof root.j0.ns === 'function' ? root.j0.ns('pintor.jsonEditor') : root.PintorJsonEditor;
            if (jed && typeof jed.format === 'function') {
                jed.format();
            }
            setStatus('Reset to sequences.json seed', false);
        });
    }

    function reportInitialSyncState() {
        const info = store.syncInfo();
        if (!info.persistent) {
            setStatus('STORAGE ERROR: ' + info.storageError + ' — changes will be lost on reload!', true);
        } else if (info.conflict) {
            setStatus('CONFLICT: Local draft differs from disk. Save JSON to overwrite or Reset to load disk.', true);
        } else if (info.dirty) {
            setStatus('Restored unsaved local draft · Click Save JSON to write disk', false);
        }
    }

    if (root.j0 && root.j0.bus && typeof root.j0.bus.on === 'function') {
        root.j0.bus.on('j0:vfs:storage-error', function (payload) {
            const reason = payload && payload.reason ? payload.reason : 'write failed';
            setStatus('VFS ERROR (' + reason + ') · RAM only!', true);
        });
        root.j0.bus.on('j0:vfs:conflict', function (payload) {
            const col = payload && payload.collection ? payload.collection : 'remote';
            setStatus('VFS CONFLICT on ' + col + ' (HTTP 409)', true);
        });
    }

    document.addEventListener('DOMContentLoaded', function () {
        bindFrameProps();
        bindAuthoringButtons();
        reportInitialSyncState();
    });
})();