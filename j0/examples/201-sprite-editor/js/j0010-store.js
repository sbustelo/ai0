(function () {
    'use strict';

    const root = typeof globalThis !== 'undefined' ? globalThis : {};
    if (typeof document === 'undefined') {
        return;
    }

    const SPRITE_IDS = [
        'stand-se', 'stand-ne', 'stand-sw', 'stand-base',
        'walk-e-1', 'walk-e-2', 'walk-e-3', 'walk-e-4',
        'walk-n-1', 'walk-n-2', 'walk-s-1', 'walk-s-2',
        'step-e-1', 'step-e-2', 'climb-e-1', 'climb-e-2',
        'refill-e-1', 'refill-e-2', 'work-n-1', 'work-n-2',
        'splat-1', 'splat-2', 'tank', 'ladder', 'ladder-steel'
    ];

    const listeners = new Set();

    function emitState(payload) {
        if (root.j0 && root.j0.bus && typeof root.j0.bus.emit === 'function') {
            root.j0.bus.emit('pintor:state-update', payload);
            return;
        }
        listeners.forEach(function (fn) {
            fn(payload);
        });
    }

    function onState(handler) {
        if (root.j0 && root.j0.bus && typeof root.j0.bus.on === 'function') {
            return root.j0.bus.on('pintor:state-update', handler);
        }
        listeners.add(handler);
        return function () {
            listeners.delete(handler);
        };
    }

    function cloneObj(val) {
        return JSON.parse(JSON.stringify(val));
    }

    const DRAFT_KEY = 'pintor_sequences_draft';

    function readSeedBundle() {
        const node = document.querySelector('script[data-pintor-seed]');
        const empty = { data: { global_config: {}, sequences: {} }, hash: '' };
        if (!node) {
            return empty;
        }
        try {
            const parsed = JSON.parse(node.textContent || '{}');
            const data = parsed && typeof parsed === 'object' ? parsed : empty.data;
            return { data: data, hash: node.dataset.pintorSeedHash || '' };
        } catch (err) {
            return empty;
        }
    }

    const seed = readSeedBundle();
    let defaultData = seed.data;
    const syncMeta = {
        diskHash: seed.hash,
        baseHash: seed.hash,
        dirty: false,
        conflict: false,
        persistent: true,
        storageError: ''
    };

    function probeVfs() {
        const vfs = root.j0 && root.j0.vfs;
        if (!vfs || typeof vfs.set !== 'function') {
            syncMeta.persistent = false;
            syncMeta.storageError = 'j0.vfs not loaded';
            return null;
        }
        if (typeof vfs.isPersistent === 'function' && !vfs.isPersistent()) {
            syncMeta.persistent = false;
            syncMeta.storageError = 'localStorage unavailable (RAM only)';
        }
        return vfs;
    }

    function loadDraftData(fallback) {
        const vfs = probeVfs();
        const raw = vfs && typeof vfs.get === 'function' ? vfs.get(DRAFT_KEY) : null;
        if (typeof raw !== 'string' || raw === '') {
            return cloneObj(fallback);
        }
        try {
            const parsed = JSON.parse(raw);
            const draftData = parsed && parsed.data && parsed.data.sequences ? parsed.data : (parsed && parsed.sequences ? parsed : null);
            if (!draftData) {
                return cloneObj(fallback);
            }
            syncMeta.dirty = true;
            syncMeta.baseHash = typeof parsed.baseHash === 'string' ? parsed.baseHash : '';
            syncMeta.conflict = Boolean(syncMeta.diskHash && syncMeta.baseHash !== syncMeta.diskHash);
            return draftData;
        } catch (err) {
            return cloneObj(fallback);
        }
    }

    let masterData = loadDraftData(defaultData);

    const state = {
        mode: 1,
        seq: 'walk_e',
        fIdx: 0,
        z: 8,
        play: false,
        gx: 0,
        gy: 0,
        gz: 0,
        tick: 0,
        paint: 100,
        walked: 0,
        wall: new Array(12).fill(false)
    };

    function persistDraft() {
        syncMeta.dirty = true;
        const vfs = root.j0 && root.j0.vfs;
        if (!vfs || typeof vfs.set !== 'function') {
            syncMeta.persistent = false;
            syncMeta.storageError = 'j0.vfs not loaded';
            return false;
        }
        const ok = vfs.set(DRAFT_KEY, JSON.stringify({
            baseHash: syncMeta.baseHash,
            updatedAt: Date.now(),
            data: masterData
        }));
        if (!ok) {
            syncMeta.persistent = false;
            syncMeta.storageError = 'localStorage write failed (RAM only)';
        }
        return ok !== false;
    }

    function clearDraft() {
        if (root.j0 && root.j0.vfs && typeof root.j0.vfs.remove === 'function') {
            root.j0.vfs.remove(DRAFT_KEY);
        }
    }

    function forceRender() {
        emitState(state);
    }

    function set(patch) {
        Object.assign(state, patch);
        forceRender();
    }

    function setData(nextData, saveDraft) {
        masterData = nextData;
        if (saveDraft !== false) {
            persistDraft();
        }
        forceRender();
    }

    function markSaved(newHash) {
        defaultData = cloneObj(masterData);
        if (newHash) {
            syncMeta.diskHash = newHash;
        }
        syncMeta.baseHash = syncMeta.diskHash;
        syncMeta.dirty = false;
        syncMeta.conflict = false;
        clearDraft();
        forceRender();
    }

    function resetDefaultData() {
        masterData = cloneObj(defaultData);
        syncMeta.baseHash = syncMeta.diskHash;
        syncMeta.dirty = false;
        syncMeta.conflict = false;
        clearDraft();
        forceRender();
    }

    const ns = root.j0 && typeof root.j0.ns === 'function' ? root.j0.ns('pintor.store') : (root.PintorStore = {});
    Object.assign(ns, {
        SPRITE_IDS: SPRITE_IDS,
        get: function () { return state; },
        set: set,
        forceRender: forceRender,
        data: function () { return masterData; },
        setData: setData,
        persistDraft: persistDraft,
        markSaved: markSaved,
        syncInfo: function () { return syncMeta; },
        setConflict: function (diskHash) {
            if (diskHash) {
                syncMeta.diskHash = diskHash;
            }
            syncMeta.conflict = true;
            forceRender();
        },
        resetDefaultData: resetDefaultData,
        onState: onState
    });
})();