(function () {
    'use strict';

    const root = typeof globalThis !== 'undefined' ? globalThis : {};
    const store = root.j0 && typeof root.j0.ns === 'function' ? root.j0.ns('pintor.store') : root.PintorStore;
    if (typeof document === 'undefined' || !store) {
        return;
    }

    const TARGET_HOOK_MAP = {
        'actor-pivot': 'actor-body',
        'brush-offset': 'actor-brush',
        'tank-pivot': 'prop-tank',
        'ladder-pivot': 'prop-ladder',
        'actor-shadow': 'shadow-actor',
        'tank-shadow': 'shadow-tank',
        'ladder-shadow': 'shadow-ladder'
    };

    function applyTransform(el, transform, zoom) {
        if (!el || !transform) {
            return;
        }
        let x = transform.x !== undefined ? transform.x : 0;
        const y = transform.y !== undefined ? transform.y : 0;
        if (transform.flipX && transform.x_flip !== undefined) {
            x = transform.x_flip;
        } else if (transform.flipX) {
            x = -x;
        }
        el.style.setProperty('--px', (x * zoom) + 'px');
        el.style.setProperty('--py', (y * zoom) + 'px');

        const frame = el.classList.contains('pintor-frame') ? el : el.querySelector('.pintor-frame');
        if (frame) {
            frame.style.setProperty('--sx', transform.flipX ? '-1' : '1');
            frame.style.setProperty('--sy', transform.flipY ? '-1' : '1');
            frame.style.setProperty('--rot', (transform.rot || 0) + 'deg');
        }
    }

    function renderCollision(prop, cfg, zoom) {
        const col = document.querySelector('[data-pintor-col-' + prop + ']');
        if (!col || !cfg.collision) {
            return;
        }
        const b = cfg.collision;
        col.style.setProperty('--col-w', ((b.left + b.right) * zoom) + 'px');
        col.style.setProperty('--col-h', ((b.top + b.bottom) * zoom) + 'px');
        col.style.setProperty('--col-ox', (-b.left * zoom) + 'px');
        col.style.setProperty('--col-oy', (-b.top * zoom) + 'px');
    }

    function renderProp(prop, seq, data, zoom) {
        const el = document.querySelector('[data-pintor-prop-' + prop + ']');
        const shEl = document.querySelector('[data-pintor-shadow-' + prop + ']');
        const p = seq.meta && seq.meta.props ? seq.meta.props[prop] : null;
        if (!el) {
            return;
        }
        el.hidden = !p;
        if (shEl) {
            shEl.hidden = !p;
        }
        if (!p) {
            return;
        }
        const cfg = (data.global_config && data.global_config[prop]) || {};
        const cBottom = cfg.collision ? (cfg.collision.bottom || 0) : 0;
        el.style.setProperty('--tx', (p.x * zoom) + 'px');
        el.style.setProperty('--ty', (p.y * zoom) + 'px');
        el.style.setProperty('--ent-z', String(100 + Math.round(p.y) + cBottom));

        if (shEl && data.global_config && data.global_config[prop + '_shadow']) {
            const sh = data.global_config[prop + '_shadow'];
            shEl.style.setProperty('--tx', ((p.x + sh.x) * zoom) + 'px');
            shEl.style.setProperty('--ty', ((p.y + sh.y) * zoom) + 'px');
            shEl.style.setProperty('--sc', String(zoom));
        }

        const piv = document.querySelector('[data-pintor-' + prop + '-pivot]');
        if (piv && cfg.transform) {
            applyTransform(piv, Object.assign({}, cfg.transform, { flipX: Boolean(p.flipX) }), zoom);
        }
        renderCollision(prop, cfg, zoom);
    }

    function renderWall(st) {
        const strip = document.querySelector('[data-pintor-wall]');
        const tpl = document.querySelector('template[data-pintor-tpl="wall-seg"]');
        if (!strip || !tpl) {
            return;
        }
        strip.hidden = st.mode !== 3;
        if (st.mode !== 3) {
            return;
        }
        while (strip.children.length < st.wall.length) {
            strip.appendChild(tpl.content.firstElementChild.cloneNode(true));
        }
        for (let i = 0; i < st.wall.length; i++) {
            strip.children[i].classList.toggle('is-painted', Boolean(st.wall[i]));
        }
    }

    function highlightActiveTarget() {
        document.querySelectorAll('.is-active-target').forEach(function (el) {
            el.classList.remove('is-active-target');
        });
        const sel = document.querySelector('[data-pintor-target]');
        const hook = sel ? TARGET_HOOK_MAP[sel.value] : null;
        if (hook) {
            const targetEl = document.querySelector('[data-pintor-' + hook + ']');
            if (targetEl) {
                targetEl.classList.add('is-active-target');
            }
        }
    }

    function renderStage(st) {
        const data = store.data();
        const seq = data.sequences ? data.sequences[st.seq] : null;
        if (!seq || !seq.frames || !seq.frames.length) {
            return;
        }
        renderProp('tank', seq, data, st.z);
        renderProp('ladder', seq, data, st.z);
        renderWall(st);

        const axisX = document.querySelector('[data-pintor-axis-x]');
        const axisY = document.querySelector('[data-pintor-axis-y]');
        if (axisX) {
            axisX.hidden = st.mode !== 2;
        }
        if (axisY) {
            axisY.hidden = st.mode !== 2;
        }
        highlightActiveTarget();
    }

    const ns = root.j0 && typeof root.j0.ns === 'function' ? root.j0.ns('pintor.stage') : (root.PintorStage = {});
    Object.assign(ns, {
        applyTransform: applyTransform,
        highlightActiveTarget: highlightActiveTarget
    });

    store.onState(renderStage);
})();