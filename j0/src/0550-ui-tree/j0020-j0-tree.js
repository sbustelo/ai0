// PATH: j0/src/0550-ui-tree/j0020-j0-tree.js
(function () {
    'use strict';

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

    function createCaretEl(ctx, node) {
        if (node.type !== 'branch') {
            const sp = document.createElement('span');
            sp.className = 'j0-tree-caret-spacer';
            return sp;
        }
        const caret = document.createElement('button');
        caret.type = 'button';
        caret.className = 'j0-tree-caret';
        caret.textContent = ctx.collapsed.has(node.id) ? '▸' : '▾';
        caret.addEventListener('click', function () {
            if (ctx.collapsed.has(node.id)) {
                ctx.collapsed.delete(node.id);
            } else {
                ctx.collapsed.add(node.id);
            }
            renderTree(ctx);
        });
        return caret;
    }

    function createCheckboxEl(ctx, node) {
        const cb = document.createElement('input');
        cb.type = 'checkbox';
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
            renderTree(ctx);
            if (globalThis.j0 && globalThis.j0.bus) {
                globalThis.j0.bus.emit('j0:tree:selection-changed', { id: node.id });
            }
        });
        return cb;
    }

    function buildRow(ctx, node) {
        const row = document.createElement('div');
        row.className = 'j0-tree-row';
        row.setAttribute('data-j0-detached', ctx.model.isDetached(node.id) ? 'true' : 'false');
        row.appendChild(createCaretEl(ctx, node));
        row.appendChild(createCheckboxEl(ctx, node));

        const itemEl = ctx.renderItem(node);
        itemEl.addEventListener('click', function () {
            ctx.selectedId = node.id;
            renderTree(ctx);
            if (globalThis.j0 && globalThis.j0.bus) {
                globalThis.j0.bus.emit('j0:tree:select', { id: node.id, node: node });
            }
        });
        row.appendChild(itemEl);

        if (ctx.activeQuery !== '' && node.label.toLowerCase().includes(ctx.activeQuery)) {
            const rev = document.createElement('button');
            rev.type = 'button';
            rev.className = 'j0-tree-reveal';
            rev.textContent = '↺ Reveal';
            rev.addEventListener('click', function (ev) {
                ev.stopPropagation();
                revealNode(ctx, node.id);
            });
            row.appendChild(rev);
        }
        return row;
    }

    function buildNodeEl(ctx, id) {
        const node = ctx.model.nodes.get(id);
        const li = document.createElement('li');
        li.className = 'j0-tree-node';
        li.setAttribute('data-j0-node-id', id);
        li.setAttribute('data-j0-hidden', ctx.model.isVisible(id) ? 'false' : 'true');
        li.setAttribute('data-j0-collapsed', ctx.collapsed.has(id) ? 'true' : 'false');
        li.setAttribute('data-j0-selected', ctx.selectedId === id ? 'true' : 'false');
        li.appendChild(buildRow(ctx, node));

        if (node.type === 'branch') {
            const ul = document.createElement('ul');
            ul.className = 'j0-tree-branch';
            let hiddenDirect = 0;
            node.children.forEach(function (cid) {
                if (!ctx.model.isVisible(cid)) {
                    hiddenDirect++;
                }
                ul.appendChild(buildNodeEl(ctx, cid));
            });
            if (ctx.activeQuery !== '' && hiddenDirect > 0) {
                const note = document.createElement('li');
                note.className = 'j0-tree-hidden-note';
                note.textContent = '… ' + hiddenDirect + ' hidden item' + (hiddenDirect === 1 ? '' : 's');
                ul.appendChild(note);
            }
            li.appendChild(ul);
        }
        return li;
    }

    function renderTree(ctx) {
        ctx.hostEl.textContent = '';
        const ul = document.createElement('ul');
        ul.className = 'j0-tree';
        ctx.model.rootIds.forEach(function (rid) {
            ul.appendChild(buildNodeEl(ctx, rid));
        });
        ctx.hostEl.appendChild(ul);
    }

    function searchTree(ctx, rawQuery) {
        ctx.activeQuery = String(rawQuery || '').trim().toLowerCase();
        if (ctx.activeQuery === '') {
            ctx.model.setVisibleIds(null);
            renderTree(ctx);
            return;
        }
        const visible = new Set();
        ctx.model.nodes.forEach(function (node) {
            if (!node.label.toLowerCase().includes(ctx.activeQuery)) {
                return;
            }
            let cur = node;
            while (cur) {
                visible.add(cur.id);
                ctx.collapsed.delete(cur.id);
                cur = cur.parentId ? ctx.model.nodes.get(cur.parentId) : null;
            }
        });
        ctx.model.setVisibleIds(visible);
        renderTree(ctx);
    }

    function revealNode(ctx, id) {
        ctx.activeQuery = '';
        ctx.model.setVisibleIds(null);
        ctx.selectedId = id;
        let cur = ctx.model.nodes.get(id);
        while (cur && cur.parentId) {
            ctx.collapsed.delete(cur.parentId);
            cur = ctx.model.nodes.get(cur.parentId);
        }
        renderTree(ctx);
        const target = ctx.hostEl.querySelector('[data-j0-node-id="' + id + '"] > .j0-tree-row');
        if (target && typeof target.scrollIntoView === 'function') {
            target.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
        if (globalThis.j0 && globalThis.j0.bus) {
            globalThis.j0.bus.emit('j0:tree:reveal', { id: id });
        }
    }

    function mountTree(hostEl, options) {
        const ctx = {
            hostEl: hostEl,
            model: options.model,
            renderItem: typeof options.renderItem === 'function' ? options.renderItem : defaultRenderItem,
            detachedHintId: String(options.detachedHintId || ''),
            collapsed: new Set(),
            selectedId: '',
            activeQuery: ''
        };
        renderTree(ctx);
        return {
            render: function () { renderTree(ctx); },
            search: function (q) { searchTree(ctx, q); },
            revealNode: function (id) { revealNode(ctx, id); }
        };
    }

    globalThis.j0 = globalThis.j0 || {};
    globalThis.j0.mountTree = mountTree;
})();