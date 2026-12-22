// PATH: ai0/ui/modules/0050-disk-explorer--ui-widget/j0049-disk-menu-render.js
(function () {
    'use strict';

    var root = typeof globalThis !== 'undefined' ? globalThis : {};
    var CLIP_KEY = 'ai0_file_clipboard';

    function makeEl(tag, cls, text) {
        var el = document.createElement(tag);
        if (cls) { el.className = cls; }
        if (typeof text === 'string') { el.textContent = text; }
        return el;
    }

    function readClipboard() {
        if (!root.j0 || !root.j0.vfs || typeof root.j0.vfs.kv !== 'function') { return null; }
        var raw = root.j0.vfs.kv().get(CLIP_KEY, null);
        if (!raw) { return null; }
        try {
            var p = JSON.parse(raw);
            return (p && typeof p.abs === 'string' && p.abs !== '') ? p : null;
        } catch (e) { return null; }
    }

    function writeClipboard(clip) {
        if (!root.j0 || !root.j0.vfs || typeof root.j0.vfs.kv !== 'function') { return; }
        var kv = root.j0.vfs.kv();
        if (!clip) { kv.remove(CLIP_KEY); }
        else { kv.set(CLIP_KEY, JSON.stringify(clip)); }
    }

    function clearDynamicSubmenus() {
        document.querySelectorAll('[data-j0-submenu^="ai0-dyn-"]').forEach(function (el) { el.remove(); });
        if (root.j0 && root.j0.ui && root.j0.ui.menus) { root.j0.ui.menus.closeAll(); }
    }

    function buildMenuHeader(targetMeta) {
        var frag = document.createDocumentFragment();
        var headEl = makeEl('div', 'j0-menu-header');
        headEl.setAttribute('role', 'presentation');
        var icoWrap = makeEl('span', 'j0ui-menu-icon j0ui-icon-mono');
        icoWrap.setAttribute('aria-hidden', 'true');
        if (targetMeta.iconUrl) {
            var img = makeEl('img', 'j0ui-tree-icon');
            img.setAttribute('src', targetMeta.iconUrl);
            img.setAttribute('alt', '');
            icoWrap.appendChild(img);
        } else {
            icoWrap.textContent = targetMeta.icon || '';
        }
        headEl.append(icoWrap, makeEl('span', 'j0-menu-header-label', targetMeta.name));
        var sep = makeEl('div', 'j0ui-menu-divider');
        sep.setAttribute('role', 'separator');
        frag.append(headEl, sep);
        return frag;
    }

    function buildSubmenuEl(subId, act, onSelectSubmenu) {
        var subEl = makeEl('div', 'j0-submenu');
        subEl.setAttribute('role', 'menu');
        subEl.setAttribute('data-j0-submenu', subId);
        subEl.setAttribute('data-j0-hidden', 'true');
        act.submenu.forEach(function (subItem) {
            var sBtn = makeEl('button', 'j0ui-menu-item');
            sBtn.type = 'button';
            sBtn.setAttribute('role', 'menuitem');
            sBtn.setAttribute('data-j0-dyn-action', act.id);
            sBtn.setAttribute('data-j0-dyn-param-key', 'color');
            sBtn.setAttribute('data-j0-dyn-param-val', subItem.value || '');
            var sIco = makeEl('span', 'j0ui-menu-icon');
            var swatch = makeEl('span', 'j0ui-fslabel-swatch');
            swatch.setAttribute('data-j0-swatch-color', subItem.value ? subItem.value : 'none');
            swatch.setAttribute('aria-hidden', 'true');
            sIco.appendChild(swatch);
            sBtn.append(sIco, makeEl('span', '', subItem.label || ''));
            if (subItem.checked) {
                sBtn.appendChild(makeEl('span', 'j0-submenu-check', '\u2713'));
            }
            subEl.appendChild(sBtn);
        });
        subEl.addEventListener('click', onSelectSubmenu);
        return subEl;
    }

    function buildActionButton(act, onSelectSubmenu) {
        var btn = makeEl('button', 'j0ui-menu-item' + (act.danger ? ' j0ui-menu-item--danger' : ''));
        btn.type = 'button';
        btn.setAttribute('role', 'menuitem');
        btn.setAttribute('data-j0-dyn-action', act.id);
        if (act.prompt) { btn.setAttribute('data-j0-dyn-prompt', act.prompt); }
        if (act.confirm) { btn.setAttribute('data-j0-dyn-confirm', act.confirm); }
        var ico = makeEl('span', ('j0ui-menu-icon ' + (act.icon_url ? '' : (act.class || ''))).trim());
        ico.setAttribute('aria-hidden', 'true');
        if (act.icon_url) {
            var img = makeEl('img', 'j0ui-tree-icon');
            img.setAttribute('src', act.icon_url);
            img.setAttribute('alt', '');
            ico.appendChild(img);
        } else {
            ico.textContent = act.icon || '';
        }
        btn.append(ico, makeEl('span', '', act.label || act.id));
        if (act.uses_clipboard) {
            var clip = readClipboard();
            if (clip && clip.name && !clip.used) {
                var clipSpan = makeEl('span', 'j0ui-menu-clip', '(' + clip.name + ')');
                clipSpan.title = clip.name;
                btn.appendChild(clipSpan);
            }
        }
        if (Array.isArray(act.submenu) && act.submenu.length > 0) {
            var subId = 'ai0-dyn-' + act.id;
            btn.classList.add('j0-menu-item--has-submenu');
            btn.removeAttribute('data-j0-dyn-action');
            btn.setAttribute('data-j0-submenu-trigger', subId);
            btn.appendChild(makeEl('span', 'j0-submenu-caret', '\u25B8'));
            document.body.appendChild(buildSubmenuEl(subId, act, onSelectSubmenu));
        }
        return btn;
    }

    function renderDynamicActions(menuEl, actions, targetMeta, onSelectSubmenu) {
        clearDynamicSubmenus();
        while (menuEl.firstChild) { menuEl.removeChild(menuEl.firstChild); }
        if (targetMeta && targetMeta.name) {
            menuEl.appendChild(buildMenuHeader(targetMeta));
        }
        actions.forEach(function (act) {
            if (act.type === 'separator') {
                var div = makeEl('div', 'j0ui-menu-divider');
                div.setAttribute('role', 'separator');
                menuEl.appendChild(div);
                return;
            }
            menuEl.appendChild(buildActionButton(act, onSelectSubmenu));
        });
    }

    var ns = (root.j0 && typeof root.j0.ns === 'function') ? root.j0.ns('ai0.diskMenuRender') : {};
    ns.readClipboard = readClipboard;
    ns.writeClipboard = writeClipboard;
    ns.clearDynamicSubmenus = clearDynamicSubmenus;
    ns.renderDynamicActions = renderDynamicActions;
})();