(function () {
    'use strict';

    const GLYPH_OPEN = '▾';
    const GLYPH_CLOSED = '▸';
    const GLYPH_REVEAL = '↺ Reveal';

    function defaultRenderItem(node) {
        const wrap = document.createElement('span');
        wrap.className = 'j0-tree-item';
        if (node.icon) {
            const ic = document.createElement('span');
            ic.textContent = node.icon;
            wrap.appendChild(ic);
        }
        const lbl = document.createElement('span');
        lbl.className = 'j0-tree-label';
        lbl.textContent = node.label;
        wrap.appendChild(lbl);
        return wrap;
    }

    function emitSelectionChanged(id) {
        if (globalThis.j0 && globalThis.j0.bus) {
            globalThis.j0.bus.emit('j0:tree:selection-changed', { id: id });
        }
    }

    function emitSelect(node) {
        if (globalThis.j0 && globalThis.j0.bus) {
            globalThis.j0.bus.emit('j0:tree:select', { id: node.id, node: node });
        }
    }

    function createCaretEl(ctx, node) {
        if (ctx.variant === 'group') {
            return null;
        }
        if (node.type !== 'branch') {
            const sp = document.createElement('span');
            sp.className = 'j0-tree-caret-spacer';
            return sp;
        }
        const isCollapsed = ctx.collapsed.has(node.id);
        const caret = document.createElement('button');
        caret.type = 'button';
        caret.className = 'j0-tree-caret';
        caret.setAttribute('data-j0-focus', 'caret');
        caret.setAttribute('aria-expanded', isCollapsed ? 'false' : 'true');
        caret.setAttribute('aria-label', (isCollapsed ? 'Expand ' : 'Collapse ') + node.label);
        caret.textContent = isCollapsed ? GLYPH_CLOSED : GLYPH_OPEN;
        caret.addEventListener('click', function () {
            if (isCollapsed) {
                ctx.collapsed.delete(node.id);
            } else {
                ctx.collapsed.add(node.id);
            }
            ctx.rerender();
        });
        return caret;
    }

    function createCheckboxEl(ctx, node) {
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.setAttribute('data-j0-focus', 'check');
        cb.setAttribute('aria-label', node.label);
        if (ctx.model.isDetached(node.id)) {
            cb.setAttribute('data-j0-check-detached', '');
            if (ctx.detachedHintId) {
                cb.setAttribute('aria-describedby', ctx.detachedHintId);
            }
        }
        if (node.type === 'branch') {
            const st = ctx.model.getBranchState(node.id);
            cb.checked = st.checked;
            cb.indeterminate = st.indeterminate;
        } else {
            cb.checked = ctx.model.isLeafChecked(node.id);
        }
        cb.addEventListener('change', function () {
            ctx.model.toggleNode(node.id, cb.checked);
            ctx.rerender();
            emitSelectionChanged(node.id);
        });
        return cb;
    }

    function currentChecked(ctx, node) {
        return node.type === 'branch' ? ctx.model.getBranchState(node.id).checked : ctx.model.isLeafChecked(node.id);
    }

    function activateItem(ctx, node) {
        if (ctx.labelClick === 'toggle') {
            ctx.model.toggleNode(node.id, !currentChecked(ctx, node));
            ctx.rerender();
            emitSelectionChanged(node.id);
            return;
        }
        ctx.selectedId = node.id;
        ctx.rerender();
        emitSelect(node);
    }

    function createRevealEl(ctx, node) {
        const rev = document.createElement('button');
        rev.type = 'button';
        rev.className = 'j0-tree-reveal';
        rev.textContent = GLYPH_REVEAL;
        rev.addEventListener('click', function (ev) {
            ev.stopPropagation();
            ctx.reveal(node.id);
        });
        return rev;
    }

    function buildRow(ctx, node) {
        const row = document.createElement('div');
        row.className = 'j0-tree-row';
        row.setAttribute('data-j0-detached', ctx.model.isDetached(node.id) ? 'true' : 'false');
        const caret = createCaretEl(ctx, node);
        if (caret) {
            row.appendChild(caret);
        }
        row.appendChild(createCheckboxEl(ctx, node));
        const itemEl = ctx.renderItem(node);
        itemEl.addEventListener('click', function () {
            activateItem(ctx, node);
        });
        row.appendChild(itemEl);
        if (ctx.activeQuery !== '' && node.label.toLowerCase().includes(ctx.activeQuery)) {
            row.appendChild(createRevealEl(ctx, node));
        }
        return row;
    }

    globalThis.j0 = globalThis.j0 || {};
    globalThis.j0.treeRow = { buildRow: buildRow, defaultRenderItem: defaultRenderItem };
})();