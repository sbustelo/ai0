// PATH: j0/src/0140-templates/j0005-hydrator-dom.js
(function () {
    'use strict';

    var root = typeof globalThis !== 'undefined' ? globalThis : {};
    root.j0 = root.j0 || {};
    root.j0.helpers = root.j0.helpers || {};

    var ATTR_MAP = { IMG: 'src', AUDIO: 'src', VIDEO: 'src', SOURCE: 'src', A: 'href', LINK: 'href' };

    function parseHelperArgs(str) {
        if (!str || !str.trim()) {
            return [];
        }
        var matches = str.match(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|-?\d+(?:\.\d+)?|true|false/g);
        if (!matches) {
            return [];
        }
        return matches.map(function (m) {
            if (m === 'true') { return true; }
            if (m === 'false') { return false; }
            if (!isNaN(Number(m))) { return Number(m); }
            return m.slice(1, -1).replace(/\\(["'])/g, '$1');
        });
    }

    function resolveHelper(name) {
        if (root.j0.helpers && typeof root.j0.helpers[name] === 'function') {
            return root.j0.helpers[name];
        }
        if ((name === 'L' || name === 'M' || name === 'S') && typeof root.j0[name] === 'function') {
            return root.j0[name];
        }
        if ((name === 'L' || name === 'M' || name === 'S') && typeof root[name] === 'function') {
            return root[name];
        }
        return null;
    }

    function evaluateMacros(str) {
        if (!str || str.indexOf('{') < 0) {
            return str;
        }
        return str.replace(/\{([a-zA-Z0-9_]+)\(([\s\S]*?)\)\}/g, function (match, helperName, innerArgs) {
            if (helperName !== 'L' && helperName !== 'M' && helperName !== 'S') {
                return match;
            }
            var fn = resolveHelper(helperName);
            return typeof fn === 'function' ? String(fn.apply(null, parseHelperArgs(innerArgs))) : match;
        });
    }

    function lookupValue(data, key, fallback) {
        if (data && Object.prototype.hasOwnProperty.call(data, key) && data[key] !== undefined && data[key] !== null) {
            return String(data[key]);
        }
        return fallback !== undefined ? String(fallback) : '';
    }

    function interpolateProps(str, props) {
        if (!str || str.indexOf('{{') < 0) {
            return str;
        }
        return str.replace(/\{?\{\{\s*([\w.-]+)(?:\|(.*?))?\s*\}\}\}?/g, function (_m, k, fb) {
            return lookupValue(props, k, fb);
        });
    }

    function hydrateTextNode(node, props) {
        var val = node.nodeValue || '';
        if (val.indexOf('{') < 0) {
            return;
        }
        val = evaluateMacros(val);
        if (val.indexOf('{{{') >= 0) {
            var replacedRaw = val.replace(/\{\{\{\s*([\w.-]+)(?:\|(.*?))?\s*\}\}\}/g, function (_m, k, fb) {
                return lookupValue(props, k, fb);
            });
            var temp = document.createElement('template');
            // @ai0-audit-ignore-next-line: html-in-js (core template engine triple-mustache unescaped slot)
            temp.innerHTML = replacedRaw.replace(/\{\{\s*([\w.-]+)(?:\|(.*?))?\s*\}\}/g, function (_m, k, fb) {
                var escDiv = document.createElement('div');
                escDiv.textContent = lookupValue(props, k, fb);
                // @ai0-audit-ignore-next-line: html-in-js (DOM entity escaping readback)
                return escDiv.innerHTML;
            });
            if (node.parentNode) {
                node.parentNode.replaceChild(temp.content, node);
            }
            return;
        }
        node.nodeValue = interpolateProps(val, props);
    }

    function hydrateAssetRefs(fragment, basePath) {
        fragment.querySelectorAll('[data-j0-s]').forEach(function (el) {
            var attrName = ATTR_MAP[el.tagName] || 'src';
            var ref = el.getAttribute('data-j0-s') || '';
            var sFn = resolveHelper('S');
            if (typeof sFn === 'function') {
                el.setAttribute(attrName, String(sFn(ref)));
            } else if (/^(https?:|\/|data:)/i.test(ref)) {
                el.setAttribute(attrName, ref);
            } else {
                el.setAttribute(attrName, basePath.replace(/\/+$/, '') + '/' + ref.replace(/^\/+/, ''));
            }
            el.removeAttribute('data-j0-s');
        });
    }

    function hydrateFragment(fragment, data, base) {
        var props = (data && typeof data === 'object') ? data : {};
        var basePath = typeof base === 'string' ? base : './';

        fragment.querySelectorAll('[if]').forEach(function (node) {
            var m = (node.getAttribute('if') || '').match(/\{?\{\{\s*([\w.-]+)(?:\|.*?)?\s*\}\}\}?/);
            if (m && !props[m[1]]) {
                node.remove();
            } else {
                node.removeAttribute('if');
            }
        });

        fragment.querySelectorAll('*').forEach(function (el) {
            Array.from(el.attributes).forEach(function (attr) {
                var val = attr.value;
                if (val && val.indexOf('{') >= 0) {
                    attr.value = interpolateProps(evaluateMacros(val), props);
                }
            });
        });

        var walker = document.createTreeWalker(fragment, NodeFilter.SHOW_TEXT, null, false);
        var textNodes = [];
        var curNode;
        while ((curNode = walker.nextNode())) {
            textNodes.push(curNode);
        }
        textNodes.forEach(function (node) { hydrateTextNode(node, props); });
        hydrateAssetRefs(fragment, basePath);
    }

    root.j0.hydrateFragment = hydrateFragment;
})();