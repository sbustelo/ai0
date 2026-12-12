(function () {
    'use strict';

    const root = typeof globalThis !== 'undefined' ? globalThis : {};
    const store = root.j0 && typeof root.j0.ns === 'function' ? root.j0.ns('pintor.store') : root.PintorStore;
    const stage = root.j0 && typeof root.j0.ns === 'function' ? root.j0.ns('pintor.stage') : root.PintorStage;
    if (typeof document === 'undefined' || !store || !stage) {
        return;
    }

    const MODE_HINTS = {
        1: '1. Taller: Origin pinned (0,0) · Drag or Arrows nudge target',
        2: '2. Coreo: Onion-skin active · Drag actor or ghosts for DX/DY',
        3: '3. Play: Arrows walk/climb · Space paints wall · Tank refills'
    };

    function q(attr) {
        return document.querySelector('[data-pintor-' + attr + ']');
    }

    function setText(attr, text) {
        const el = q(attr);
        if (el) {
            el.textContent = text;
        }
    }

    function sameOptions(sel, items) {
        return sel.options.length === items.length && items.every(function (val, idx) {
            return sel.options[idx].value === val;
        });
    }

    function fillSelect(sel, items, selected) {
        if (!sel || document.activeElement === sel) {
            return;
        }
        if (!sameOptions(sel, items)) {
            sel.replaceChildren();
            items.forEach(function (val) {
                const opt = document.createElement('option');
                opt.value = val;
                opt.textContent = val;
                sel.appendChild(opt);
            });
        }
        if (selected && items.includes(selected) && sel.value !== selected) {
            sel.value = selected;
        }
    }

    function syncSelectors(st) {
        const seqs = Object.keys(store.data().sequences || {});
        if (!seqs.length) {
            return;
        }
        if (!seqs.includes(st.seq)) {
            store.set({ seq: seqs[0], fIdx: 0, gx: 0, gy: 0, gz: 0 });
            return;
        }
        fillSelect(q('seq'), seqs, st.seq);
        const seq = store.data().sequences[st.seq];
        const frm = seq && seq.frames ? seq.frames[st.fIdx] : null;
        if (!frm) {
            return;
        }
        fillSelect(q('sprite'), store.SPRITE_IDS, frm.sprite);
        const tr = (frm.body && frm.body.transform) || {};
        if (q('rot')) {
            q('rot').value = String(tr.rot || 0);
        }
        if (q('flipx')) {
            q('flipx').checked = Boolean(tr.flipX);
        }
    }

    function bindModeButtons() {
        document.querySelectorAll('[data-pintor-mode]').forEach(function (btn) {
            btn.addEventListener('click', function () {
                const m = Number(btn.getAttribute('data-pintor-mode')) || 1;
                document.querySelectorAll('[data-pintor-mode]').forEach(function (b) {
                    b.classList.remove('is-active');
                });
                btn.classList.add('is-active');
                if (q('play-hud')) {
                    q('play-hud').hidden = m !== 3;
                }
                setText('status', MODE_HINTS[m] || '');
                store.set({ mode: m, gx: 0, gy: 0, gz: 0, play: false });
            });
        });
    }

    function bindStageControls() {
        q('seq').addEventListener('change', function (ev) {
            store.set({ seq: ev.target.value, fIdx: 0, gx: 0, gy: 0, gz: 0 });
        });
        q('target').addEventListener('change', function (ev) {
            stage.highlightActiveTarget();
            if (root.j0 && root.j0.bus) {
                root.j0.bus.emit('pintor:focus-target', { target: ev.target.value });
            }
        });
        q('zoom').addEventListener('change', function (ev) {
            const z = Math.max(1, Math.min(16, parseInt(ev.target.value, 10) || 8));
            document.querySelector('.pintor-stage').style.setProperty('--sandbox-zoom', String(z));
            store.set({ z: z });
        });
        q('bg').addEventListener('change', function (ev) {
            document.querySelector('.pintor-stage').setAttribute('data-stage-bg', ev.target.value);
        });
        q('theme').addEventListener('click', function () {
            const html = document.documentElement;
            const isDark = (html.getAttribute('data-ipax') || '').includes('mode:dark');
            html.setAttribute('data-ipax', (isDark ? 'mode:light' : 'mode:dark') + ' density:compact');
        });
    }

    function bindTransportControls() {
        q('prev').addEventListener('click', function () {
            const st = store.get();
            const len = store.data().sequences[st.seq].frames.length;
            store.set({ fIdx: (st.fIdx - 1 + len) % len });
        });
        q('next').addEventListener('click', function () {
            const st = store.get();
            const len = store.data().sequences[st.seq].frames.length;
            store.set({ fIdx: (st.fIdx + 1) % len });
        });
        q('reset').addEventListener('click', function () {
            store.set({ fIdx: 0, gx: 0, gy: 0, gz: 0, play: false, paint: 100, walked: 0, wall: new Array(12).fill(false) });
        });
        q('play').addEventListener('click', function () {
            store.set({ play: !store.get().play });
        });
    }

    function syncHudAndJson(st) {
        setText('frame-lbl', 'F: ' + st.fIdx);
        setText('hud-paint', st.paint + '%');
        setText('hud-wall', st.wall.filter(Boolean).length + '/' + st.wall.length);
        setText('hud-walked', Math.round(st.walked) + ' px');
        syncSelectors(st);
    }

    store.onState(syncHudAndJson);
    document.addEventListener('DOMContentLoaded', function () {
        bindModeButtons();
        bindStageControls();
        bindTransportControls();
        store.forceRender();
    });
})();