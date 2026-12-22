// PATH: ai0/ui/modules/0025-miller-columns--ui-widget/j0024b-miller-column-build.js
(function () {
    'use strict';

    var root = typeof globalThis !== 'undefined' ? globalThis : {};
    var resizer = (root.j0 && typeof root.j0.ns === 'function') ? root.j0.ns('ai0.millerResizer') : null;
    if (typeof document === 'undefined' || !resizer || typeof resizer.drillToRoot !== 'function') { return; }

    var drillToRoot = resizer.drillToRoot;

    function getDirectTreeChildren(ulEl) {
        if (!ulEl) { return []; }
        return Array.from(ulEl.children).filter(function (li) {
            return li.hasAttribute('data-j0-tree-node')
                && li.getAttribute('data-j0-view-hidden') !== 'true'
                && li.getAttribute('data-j0-hidden') !== 'true';
        });
    }

    function applyShiftRangeCheck(colEl, prevCb, cb, rowBackingMap) {
        var colBoxes = Array.from(colEl.querySelectorAll('.j0ui-miller-row > input[type="checkbox"]'));
        var sIdx = colBoxes.indexOf(prevCb);
        var eIdx = colBoxes.indexOf(cb);
        if (sIdx === -1 || eIdx === -1) { return; }
        var targetState = cb.checked;
        for (var k = Math.min(sIdx, eIdx); k <= Math.max(sIdx, eIdx); k++) {
            var box = colBoxes[k];
            var ref = rowBackingMap.get(box.closest('.j0ui-miller-row'));
            box.checked = targetState;
            box.indeterminate = false;
            if (!ref || !ref.realCb) { continue; }
            ref.realCb.checked = targetState;
            ref.realCb.indeterminate = false;
            ref.nodeEl.setAttribute('data-j0-excluded', targetState ? 'false' : 'true');
            ref.nodeEl.querySelectorAll('[data-j0-tree-node]').forEach(function (dn) {
                dn.setAttribute('data-j0-excluded', targetState ? 'false' : 'true');
                var dcb = dn.querySelector(':scope > .j0ui-tree-row [data-j0-tree-check]');
                if (dcb) {
                    dcb.checked = targetState;
                    dcb.indeterminate = false;
                }
            });
        }
        if (root.j0 && root.j0.bus) { root.j0.bus.emit('j0:tree:reconcile', {}); }
    }

    function buildRowCheckbox(colEl, realCb, rowBackingMap, lastCheckedByCol) {
        var cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = realCb.checked;
        cb.indeterminate = realCb.indeterminate;
        cb.addEventListener('click', function (ev) {
            ev.stopPropagation();
            var prevCb = lastCheckedByCol.get(colEl);
            if (ev.shiftKey && prevCb && prevCb !== cb) {
                applyShiftRangeCheck(colEl, prevCb, cb, rowBackingMap);
            }
            lastCheckedByCol.set(colEl, cb);
        });
        cb.addEventListener('change', function () {
            realCb.checked = cb.checked;
            realCb.indeterminate = false;
            realCb.dispatchEvent(new Event('change', { bubbles: true }));
        });
        return cb;
    }

    function buildRowContent(nodeEl, name, type, ssotItem) {
        if (ssotItem && ssotItem.node) {
            var ssotWrap = document.createElement('span');
            ssotWrap.className = 'j0ui-miller-ssot';
            ssotWrap.setAttribute('title', name);
            ssotWrap.appendChild(ssotItem.node.cloneNode(true));
            return ssotWrap;
        }
        var wrap = document.createDocumentFragment();
        var iconWrap = document.createElement('span');
        iconWrap.className = 'j0ui-miller-icon';
        var realIcon = nodeEl.querySelector(':scope > .j0ui-tree-row .j0ui-tree-label > :first-child');
        if (realIcon) { iconWrap.appendChild(realIcon.cloneNode(true)); }
        var nameEl = document.createElement('span');
        nameEl.className = 'j0ui-miller-name';
        if (name.startsWith('_') || name.startsWith('.')) { nameEl.classList.add('j0ui-item-dimmed'); }
        nameEl.textContent = name;
        nameEl.setAttribute('title', name);
        wrap.append(iconWrap, nameEl);
        return wrap;
    }

    function decorateRowAttrs(rowEl, nodeEl, rel, name, type, selectedInCol, isLeafCol) {
        var excluded = nodeEl.getAttribute('data-j0-excluded') === 'true';
        var nodeColor = nodeEl.getAttribute('data-j0-label-color') || '';
        rowEl.className = 'j0ui-miller-row';
        rowEl.setAttribute('tabindex', '0');
        rowEl.setAttribute('data-j0-tree-node', '');
        rowEl.setAttribute('data-j0-node-type', type);
        rowEl.setAttribute('data-j0-node-path', rel);
        rowEl.setAttribute('data-j0-node-name', name);
        rowEl.setAttribute('data-j0-excluded', excluded ? 'true' : 'false');
        rowEl.setAttribute('data-j0-cat', nodeEl.getAttribute('data-j0-cat') || 'none');
        if (nodeColor) { rowEl.setAttribute('data-j0-label-color', nodeColor); }
        ['data-j0-project-root', 'data-j0-symlink', 'data-j0-os-hidden', 'data-j0-dimmed'].forEach(function (a) {
            if (nodeEl.getAttribute(a) === 'true') { rowEl.setAttribute(a, 'true'); }
        });
        if (selectedInCol && rel === selectedInCol) {
            rowEl.classList.add(isLeafCol ? 'j0ui-miller-row--active' : 'j0ui-miller-row--in-path');
        }
    }

    function buildMillerRow(colIdx, nodeEl, itemIdx, ssotList, ctx) {
        var rel = nodeEl.getAttribute('data-j0-node-path') || '';
        var name = nodeEl.getAttribute('data-j0-node-name') || '';
        var type = nodeEl.getAttribute('data-j0-node-type') || 'file';
        var realCb = nodeEl.querySelector(':scope > .j0ui-tree-row [data-j0-tree-check]');
        var rowEl = document.createElement('div');
        decorateRowAttrs(rowEl, nodeEl, rel, name, type, ctx.selectedInCol, ctx.isLeafCol);
        ctx.rowBackingMap.set(rowEl, { nodeEl: nodeEl, realCb: realCb });
        if (realCb) { rowEl.appendChild(buildRowCheckbox(ctx.colEl, realCb, ctx.rowBackingMap, ctx.lastCheckedByCol)); }
        rowEl.appendChild(buildRowContent(nodeEl, name, type, ssotList ? ssotList[itemIdx] : null));
        if (type === 'dir') {
            var arrowEl = document.createElement('span');
            arrowEl.className = 'j0ui-miller-arrow';
            arrowEl.setAttribute('aria-hidden', 'true');
            arrowEl.textContent = '\u25B8';
            rowEl.appendChild(arrowEl);
        }
        var menuBtn = document.createElement('button');
        menuBtn.type = 'button';
        menuBtn.className = 'j0ui-row-menu-trigger';
        menuBtn.setAttribute('data-j0-row-menu-trigger', '');
        menuBtn.setAttribute('aria-label', 'Item actions');
        menuBtn.textContent = '\u25BE';
        rowEl.appendChild(menuBtn);
        rowEl.addEventListener('click', function (ev) {
            if (!ev.target.closest('input[type="checkbox"], [data-j0-row-menu-trigger]')) { ctx.onSelectNode(colIdx, nodeEl); }
        });
        rowEl.addEventListener('dblclick', function (ev) {
            if (ev.target.closest('input, button, [data-j0-row-menu-trigger]')) { return; }
            ev.preventDefault();
            ev.stopPropagation();
            if (type === 'dir') { drillToRoot(rel); }
            else if (rel !== '' && root.j0 && root.j0.bus) { root.j0.bus.emit('ai0:file:open-editor', { rel: rel }); }
        });
        return rowEl;
    }

    function buildColumn(colIdx, ulEl, inheritedColor, inheritedDimmed, colPath, ctx) {
        var colEl = document.createElement('div');
        colEl.className = 'j0ui-miller-col';
        colEl.setAttribute('data-j0-miller-col', String(colIdx));
        colEl.setAttribute('data-j0-col-path', colPath || '');
        if (ctx.colWidths.has(colIdx)) { colEl.style.setProperty('--j0-miller-col-w', ctx.colWidths.get(colIdx) + 'px'); }
        if (inheritedColor) { colEl.setAttribute('data-j0-label-color', inheritedColor); }
        if (inheritedDimmed) { colEl.setAttribute('data-j0-dimmed', 'true'); }
        colEl.addEventListener('click', function (ev) {
            if (!ev.target.closest('.j0ui-miller-row')) { ctx.onEmptyColClick(colIdx); }
        });
        var items = getDirectTreeChildren(ulEl);
        if (items.length === 0) {
            var emptyEl = document.createElement('div');
            emptyEl.className = 'j0ui-miller-empty';
            emptyEl.textContent = 'Empty folder';
            colEl.appendChild(emptyEl);
            return colEl;
        }
        var renderer = (root.j0 && typeof root.j0.optional === 'function') ? root.j0.optional('itemRenderer') : null;
        var hydrator = (root.j0 && typeof root.j0.optional === 'function') ? root.j0.optional('treeSsotHydrator') : null;
        var ssotList = (renderer && hydrator) ? renderer.renderList(items.map(hydrator.nodeToDescriptor), { showTargets: false, hideSyncCol: true }) : null;
        var rowCtx = Object.assign({}, ctx, { colEl: colEl, selectedInCol: ctx.activePath[colIdx] || '', isLeafCol: colIdx === ctx.activePath.length - 1 });
        items.forEach(function (nodeEl, itemIdx) { colEl.appendChild(buildMillerRow(colIdx, nodeEl, itemIdx, ssotList, rowCtx)); });
        return colEl;
    }

    var ns = (root.j0 && typeof root.j0.ns === 'function') ? root.j0.ns('ai0.millerColumnBuild') : {};
    ns.buildColumn = buildColumn;
})();