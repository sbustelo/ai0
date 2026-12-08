// PATH: j0/src/0500-ui-patterns/j0505f-drag-init.js
(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || !j0.bus || !j0.ui || !j0.ui.draggable) {
        return;
    }

    function emitBoundMove(target, value) {
        const key = target.getAttribute('data-j0-bind');
        if (key && j0.ui.bind) {
            j0.ui.bind(key, value, target.closest('[data-j0-bind-scope]') || document);
        }
    }

    function initGroupTrack(track) {
        if (track._j0DragHandle) {
            return;
        }
        const orderAttr = track.getAttribute('data-j0-drag-order');
        const thumbs = orderAttr
            ? orderAttr.split(',').map((k) => track.querySelector('[data-j0-bind="' + k.trim() + '"]')).filter(Boolean)
            : Array.from(track.querySelectorAll('[data-j0-draggable]'));
        if (thumbs.length < 2) {
            return;
        }
        track._j0DragHandle = j0.ui.draggableGroup(thumbs, {
            axis: track.getAttribute('data-j0-drag-axis') || 'x',
            collide: track.getAttribute('data-j0-drag-collide') || 'push',
            snap: parseFloat(track.getAttribute('data-j0-drag-snap') || '0'),
            bounds: track,
            onMove({ el, value }) { emitBoundMove(el, value); }
        });
    }

    function initSingleDraggable(el) {
        if (el._j0DraggableBound || el.closest('[data-j0-drag-group-container]')) {
            return;
        }
        el._j0DraggableBound = true;
        const axis = el.getAttribute('data-j0-drag-axis') || 'xy';
        const transform = axis === 'x'
            ? j0.ui.dragTransform.axisX()
            : (axis === 'y' ? j0.ui.dragTransform.axisY() : j0.ui.dragTransform.cartesian());
        j0.ui.draggable(el, {
            axis,
            ghost: el.hasAttribute('data-j0-drag-ghost'),
            snap: parseFloat(el.getAttribute('data-j0-drag-snap') || '0'),
            transform,
            onMove({ el: target, value }) { emitBoundMove(target, value); }
        });
    }

    function autoInit() {
        document.querySelectorAll('[data-j0-drag-group-container]').forEach(initGroupTrack);
        document.querySelectorAll('[data-j0-draggable]').forEach(initSingleDraggable);
    }

    j0.bus.on('system:ready', autoInit);

    j0.bus.on('dom:updated', ({ container }) => {
        if (container && container.querySelector('[data-j0-drag-group-container], [data-j0-draggable]')) {
            autoInit();
        }
    });

    j0.bus.on('window:close', ({ trigger }) => {
        const win = trigger && trigger.closest ? trigger.closest('j0-window') : null;
        if (!win) {
            return;
        }
        win.querySelectorAll('[data-j0-drag-group-container]').forEach((track) => {
            if (track._j0DragHandle) {
                track._j0DragHandle.destroy();
                track._j0DragHandle = null;
            }
        });
    });
})();