// PATH: ai0/ui/modules/0025-miller-columns--ui-widget/j0024-miller-resizer.js
(function () {
    'use strict';

    var root = typeof globalThis !== 'undefined' ? globalThis : {};
    if (typeof document === 'undefined') {
        return;
    }

    function createColumnResizer(colEl, colIdx, colWidths) {
        var handle = document.createElement('div');
        handle.className = 'j0ui-miller-resizer';
        handle.setAttribute('role', 'separator');
        handle.setAttribute('aria-orientation', 'vertical');
        handle.setAttribute('data-j0-miller-resizer', String(colIdx));

        var dragging = false;
        var startX = 0;
        var startW = 220;

        function onMove(ev) {
            if (!dragging) { return; }
            var nextW = Math.max(150, Math.min(560, Math.round(startW + (ev.clientX - startX))));
            colWidths.set(colIdx, nextW);
            colEl.style.setProperty('--j0-miller-col-w', nextW + 'px');
        }

        function stop(ev) {
            if (!dragging) { return; }
            dragging = false;
            handle.setAttribute('data-j0-dragging', 'false');
            document.documentElement.removeAttribute('data-j0-resizing');
            if (ev && typeof ev.pointerId === 'number' && handle.hasPointerCapture(ev.pointerId)) {
                handle.releasePointerCapture(ev.pointerId);
            }
            document.removeEventListener('pointermove', onMove);
            document.removeEventListener('pointerup', stop);
            document.removeEventListener('pointercancel', stop);
        }

        handle.addEventListener('pointerdown', function (ev) {
            if (ev.button !== 0 && ev.pointerType === 'mouse') { return; }
            ev.preventDefault();
            ev.stopPropagation();
            dragging = true;
            startX = ev.clientX;
            startW = colEl.getBoundingClientRect().width || 220;
            handle.setAttribute('data-j0-dragging', 'true');
            document.documentElement.setAttribute('data-j0-resizing', 'col');
            if (typeof ev.pointerId === 'number') { handle.setPointerCapture(ev.pointerId); }
            document.addEventListener('pointermove', onMove);
            document.addEventListener('pointerup', stop);
            document.addEventListener('pointercancel', stop);
        });

        return handle;
    }

    function drillToRoot(relPath) {
        var rootInput = document.querySelector('[data-j0-root-select]');
        var brInput = document.querySelector('input[name="browse_root"]');
        var baseRoot = rootInput ? rootInput.value : (brInput ? brInput.value : '');
        if (!relPath || !baseRoot) { return; }
        var cleanBase = baseRoot.replace(/\/+$/, '');
        var nextRoot = (cleanBase === '' ? '' : cleanBase) + '/' + relPath.replace(/^\/+/, '');
        var url = new URL(root.location.href);
        url.searchParams.delete('scope');
        url.searchParams.delete('root');
        url.searchParams.delete('nav');
        url.searchParams.delete('from');
        url.searchParams.delete('q');
        url.searchParams.set('browse', nextRoot);
        root.location.href = url.toString();
    }

    var ns = (root.j0 && typeof root.j0.ns === 'function') ? root.j0.ns('ai0.millerResizer') : {};
    ns.createColumnResizer = createColumnResizer;
    ns.drillToRoot = drillToRoot;
})();