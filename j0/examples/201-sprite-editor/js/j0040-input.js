(function () {
    'use strict';

    const root = typeof globalThis !== 'undefined' ? globalThis : {};
    const store = root.j0 && typeof root.j0.ns === 'function' ? root.j0.ns('pintor.store') : root.PintorStore;
    const stage = root.j0 && typeof root.j0.ns === 'function' ? root.j0.ns('pintor.stage') : root.PintorStage;
    if (typeof document === 'undefined' || !store || !stage) {
        return;
    }

    const drag = { active: false, sx: 0, sy: 0, ox: 0, oy: 0, tgt: 'camera', fIdx: 0 };

    function resolveTargetRef(tgt, fIdx) {
        const st = store.get();
        const data = store.data();
        const seq = data.sequences[st.seq];
        const frm = seq.frames[fIdx] || seq.frames[0];
        const props = seq.meta && seq.meta.props ? seq.meta.props : {};
        const map = {
            'actor-pivot': { obj: frm.body.transform, kx: 'x', ky: 'y', invY: true },
            'brush-offset': { obj: frm.brush.transform, kx: 'x', ky: 'y', invY: true },
            'actor-delta': { obj: frm.delta, kx: 'dx', ky: 'dy', invY: false },
            'actor-shadow': { obj: data.global_config.actor_shadow, kx: 'x', ky: 'y', invY: false },
            'stride': { obj: seq.meta.stride, kx: 'x', ky: 'y', invY: false },
            'tank-position': props.tank ? { obj: props.tank, kx: 'x', ky: 'y', invY: false } : null,
            'tank-pivot': { obj: data.global_config.tank.transform, kx: 'x', ky: 'y', invY: true },
            'tank-shadow': { obj: data.global_config.tank_shadow, kx: 'x', ky: 'y', invY: false },
            'ladder-position': props.ladder ? { obj: props.ladder, kx: 'x', ky: 'y', invY: false } : null,
            'ladder-pivot': { obj: data.global_config.ladder.transform, kx: 'x', ky: 'y', invY: true },
            'ladder-shadow': { obj: data.global_config.ladder_shadow, kx: 'x', ky: 'y', invY: false }
        };
        return map[tgt] || null;
    }

    function panCamera(nx, ny) {
        const cam = document.querySelector('[data-pintor-camera]');
        if (!cam) {
            return;
        }
        cam.style.setProperty('--cam-x', nx + 'px');
        cam.style.setProperty('--cam-y', ny + 'px');
    }

    function nudgeTarget(dx, dy) {
        const sel = document.querySelector('[data-pintor-target]');
        const tgt = sel ? sel.value : 'camera';
        const st = store.get();
        if (tgt === 'camera') {
            const cam = document.querySelector('[data-pintor-camera]');
            const cx = cam ? parseFloat(cam.style.getPropertyValue('--cam-x')) || 0 : 0;
            const cy = cam ? parseFloat(cam.style.getPropertyValue('--cam-y')) || 0 : 0;
            panCamera(cx + dx * st.z * 2, cy + dy * st.z * 2);
            return;
        }
        const ref = resolveTargetRef(tgt, st.fIdx);
        if (!ref || !ref.obj) {
            return;
        }
        ref.obj[ref.kx] += dx;
        ref.obj[ref.ky] += ref.invY ? -dy : dy;
        store.persistDraft();
        store.forceRender();
    }

    function handleKeyDown(ev) {
        const tag = document.activeElement ? document.activeElement.tagName : '';
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
            return;
        }
        const st = store.get();
        const len = store.data().sequences[st.seq].frames.length;
        if (ev.key === '.') {
            store.set({ fIdx: (st.fIdx + 1) % len });
            return;
        }
        if (ev.key === ',') {
            store.set({ fIdx: (st.fIdx - 1 + len) % len });
            return;
        }
        if (st.mode === 3) {
            return;
        }
        const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
        const step = arrows[ev.key];
        if (step) {
            ev.preventDefault();
            nudgeTarget(step[0], step[1]);
        }
    }

    function handleMouseDown(ev) {
        const st = store.get();
        if (!ev.target.closest('.pintor-camera') || st.mode === 3) {
            return;
        }
        const jsonBox = document.querySelector('[data-pintor-json]');
        if (jsonBox && document.activeElement === jsonBox) {
            jsonBox.blur();
        }
        if (st.play) {
            store.set({ play: false });
        }
        const sel = document.querySelector('[data-pintor-target]');
        const clicked = ev.target.closest('[data-drag-target]');
        if (sel && clicked) {
            const nextTgt = clicked.dataset.dragTarget;
            if (!sel.value.startsWith(nextTgt.split('-')[0])) {
                sel.value = nextTgt;
                stage.highlightActiveTarget();
            }
        }
        drag.tgt = sel ? sel.value : 'camera';
        drag.active = true;
        drag.sx = ev.clientX;
        drag.sy = ev.clientY;
        const ghost = ev.target.closest('[data-drag-target="actor-delta"]');
        drag.fIdx = (drag.tgt === 'actor-delta' && ghost && ghost.dataset.frameIdx !== undefined)
            ? parseInt(ghost.dataset.frameIdx, 10)
            : st.fIdx;
        if (root.j0 && root.j0.bus) {
            root.j0.bus.emit('pintor:focus-target', {
                target: clicked ? clicked.dataset.dragTarget : drag.tgt,
                fIdx: drag.fIdx
            });
        }
        if (drag.tgt === 'camera') {
            const cam = document.querySelector('[data-pintor-camera]');
            drag.ox = cam ? parseFloat(cam.style.getPropertyValue('--cam-x')) || 0 : 0;
            drag.oy = cam ? parseFloat(cam.style.getPropertyValue('--cam-y')) || 0 : 0;
            return;
        }
        const ref = resolveTargetRef(drag.tgt, drag.fIdx);
        drag.ox = ref && ref.obj ? ref.obj[ref.kx] : 0;
        drag.oy = ref && ref.obj ? ref.obj[ref.ky] : 0;
    }

    function handleMouseMove(ev) {
        if (!drag.active) {
            return;
        }
        const dx = ev.clientX - drag.sx;
        const dy = ev.clientY - drag.sy;
        if (drag.tgt === 'camera') {
            panCamera(drag.ox + dx, drag.oy + dy);
            return;
        }
        const st = store.get();
        const ref = resolveTargetRef(drag.tgt, drag.fIdx);
        if (!ref || !ref.obj) {
            return;
        }
        const snX = Math.round(dx / st.z);
        const snY = Math.round(dy / st.z);
        ref.obj[ref.kx] = drag.ox + snX;
        ref.obj[ref.ky] = ref.invY ? drag.oy - snY : drag.oy + snY;
        store.persistDraft();
        if (drag.tgt === 'actor-delta') {
            store.set({ fIdx: drag.fIdx });
        } else {
            store.forceRender();
        }
    }

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', function () {
        drag.active = false;
    });
})();