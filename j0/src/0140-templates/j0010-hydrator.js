// PATH: j0/src/0140-templates/j0010-hydrator.js
(function () {
    'use strict';

    var root = typeof globalThis !== 'undefined' ? globalThis : {};
    root.j0 = root.j0 || {};
    root.j0.helpers = root.j0.helpers || {};

    function deriveTemplateId(pathOrName) {
        // @j0:pure
        var file = String(pathOrName || '').split('/').pop() || '';
        var base = file.replace(/\.html$/i, '').replace(/^[a-z]?(?:\d+[a-z]?|zz\d{0,2})-/i, '');
        return base.split('--')[0].toLowerCase();
    }

    function stripServerBlocks(rawHtml) {
        // @j0:pure
        var html = String(rawHtml || '');
        html = html.replace(/<j0-ifphp>[\s\S]*?<\/j0-ifphp>/gi, '');
        html = html.replace(/<\/?j0-ifjs>/gi, '');
        html = html.replace(/\s+data-j0-meta=(['"])[\s\S]*?\1/gi, '');
        return html;
    }

    function stripComponentMeta(fragment) {
        if (!fragment || typeof fragment.querySelectorAll !== 'function') {
            return;
        }
        fragment.querySelectorAll('[data-j0-meta]').forEach(function (el) {
            el.removeAttribute('data-j0-meta');
        });
    }

    function findTemplateNode(id) {
        return document.querySelector('template[id="' + id.replace(/"/g, '') + '"]');
    }

    function collectMountProps(tplName, rootEl, extraData) {
        var data = {};
        var rawProps = rootEl.getAttribute('data-j0-props');
        if (rawProps) {
            try {
                data = JSON.parse(rawProps);
            } catch (err) {
                if (root.j0.logger && typeof root.j0.logger.error === 'function') {
                    root.j0.logger.error('[j0:templates] Invalid JSON in data-j0-props for ' + tplName);
                }
            }
        }
        if (extraData && typeof extraData === 'object') {
            Object.assign(data, extraData);
        }
        // @ai0-audit-ignore-next-line: html-in-js (core template slot capture)
        var rawSlot = rootEl.innerHTML;
        if (!Object.prototype.hasOwnProperty.call(data, 'slot') && rawSlot && rawSlot.trim() !== '') {
            data.slot = rawSlot;
        }
        return data;
    }

    function mountTemplate(tplName, rootEl, extraData) {
        if (!rootEl || typeof document === 'undefined') {
            return false;
        }
        var cleanName = deriveTemplateId(tplName);
        var tpl = findTemplateNode('j0-tpl--' + tplName) || findTemplateNode('j0-tpl--' + cleanName);
        if (!tpl) {
            if (root.j0.logger && typeof root.j0.logger.error === 'function') {
                root.j0.logger.error('[j0:templates] Template not found: j0-tpl--' + tplName);
            }
            return false;
        }

        var fragment = tpl.content.cloneNode(true);
        stripComponentMeta(fragment);
        var tplBases = (root.j0.manifest && root.j0.manifest.tpl_bases) || {};
        var data = collectMountProps(tplName, rootEl, extraData);
        if (typeof root.j0.hydrateFragment === 'function') {
            root.j0.hydrateFragment(fragment, data, tplBases[tplName] || tplBases[cleanName] || './');
        }
        var nested = Array.from(fragment.querySelectorAll('[data-h]'));
        rootEl.replaceWith(fragment);
        nested.forEach(function (nestedEl) {
            if (nestedEl.isConnected) {
                mountTemplate(nestedEl.getAttribute('data-h') || '', nestedEl);
            }
        });
        return true;
    }

    function registerTemplate(id, rawHtml) {
        if (typeof document === 'undefined' || !document.head) {
            return null;
        }
        var tplId = 'j0-tpl--' + deriveTemplateId(id);
        var cleaned = stripServerBlocks(rawHtml);
        var existing = findTemplateNode(tplId);
        if (existing) {
            // @ai0-audit-ignore-next-line: html-in-js (Union Mount higher-layer override into <template>)
            existing.innerHTML = cleaned;
            return existing;
        }
        var tpl = document.createElement('template');
        tpl.setAttribute('id', tplId);
        // @ai0-audit-ignore-next-line: html-in-js (core template registration into <template>)
        tpl.innerHTML = cleaned;
        document.head.appendChild(tpl);
        return tpl;
    }

    function loadTemplates(urls) {
        var list = Array.isArray(urls) ? urls : [];
        return Promise.all(list.map(function (url) {
            return fetch(url)
                .then(function (r) { return r.ok ? r.text() : ''; })
                .then(function (html) {
                    if (!html) {
                        return;
                    }
                    var override = html.match(/data-j0-templateid=["']([^"']+)["']/i);
                    var id = override ? override[1] : deriveTemplateId(url);
                    registerTemplate(id, html);
                })
                .catch(function (err) {
                    if (root.j0.logger && typeof root.j0.logger.warn === 'function') {
                        root.j0.logger.warn('[j0:templates] Failed to load template: ' + url, err);
                    }
                });
        }));
    }

    root.j0.stripComponentMeta = stripComponentMeta;
    root.j0.mountTemplate = mountTemplate;
    root.j0.templates = {
        deriveId: deriveTemplateId,
        stripServerBlocks: stripServerBlocks,
        register: registerTemplate,
        load: loadTemplates,
        mount: mountTemplate,
        hydrate: root.j0.hydrateFragment
    };
})();