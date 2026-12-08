// PATH: ai0/ui/modules/0060-files-splitter--ui-widget/j0061-patcher-splitter.js
(function () {
    'use strict';

    const root = typeof globalThis !== 'undefined' ? globalThis : {};
    if (typeof document === 'undefined') {
        return;
    }

    const VFS_KEY = 'ai0_patcher_req_pct';

    function applySavedSplit(host) {
        if (!root.j0 || !root.j0.vfs || typeof root.j0.vfs.get !== 'function') {
            return;
        }
        const saved = parseFloat(String(root.j0.vfs.get(VFS_KEY, '')));
        if (!Number.isNaN(saved) && saved >= 18 && saved <= 78) {
            host.style.setProperty('--j0ui-patcher-req-h', saved.toFixed(1) + '%');
        }
    }

    function toggleDragListeners(onMove, onStop, bind) {
        const fn = bind ? 'addEventListener' : 'removeEventListener';
        document[fn]('pointermove', onMove);
        document[fn]('pointerup', onStop);
        document[fn]('pointercancel', onStop);
    }

    function bindSplitterDrag(host, handle) {
        let dragging = false;
        const MIN_PANE_PX = 156;
        const SPLITTER_PX = 6;

        function onMove(ev) {
            if (!dragging) { return; }
            const rect = host.getBoundingClientRect();
            const maxReqPx = rect.height - MIN_PANE_PX - SPLITTER_PX;
            if (rect.height <= 0 || maxReqPx <= MIN_PANE_PX) { return; }
            const pct = (Math.max(MIN_PANE_PX, Math.min(maxReqPx, ev.clientY - rect.top)) / rect.height) * 100;
            host.style.setProperty('--j0ui-patcher-req-h', pct.toFixed(1) + '%');
            if (root.j0 && root.j0.vfs && typeof root.j0.vfs.set === 'function') {
                root.j0.vfs.set(VFS_KEY, pct.toFixed(1));
            }
        }

        function onStop(ev) {
            if (!dragging) { return; }
            dragging = false;
            handle.setAttribute('data-j0-dragging', 'false');
            if (ev && typeof ev.pointerId === 'number' && handle.hasPointerCapture(ev.pointerId)) {
                handle.releasePointerCapture(ev.pointerId);
            }
            toggleDragListeners(onMove, onStop, false);
        }

        handle.addEventListener('pointerdown', function (ev) {
            if (ev.button !== 0 && ev.pointerType === 'mouse') { return; }
            ev.preventDefault();
            dragging = true;
            handle.setAttribute('data-j0-dragging', 'true');
            if (typeof ev.pointerId === 'number') { handle.setPointerCapture(ev.pointerId); }
            toggleDragListeners(onMove, onStop, true);
        });
    }

    function initPatcherSplitter(host) {
        const handle = host.querySelector('[data-j0-patcher-splitter]');
        if (!handle) {
            return;
        }
        applySavedSplit(host);
        bindSplitterDrag(host, handle);
    }

    document.querySelectorAll('[data-j0-patcher-split]').forEach(initPatcherSplitter);
})();