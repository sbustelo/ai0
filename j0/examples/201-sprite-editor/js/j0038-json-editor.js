(function () {
    'use strict';

    const root = typeof globalThis !== 'undefined' ? globalThis : {};
    const store = root.j0 && typeof root.j0.ns === 'function' ? root.j0.ns('pintor.store') : root.PintorStore;
    const ranges = root.j0 && typeof root.j0.ns === 'function' ? root.j0.ns('pintor.jsonRange') : root.PintorJsonRange;
    if (typeof document === 'undefined' || !store || !ranges) {
        return;
    }

    const ed = { scope: 'seq', focusTarget: '', hasError: false, typing: false, lastKey: '' };

    function q(attr) {
        return document.querySelector('[data-pintor-' + attr + ']');
    }

    function makeSpan(cls, text) {
        const sp = document.createElement('span');
        sp.className = cls;
        sp.textContent = text;
        return sp;
    }

    function buildCodeLine(line, idx, isHl) {
        const row = document.createElement('div');
        row.className = isHl ? 'pintor-code-line is-hl' : 'pintor-code-line';
        row.dataset.line = String(idx);
        if (!line) {
            row.textContent = '\u00A0';
            return row;
        }
        const re = /("(?:\\.|[^"\\])*")(\s*:)?|\b(true|false|null)\b|(-?\d+(?:\.\d+)?)|([{}\[\],:])/g;
        let last = 0;
        let m;
        while ((m = re.exec(line)) !== null) {
            if (m.index > last) {
                row.appendChild(document.createTextNode(line.slice(last, m.index)));
            }
            if (m[1]) {
                row.appendChild(makeSpan(m[2] ? 'tok-key' : 'tok-str', m[1]));
                if (m[2]) {
                    row.appendChild(document.createTextNode(m[2]));
                }
            } else if (m[3]) {
                row.appendChild(makeSpan('tok-bool', m[3]));
            } else if (m[4]) {
                row.appendChild(makeSpan('tok-num', m[4]));
            } else {
                row.appendChild(makeSpan('tok-punct', m[5]));
            }
            last = re.lastIndex;
        }
        if (last < line.length) {
            row.appendChild(document.createTextNode(line.slice(last)));
        }
        return row;
    }

    function paintCodeLayers(raw, range) {
        const lines = raw.split('\n');
        const gutter = q('code-gutter');
        const back = q('code-backdrop');
        const pathEl = q('code-path');
        if (pathEl) {
            pathEl.textContent = range.path;
        }
        if (gutter) {
            const gf = document.createDocumentFragment();
            lines.forEach(function (_l, i) {
                const gl = document.createElement('div');
                gl.className = i >= range.start && i <= range.end ? 'pintor-code-gline is-hl' : 'pintor-code-gline';
                gl.textContent = String(i + 1);
                gf.appendChild(gl);
            });
            gutter.replaceChildren(gf);
        }
        if (back) {
            const bf = document.createDocumentFragment();
            lines.forEach(function (line, i) {
                bf.appendChild(buildCodeLine(line, i, i >= range.start && i <= range.end));
            });
            back.replaceChildren(bf);
        }
    }

    function syncScroll() {
        const input = q('json');
        const back = q('code-backdrop');
        const gutter = q('code-gutter');
        if (!input || !back || !gutter) {
            return;
        }
        back.scrollTop = input.scrollTop;
        back.scrollLeft = input.scrollLeft;
        gutter.scrollTop = input.scrollTop;
    }

    function scrollRangeIntoView(startLine, endLine) {
        const input = q('json');
        const back = q('code-backdrop');
        if (!input || !back) {
            return;
        }
        const firstEl = back.querySelector('[data-line="' + startLine + '"]');
        const lastEl = back.querySelector('[data-line="' + endLine + '"]');
        if (!firstEl || !lastEl) {
            return;
        }
        const top = firstEl.offsetTop - 8;
        const bottom = lastEl.offsetTop + lastEl.offsetHeight + 8;
        const viewH = input.clientHeight;
        if (top < input.scrollTop || bottom > input.scrollTop + viewH) {
            input.scrollTop = Math.max(0, top - Math.max(0, (viewH - (bottom - top)) / 2));
            syncScroll();
        }
    }

    function setErrorState(msg) {
        ed.hasError = Boolean(msg);
        const wrap = q('code-wrap');
        const errBox = q('code-error');
        const saveBtn = q('save');
        if (wrap) {
            wrap.classList.toggle('is-error', ed.hasError);
        }
        if (errBox) {
            errBox.hidden = !ed.hasError;
            errBox.textContent = msg ? ('JSON Error: ' + msg) : '';
        }
        if (saveBtn) {
            saveBtn.disabled = ed.hasError;
        }
    }

    function renderCodeEditor(st) {
        const input = q('json');
        if (!input) {
            return;
        }
        const scopeLbl = q('json-scope-lbl');
        if (scopeLbl) {
            scopeLbl.textContent = ed.scope === 'global' ? 'global_config' : ('seq: ' + st.seq);
        }
        const data = store.data();
        const obj = ed.scope === 'global' ? (data.global_config || {}) : ((data.sequences && data.sequences[st.seq]) || {});
        const raw = ed.typing ? input.value : JSON.stringify(obj, null, 2);
        if (!ed.typing && input.value !== raw) {
            input.value = raw;
            setErrorState('');
        }
        const range = ranges.resolveRange(raw.split('\n'), ed.scope, st, ed.focusTarget);
        paintCodeLayers(raw, range);
        const key = ed.scope + ':' + st.seq + ':' + range.start + ':' + range.end;
        if (!ed.typing && key !== ed.lastKey) {
            ed.lastKey = key;
            scrollRangeIntoView(range.start, range.end);
        }
    }

    function commitParsedJson(parsed) {
        const st = store.get();
        const data = store.data();
        if (ed.scope === 'global') {
            data.global_config = parsed;
        } else {
            if (!Array.isArray(parsed.frames) || !parsed.frames.length) {
                setErrorState('Sequence must define a non-empty "frames" array.');
                return;
            }
            data.sequences[st.seq] = parsed;
            if (st.fIdx >= parsed.frames.length) {
                store.set({ fIdx: parsed.frames.length - 1 });
            }
        }
        setErrorState('');
        store.setData(data);
    }

    function handleCodeInput() {
        const input = q('json');
        if (!input) {
            return;
        }
        ed.typing = true;
        const range = ranges.resolveRange(input.value.split('\n'), ed.scope, store.get(), ed.focusTarget);
        paintCodeLayers(input.value, range);
        syncScroll();
        try {
            const parsed = JSON.parse(input.value);
            if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
                setErrorState('Root value must be a JSON object.');
            } else {
                commitParsedJson(parsed);
            }
        } catch (err) {
            setErrorState(err && err.message ? err.message : 'Invalid JSON syntax');
        }
        ed.typing = false;
    }

    function bindCodeEvents() {
        const input = q('json');
        if (!input) {
            return;
        }
        input.addEventListener('input', handleCodeInput);
        input.addEventListener('scroll', syncScroll);
        input.addEventListener('keydown', function (ev) {
            if (ev.key === 'Tab') {
                ev.preventDefault();
                input.setRangeText('  ', input.selectionStart, input.selectionEnd, 'end');
                handleCodeInput();
            }
        });
        const scopeBtn = q('json-scope');
        if (scopeBtn) {
            scopeBtn.addEventListener('click', function () {
                ed.scope = ed.scope === 'seq' ? 'global' : 'seq';
                ed.lastKey = '';
                renderCodeEditor(store.get());
            });
        }
    }

    function focusTarget(tgt) {
        ed.focusTarget = tgt || '';
        ed.scope = ranges.isGlobalTarget(ed.focusTarget) ? 'global' : 'seq';
        ed.lastKey = '';
        renderCodeEditor(store.get());
    }

    if (root.j0 && root.j0.bus && typeof root.j0.bus.on === 'function') {
        root.j0.bus.on('pintor:focus-target', function (payload) {
            focusTarget(payload && payload.target ? payload.target : '');
        });
    }

    const ns = root.j0 && typeof root.j0.ns === 'function' ? root.j0.ns('pintor.jsonEditor') : (root.PintorJsonEditor = {});
    Object.assign(ns, {
        hasError: function () { return ed.hasError; },
        focusTarget: focusTarget,
        format: function () {
            ed.typing = false;
            ed.lastKey = '';
            setErrorState('');
            renderCodeEditor(store.get());
        }
    });

    store.onState(renderCodeEditor);
    document.addEventListener('DOMContentLoaded', function () {
        bindCodeEvents();
        renderCodeEditor(store.get());
    });
})();