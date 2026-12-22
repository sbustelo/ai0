// PATH: ai0/ui/modules/0080-icon-picker--ui-widget/j0079b-icon-picker-render.js
(function () {
    'use strict';

    const root = typeof globalThis !== 'undefined' ? globalThis : {};

    function getTf() {
        const ns = (root.j0 && typeof root.j0.ns === 'function') ? root.j0.ns('ai0.iconTf') : null;
        return (ns && typeof ns.getRenderer === 'function') ? ns : null;
    }

    function renderCollectionStrip(modalEl, allCollections, selectedCollection) {
        const strip = modalEl ? modalEl.querySelector('[data-j0-col-strip]') : null;
        if (!strip) {
            return;
        }
        strip.replaceChildren();
        const tabs = [{ id: 'all', label: 'All' }].concat(allCollections);
        tabs.forEach(function (col) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'j0ui-icon-col-tab' + (col.id === selectedCollection ? ' j0ui-icon-col-tab--active' : '');
            btn.setAttribute('data-j0-col-tab', col.id);
            btn.textContent = col.label;
            strip.appendChild(btn);
        });
    }

    function renderFrameStrip(modalEl, selectedFrame, selectedValue) {
        const strip = modalEl ? modalEl.querySelector('[data-j0-frame-strip]') : null;
        if (!strip) {
            return;
        }
        const tf = getTf();
        const renderer = tf ? tf.getRenderer() : null;
        const frameNames = (renderer && typeof renderer.getFrameNames === 'function')
            ? renderer.getFrameNames()
            : [];
        strip.replaceChildren();
        if (!tf || !frameNames.length) {
            strip.hidden = true;
            return;
        }
        strip.hidden = false;
        const entries = [{ key: '', label: 'No frame' }].concat(frameNames.map(function (k) { return { key: k, label: k }; }));

        entries.forEach(function (entry) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'j0ui-icon-frame-tile' + (entry.key === selectedFrame ? ' j0ui-icon-frame-tile--selected' : '');
            btn.setAttribute('data-j0-frame-tile', entry.key);
            btn.disabled = !selectedValue;
            if (entry.key === '') {
                const noneEl = document.createElement('span');
                noneEl.className = 'j0ui-icon-none-glyph';
                btn.appendChild(noneEl);
            } else if (renderer && typeof renderer.renderIconOnly === 'function') {
                const previewSpan = document.createElement('span');
                const html = renderer.renderIconOnly({ name: entry.key, kind: 'dir', icon: ' ', customIconFrame: entry.key });
                tf.mountFragment(previewSpan, html);
                btn.appendChild(previewSpan);
            }
            const lbl = document.createElement('span');
            lbl.textContent = entry.label;
            btn.appendChild(lbl);
            strip.appendChild(btn);
        });
    }

    function buildIconTile(item, selectedValue) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'j0ui-icon-tile' + (item.value === selectedValue ? ' j0ui-icon-tile--selected' : '');
        btn.setAttribute('data-j0-icon-tile', item.value);

        const glyph = document.createElement('span');
        glyph.className = 'j0ui-icon-tile-glyph' + (item.isNone ? ' j0ui-icon-tile-glyph--raw' : '');
        if (item.isNone) {
            const slash = document.createElement('span');
            slash.className = 'j0ui-icon-none-glyph';
            glyph.appendChild(slash);
        } else if (item.url) {
            const img = document.createElement('img');
            img.src = item.url;
            img.alt = '';
            img.loading = 'lazy';
            img.decoding = 'async';
            glyph.appendChild(img);
        } else {
            glyph.textContent = item.value;
        }

        const cap = document.createElement('span');
        cap.className = 'j0ui-icon-tile-label';
        cap.textContent = String(item.label || item.value || '');
        btn.appendChild(glyph);
        btn.appendChild(cap);
        return btn;
    }

    function renderGridItems(modalEl, allItems, selectedCollection, selectedValue, query) {
        const grid = modalEl ? modalEl.querySelector('[data-j0-icon-grid]') : null;
        if (!grid) {
            return;
        }
        const needle = (query || '').trim().toLowerCase();
        grid.replaceChildren();
        allItems.forEach(function (item) {
            if (!item.pinned && selectedCollection !== 'all' && item.collection !== selectedCollection) {
                return;
            }
            const label = String(item.label || item.value || '');
            if (needle !== '' && !item.pinned && !label.toLowerCase().includes(needle) && !String(item.value).toLowerCase().includes(needle)) {
                return;
            }
            grid.appendChild(buildIconTile(item, selectedValue));
        });
    }

    const ns = (root.j0 && typeof root.j0.ns === 'function') ? root.j0.ns('ai0.iconPickerRender') : {};
    ns.renderCollectionStrip = renderCollectionStrip;
    ns.renderFrameStrip = renderFrameStrip;
    ns.renderGridItems = renderGridItems;
})();