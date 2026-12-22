// PATH: ai0/ui/modules/0019-item-renderer--ui-widget/j0019-item-renderer.js
(function () {
    'use strict';

    var basic = (globalThis.j0 && typeof globalThis.j0.ns === 'function') ? globalThis.j0.ns('ai0.itemBasic') : null;
    if (!basic || !basic.state) {
        return;
    }
    var state = basic.state;
    var rowProto = null;

    function cloneBasicRow() {
        if (!rowProto) {
            var host = document.createElement('div');
            var slot = document.createElement('div');
            host.appendChild(slot);
            if (globalThis.j0 && typeof globalThis.j0.mountTemplate === 'function') {
                globalThis.j0.mountTemplate('item-basic', slot);
            }
            rowProto = host.firstElementChild;
        }
        return rowProto ? rowProto.cloneNode(true) : document.createElement('div');
    }

    function configure(fsItemsConfig, buildConfig, resolver) {
        state.config = fsItemsConfig || null;
        if (typeof resolver === 'function') {
            state.resolveAsset = resolver;
        }
        if (globalThis.j0 && globalThis.j0.bus) {
            globalThis.j0.bus.emit('item-renderer:configured', { hasBuild: Boolean(buildConfig) });
        }
    }

    function parse(name) {
        var raw = String(name || '');
        return {
            raw: raw, prefix: '', state: basic.detectBasicState(raw, false), num: '', id: raw,
            tags: [], ext: '', comment: '', sep: false, title: '', dot: raw.charAt(0) === '.', legacy: false
        };
    }

    function resolve(item) {
        var isDir = Boolean(item && item.kind === 'dir');
        var name = (item && item.name) || '';
        return {
            kind: isDir ? 'dir' : 'file',
            type: isDir ? 'dir' : 'file',
            frame: 'thing',
            parsed: { raw: name, id: name, state: basic.detectBasicState(name, Boolean(item && item.isHidden)) },
            classified: { sys: [], tier: '', targets: [], unknown: [], items: [] },
            sync: '',
            glyph: { source: (item && item.icon) || basic.defaultBasicGlyph(isDir), transform: null },
            isRoot: Boolean(item && item.isRoot),
            isSymlink: Boolean(item && item.isSymlink),
            labelColor: (item && item.labelColor) || ''
        };
    }

    function renderIconOnly(item) {
        var isDir = Boolean(item && item.kind === 'dir');
        return basic.buildBasicIconFrame(item && item.icon, isDir).textContent || '';
    }

    function renderHTML(item) {
        var res = resolve(item || {});
        var rowEl = cloneBasicRow();
        rowEl.classList.add('ai0i--' + res.kind);
        if (res.parsed.state) {
            rowEl.classList.add('ai0i--' + res.parsed.state);
        }
        if (res.isSymlink) {
            rowEl.classList.add('ai0i--symlink');
        }
        if (res.labelColor) {
            rowEl.setAttribute('data-j0-label-color', res.labelColor);
        }
        var mainEl = rowEl.querySelector('.ai0i__main');
        var oldFrame = rowEl.querySelector('.ai0i__frame');
        var newFrame = basic.buildBasicIconFrame(item && item.icon, res.kind === 'dir');
        if (oldFrame && mainEl) {
            mainEl.parentNode.insertBefore(newFrame, mainEl);
            oldFrame.remove();
        }
        var idEl = rowEl.querySelector('.ai0i__id');
        if (idEl) {
            idEl.textContent = res.parsed.id;
        }
        var rootTag = !res.isRoot ? rowEl.querySelector('.ai0i__root-tag') : null;
        if (rootTag) {
            rootTag.remove();
        }
        return {
            html: rowEl.textContent || '',
            node: rowEl,
            data: { type: res.type, frame: 'thing', id: res.parsed.id, state: res.parsed.state || null, isRoot: res.isRoot }
        };
    }

    function renderList(items) {
        return (items || []).map(function (it) {
            if (!it) {
                var emptyEl = document.createElement('div');
                emptyEl.className = 'ai0i';
                return { html: '', node: emptyEl, data: null };
            }
            return renderHTML(it);
        });
    }

    var rendererApi = {
        configure: configure,
        loadFrames: function () { return Promise.resolve({}); },
        parse: parse,
        resolve: resolve,
        renderIconOnly: renderIconOnly,
        renderHTML: renderHTML,
        renderList: renderList,
        buildColorFilter: function () { return ''; },
        normalizeTransform: function () { return null; },
        getTransformPresets: function () { return {}; },
        getFrameBox: function () { return { x: 0, y: 0, width: 16, height: 16 }; },
        getFrameNames: function () { return []; }
    };
    if (globalThis.j0 && typeof globalThis.j0.provide === 'function') {
        globalThis.j0.provide('itemRenderer', rendererApi, { tier: 'core' });
    }
})();