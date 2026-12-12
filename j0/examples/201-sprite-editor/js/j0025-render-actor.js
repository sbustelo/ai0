(function () {
    'use strict';

    const root = typeof globalThis !== 'undefined' ? globalThis : {};
    const store = root.j0 && typeof root.j0.ns === 'function' ? root.j0.ns('pintor.store') : root.PintorStore;
    const stage = root.j0 && typeof root.j0.ns === 'function' ? root.j0.ns('pintor.stage') : root.PintorStage;
    if (typeof document === 'undefined' || !store || !stage) {
        return;
    }

    function renderBrush(brushCfg, zoom) {
        const brush = document.querySelector('[data-pintor-actor-brush]');
        if (!brush) {
            return;
        }
        if (!brushCfg || brushCfg.id === 'none') {
            brush.className = 'pintor-brush-hidden';
            return;
        }
        brush.className = 'pintor-frame pintor-actor-brush pintor-sprite-brush-' + brushCfg.id;
        brush.style.setProperty('--ent-z', String(brushCfg.bz || 1));
        stage.applyTransform(brush, brushCfg.transform, zoom);
    }

    function renderGhosts(st, seq) {
        const cont = document.querySelector('[data-pintor-onion]');
        const tpl = document.querySelector('template[data-pintor-tpl="ghost"]');
        if (!cont) {
            return;
        }
        cont.replaceChildren();
        if (st.mode !== 2 || !tpl || !tpl.content.firstElementChild) {
            return;
        }
        seq.frames.forEach(function (gf, idx) {
            const node = tpl.content.firstElementChild.cloneNode(true);
            const dx = (gf.delta && gf.delta.dx) || 0;
            const dy = (gf.delta && gf.delta.dy) || 0;
            const dz = (gf.delta && gf.delta.dz) || 0;
            node.dataset.frameIdx = String(idx);
            node.style.setProperty('--tx', (dx * st.z) + 'px');
            node.style.setProperty('--ty', ((dy - dz) * st.z) + 'px');
            node.style.setProperty('--ent-z', String(90 + Math.round(dy)));
            const bodyEl = node.querySelector('[data-pintor-ghost-body]');
            if (bodyEl) {
                bodyEl.className = 'pintor-frame pintor-sprite-' + gf.sprite;
            }
            stage.applyTransform(node.querySelector('[data-pintor-ghost-pivot]'), gf.body && gf.body.transform, st.z);
            cont.appendChild(node);
        });
    }

    function computeActorPose(st, frm) {
        const delta = frm.delta || {};
        const tr = frm.body ? frm.body.transform : null;
        const bodyLift = Math.max(0, Math.round(tr ? (tr.y || 0) : 0));
        const dz = delta.dz || 0;
        if (st.mode === 1) {
            return { lx: 0, ly: 0, lz: 0, zLift: Math.max(0, Math.round(dz)) + bodyLift };
        }
        const lz = (st.gz || 0) + dz;
        return {
            lx: st.gx + (delta.dx || 0),
            ly: st.gy + (delta.dy || 0),
            lz: lz,
            zLift: Math.max(0, Math.round(lz), Math.round(dz)) + bodyLift
        };
    }

    function renderShadow(data, pose, zoom) {
        const sh = document.querySelector('[data-pintor-shadow-actor]');
        if (!sh) {
            return;
        }
        const cfg = data.global_config && data.global_config.actor_shadow;
        const shCfg = cfg || { x: -2, y: 2 };
        sh.style.setProperty('--tx', ((pose.lx + shCfg.x) * zoom) + 'px');
        sh.style.setProperty('--ty', ((pose.ly + shCfg.y) * zoom) + 'px');
        sh.style.setProperty('--sc', String(zoom));
    }

    function renderActor(st) {
        const data = store.data();
        const seq = data.sequences ? data.sequences[st.seq] : null;
        if (!seq || !seq.frames || !seq.frames.length) {
            return;
        }
        const frm = seq.frames[st.fIdx] || seq.frames[0];
        const pose = computeActorPose(st, frm);
        const act = document.querySelector('[data-pintor-actor]');
        if (act) {
            act.style.setProperty('--tx', (pose.lx * st.z) + 'px');
            act.style.setProperty('--ty', ((pose.ly - pose.lz) * st.z) + 'px');
            act.style.setProperty('--ent-z', String(100 + Math.round(pose.ly) + pose.zLift));
        }
        const body = document.querySelector('[data-pintor-actor-body]');
        if (body) {
            body.className = 'pintor-frame pintor-sprite-' + frm.sprite;
        }
        stage.applyTransform(document.querySelector('[data-pintor-actor-pivot]'), frm.body && frm.body.transform, st.z);
        renderBrush(frm.brush, st.z);
        renderShadow(data, pose, st.z);
        const cross = document.querySelector('[data-pintor-actor-crosshair]');
        if (cross) {
            cross.hidden = st.mode === 3;
        }
        renderGhosts(st, seq);
    }

    store.onState(renderActor);
})();