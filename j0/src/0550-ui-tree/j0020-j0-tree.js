(function () {
    'use strict';

    const VARIANTS = ['tree', 'group'];
    const LABEL_CLICKS = ['select', 'toggle'];

    function assertOneOf(name, value, allowed) {
        if (allowed.indexOf(value) < 0) {
            throw new Error('j0 tree: unknown ' + name + ' "' + value + '"');
        }
    }

    function captureFocus(ctx) {
        const el = document.activeElement;
        const li = el && ctx.hostEl.contains(el) ? el.closest('[data-j0-node-id]') : null;
        if (!li) {
            return null;
        }
        return { id: li.getAttribute('data-j0-node-id'), kind: el.getAttribute('data-j0-focus') || '' };
    }

    function restoreFocus(ctx, focus) {
        if (!focus || focus.kind === '') {
            return;
        }
        const sel = '[data-j0-node-id="' + focus.id + '"] > .j0-tree-row [data-j0-focus="' + focus.kind + '"]';
        const el = ctx.hostEl.querySelector(sel);
        if (el) {
            el.focus({ preventScroll: true });
        }
    }

    function createHiddenNote(count) {
        const note = document.createElement('li');
        note.className = 'j0-tree-hidden-note';
        note.textContent = '… ' + count + ' hidden item' + (count === 1 ? '' : 's');
        return note;
    }

    function buildBranchEl(ctx, node) {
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
            ul.appendChild(createHiddenNote(hiddenDirect));
        }
        return ul;
    }

    function buildNodeEl(ctx, id) {
        const node = ctx.model.nodes.get(id);
        const li = document.createElement('li');
        li.className = 'j0-tree-node';
        li.setAttribute('data-j0-node-id', id);
        li.setAttribute('data-j0-hidden', ctx.model.isVisible(id) ? 'false' : 'true');
        li.setAttribute('data-j0-collapsed', ctx.collapsed.has(id) ? 'true' : 'false');
        li.setAttribute('data-j0-selected', ctx.selectedId === id ? 'true' : 'false');
        li.appendChild(globalThis.j0.treeRow.buildRow(ctx, node));
        if (node.type === 'branch') {
            li.appendChild(buildBranchEl(ctx, node));
        }
        return li;
    }

    function renderTree(ctx) {
        const focus = captureFocus(ctx);
        ctx.hostEl.textContent = '';
        const ul = document.createElement('ul');
        ul.className = 'j0-tree';
        ctx.model.rootIds.forEach(function (rid) {
            ul.appendChild(buildNodeEl(ctx, rid));
        });
        ctx.hostEl.appendChild(ul);
        restoreFocus(ctx, focus);
    }

    function mountTree(hostEl, options) {
        const variant = options.variant === undefined ? 'tree' : options.variant;
        const labelClick = options.labelClick === undefined ? 'select' : options.labelClick;
        assertOneOf('variant', variant, VARIANTS);
        assertOneOf('labelClick', labelClick, LABEL_CLICKS);
        const ctx = {
            hostEl: hostEl,
            model: options.model,
            renderItem: typeof options.renderItem === 'function' ? options.renderItem : globalThis.j0.treeRow.defaultRenderItem,
            detachedHintId: String(options.detachedHintId || ''),
            variant: variant,
            labelClick: labelClick,
            collapsed: new Set(),
            selectedId: '',
            activeQuery: ''
        };
        ctx.rerender = function () { renderTree(ctx); };
        ctx.reveal = function (id) { globalThis.j0.treeNav.revealNode(ctx, id); };
        hostEl.setAttribute('data-j0-variant', variant);
        if (options.ariaLabel) {
            hostEl.setAttribute('role', 'group');
            hostEl.setAttribute('aria-label', String(options.ariaLabel));
        }
        renderTree(ctx);
        return {
            render: function () { renderTree(ctx); },
            search: function (q) { globalThis.j0.treeNav.searchTree(ctx, q); },
            revealNode: function (id) { globalThis.j0.treeNav.revealNode(ctx, id); },
            setLabelClick: function (mode) {
                assertOneOf('labelClick', mode, LABEL_CLICKS);
                ctx.labelClick = mode;
            }
        };
    }

    globalThis.j0 = globalThis.j0 || {};
    globalThis.j0.mountTree = mountTree;
})();