// PATH: ai0/ui/modules/0019-item-renderer--ui-widget/j0019a-basic-glyph.js
(function () {
    'use strict';

    var ASSET_RE = /\.(svg|png|webp|jpg|jpeg|gif)(\?.*)?$/i;
    var state = {
        config: null,
        resolveAsset: function (ref) {
            return ref;
        }
    };

    function detectBasicState(name, isHidden) {
        var n = String(name || '').replace(/\uFE0F/g, '');
        var prefixes = (state.config && state.config.prefixes) || [];
        for (var i = 0; i < prefixes.length; i++) {
            var mk = String(prefixes[i].marker || '').replace(/\uFE0F/g, '');
            if (mk && n.indexOf(mk) === 0) {
                return prefixes[i].state || '';
            }
        }
        if (n.indexOf('_\uD83D\uDDD1') === 0 || n.indexOf('__') === 0) {
            return 'discard';
        }
        if (n.indexOf('_\uD83D\uDCE6') === 0) {
            return 'backup';
        }
        if (n.charAt(0) === '_') {
            return 'disabled';
        }
        return (n.charAt(0) === '.' || isHidden) ? 'hidden' : '';
    }

    function defaultBasicGlyph(isDir) {
        var glyphs = (state.config && state.config.glyphs) || {};
        var key = isDir ? 'dir' : 'file';
        if (glyphs[key] && glyphs[key].source) {
            return glyphs[key].source;
        }
        return isDir ? '\uD83D\uDCC1' : '\uD83D\uDCC4';
    }

    function buildBasicGlyphInner(src) {
        var inner;
        if (src.toLowerCase().indexOf('<svg') === 0) {
            inner = document.createElement('span');
            inner.className = 'ai0i__glyph-svg';
            var frag = document.createRange().createContextualFragment(src);
            while (frag.firstChild) {
                inner.appendChild(frag.firstChild);
            }
        } else if (ASSET_RE.test(src)) {
            inner = document.createElement('img');
            inner.className = 'ai0i__img';
            inner.setAttribute('src', state.resolveAsset(src));
            inner.setAttribute('alt', '');
        } else {
            inner = document.createElement('span');
            inner.className = 'ai0i__glyph';
            inner.textContent = src;
        }
        inner.setAttribute('aria-hidden', 'true');
        return inner;
    }

    function buildBasicIconFrame(source, isDir) {
        var frameEl = document.createElement('span');
        frameEl.className = 'ai0i__frame';
        var src = source ? String(source).trim() : defaultBasicGlyph(isDir);
        frameEl.appendChild(buildBasicGlyphInner(src));
        return frameEl;
    }

    var ns = (globalThis.j0 && typeof globalThis.j0.ns === 'function') ? globalThis.j0.ns('ai0.itemBasic') : {};
    Object.assign(ns, {
        state: state,
        detectBasicState: detectBasicState,
        defaultBasicGlyph: defaultBasicGlyph,
        buildBasicIconFrame: buildBasicIconFrame
    });
})();