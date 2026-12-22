/*! j0 compiled */
;
/* === SOURCE: j0010-kernel.js === */
(function () {
    'use strict';

    const root = typeof globalThis !== 'undefined'
        ? globalThis
        : (typeof window !== 'undefined' ? window : (typeof self !== 'undefined' ? self : {}));

    root.j0 = root.j0 || {};
    const j0 = root.j0;

    if (j0.bus && j0.registry) {
        return;
    }

    class EventChannel {
        constructor(name = 'global') {
            this.name = name;
            this._handlers = new Map();
        }

        emit(action, payload = {}) {
            if (j0.QA && j0.bus && j0.bus.schema) {
                const contract = j0.bus.schema[action];
                if (contract) {
                    for (const [key, expectedType] of Object.entries(contract)) {
                        const actualType = typeof payload[key];
                        if (actualType !== expectedType) {
                            const msg = '[j0:bus:schema] Invalid payload on \'' + action + '\': \'' + key + '\' must be \'' + expectedType + '\', got \'' + actualType + '\'.';
                            j0.logger.error(msg);
                            throw new Error(msg);
                        }
                    }
                }
            }

            const set = this._handlers.get(action);
            if (!set || set.size === 0) {
                return;
            }

            new Set(set).forEach((fn) => {
                try {
                    fn(payload);
                } catch (err) {
                    const preview = fn.toString().substring(0, 60) + '...';
                    j0.logger.error('[j0:bus] Handler crash on \'' + this.name + ':' + action + '\' (' + preview + ')', err);
                    if (action !== 'j0:error' && j0.bus) {
                        j0.bus.emit('j0:error', { channel: this.name, action, error: String(err && err.message ? err.message : err) });
                    }
                }
            });
        }

        on(action, handler) {
            if (typeof handler !== 'function') {
                return () => {};
            }
            if (!this._handlers.has(action)) {
                this._handlers.set(action, new Set());
            }
            this._handlers.get(action).add(handler);
            return () => {
                this.off(action, handler);
            };
        }

        off(action, handler) {
            const set = this._handlers.get(action);
            if (!set) {
                return;
            }
            set.delete(handler);
            if (set.size === 0) {
                this._handlers.delete(action);
            }
        }

        once(action, handler) {
            const wrapper = (payload) => {
                this.off(action, wrapper);
                handler(payload);
            };
            return this.on(action, wrapper);
        }
    }

    const MAX_LOG_ENTRIES = 200;
    const logEntries = [];

    function recordLog(level, msg, data) {
        const entry = { level, msg: String(msg), data: data ?? null, ts: Date.now() };
        logEntries.push(entry);
        if (logEntries.length > MAX_LOG_ENTRIES) {
            logEntries.shift();
        }
        if (j0.bus && level !== 'silent') {
            j0.bus.emit('j0:log', { level, msg: entry.msg });
        }
        return entry;
    }

    j0.EventChannel = EventChannel;
    j0.bus = j0.bus || new EventChannel('global');
    j0.bus.schema = j0.bus.schema || {};
    j0.registry = j0.registry || new Map();

    j0.logger = j0.logger || {
        log(msg, data) {
            recordLog('info', msg, data);
            if (j0.QA || j0.env === 'local') {
                console.log('[j0] ' + msg, data ?? '');
            }
        },
        warn(msg, data) {
            recordLog('warn', msg, data);
            console.warn('[j0:warn] ' + msg, data ?? '');
        },
        error(msg, data) {
            recordLog('error', msg, data);
            console.error('[j0:error] ' + msg, data ?? '');
        },
        history() {
            return logEntries.slice();
        },
        clear() {
            logEntries.length = 0;
        }
    };

    j0.register = (name, instance) => {
        j0.registry.set(name, instance);
        j0.bus.emit('j0:module:registered', { name });
        return instance;
    };

    j0.get = (name) => j0.registry.get(name) ?? null;
    j0.has = (name) => j0.registry.has(name);

    j0.bus.schema['j0:module:registered'] = { name: 'string' };
    j0.bus.schema['j0:module:failed'] = { name: 'string', reason: 'string' };
    j0.bus.schema['j0:error'] = { channel: 'string', action: 'string', error: 'string' };
    j0.bus.schema['j0:log'] = { level: 'string', msg: 'string' };
})();
;
/* === SOURCE: j0506-floater.js === */
// PATH: ai0/j0/src/0500-ui-patterns/j0506-floater.js
(function () {
    'use strict';

    const root = typeof globalThis !== 'undefined' ? globalThis : {};
    if (!root.j0 || !root.j0.bus) {
        return;
    }

    const j0 = root.j0;
    j0.ui = j0.ui || {};

    const activeFloaters = new Set();
    const VIEWPORT_MARGIN = 8;
    const TRIGGER_GAP = 4;

    function clampPosition(el, rawX, rawY) {
        const vw = typeof window !== 'undefined' ? window.innerWidth : 1024;
        const vh = typeof window !== 'undefined' ? window.innerHeight : 768;
        const rect = el.getBoundingClientRect();
        const width = rect.width || 180;
        const height = rect.height || 80;

        const maxX = Math.max(VIEWPORT_MARGIN, vw - width - VIEWPORT_MARGIN);
        const maxY = Math.max(VIEWPORT_MARGIN, vh - height - VIEWPORT_MARGIN);

        return {
            x: Math.max(VIEWPORT_MARGIN, Math.min(rawX, maxX)),
            y: Math.max(VIEWPORT_MARGIN, Math.min(rawY, maxY))
        };
    }

    function teleportToBody(el) {
        if (typeof document !== 'undefined' && document.body && el.parentElement !== document.body) {
            document.body.appendChild(el);
        }
    }

    function adaptFor(el, trigger, canFlip) {
        const adapt = j0.ui.floatAdapt;
        if (adapt) {
            adapt.apply(el, trigger);
        }
        return adapt && trigger && canFlip ? adapt.flipY(el, trigger, TRIGGER_GAP, VIEWPORT_MARGIN) : null;
    }

    function closeOne(el) {
        if (!activeFloaters.has(el)) {
            return;
        }
        el.setAttribute('data-j0-hidden', 'true');
        el.setAttribute('data-j0-floater', 'closed');
        activeFloaters.delete(el);
        j0.bus.emit('ui:floater:close', { target: el });
    }

    function isProtected(el, exceptEl, keepAncestors) {
        const pinned = el.getAttribute('data-j0-float-mode') === 'pinned';
        return pinned || el === exceptEl || (Array.isArray(keepAncestors) && keepAncestors.indexOf(el) !== -1);
    }

    function closeAll(exceptEl, keepAncestors) {
        activeFloaters.forEach(function (el) {
            if (isProtected(el, exceptEl, keepAncestors)) {
                return;
            }
            closeOne(el);
        });
    }

    function openAt(el, x, y, opts) {
        if (!el) {
            return;
        }
        j0.bus.emit('ui:dismiss', { source: el, keepAncestors: opts && opts.keepAncestors ? opts.keepAncestors : null });
        teleportToBody(el);
        el.setAttribute('data-j0-hidden', 'false');
        el.setAttribute('data-j0-floater', 'open');

        const trigger = opts && opts.trigger ? opts.trigger : null;
        const flipY = adaptFor(el, trigger, !(opts && opts.noFlip));
        let targetY = flipY === null ? y : flipY;
        const headerEl = el.firstElementChild;
        if (flipY === null && headerEl && headerEl.classList.contains('j0-menu-header')) {
            const padTop = parseFloat(getComputedStyle(el).paddingTop) || 0;
            let offset = padTop + headerEl.getBoundingClientRect().height;
            const nextEl = headerEl.nextElementSibling;
            if (nextEl && nextEl.getAttribute('role') === 'separator') {
                const sepStyle = getComputedStyle(nextEl);
                offset += nextEl.getBoundingClientRect().height
                    + (parseFloat(sepStyle.marginTop) || 0)
                    + (parseFloat(sepStyle.marginBottom) || 0);
            }
            targetY = y - offset;
        }

        const pos = clampPosition(el, x, targetY);
        el.style.setProperty('--j0-float-x', pos.x + 'px');
        el.style.setProperty('--j0-float-y', pos.y + 'px');
        activeFloaters.add(el);
        j0.bus.emit('ui:floater:open', { target: el, trigger: trigger, x: pos.x, y: pos.y });
    }

    function openForTrigger(trigger, el) {
        if (!trigger || !el) {
            return;
        }
        const rect = trigger.getBoundingClientRect();
        openAt(el, rect.left, rect.bottom + TRIGGER_GAP, { trigger: trigger });
    }

    j0.ui.floatAt = openAt;
    j0.ui.floatOpen = openForTrigger;
    j0.ui.floatClose = closeOne;
    j0.ui.floatCloseAll = function () {
        closeAll(null);
    };

    j0.bus.on('ui:dismiss', function (payload) {
        const exceptEl = payload && payload.source ? payload.source : null;
        closeAll(exceptEl, payload && payload.keepAncestors ? payload.keepAncestors : null);
    });

    if (typeof document !== 'undefined') {
        document.addEventListener('click', function (event) {
            const trigger = event.target.closest('[data-j0-float]');
            if (trigger) {
                const targetId = trigger.getAttribute('data-j0-float');
                const panel = targetId ? document.querySelector('[data-j0-float-id="' + targetId + '"]') : null;
                if (panel) {
                    event.preventDefault();
                    if (activeFloaters.has(panel)) {
                        closeAll(null);
                        closeOne(panel);
                    } else {
                        openForTrigger(trigger, panel);
                    }
                }
                return;
            }

            if (activeFloaters.size === 0) {
                return;
            }
            const insideFloater = event.target.closest('[data-j0-floater="open"]');
            if (!insideFloater) {
                j0.bus.emit('ui:dismiss', {});
            }
        });

        document.addEventListener('keydown', function (event) {
            if (event.key === 'Escape' && activeFloaters.size > 0) {
                j0.bus.emit('ui:dismiss', {});
            }
        });
    }

    if (j0.logger && typeof j0.logger.log === 'function') {
        j0.logger.log('[j0ui:Floater] initialized.');
    }
})();
;
/* === SOURCE: j0506b-floater-adapt.js === */
(function () {
    'use strict';

    const root = typeof globalThis !== 'undefined' ? globalThis : {};
    if (typeof document === 'undefined' || !root.j0 || !root.j0.bus) {
        return;
    }

    const j0 = root.j0;
    j0.ui = j0.ui || {};

    const CONTEXT_CLASSES = ['ink-on-paper', 'paper-on-ink', 'accent-on-paper', 'paper-on-accent', 'accent-on-ink', 'ink-on-accent'];
    const CONTEXT_SELECTOR = '.' + CONTEXT_CLASSES.join(', .');
    const DENSITY_SELECTOR = '[data-ipax~="density:compact"], [data-ipax~="density:default"], [data-ipax~="density:mobile"]';
    const copies = new WeakMap();
    const openTargets = new Set();

    function isCopyable(name) {
        return CONTEXT_CLASSES.indexOf(name) !== -1 || name.indexOf('use-') === 0;
    }

    function tokensOf(el) {
        return (el.getAttribute('data-ipax') || '').split(/\s+/).filter(Boolean);
    }

    function isDensity(token) {
        return token.indexOf('density:') === 0;
    }

    function revert(panel) {
        const rec = copies.get(panel);
        if (!rec) {
            return;
        }
        rec.classes.forEach(function (name) {
            panel.classList.remove(name);
        });
        if (rec.ipax === null) {
            panel.removeAttribute('data-ipax');
        } else if (rec.ipax !== undefined) {
            panel.setAttribute('data-ipax', rec.ipax);
        }
        copies.delete(panel);
    }

    function copyContext(panel, source, rec) {
        const ctxEl = source.closest(CONTEXT_SELECTOR);
        const hasOwn = CONTEXT_CLASSES.some(function (name) {
            return panel.classList.contains(name);
        });
        if (!ctxEl || hasOwn) {
            return;
        }
        Array.from(ctxEl.classList).filter(isCopyable).forEach(function (name) {
            panel.classList.add(name);
            rec.classes.push(name);
        });
    }

    function copyDensity(panel, source, rec) {
        const densityEl = source.closest(DENSITY_SELECTOR);
        if (!densityEl || densityEl === document.documentElement || tokensOf(panel).some(isDensity)) {
            return;
        }
        const token = tokensOf(densityEl).find(isDensity);
        if (token) {
            rec.ipax = panel.getAttribute('data-ipax');
            panel.setAttribute('data-ipax', tokensOf(panel).concat(token).join(' '));
        }
    }

    function apply(panel, source) {
        revert(panel);
        if (!source) {
            panel.style.removeProperty('--j0-float-min-width');
            return;
        }
        const rec = { classes: [], ipax: undefined };
        copyContext(panel, source, rec);
        copyDensity(panel, source, rec);
        copies.set(panel, rec);
        panel.style.setProperty('--j0-float-min-width', Math.round(source.getBoundingClientRect().width) + 'px');
    }

    function flipY(panel, trigger, gap, margin) {
        const vh = root.innerHeight || document.documentElement.clientHeight;
        const tRect = trigger.getBoundingClientRect();
        const height = panel.getBoundingClientRect().height;
        const above = tRect.top - gap - height;
        const fitsBelow = tRect.bottom + gap + height <= vh - margin;
        if (fitsBelow || above < margin) {
            return null;
        }
        return above;
    }

    function closeIfOpen(event) {
        if (openTargets.size === 0) {
            return;
        }
        const target = event.target;
        if (target && target.nodeType === 1 && target.closest('[data-j0-floater="open"]')) {
            return;
        }
        if (typeof j0.ui.floatCloseAll === 'function') {
            j0.ui.floatCloseAll();
        }
    }

    j0.bus.on('ui:floater:open', function (payload) {
        if (payload && payload.target) {
            openTargets.add(payload.target);
        }
    });

    j0.bus.on('ui:floater:close', function (payload) {
        if (!payload || !payload.target) {
            return;
        }
        openTargets.delete(payload.target);
        if (payload.target.getAttribute('data-j0-floater') !== 'open') {
            revert(payload.target);
        }
    });

    document.addEventListener('scroll', closeIfOpen, { capture: true, passive: true });
    root.addEventListener('resize', closeIfOpen);

    j0.ui.floatAdapt = {
        apply: apply,
        revert: revert,
        flipY: flipY
    };
})();
;
/* === SOURCE: j0004-j0-menu-keys.js === */
(function () {
    'use strict';

    const root = typeof globalThis !== 'undefined' ? globalThis : {};
    if (typeof document === 'undefined' || !root.j0 || !root.j0.bus) {
        return;
    }

    const j0 = root.j0;
    const PANEL_SEL = '[role="menu"], [role="listbox"]';
    const ITEM_SEL = '[role="menuitem"], [role="menuitemcheckbox"], [role="menuitemradio"], [role="option"]';
    const TRIGGER_SEL = '[aria-haspopup="menu"], [aria-haspopup="listbox"], [data-j0-dropdown-trigger], [data-j0-float]';
    const FREE_KEY_SEL = 'input, textarea, select, [contenteditable="true"], [data-j0-free-keys]';
    const TYPEAHEAD_MS = 500;
    const triggers = new WeakMap();
    const pendingFocus = new WeakMap();
    let typeBuffer = '';
    let typeTimer = null;

    function closestPanel(node) {
        return node && node.closest ? node.closest(PANEL_SEL) : null;
    }

    function closestStrip(node, panel) {
        const strip = node && node.closest ? node.closest('.j0-menu-strip') : null;
        return strip && closestPanel(strip) === panel ? strip : null;
    }

    function isFreeKeyTarget(node) {
        return Boolean(node && node.closest && node.closest(FREE_KEY_SEL));
    }

    function ownItems(panel) {
        return Array.from(panel.querySelectorAll(ITEM_SEL)).filter(function (el) {
            return closestPanel(el) === panel;
        });
    }

    function enabledItems(panel) {
        return ownItems(panel).filter(function (el) {
            return el.getAttribute('aria-disabled') !== 'true';
        });
    }

    function isSelected(el) {
        return el.getAttribute('aria-selected') === 'true' || el.getAttribute('data-j0-selected') === 'true';
    }

    function focusItem(panel, item, scroll) {
        ownItems(panel).forEach(function (el) {
            el.setAttribute('tabindex', el === item ? '0' : '-1');
        });
        item.focus({ preventScroll: !scroll });
    }

    function onOpen(payload) {
        const panel = payload && payload.target;
        if (!panel || !panel.matches(PANEL_SEL) || panel.hasAttribute('data-j0-submenu')) {
            return;
        }
        const trigger = payload.trigger || null;
        const list = enabledItems(panel);
        const wantsLast = Boolean(trigger) && pendingFocus.get(trigger) === 'last';
        if (trigger) {
            triggers.set(panel, trigger);
            trigger.setAttribute('aria-expanded', 'true');
            pendingFocus.delete(trigger);
        }
        const target = wantsLast ? list[list.length - 1] : (list.find(isSelected) || list[0]);
        if (target) {
            focusItem(panel, target, true);
        }
    }

    function onClose(payload) {
        const panel = payload && payload.target;
        const trigger = panel ? triggers.get(panel) : null;
        if (!trigger) {
            return;
        }
        triggers.delete(panel);
        trigger.setAttribute('aria-expanded', 'false');
        const active = document.activeElement;
        if (active && active.closest && active.closest('[data-j0-floater]')) {
            trigger.focus();
        }
    }

    function typeahead(key, list) {
        typeBuffer += key.toLowerCase();
        clearTimeout(typeTimer);
        typeTimer = setTimeout(function () {
            typeBuffer = '';
        }, TYPEAHEAD_MS);
        const start = Math.max(0, list.indexOf(document.activeElement)) + (typeBuffer.length === 1 ? 1 : 0);
        for (let i = 0; i < list.length; i += 1) {
            const candidate = list[(start + i) % list.length];
            if (candidate.textContent.trim().toLowerCase().indexOf(typeBuffer) === 0) {
                return candidate;
            }
        }
        return null;
    }

    function stripStep(key, panel, list) {
        const strip = closestStrip(document.activeElement, panel);
        if (!strip || (key !== 'ArrowLeft' && key !== 'ArrowRight')) {
            return null;
        }
        const items = list.filter(function (el) {
            return closestStrip(el, panel) === strip;
        });
        const idx = items.indexOf(document.activeElement);
        if (idx < 0 || items.length < 2) {
            return null;
        }
        const delta = key === 'ArrowRight' ? 1 : -1;
        return items[(idx + delta + items.length) % items.length];
    }

    function verticalStep(key, panel, list) {
        const rows = [];
        const seen = new Set();
        list.forEach(function (el) {
            const s = closestStrip(el, panel);
            if (!s) {
                rows.push({ strip: null, el: el });
            } else if (!seen.has(s)) {
                seen.add(s);
                rows.push({ strip: s, el: el });
            }
        });
        const active = document.activeElement;
        const activeStrip = closestStrip(active, panel);
        const idx = rows.findIndex(function (r) {
            return activeStrip ? r.strip === activeStrip : r.el === active;
        });
        const last = rows.length - 1;
        return key === 'ArrowDown' ? rows[idx < last ? idx + 1 : 0].el : rows[idx > 0 ? idx - 1 : last].el;
    }

    function nextItem(event, panel, list) {
        if (list.length === 0) {
            return null;
        }
        const horiz = stripStep(event.key, panel, list);
        if (horiz) {
            return horiz;
        }
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            return verticalStep(event.key, panel, list);
        }
        if (event.key === 'Home') {
            return list[0];
        }
        if (event.key === 'End') {
            return list[list.length - 1];
        }
        const isChar = event.key.length === 1 && event.key !== ' ' && !event.ctrlKey && !event.metaKey && !event.altKey;
        return isChar ? typeahead(event.key, list) : null;
    }

    function onPanelKey(event, panel) {
        if (event.key === 'Escape' && !panel.hasAttribute('data-j0-submenu')) {
            if (panel.getAttribute('data-j0-float-mode') !== 'pinned') {
                event.preventDefault();
                j0.ui.floatCloseAll();
            }
            return;
        }
        if (isFreeKeyTarget(event.target)) {
            return;
        }
        if (event.key === 'Tab') {
            j0.ui.floatCloseAll();
            return;
        }
        const next = nextItem(event, panel, enabledItems(panel));
        if (next) {
            event.preventDefault();
            event.stopPropagation();
            focusItem(panel, next, true);
        }
    }

    document.addEventListener('keydown', function (event) {
        const panel = closestPanel(event.target);
        if (panel && panel.getAttribute('data-j0-floater') === 'open') {
            onPanelKey(event, panel);
            return;
        }
        const trigger = event.target.closest ? event.target.closest(TRIGGER_SEL) : null;
        const isArrow = event.key === 'ArrowDown' || event.key === 'ArrowUp';
        if (!panel && trigger && isArrow && trigger.getAttribute('aria-expanded') !== 'true') {
            event.preventDefault();
            pendingFocus.set(trigger, event.key === 'ArrowUp' ? 'last' : 'first');
            trigger.click();
        }
    }, true);

    document.addEventListener('pointerover', function (event) {
        const item = event.target.closest ? event.target.closest(ITEM_SEL) : null;
        const panel = item ? closestPanel(item) : null;
        if (panel && panel.getAttribute('data-j0-floater') === 'open' && event.pointerType === 'mouse' && item.getAttribute('aria-disabled') !== 'true') {
            focusItem(panel, item, false);
        }
    });

    j0.bus.on('ui:floater:open', onOpen);
    j0.bus.on('ui:floater:close', onClose);
})();
;
/* === SOURCE: j0005-j0-dropdowns.js === */
(function () {
    'use strict';

    const root = typeof globalThis !== 'undefined' ? globalThis : {};
    if (typeof document === 'undefined' || !root.j0 || !root.j0.bus) {
        return;
    }

    const j0 = root.j0;
    const OPTION_SEL = '[data-j0-dropdown-option]';
    let wasOpenOnCapture = false;

    function panelFor(trigger) {
        const key = trigger.getAttribute('data-j0-dropdown-trigger') || '';
        return key ? document.querySelector('[data-j0-dropdown-menu="' + key + '"]') : null;
    }

    function triggerFor(panel) {
        const key = panel.getAttribute('data-j0-dropdown-menu') || '';
        return key ? document.querySelector('[data-j0-dropdown-trigger="' + key + '"]') : null;
    }

    function isOpen(panel) {
        return Boolean(panel) && panel.getAttribute('data-j0-floater') === 'open';
    }

    function setSelected(option, on) {
        option.setAttribute('aria-selected', on ? 'true' : 'false');
        option.setAttribute('data-j0-selected', on ? 'true' : 'false');
    }

    function selectedOptions(panel) {
        return Array.from(panel.querySelectorAll(OPTION_SEL)).filter(function (option) {
            return option.getAttribute('data-j0-selected') === 'true';
        });
    }

    function ensureAria(trigger, panel) {
        if (!trigger.getAttribute('aria-haspopup')) {
            trigger.setAttribute('aria-haspopup', 'listbox');
        }
        if (!panel.getAttribute('role')) {
            panel.setAttribute('role', 'listbox');
        }
        panel.querySelectorAll(OPTION_SEL).forEach(function (option) {
            option.setAttribute('role', 'option');
            setSelected(option, option.getAttribute('data-j0-selected') === 'true');
        });
    }

    function optionText(option) {
        const label = option.querySelector('.j0-dropdown-label');
        return (label || option).textContent.trim();
    }

    function syncLabel(trigger, panel) {
        const label = trigger ? trigger.querySelector('.j0-dropdown-label') : null;
        if (!label || !trigger.hasAttribute('data-j0-dropdown-sync')) {
            return;
        }
        const texts = selectedOptions(panel).map(optionText);
        const placeholder = trigger.getAttribute('data-j0-placeholder') || '';
        label.textContent = texts.length > 0 ? texts.join(', ') : placeholder;
    }

    function onTrigger(event, trigger) {
        event.preventDefault();
        if (trigger.getAttribute('aria-disabled') === 'true') {
            return;
        }
        const panel = panelFor(trigger);
        if (!panel) {
            return;
        }
        if (wasOpenOnCapture) {
            j0.ui.floatCloseAll();
            return;
        }
        ensureAria(trigger, panel);
        j0.ui.floatOpen(trigger, panel);
    }

    function onOption(option) {
        const panel = option.closest('[data-j0-dropdown-menu]');
        if (!panel || option.getAttribute('aria-disabled') === 'true') {
            return;
        }
        const multi = panel.getAttribute('aria-multiselectable') === 'true';
        panel.querySelectorAll(OPTION_SEL).forEach(function (el) {
            if (multi && el === option) {
                setSelected(el, el.getAttribute('data-j0-selected') !== 'true');
            } else if (!multi) {
                setSelected(el, el === option);
            }
        });
        syncLabel(triggerFor(panel), panel);
        j0.bus.emit('j0:dropdown:change', {
            id: panel.getAttribute('data-j0-dropdown-menu') || '',
            value: option.getAttribute('data-j0-value') || '',
            href: option.getAttribute('data-j0-href') || '',
            values: selectedOptions(panel).map(function (el) {
                return el.getAttribute('data-j0-value') || '';
            })
        });
        if (!multi) {
            j0.ui.floatCloseAll();
        }
    }

    document.addEventListener('click', function (event) {
        const trigger = event.target.closest('[data-j0-dropdown-trigger]');
        wasOpenOnCapture = trigger ? isOpen(panelFor(trigger)) : false;
    }, true);

    document.addEventListener('click', function (event) {
        const trigger = event.target.closest('[data-j0-dropdown-trigger]');
        const option = event.target.closest(OPTION_SEL);
        if (trigger) {
            onTrigger(event, trigger);
        } else if (option) {
            onOption(option);
        }
    });
})();
;
/* === SOURCE: j0008-j0-submenu-geom.js === */
(function () {
    'use strict';

    const root = typeof globalThis !== 'undefined' ? globalThis : {};
    if (typeof document === 'undefined' || !root.j0 || !root.j0.bus) {
        return;
    }

    const j0 = root.j0;
    j0.ui = j0.ui || {};

    const CLIP_PROP = '--j0-safezone-clip';
    const APEX_OFFSET = 10;
    const ZONE_PAD = 4;
    const MIN_ADVANCE = 3;
    const POINTER_FRESH_MS = 250;
    const pointer = { x: 0, y: 0, t: -Infinity };
    let pairs = [];

    function isNaiveMode(sub) {
        return sub.getAttribute('data-j0-safezone') === 'off';
    }

    function pointInTriangle(px, py, ax, ay, bx, by, cx, cy) {
        const d1 = (px - bx) * (ay - by) - (ax - bx) * (py - by);
        const d2 = (px - cx) * (by - cy) - (bx - cx) * (py - cy);
        const d3 = (px - ax) * (cy - ay) - (cx - ax) * (py - ay);
        const hasNeg = d1 < 0 || d2 < 0 || d3 < 0;
        const hasPos = d1 > 0 || d2 > 0 || d3 > 0;
        return !(hasNeg && hasPos);
    }

    function updateClip(pair, px, py) {
        if (isNaiveMode(pair.sub)) {
            pair.geom = null;
            pair.sub.style.removeProperty(CLIP_PROP);
            return;
        }
        const rect = pair.sub.getBoundingClientRect();
        const isRight = rect.left >= px;
        const cornerX = Math.round(isRight ? rect.left : rect.right);
        const apexX = Math.round(isRight ? px - APEX_OFFSET : px + APEX_OFFSET);
        const apexY = Math.round(py);
        const topY = Math.round(rect.top - ZONE_PAD);
        const bottomY = Math.round(rect.bottom + ZONE_PAD);
        pair.geom = { isRight: isRight, originX: px, apexX: apexX, apexY: apexY, cornerX: cornerX, topY: topY, bottomY: bottomY };
        const points = [apexX + 'px ' + apexY + 'px', cornerX + 'px ' + topY + 'px', cornerX + 'px ' + bottomY + 'px'];
        pair.sub.style.setProperty(CLIP_PROP, 'polygon(' + points.join(', ') + ')');
    }

    function inZone(pair, px, py) {
        const g = pair.geom;
        if (!g || isNaiveMode(pair.sub)) {
            return false;
        }
        const advancing = g.isRight ? (px - g.originX >= MIN_ADVANCE) : (g.originX - px >= MIN_ADVANCE);
        return advancing && pointInTriangle(px, py, g.apexX, g.apexY, g.cornerX, g.topY, g.cornerX, g.bottomY);
    }

    j0.ui.inSubmenuSafeZone = function (px, py, sub) {
        return pairs.some(function (pair) {
            return (!sub || pair.sub === sub) && inZone(pair, px, py);
        });
    };

    j0.bus.on('ui:floater:open', function (payload) {
        const sub = payload && payload.target;
        if (!sub || !sub.hasAttribute('data-j0-submenu') || !payload.trigger) {
            return;
        }
        pairs = pairs.filter(function (pair) {
            return pair.sub !== sub;
        });
        const pair = { sub: sub, trigger: payload.trigger, geom: null };
        pairs.push(pair);
        if (performance.now() - pointer.t < POINTER_FRESH_MS) {
            updateClip(pair, pointer.x, pointer.y);
        } else {
            sub.style.removeProperty(CLIP_PROP);
        }
    });

    j0.bus.on('ui:floater:close', function (payload) {
        const sub = payload && payload.target;
        if (sub && pairs.some(function (pair) { return pair.sub === sub; })) {
            sub.style.removeProperty(CLIP_PROP);
            pairs = pairs.filter(function (pair) {
                return pair.sub !== sub;
            });
        }
    });

    document.addEventListener('pointermove', function (event) {
        pointer.x = event.clientX;
        pointer.y = event.clientY;
        pointer.t = performance.now();
        pairs.forEach(function (pair) {
            if (pair.trigger.contains(event.target) && pair.sub.getAttribute('data-j0-hidden') === 'false') {
                updateClip(pair, pointer.x, pointer.y);
            }
        });
    }, { capture: true, passive: true });
})();
;
/* === SOURCE: j0010-j0-menus.js === */
(function () {
    'use strict';

    const root = typeof globalThis !== 'undefined' ? globalThis : {};
    if (typeof document === 'undefined' || !root.j0 || !root.j0.bus) {
        return;
    }

    const j0 = root.j0;

    const ITEM_SEL = '[role^="menuitem"]';
    const OPEN_DELAY_MS = 75;
    const SIBLING_CLOSE_MS = 120;
    const OUTSIDE_CLOSE_MS = 180;
    const SUBMENU_OVERLAP = 2;
    const SUBMENU_ALIGN = 4;
    let stack = [];
    let openTimer = null;
    let closeTimer = null;
    let closeDepth = 0;

    function clearTimers() {
        clearTimeout(openTimer);
        clearTimeout(closeTimer);
        closeTimer = null;
    }

    function isOpen(el) {
        return el.getAttribute('data-j0-floater') === 'open';
    }

    function truncate(depth, restoreFocus) {
        const closing = stack.slice(depth);
        const lostFocus = restoreFocus && closing.some(function (entry) {
            return entry.submenu.contains(document.activeElement);
        });
        stack = stack.slice(0, depth);
        closing.reverse().forEach(function (entry) {
            entry.trigger.setAttribute('aria-expanded', 'false');
            j0.ui.floatClose(entry.submenu);
        });
        if (lostFocus) {
            closing[closing.length - 1].trigger.focus();
        }
    }

    function placeSubmenu(trigger, submenu, parent) {
        const rect = trigger.getBoundingClientRect();
        const chain = [stack.length > 0 ? stack[0].parent : parent].concat(stack.map(function (entry) {
            return entry.submenu;
        }));
        const opts = { trigger: trigger, keepAncestors: chain.filter(isOpen), noFlip: true };
        j0.ui.floatAt(submenu, rect.right - SUBMENU_OVERLAP, rect.top - SUBMENU_ALIGN, opts);
        const placed = submenu.getBoundingClientRect();
        if (placed.left < rect.right - SUBMENU_OVERLAP - 1) {
            j0.ui.floatAt(submenu, rect.left - placed.width + SUBMENU_OVERLAP, rect.top - SUBMENU_ALIGN, opts);
        }
    }

    function openSubmenu(trigger, byKeyboard) {
        const key = trigger.getAttribute('data-j0-submenu-trigger') || '';
        const submenu = key ? document.querySelector('[data-j0-submenu="' + key + '"]') : null;
        const parent = trigger.closest('[role="menu"]');
        if (!submenu || !parent) {
            return;
        }
        const level = stack.findIndex(function (entry) {
            return entry.submenu === parent;
        }) + 1;
        clearTimers();
        if (!stack[level] || stack[level].submenu !== submenu) {
            truncate(level, false);
            placeSubmenu(trigger, submenu, parent);
            stack.push({ trigger: trigger, submenu: submenu, parent: parent });
            trigger.setAttribute('aria-haspopup', 'menu');
            trigger.setAttribute('aria-expanded', 'true');
        }
        const first = byKeyboard ? submenu.querySelector('[role^="menuitem"]:not([aria-disabled="true"])') : null;
        if (first) {
            first.focus();
        }
    }

    function withinEntry(entry, event) {
        const inSafe = typeof j0.ui.inSubmenuSafeZone === 'function'
            && j0.ui.inSubmenuSafeZone(event.clientX, event.clientY, entry.submenu);
        return entry.trigger.contains(event.target) || entry.submenu.contains(event.target) || inSafe;
    }

    document.addEventListener('click', function (event) {
        const trigger = event.target.closest('[data-j0-submenu-trigger]');
        if (trigger) {
            event.preventDefault();
            openSubmenu(trigger, event.detail === 0);
        }
    });

    document.addEventListener('pointerover', function (event) {
        const trigger = event.target.closest('[data-j0-submenu-trigger]');
        if (!trigger || event.pointerType === 'touch') {
            return;
        }
        clearTimers();
        if (!stack.some(function (entry) { return entry.trigger === trigger; })) {
            openTimer = setTimeout(function () {
                openSubmenu(trigger, false);
            }, OPEN_DELAY_MS);
        }
    });

    document.addEventListener('pointermove', function (event) {
        if (stack.length === 0) {
            return;
        }
        const keep = stack.reduce(function (acc, entry, index) {
            return withinEntry(entry, event) ? index + 1 : acc;
        }, 0);
        if (keep === stack.length) {
            clearTimeout(closeTimer);
            closeTimer = null;
            return;
        }
        closeDepth = keep;
        if (!closeTimer) {
            const first = stack[keep];
            const naive = first.submenu.getAttribute('data-j0-safezone') === 'off';
            const delay = naive ? 0 : (first.parent.contains(event.target) ? SIBLING_CLOSE_MS : OUTSIDE_CLOSE_MS);
            closeTimer = setTimeout(function () {
                closeTimer = null;
                truncate(closeDepth, true);
            }, delay);
        }
    }, { capture: true, passive: true });

    document.addEventListener('keydown', function (event) {
        const item = event.target.closest ? event.target.closest(ITEM_SEL) : null;
        const panel = item ? item.closest('[role="menu"]') : null;
        const level = panel ? stack.findIndex(function (entry) { return entry.submenu === panel; }) : -1;
        if (item && event.key === 'ArrowRight' && item.hasAttribute('data-j0-submenu-trigger')) {
            event.preventDefault();
            openSubmenu(item, true);
        } else if (level !== -1 && (event.key === 'ArrowLeft' || event.key === 'Escape')) {
            event.preventDefault();
            event.stopPropagation();
            const trigger = stack[level].trigger;
            truncate(level, false);
            trigger.focus();
        }
    }, true);

    j0.bus.on('ui:floater:close', function (payload) {
        const target = payload && payload.target;
        const index = stack.findIndex(function (entry) {
            return entry.submenu === target || entry.parent === target;
        });
        if (index !== -1) {
            clearTimers();
            truncate(index, false);
        }
    });
})();
;
/* === SOURCE: j0012-j0-menu-items.js === */
(function () {
    'use strict';

    const root = typeof globalThis !== 'undefined' ? globalThis : {};
    if (typeof document === 'undefined' || !root.j0 || !root.j0.bus) {
        return;
    }

    const j0 = root.j0;
    j0.ui = j0.ui || {};

    const ITEM_SEL = '[role^="menuitem"]';
    const ACT_SEL = '[role^="menuitem"], [data-j0-dropdown-option]';
    const TRIG_SEL = '[data-j0-dropdown-trigger], [data-j0-float]';
    const HOLD_MS = 250;
    let dragOpen = false;
    let downAt = 0;
    let suppressTrigger = null;
    let altHeld = false;

    function panelForTrigger(trigger) {
        const dd = trigger.getAttribute('data-j0-dropdown-trigger');
        if (dd) { return document.querySelector('[data-j0-dropdown-menu="' + dd + '"]'); }
        const fl = trigger.getAttribute('data-j0-float');
        return fl ? document.querySelector('[data-j0-float-id="' + fl + '"]') : null;
    }

    function applyAltLabels(scope, on) {
        scope.querySelectorAll('[data-j0-alt-label]').forEach(function (el) {
            if (on) {
                if (!el.hasAttribute('data-j0-orig-label')) {
                    el.setAttribute('data-j0-orig-label', el.textContent);
                }
                el.textContent = el.getAttribute('data-j0-alt-label');
                el.setAttribute('data-j0-alt-active', 'true');
            } else if (el.hasAttribute('data-j0-orig-label')) {
                el.textContent = el.getAttribute('data-j0-orig-label');
                el.removeAttribute('data-j0-orig-label');
                el.removeAttribute('data-j0-alt-active');
            }
        });
    }

    function syncAllAlt(on) {
        altHeld = on;
        document.querySelectorAll('[data-j0-floater="open"]').forEach(function (panel) {
            applyAltLabels(panel, on);
        });
    }

    function setChecked(item) {
        const role = item.getAttribute('role');
        if (role === 'menuitemcheckbox') {
            item.setAttribute('aria-checked', item.getAttribute('aria-checked') === 'true' ? 'false' : 'true');
        } else if (role === 'menuitemradio') {
            const scope = item.closest('[role="group"]') || item.closest('[role="menu"]');
            scope.querySelectorAll('[role="menuitemradio"]').forEach(function (el) {
                el.setAttribute('aria-checked', el === item ? 'true' : 'false');
            });
        }
    }

    function activate(item) {
        const menu = item.closest('[role="menu"]');
        if (!menu || item.getAttribute('aria-disabled') === 'true') {
            return;
        }
        setChecked(item);
        j0.bus.emit('j0:menu:action', {
            id: menu.getAttribute('data-j0-submenu') || menu.getAttribute('data-j0-float-id') || '',
            value: item.getAttribute('data-j0-value') || '',
            checked: item.getAttribute('aria-checked'),
            alt: altHeld
        });
        if (!item.hasAttribute('data-j0-stay-open') && menu.getAttribute('data-j0-float-mode') !== 'pinned') {
            j0.ui.floatCloseAll();
        }
    }

    document.addEventListener('pointerdown', function (event) {
        if (event.button !== 0 || event.pointerType === 'touch') {
            return;
        }
        const trigger = event.target.closest ? event.target.closest(TRIG_SEL) : null;
        if (!trigger || trigger.getAttribute('aria-disabled') === 'true' || trigger.closest('[role="menu"], [role="listbox"]')) {
            return;
        }
        const panel = panelForTrigger(trigger);
        if (!panel || panel.getAttribute('data-j0-floater') === 'open') {
            return;
        }
        trigger.click();
        if (panel.getAttribute('data-j0-floater') === 'open') {
            dragOpen = true;
            downAt = Date.now();
            suppressTrigger = trigger;
        }
    });

    document.addEventListener('pointerup', function (event) {
        if (!dragOpen) {
            return;
        }
        dragOpen = false;
        const item = event.target.closest ? event.target.closest(ACT_SEL) : null;
        if (item && !item.hasAttribute('data-j0-submenu-trigger') && item.getAttribute('aria-disabled') !== 'true') {
            suppressTrigger = null;
            item.click();
            return;
        }
        const held = Date.now() - downAt >= HOLD_MS;
        const onTrigger = event.target.closest && event.target.closest(TRIG_SEL) === suppressTrigger;
        if (held) {
            j0.ui.floatCloseAll();
        }
        if (!onTrigger) {
            suppressTrigger = null;
        }
    });

    document.addEventListener('click', function (event) {
        if (suppressTrigger && event.target.closest && event.target.closest(TRIG_SEL) === suppressTrigger) {
            event.preventDefault();
            event.stopImmediatePropagation();
            suppressTrigger = null;
            return;
        }
        const item = event.target.closest(ITEM_SEL);
        if (item && !event.target.closest('[data-j0-submenu-trigger], [data-j0-section-toggle]')) {
            activate(item);
        }
    }, true);

    document.addEventListener('keydown', function (e) { if (e.key === 'Alt' && !altHeld) { syncAllAlt(true); } });
    document.addEventListener('keyup', function (e) { if (e.key === 'Alt' && altHeld) { syncAllAlt(false); } });
    window.addEventListener('blur', function () {
        dragOpen = false;
        suppressTrigger = null;
        if (altHeld) { syncAllAlt(false); }
    });
    j0.bus.on('ui:floater:open', function (p) { if (altHeld && p && p.target) { applyAltLabels(p.target, true); } });
    j0.bus.on('ui:floater:close', function (p) { if (p && p.target) { applyAltLabels(p.target, false); } });

    j0.ui.menus = {
        closeAll: function () {
            j0.ui.floatCloseAll();
        }
    };
})();
;
/* === SOURCE: j0014-j0-list-sections.js === */
(function () {
    'use strict';

    const root = typeof globalThis !== 'undefined' ? globalThis : {};
    if (typeof document === 'undefined' || !root.j0 || !root.j0.bus) {
        return;
    }

    const j0 = root.j0;
    const SCOPE_SEL = '.j0-menu, .j0-submenu, .j0-dropdown-menu, .j0-list';

    function toggleSection(btn) {
        const key = btn.getAttribute('data-j0-section-toggle') || '';
        if (!key) {
            return;
        }
        const scope = btn.closest(SCOPE_SEL) || document;
        const section = scope.querySelector('[data-j0-section="' + key + '"]');
        if (!section) {
            return;
        }
        const expanded = btn.getAttribute('aria-expanded') !== 'true';
        btn.setAttribute('aria-expanded', expanded ? 'true' : 'false');
        if (expanded) {
            section.removeAttribute('data-j0-hidden');
        } else {
            section.setAttribute('data-j0-hidden', 'true');
        }
        j0.bus.emit('j0:list:section-toggle', { id: key, expanded: expanded });
    }

    document.addEventListener('click', function (event) {
        const btn = event.target.closest ? event.target.closest('[data-j0-section-toggle]') : null;
        if (btn && btn.getAttribute('aria-disabled') !== 'true') {
            event.preventDefault();
            toggleSection(btn);
        }
    });
})();
;
/* === SOURCE: j0010-example-shell.js === */
// PATH: j0/examples/_shared/j0010-example-shell.js
(function () {
    'use strict';

    if (typeof document === 'undefined') {
        return;
    }

    document.addEventListener('click', function (event) {
        const btn = event.target.closest('[data-j0-demo-theme-toggle]');
        if (!btn) {
            return;
        }
        const rootEl = document.documentElement;
        const cur = rootEl.getAttribute('data-ipax') || 'mode:light';
        const next = cur.includes('mode:dark') ? 'mode:light' : 'mode:dark';
        rootEl.setAttribute('data-ipax', next);
        if (globalThis.j0 && globalThis.j0.bus && typeof globalThis.j0.bus.emit === 'function') {
            globalThis.j0.bus.emit('j0:demo:theme-changed', { mode: next });
        }
    });
})();
;
/* === SOURCE: j0010-demo-tognazzini.js === */
// PATH: j0/examples/05-tognazzini-menu/j0010-demo-tognazzini.js
(function () {
    'use strict';

    const root = typeof globalThis !== 'undefined' ? globalThis : {};
    if (typeof document === 'undefined') {
        return;
    }

    const statusEl = document.querySelector('[data-demo-status]');
    const safeToggle = document.querySelector('[data-demo-safezone-toggle]');
    const naiveMenu = document.querySelector('[data-demo-naive-menu]');
    const naiveSub = document.querySelector('[data-demo-naive-sub]');
    const ctxMenu = document.querySelector('[data-demo-ctx-menu]');

    function setStatus(text) {
        if (statusEl) {
            statusEl.textContent = text;
        }
    }

    if (safeToggle) {
        safeToggle.addEventListener('change', function () {
            document.documentElement.setAttribute(
                'data-demo-show-safezone',
                safeToggle.checked ? 'true' : 'false'
            );
        });
    }

    if (root.j0 && root.j0.bus && typeof root.j0.bus.on === 'function') {
        root.j0.bus.on('j0:demo:theme-changed', function (payload) {
            setStatus('Theme switched to: ' + (payload && payload.mode ? payload.mode : ''));
        });
    }

    // Naive Hover Menu (NO Safe-Triangle): crossing any sibling immediately kills the submenu
    if (naiveMenu && naiveSub) {
        naiveMenu.addEventListener('pointerover', function (event) {
            const item = event.target.closest('[role="menuitem"]');
            if (!item) {
                return;
            }
            if (item.hasAttribute('data-demo-naive-trigger')) {
                naiveSub.setAttribute('data-j0-hidden', 'false');
            } else {
                naiveSub.setAttribute('data-j0-hidden', 'true');
            }
        });

        const naiveStage = naiveMenu.closest('[data-demo-naive-stage]');
        if (naiveStage) {
            naiveStage.addEventListener('pointerleave', function () {
                naiveSub.setAttribute('data-j0-hidden', 'true');
            });
        }
    }

    // Context menu anywhere on screen (Right-Click or Ctrl+Click)
    function openFloatingDemo(x, y) {
        if (!ctxMenu) {
            return;
        }
        if (root.j0 && root.j0.ui && typeof root.j0.ui.floatAt === 'function') {
            root.j0.ui.floatAt(ctxMenu, x, y);
        } else {
            ctxMenu.style.setProperty('--j0-float-x', Math.round(x) + 'px');
            ctxMenu.style.setProperty('--j0-float-y', Math.round(y) + 'px');
            ctxMenu.setAttribute('data-j0-hidden', 'false');
        }
        setStatus('Context menu opened at (' + Math.round(x) + ', ' + Math.round(y) + ')');
    }

    document.addEventListener('contextmenu', function (event) {
        event.preventDefault();
        openFloatingDemo(event.clientX, event.clientY);
    });

    document.addEventListener('click', function (event) {
        if (event.ctrlKey) {
            event.preventDefault();
            openFloatingDemo(event.clientX, event.clientY);
            return;
        }

        const leaf = event.target.closest('[data-demo-leaf]');
        if (leaf) {
            setStatus('Selected: ' + leaf.getAttribute('data-demo-leaf'));
            if (ctxMenu) {
                ctxMenu.setAttribute('data-j0-hidden', 'true');
            }
            if (root.j0 && root.j0.ui && root.j0.ui.menus) {
                root.j0.ui.menus.closeAll();
            }
            return;
        }

        if (ctxMenu && !ctxMenu.contains(event.target) && !event.target.closest('[data-j0-submenu]')) {
            ctxMenu.setAttribute('data-j0-hidden', 'true');
        }
    });

    document.addEventListener('keydown', function (event) {
        if (event.key === 'Escape' && ctxMenu) {
            ctxMenu.setAttribute('data-j0-hidden', 'true');
        }
    });
})();
