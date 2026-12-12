(function () {
    'use strict';

    function searchTree(ctx, rawQuery) {
        ctx.activeQuery = String(rawQuery || '').trim().toLowerCase();
        if (ctx.activeQuery === '') {
            ctx.model.setVisibleIds(null);
            ctx.rerender();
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
        ctx.rerender();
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
        ctx.rerender();
        const target = ctx.hostEl.querySelector('[data-j0-node-id="' + id + '"] > .j0-tree-row');
        if (target && typeof target.scrollIntoView === 'function') {
            target.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
        if (globalThis.j0 && globalThis.j0.bus) {
            globalThis.j0.bus.emit('j0:tree:reveal', { id: id });
        }
    }

    globalThis.j0 = globalThis.j0 || {};
    globalThis.j0.treeNav = { searchTree: searchTree, revealNode: revealNode };
})();