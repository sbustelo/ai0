// PATH: ai0/ui/modules/0060-files-splitter--ui-widget/j0061-patcher-splitter.js
(function () {
    'use strict';

    const root = typeof globalThis !== 'undefined' ? globalThis : {};
    if (typeof document === 'undefined') {
        return;
    }

    const VFS_KEY = 'ai0_patcher_req_pct';

    function applySavedSplit(host) {
        if (!root.j0 || !root.j0.vfs || typeof root.j0.vfs.kv !== 'function') {
            return;
        }
        const saved = parseFloat(String(root.j0.vfs.kv().get(VFS_KEY, '')));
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
            if (root.j0 && root.j0.vfs && typeof root.j0.vfs.kv === 'function') {
                root.j0.vfs.kv().set(VFS_KEY, pct.toFixed(1));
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

    function setRunningState(host, running) {
        host.setAttribute('data-j0-patcher-running', running ? 'true' : 'false');
        const spinner = host.querySelector('[data-j0-patcher-spinner]');
        if (spinner) {
            spinner.hidden = !running;
        }
        const badge = host.querySelector('[data-j0-patcher-status-badge]');
        if (badge) {
            badge.hidden = running;
        }
        const outArea = host.querySelector('[data-j0-copy-source="patcher-out"]');
        if (outArea) {
            outArea.setAttribute('aria-busy', running ? 'true' : 'false');
        }
        host.querySelectorAll('[data-j0-patcher-out-pane] button').forEach(function (btn) {
            if (running) {
                btn.setAttribute('data-j0-was-disabled', btn.disabled ? '1' : '0');
                btn.disabled = true;
            } else if (btn.hasAttribute('data-j0-was-disabled')) {
                btn.disabled = btn.getAttribute('data-j0-was-disabled') === '1';
                btn.removeAttribute('data-j0-was-disabled');
            }
        });
    }

    function bindPatcherRunFeedback(host) {
        host.querySelectorAll('form[data-j0-patcher-form], form[data-j0-patcher-req]').forEach(function (formEl) {
            formEl.addEventListener('submit', function (ev) {
                if (ev.defaultPrevented) {
                    return;
                }
                setRunningState(host, true);
            });
        });
        if (typeof root.addEventListener === 'function') {
            root.addEventListener('pageshow', function () {
                setRunningState(host, false);
            });
        }
    }

    function initPatcherSplitter(host) {
        const handle = host.querySelector('[data-j0-patcher-splitter]');
        if (handle) {
            applySavedSplit(host);
            bindSplitterDrag(host, handle);
        }
        bindPatcherRunFeedback(host);
    }

    document.querySelectorAll('[data-j0-patcher-split]').forEach(initPatcherSplitter);
})();