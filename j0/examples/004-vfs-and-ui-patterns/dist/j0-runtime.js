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
/* === SOURCE: j0100-vfs-remote.js === */
// PATH: ai0/j0/src/vfs--remote/j0010-vfs-remote.js
(function () {
    'use strict';

    if (!globalThis.j0 || !globalThis.j0.vfs || !globalThis.j0.bus) {
        return;
    }

    const j0 = globalThis.j0;
    const vfs = j0.vfs;

    const remoteConfig = {
        endpoint: '/api/vfs',
        headers: {}
    };

    let sessionContext = null;

    j0.bus.schema['j0:vfs:syncing'] = { collection: 'string' };
    j0.bus.schema['j0:vfs:synced'] = { collection: 'string', count: 'number' };
    j0.bus.schema['j0:vfs:sync-error'] = { message: 'string' };

    async function apiRequest(path, options = {}) {
        const headers = Object.assign(
            { 'Content-Type': 'application/json' },
            remoteConfig.headers,
            sessionContext && sessionContext.token ? { Authorization: `Bearer ${sessionContext.token}` } : {},
            options.headers || {}
        );
        const res = await fetch(remoteConfig.endpoint.replace(/\/+$/, '') + path, Object.assign({}, options, {
            credentials: 'same-origin',
            headers
        }));
        if (!res.ok) {
            throw new Error(`VFS remote HTTP ${res.status}`);
        }
        return res.json();
    }

    const remoteDriver = {
        async mergeList(collection, localList) {
            if (!navigator.onLine) {
                return localList;
            }
            try {
                const payload = await apiRequest(`/${encodeURIComponent(collection)}`);
                const remoteDocs = Array.isArray(payload.docs) ? payload.docs : [];
                const byId = new Map();
                remoteDocs.forEach((doc) => byId.set(doc.id, Object.assign({}, doc, { dirty: false })));
                localList.forEach((localDoc) => {
                    const existing = byId.get(localDoc.id);
                    if (!existing || localDoc.dirty || (localDoc.updatedAt || 0) > (existing.updatedAt || 0)) {
                        byId.set(localDoc.id, localDoc);
                    }
                });
                return Array.from(byId.values()).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
            } catch (err) {
                j0.bus.emit('j0:vfs:sync-error', { message: String(err.message || err) });
                return localList;
            }
        },

        async get(collection, id) {
            if (!navigator.onLine) {
                return null;
            }
            try {
                const payload = await apiRequest(`/${encodeURIComponent(collection)}/${encodeURIComponent(id)}`);
                return payload.doc || null;
            } catch (err) {
                j0.bus.emit('j0:vfs:sync-error', { message: String(err.message || err) });
                return null;
            }
        },

        async push(collection, doc) {
            if (!navigator.onLine) {
                return null;
            }
            j0.bus.emit('j0:vfs:syncing', { collection });
            try {
                const payload = await apiRequest(`/${encodeURIComponent(collection)}/${encodeURIComponent(doc.id)}`, {
                    method: 'PUT',
                    body: JSON.stringify({ doc })
                });
                const idb = vfs.getDriver('idb');
                if (idb) {
                    await idb.saveDoc(collection, Object.assign({}, doc, { dirty: false }));
                }
                j0.bus.emit('j0:vfs:synced', { collection, count: 1 });
                return payload.doc || doc;
            } catch (err) {
                j0.bus.emit('j0:vfs:sync-error', { message: String(err.message || err) });
                throw err;
            }
        },

        async remove(collection, id) {
            if (!navigator.onLine) {
                return false;
            }
            try {
                await apiRequest(`/${encodeURIComponent(collection)}/${encodeURIComponent(id)}`, {
                    method: 'DELETE'
                });
                return true;
            } catch (err) {
                j0.bus.emit('j0:vfs:sync-error', { message: String(err.message || err) });
                return false;
            }
        },

        async syncDirty(collection = 'default') {
            const idb = vfs.getDriver('idb');
            if (!idb || !navigator.onLine || vfs.mode() !== 'hybrid-sync') {
                return 0;
            }
            const dirtyDocs = (await idb.listDocs(collection)).filter((d) => d.dirty);
            if (dirtyDocs.length === 0) {
                return 0;
            }
            j0.bus.emit('j0:vfs:syncing', { collection });
            let synced = 0;
            for (const doc of dirtyDocs) {
                try {
                    await remoteDriver.push(collection, doc);
                    synced++;
                } catch (e) {
                    break;
                }
            }
            j0.bus.emit('j0:vfs:synced', { collection, count: synced });
            return synced;
        }
    };

    vfs.configureRemote = (opts = {}) => {
        if (opts.endpoint) {
            remoteConfig.endpoint = String(opts.endpoint);
        }
        if (opts.headers && typeof opts.headers === 'object') {
            remoteConfig.headers = Object.assign({}, opts.headers);
        }
    };

    vfs.registerDriver('remote', remoteDriver);

    const activateCloud = (payload = {}) => {
        sessionContext = payload;
        vfs.setMode('hybrid-sync');
        remoteDriver.syncDirty('default');
    };

    j0.bus.on('auth:login', activateCloud);
    j0.bus.on('auth:session-ready', activateCloud);
    j0.bus.on('auth:logout', () => {
        sessionContext = null;
        vfs.setMode('local');
    });

    globalThis.addEventListener('online', () => {
        if (vfs.mode() === 'hybrid-sync') {
            remoteDriver.syncDirty('default');
        }
    });
})();
;
/* === SOURCE: j0501-emitter.js === */
/* PATH: j0/src/0500-ui-patterns/j0010-emitter.js */
(function () {
    'use strict';

    function _parseActionPayload(trigger, action, e) {
        const payload = { trigger, originalEvent: e };
        const raw = trigger.getAttribute('data-j0-payload');
        if (!raw) {
            return payload;
        }
        try {
            Object.assign(payload, JSON.parse(raw));
        } catch (err) {
            globalThis.j0?.logger?.warn(`[j0ui:Emitter] Invalid JSON payload in "${action}":`, raw);
        }
        return payload;
    }

    function _emit(trigger, e) {
        if (e.type === 'touchend' && e.cancelable) {
            e.preventDefault();
        }
        const now = Date.now();
        if (now - parseInt(trigger.getAttribute('data-j0-last-emit') || '0', 10) < 50) {
            return;
        }
        trigger.setAttribute('data-j0-last-emit', now.toString());

        if (trigger.classList.contains('is-disabled') || trigger.hasAttribute('disabled')) {
            globalThis.j0?.logger?.warn(`[j0ui:Emitter] Ignored by is-disabled: "${trigger.getAttribute('data-j0-action')}"`);
            return;
        }
        const action = trigger.getAttribute('data-j0-action');
        if (!action) {
            return;
        }
        const payload = _parseActionPayload(trigger, action, e);
        // @ai0-audit-ignore-next-line: dynamic-bus-event (declarative data-j0-action dispatcher)
        globalThis.j0.bus.emit(action, payload);
        globalThis.j0?.logger?.log(`[j0ui:Emitter] → "${action}"`, payload);
    }

    document.addEventListener('touchend', (e) => {
        const trigger = e.target.closest('[data-j0-action]');
        if (trigger) _emit(trigger, e);
    });

    document.addEventListener('click', (e) => {
        const trigger = e.target.closest('[data-j0-action]');
        if (trigger) _emit(trigger, e);
    });
})();
;
/* === SOURCE: j0502-switcher.js === */
/* PATH: j0/src/0500-ui-patterns/j0020-switcher.js */
(function () {
    'use strict';

    globalThis.j0.ui = globalThis.j0.ui || {};

    globalThis.j0.ui.switchPane = function (scope, key) {
        const container = (typeof scope === 'string')
            ? document.querySelector(`[data-j0-pane-group="${scope}"]`)
            : scope;

        if (!container) {
            if (globalThis.j0?.logger) globalThis.j0.logger.warn(`[j0ui:Switcher] Scope not found:`, scope);
            return;
        }

        container.querySelectorAll('[data-j0-panel]').forEach(panel => {
            const parentGroup = panel.closest('[data-j0-pane-group]');
            if (parentGroup === container) {
                const isTarget = panel.getAttribute('data-j0-panel') === key;
                panel.classList.toggle('j0ui-active', isTarget);
            }
        });
    };

    globalThis.j0.ui.activateItem = function (group, item) {
        if (!group || !item) return;
        group.querySelectorAll('[data-j0-target]').forEach(t => t.classList.remove('j0ui-active'));
        item.classList.add('j0ui-active');
    };

    document.addEventListener('click', (e) => {
        const trigger = e.target.closest('[data-j0-target]');
        if (!trigger) return;
        
        const tabGroup = trigger.closest('[data-j0-tab-group]');
        if (!tabGroup) return;

        const key = trigger.getAttribute('data-j0-target');
        globalThis.j0.ui.activateItem(tabGroup, trigger);

        const groupRef = tabGroup.getAttribute('data-j0-tab-group');
        const scopeEl = tabGroup.closest('j0-window, j0-mount, body');
        
        const paneGroup = groupRef
            ? scopeEl.querySelector(`[data-j0-pane-group="${groupRef}"]`)
            : tabGroup.closest('[data-j0-pane-group]') || tabGroup.parentElement;

        globalThis.j0.ui.switchPane(paneGroup, key);
    });

    if (globalThis.j0?.logger) globalThis.j0.logger.log('[j0ui:Switcher] initialized.');
})();
;
/* === SOURCE: j0503-binder.js === */
// PATH: j0/src/0500-ui-patterns/j0503-binder.js
(function () {
    'use strict';

    if (!globalThis.j0?.bus) {
        console.error('[j0ui:Binder] requires globalThis.j0.bus. Check load order.');
        return;
    }

    globalThis.j0.ui = globalThis.j0.ui || {};

    globalThis.j0.ui.bindTransforms = {
        length:   val => (val ?? '').length,
        percent:  val => Math.round(val * 100) + '%',
        round:    val => Math.round(val),
        abs:      val => Math.abs(val),
        invert:   val => 1 - val,
        bool:     val => val ? 'Enabled' : 'Disabled',
    };



    function _scale(el) {
        const s = parseFloat(el.getAttribute('data-j0-bind-scale'));
        return (isNaN(s) || s === 0) ? 1 : s;
    }

    function _precision(el) {
        const step = el.getAttribute('step');
        if (!step || step === 'any') return 6;
        const parts = step.split('.');
        return parts.length > 1 ? parts[1].length : 0;
    }

    function _getScope(el) {
        const attr = el.getAttribute('data-j0-bind-scope');
        if (attr === '' || attr === null) {
            return el.closest('[data-j0-bind-scope]') || document;
        }
        return { named: attr };
    }

    function _getSiblings(key, scope) {
        if (scope?.named) {
            const containers = document.querySelectorAll(`[data-j0-bind-scope="${scope.named}"]`);
            const result = [];
            containers.forEach(c => c.querySelectorAll(`[data-j0-bind="${key}"]`).forEach(el => result.push(el)));
            return result;
        }
        return Array.from(scope.querySelectorAll(`[data-j0-bind="${key}"]`));
    }

    function _read(el) {
        const scale = _scale(el);
        if (el.type === 'checkbox') return el.checked;
        if (el.type === 'radio') return el.checked ? el.value : null;
        if (el.matches('textarea, select')) return el.value;
        if (el.matches('input')) {
            const n = parseFloat(el.value);
            if (isNaN(n)) return null;
            return parseFloat((n / scale).toFixed(_precision(el)));
        }
        return null;
    }

    function _formatReadOnly(el, canonical, scale, transformKey) {
        if (transformKey) {
            const fn = globalThis.j0.ui.bindTransforms[transformKey];
            if (!fn) {
                globalThis.j0.logger?.warn(`[j0ui:Binder] unknown transform: "${transformKey}"`);
                return canonical;
            }
            return fn(canonical);
        }
        const decimals = parseInt(el.getAttribute('data-j0-bind-format') ?? '-1', 10);
        const scaled = (typeof canonical === 'number') ? canonical * scale : canonical;
        return (decimals >= 0 && typeof scaled === 'number') ? scaled.toFixed(decimals) : scaled;
    }

    function _writeControl(el, canonical, scale) {
        if (el.type === 'checkbox') {
            el.checked = !!canonical;
            return true;
        }
        if (el.type === 'radio') {
            el.checked = (el.value === String(canonical));
            return true;
        }
        if (el.matches('input, select, textarea')) {
            const native = (typeof canonical === 'string') ? canonical : canonical * scale;
            const formatted = (typeof native === 'number') ? parseFloat(native.toFixed(_precision(el))) : native;
            if (String(el.value) !== String(formatted)) {
                el.value = formatted;
            }
            return true;
        }
        return false;
    }

    function _write(el, canonical) {
        if (el === document.activeElement) {
            return;
        }
        const scale = _scale(el);
        if (_writeControl(el, canonical, scale)) {
            return;
        }
        const transformKey = el.getAttribute('data-j0-bind-transform');
        if (!transformKey && el.getAttribute('data-j0-bind-format') === null) {
            return;
        }
        const display = String(_formatReadOnly(el, canonical, scale, transformKey));
        if (el.tagName === 'OUTPUT') {
            el.value = display;
        } else {
            el.textContent = display;
        }
    }

    globalThis.j0.ui._binderIo = {
        scale: _scale,
        precision: _precision,
        getScope: _getScope,
        getSiblings: _getSiblings,
        read: _read,
        write: _write
    };
})();
;
/* === SOURCE: j0503b-binder-runtime.js === */
// PATH: j0/src/0500-ui-patterns/j0503b-binder-runtime.js
(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || !j0.bus || !j0.ui || !j0.ui._binderIo) {
        return;
    }

    const io = j0.ui._binderIo;
    const debounceMap = new Map();
    const lastVal = new Map();

    function propagate(source) {
        const canonical = io.read(source);
        if (canonical === null || lastVal.get(source) === canonical) {
            return;
        }
        lastVal.set(source, canonical);

        const key = source.getAttribute('data-j0-bind');
        const scope = io.getScope(source);
        io.getSiblings(key, scope).forEach((el) => {
            if (el !== source) {
                io.write(el, canonical);
            }
        });
        j0.bus.emit('bind:change', { key, val: canonical, source });
    }

    function propagateDebounced(source) {
        const ms = parseInt(source.getAttribute('data-j0-bind-debounce') ?? '0', 10);
        if (ms <= 0) {
            propagate(source);
            return;
        }
        clearTimeout(debounceMap.get(source));
        debounceMap.set(source, setTimeout(() => {
            debounceMap.delete(source);
            propagate(source);
        }, ms));
    }

    j0.ui.initBindings = function (container) {
        const root = container || document;
        const seen = new Set();

        root.querySelectorAll('[data-j0-bind]').forEach((el) => {
            const key = el.getAttribute('data-j0-bind');
            const scope = io.getScope(el);
            const scopeKey = scope && scope.named ? ('named:' + scope.named) : (scope === document ? 'doc' : scope);
            const groupKey = scopeKey + '::' + key;
            if (seen.has(groupKey)) {
                return;
            }
            seen.add(groupKey);

            const siblings = io.getSiblings(key, scope);
            const source = siblings.find((s) => {
                if (!s.matches('input, select, textarea')) {
                    return false;
                }
                const rect = s.getBoundingClientRect();
                return rect.width > 0 || rect.height > 0 || getComputedStyle(s).display !== 'none';
            }) || siblings.find((s) => s.matches('input, select, textarea'));

            if (!source) {
                return;
            }
            const canonical = io.read(source);
            if (canonical === null) {
                return;
            }
            siblings.forEach((sib) => {
                if (sib !== source) {
                    io.write(sib, canonical);
                }
            });
        });
    };

    j0.ui.bind = function (key, val, scopeRef) {
        let scope = document;
        if (typeof scopeRef === 'string') {
            scope = document.querySelector('[data-j0-bind-scope="' + scopeRef + '"]')
                || document.querySelector(scopeRef)
                || document;
        } else if (scopeRef) {
            scope = scopeRef;
        }

        const siblings = scope._named
            ? io.getSiblings(key, { named: scope._named })
            : Array.from(scope.querySelectorAll ? scope.querySelectorAll('[data-j0-bind="' + key + '"]') : []);

        siblings.forEach((el) => {
            if (el !== document.activeElement) {
                io.write(el, val);
            }
        });
        j0.bus.emit('bind:change', { key, val, source: null });
    };

    function onDomInput(e) {
        const el = e.target.closest('[data-j0-bind]');
        if (el && el.matches('input, select, textarea')) {
            propagateDebounced(el);
        }
    }

    document.addEventListener('input', onDomInput);
    document.addEventListener('change', onDomInput);

    j0.bus.on('window:close', ({ trigger }) => {
        const win = trigger && trigger.closest ? trigger.closest('j0-window') : null;
        if (!win) {
            return;
        }
        win.querySelectorAll('[data-j0-bind]').forEach((el) => {
            clearTimeout(debounceMap.get(el));
            debounceMap.delete(el);
            lastVal.delete(el);
        });
    });

    j0.bus.on('system:ready', () => {
        j0.ui.initBindings(document);
    });
})();
;
/* === SOURCE: j0504-conditioner.js === */
/* PATH: j0/src/0500-ui-patterns/j0040-conditioner.js */
(function () {
    'use strict';

    if (!globalThis.j0?.bus) {
        console.error('[j0ui:Conditioner] requires globalThis.j0.bus.');
        return;
    }

    globalThis.j0.ui = globalThis.j0.ui || {};

    const _state = new Map();

    function _eval(condStr) {
        if (!condStr) return false;
        return condStr.trim().split(/\s+/).some(cond => {
            const sep = cond.indexOf(':');
            if (sep === -1) return false;
            const canal = cond.slice(0, sep);
            const valor = cond.slice(sep + 1);
            return _state.get(canal) === valor;
        });
    }

    function _apply(el) {
        const showWhen   = el.getAttribute('data-j0-show-when');
        const hideWhen   = el.getAttribute('data-j0-hide-when');
        const enableWhen = el.getAttribute('data-j0-enable-when');

        if (showWhen !== null) {
            const visible = _eval(showWhen);
            el.style.display = visible ? '' : 'none';
            el.setAttribute('aria-hidden', visible ? 'false' : 'true');
        }

        if (hideWhen !== null) {
            const hide = _eval(hideWhen);
            el.style.display = hide ? 'none' : '';
            el.setAttribute('aria-hidden', hide ? 'true' : 'false');
        }

        if (enableWhen !== null) {
            const enabled = _eval(enableWhen);
            el.toggleAttribute('disabled', !enabled);
            el.style.pointerEvents = enabled ? '' : 'none';
            el.style.opacity = enabled ? '' : '0.4';
        }
    }

    function _updateAll(scope) {
        const root = scope || document;
        root.querySelectorAll('[data-j0-show-when],[data-j0-hide-when],[data-j0-enable-when]')
            .forEach(_apply);
    }

    globalThis.j0.ui.setState = function (canal, valor) {
        _state.set(canal, valor);
        globalThis.j0.bus.emit('state:set', { canal, valor });
        // @ai0-audit-ignore-next-line: dynamic-bus-event (conditioner state channel broadcast)
        globalThis.j0.bus.emit(`state:${canal}`, { valor });
        _updateAll();
        globalThis.j0.logger?.log(`[j0ui:Conditioner] ${canal} → ${valor}`);
    };

    globalThis.j0.ui.getState = function (canal) {
        return _state.get(canal);
    };

    globalThis.j0.bus.on('state:set', ({ canal, valor }) => {
        if (_state.get(canal) === valor) return; 
        _state.set(canal, valor);
        _updateAll();
    });

    globalThis.j0.bus.on('system:ready', () => {
        _updateAll();
    });

    globalThis.j0.logger?.log('[j0ui:Conditioner] initialized.');
})();
;
/* === SOURCE: j0505-dragger.js === */
// PATH: j0/src/0500-ui-patterns/j0505-dragger.js
(function () {
    'use strict';

    if (!globalThis.j0?.bus) {
        console.error('[j0ui:Dragger] requires globalThis.j0.bus. Check load order.');
        return;
    }

    globalThis.j0.ui = globalThis.j0.ui || {};

    globalThis.j0.ui.dragBounds = {
        rect(el) {
            return {
                get() {
                    const r = el.getBoundingClientRect();
                    return { minX: r.left, maxX: r.right, minY: r.top, maxY: r.bottom };
                },
                contains(x, y) {
                    const b = this.get();
                    return x >= b.minX && x <= b.maxX && y >= b.minY && y <= b.maxY;
                },
                clamp(x, y) {
                    const b = this.get();
                    return {
                        x: Math.max(b.minX, Math.min(b.maxX, x)),
                        y: Math.max(b.minY, Math.min(b.maxY, y)),
                    };
                },
            };
        },
        circle(el) {
            return {
                get() {
                    const r  = el.getBoundingClientRect();
                    const cx = r.left + r.width  / 2;
                    const cy = r.top  + r.height / 2;
                    const radius = Math.min(r.width, r.height) / 2;
                    return { cx, cy, radius };
                },
                contains(x, y) {
                    const { cx, cy, radius } = this.get();
                    return Math.hypot(x - cx, y - cy) <= radius;
                },
                clamp(x, y) {
                    const { cx, cy, radius } = this.get();
                    const dist = Math.hypot(x - cx, y - cy);
                    if (dist <= radius) return { x, y };
                    const angle = Math.atan2(y - cy, x - cx);
                    return { x: cx + radius * Math.cos(angle), y: cy + radius * Math.sin(angle) };
                },
            };
        },
        viewport() {
            return {
                get() {
                    return { minX: 0, maxX: window.innerWidth, minY: 0, maxY: window.innerHeight };
                },
                contains(x, y) {
                    const b = this.get();
                    return x >= b.minX && x <= b.maxX && y >= b.minY && y <= b.maxY;
                },
                clamp(x, y) {
                    const b = this.get();
                    return {
                        x: Math.max(b.minX, Math.min(b.maxX, x)),
                        y: Math.max(b.minY, Math.min(b.maxY, y))
                    };
                }
            };
        }
    };

    globalThis.j0.ui.dragTransform = {
        cartesian: () => (pct) => ({ x: pct.x, y: pct.y }),
        axisX:     () => (pct) => pct.x,
        axisY:     () => (pct) => pct.y,
        polar:     () => (pct) => {
            const x = pct.x * 2 - 1;
            const y = pct.y * 2 - 1;
            return {
                angle:  Math.atan2(y, x),
                radius: Math.min(1, Math.hypot(x, y)),
            };
        },
    };

})();
;
/* === SOURCE: j0505b-drag-dom.js === */
// PATH: j0/src/0500-ui-patterns/j0505b-drag-dom.js
(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || !j0.ui || !j0.ui.dragBounds) {
        return;
    }

    function cssScale(el) {
        const r = el.getBoundingClientRect();
        return {
            x: el.offsetWidth ? r.width / el.offsetWidth : 1,
            y: el.offsetHeight ? r.height / el.offsetHeight : 1
        };
    }

    function snapValue(val, snap) {
        if (!snap || snap === 0) {
            return val;
        }
        if (Array.isArray(snap)) {
            return snap.reduce((prev, cur) => (Math.abs(cur - val) < Math.abs(prev - val) ? cur : prev));
        }
        return Math.round(val / snap) * snap;
    }

    function setCursor(cursor) {
        document.documentElement.style.setProperty('cursor', cursor, 'important');
        document.documentElement.style.setProperty('user-select', cursor ? 'none' : '', 'important');
    }

    function clearCursor() {
        document.documentElement.style.removeProperty('cursor');
        document.documentElement.style.removeProperty('user-select');
    }

    function createGhost(el) {
        const rect = el.getBoundingClientRect();
        const ghost = el.cloneNode(true);
        Object.assign(ghost.style, {
            position: 'fixed',
            left: rect.left + 'px',
            top: rect.top + 'px',
            width: rect.width + 'px',
            height: rect.height + 'px',
            opacity: '0.5',
            pointerEvents: 'none',
            zIndex: '99999',
            boxSizing: 'border-box'
        });
        document.body.appendChild(ghost);
        el.style.opacity = '0.3';
        return ghost;
    }

    function removeGhost(ghost, el) {
        if (ghost) {
            ghost.remove();
        }
        if (el) {
            el.style.opacity = '';
        }
    }

    function findScrollContainer(el) {
        let p = el.parentElement;
        while (p && p !== document.body) {
            const st = getComputedStyle(p);
            if (/auto|scroll/.test(st.overflow + st.overflowX + st.overflowY)) {
                return p;
            }
            p = p.parentElement;
        }
        return null;
    }

    function autoScroll(container, clientX, clientY) {
        if (!container) {
            return;
        }
        const rect = container.getBoundingClientRect();
        const style = getComputedStyle(container);
        if (/auto|scroll/.test(style.overflowX || style.overflow)) {
            if (clientX < rect.left + 40) {
                container.scrollLeft -= 10;
            }
            if (clientX > rect.right - 40) {
                container.scrollLeft += 10;
            }
        }
        if (/auto|scroll/.test(style.overflowY || style.overflow)) {
            if (clientY < rect.top + 40) {
                container.scrollTop -= 10;
            }
            if (clientY > rect.bottom - 40) {
                container.scrollTop += 10;
            }
        }
    }

    function resolveBounds(bounds, el) {
        if (!bounds || bounds === 'parent') {
            return j0.ui.dragBounds.rect(el.parentElement);
        }
        if (bounds === 'viewport') {
            return j0.ui.dragBounds.viewport();
        }
        if (bounds instanceof Element) {
            return j0.ui.dragBounds.rect(bounds);
        }
        return bounds;
    }

    j0.ui._dragDom = {
        cssScale,
        snapValue,
        setCursor,
        clearCursor,
        createGhost,
        removeGhost,
        findScrollContainer,
        autoScroll,
        resolveBounds
    };
})();
;
/* === SOURCE: j0505c-drag-motion.js === */
// PATH: j0/src/0500-ui-patterns/j0505c-drag-motion.js
(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || !j0.ui) {
        return;
    }

    const MOMENTUM_WINDOW_MS = 80;
    const MOMENTUM_DECAY = 0.92;
    const NAV_KEYS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'];

    function velocityTracker() {
        const samples = [];
        return {
            track(x, y, t) {
                samples.push({ x, y, t });
                const cutoff = t - MOMENTUM_WINDOW_MS;
                while (samples.length > 1 && samples[0].t < cutoff) {
                    samples.shift();
                }
            },
            velocity() {
                if (samples.length < 2) {
                    return { vx: 0, vy: 0 };
                }
                const a = samples[0];
                const b = samples[samples.length - 1];
                const dt = b.t - a.t;
                return dt > 0 ? { vx: (b.x - a.x) / dt, vy: (b.y - a.y) / dt } : { vx: 0, vy: 0 };
            }
        };
    }

    function runMomentum(velTracker, startPct, boundsObj, buildCtx, onMomentum, origEvent) {
        const vel = velTracker.velocity();
        let vx = vel.vx;
        let vy = vel.vy;
        let px = startPct.x;
        let py = startPct.y;

        function decay() {
            if (Math.abs(vx) < 0.0001 && Math.abs(vy) < 0.0001) {
                return;
            }
            px = Math.max(0, Math.min(1, px + vx));
            py = Math.max(0, Math.min(1, py + vy));
            vx *= MOMENTUM_DECAY;
            vy *= MOMENTUM_DECAY;
            const b = boundsObj.get();
            const mc = buildCtx(b.minX + px * (b.maxX - b.minX), b.minY + py * (b.maxY - b.minY), origEvent);
            onMomentum(mc);
            requestAnimationFrame(decay);
        }

        requestAnimationFrame(decay);
    }

    function stepFromKey(e, pctX, pctY) {
        if (!NAV_KEYS.includes(e.key)) {
            return null;
        }
        const step = e.shiftKey ? 0.1 : 0.01;
        let nx = pctX;
        let ny = pctY;
        if (e.key === 'ArrowLeft') { nx = Math.max(0, nx - step); }
        if (e.key === 'ArrowRight') { nx = Math.min(1, nx + step); }
        if (e.key === 'ArrowUp') { ny = Math.max(0, ny - step); }
        if (e.key === 'ArrowDown') { ny = Math.min(1, ny + step); }
        if (e.key === 'Home') { nx = 0; }
        if (e.key === 'End') { nx = 1; }
        if (e.key === 'PageUp') { ny = Math.max(0, ny - 0.1); }
        if (e.key === 'PageDown') { ny = Math.min(1, ny + 0.1); }
        return { nx, ny };
    }

    function buildCtx(el, boundsObj, options, startClientX, startClientY, startValue, cancelFn, clientX, clientY, event) {
        const dom = j0.ui._dragDom;
        const scale = dom.cssScale(el.parentElement || el);
        const x = options.axis === 'y' ? (startClientX / scale.x) : (clientX / scale.x);
        const y = options.axis === 'x' ? (startClientY / scale.y) : (clientY / scale.y);
        const clamped = (options.clamp || ((cx, cy) => boundsObj.clamp(cx, cy)))(x, y);
        const b = boundsObj.get();
        const pct = {
            x: dom.snapValue(Math.max(0, Math.min(1, (clamped.x - b.minX) / ((b.maxX - b.minX) || 1))), options.snap),
            y: dom.snapValue(Math.max(0, Math.min(1, (clamped.y - b.minY) / ((b.maxY - b.minY) || 1))), options.snap)
        };
        return {
            el,
            x: clamped.x,
            y: clamped.y,
            dx: clamped.x - startClientX / scale.x,
            dy: clamped.y - startClientY / scale.y,
            pct,
            value: options.transform(pct, { el, event }),
            startValue,
            originalEvent: event,
            cancel: cancelFn
        };
    }

    function applyKeyStep(e, el, boundsObj, options, currentCtx, startValue, makeCtx) {
        const pctX = currentCtx ? currentCtx.pct.x : 0;
        const pctY = currentCtx ? currentCtx.pct.y : 0;
        const next = stepFromKey(e, pctX, pctY);
        if (!next) {
            return null;
        }
        e.preventDefault();
        const b = boundsObj.get();
        const resolvedStart = startValue || options.transform({ x: pctX, y: pctY }, { el, event: e });
        const ctx = makeCtx(
            b.minX + next.nx * ((b.maxX - b.minX) || 1),
            b.minY + next.ny * ((b.maxY - b.minY) || 1),
            e,
            resolvedStart
        );
        if (options.onMove) {
            options.onMove(ctx);
        }
        const val = typeof ctx.value === 'number' ? ctx.value : ctx.pct.x;
        el.setAttribute('aria-valuenow', String(parseFloat(val.toFixed(4))));
        return { ctx, startValue: resolvedStart };
    }

    j0.ui._dragMotion = {
        velocityTracker,
        runMomentum,
        stepFromKey,
        buildCtx,
        applyKeyStep
    };
})();
;
/* === SOURCE: j0505d-draggable.js === */
// PATH: j0/src/0500-ui-patterns/j0505d-draggable.js
(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || !j0.ui || !j0.ui._dragDom || !j0.ui._dragMotion) {
        return;
    }

    const dom = j0.ui._dragDom;
    const motion = j0.ui._dragMotion;

    j0.ui.draggable = function (el, opts = {}) {
        const options = Object.assign({
            axis: 'xy', bounds: 'parent', contains: null, clamp: null,
            transform: j0.ui.dragTransform.cartesian(), threshold: 4, snap: 0,
            ghost: false, momentum: false, enabled: () => true, cursor: null,
            onStart: null, onMove: null, onEnd: null, onCancel: null, onMomentum: null
        }, opts);

        let active = false;
        let cancelled = false;
        let startClientX = 0;
        let startClientY = 0;
        let ghostEl = null;
        let scrollCont = null;
        let velTracker = null;
        let startValue = null;
        let currentCtx = null;
        let rafScroll = null;
        const boundsObj = dom.resolveBounds(options.bounds, el);

        function cancelDrag() {
            cancelled = true;
        }

        function buildCtx(clientX, clientY, event, startOverride) {
            const sv = startOverride !== undefined ? startOverride : startValue;
            return motion.buildCtx(el, boundsObj, options, startClientX, startClientY, sv, cancelDrag, clientX, clientY, event);
        }

        function endDrag(e, isCancel) {
            if (!active) {
                return;
            }
            active = false;
            el.removeEventListener('pointermove', onPointerMove);
            el.removeEventListener('pointerup', onPointerUp);
            cancelAnimationFrame(rafScroll);
            dom.clearCursor();
            dom.removeGhost(ghostEl, el);
            ghostEl = null;
            if (isCancel && currentCtx) {
                if (options.onCancel) {
                    options.onCancel(currentCtx);
                }
            } else if (currentCtx) {
                if (options.onEnd) {
                    options.onEnd(currentCtx);
                }
                if (options.momentum && velTracker && options.onMomentum) {
                    motion.runMomentum(velTracker, currentCtx.pct, boundsObj, buildCtx, options.onMomentum, e);
                }
            }
            currentCtx = null;
            cancelled = false;
            startValue = null;
        }

        function onPointerMove(e) {
            if (!active) {
                return;
            }
            if (!currentCtx) {
                if (Math.hypot(e.clientX - startClientX, e.clientY - startClientY) < options.threshold) {
                    return;
                }
                currentCtx = buildCtx(startClientX, startClientY, e);
                startValue = currentCtx.value;
                currentCtx.startValue = startValue;
                if (!ghostEl && options.ghost) {
                    ghostEl = dom.createGhost(el);
                }
                dom.setCursor(options.cursor || (options.axis === 'x' ? 'ew-resize' : options.axis === 'y' ? 'ns-resize' : 'grabbing'));
                if (options.onStart) {
                    options.onStart(currentCtx);
                }
                if (cancelled) {
                    endDrag(e, true);
                    return;
                }
            }
            currentCtx = buildCtx(e.clientX, e.clientY, e);
            if (velTracker) {
                velTracker.track(e.clientX, e.clientY, e.timeStamp);
            }
            if (ghostEl) {
                ghostEl.style.left = currentCtx.x + 'px';
                ghostEl.style.top = currentCtx.y + 'px';
            }
            if (options.onMove) {
                options.onMove(currentCtx);
            }
            if (cancelled) {
                endDrag(e, true);
                return;
            }
            if (scrollCont) {
                cancelAnimationFrame(rafScroll);
                rafScroll = requestAnimationFrame(() => dom.autoScroll(scrollCont, e.clientX, e.clientY));
            }
        }

        function onPointerUp(e) {
            endDrag(e, false);
        }

        function onKeyDown(e) {
            if (e.key === 'Escape' && active) {
                endDrag(e, true);
                return;
            }
            const res = motion.applyKeyStep(e, el, boundsObj, options, currentCtx, startValue, buildCtx);
            if (res) {
                startValue = res.startValue;
                currentCtx = res.ctx;
            }
        }

        function onPointerDown(e) {
            if ((e.button !== 0 && e.pointerType === 'mouse') || !options.enabled()) {
                return;
            }
            e.preventDefault();
            active = true;
            cancelled = false;
            currentCtx = null;
            startClientX = e.clientX;
            startClientY = e.clientY;
            velTracker = options.momentum ? motion.velocityTracker() : null;
            scrollCont = dom.findScrollContainer(el);
            el.setPointerCapture(e.pointerId);
            el.addEventListener('pointermove', onPointerMove);
            el.addEventListener('pointerup', onPointerUp);
            el.addEventListener('pointercancel', (ev) => endDrag(ev, true), { once: true });
        }

        if (!el.hasAttribute('role')) { el.setAttribute('role', 'slider'); }
        if (!el.hasAttribute('tabindex')) { el.setAttribute('tabindex', '0'); }
        el.addEventListener('pointerdown', onPointerDown);
        el.addEventListener('keydown', onKeyDown);

        return {
            destroy() {
                el.removeEventListener('pointerdown', onPointerDown);
                el.removeEventListener('keydown', onKeyDown);
                if (active) {
                    endDrag(null, true);
                }
            }
        };
    };
})();
;
/* === SOURCE: j0505e-draggable-group.js === */
// PATH: j0/src/0500-ui-patterns/j0505e-draggable-group.js
(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || !j0.ui || !j0.ui.draggable) {
        return;
    }

    j0.ui.draggableGroup = function (elements, opts = {}) {
        const options = Object.assign({
            axis: 'x',
            bounds: 'parent',
            collide: 'push',
            snap: 0,
            onMove: null,
            onEnd: null
        }, opts);

        const prop = options.axis === 'x' ? 'left' : 'top';
        const positions = new Map();
        elements.forEach((el, i) => {
            const pct = parseFloat(el.style[prop]);
            positions.set(el, isNaN(pct) ? i / Math.max(1, elements.length - 1) : pct / 100);
        });

        const snapped = new Map();

        function moveNeighbor(neighbor, pct) {
            positions.set(neighbor, pct);
            neighbor.style[prop] = (pct * 100) + '%';
            if (options.onMove) {
                options.onMove({ el: neighbor, pct: { x: pct, y: 0 }, value: pct });
            }
        }

        function handlePush(newPct, prev, next, prevPct, nextPct) {
            if (newPct > nextPct && next) {
                moveNeighbor(next, newPct);
            }
            if (newPct < prevPct && prev) {
                moveNeighbor(prev, newPct);
            }
        }

        function handleSnap(el, idx, newPct, next, nextPct, origEvent) {
            const partner = snapped.get(el);
            if (partner) {
                const pIdx = elements.indexOf(partner);
                const clamped = pIdx < idx
                    ? Math.max(positions.get(elements[pIdx - 1] ?? null) ?? 0, newPct)
                    : Math.min(positions.get(elements[pIdx + 1] ?? null) ?? 1, newPct);
                moveNeighbor(partner, clamped);
            }
            if (Math.abs(newPct - nextPct) < 0.01 && next && !snapped.has(el)) {
                snapped.set(el, next);
                snapped.set(next, el);
                el.setAttribute('data-j0-drag-snapped', 'true');
                next.setAttribute('data-j0-drag-snapped', 'true');
            }
            if (origEvent && origEvent.altKey && snapped.has(el)) {
                const p = snapped.get(el);
                snapped.delete(el);
                snapped.delete(p);
                el.removeAttribute('data-j0-drag-snapped');
                if (p) { p.removeAttribute('data-j0-drag-snapped'); }
            }
        }

        const handles = elements.map((el, idx) => j0.ui.draggable(el, {
            axis: options.axis,
            bounds: options.bounds,
            snap: options.snap,
            transform: j0.ui.dragTransform.axisX(),
            enabled: () => true,

            onMove(ctx) {
                let newPct = ctx.pct.x;
                const prev = elements[idx - 1];
                const next = elements[idx + 1];
                const prevPct = prev ? positions.get(prev) : -Infinity;
                const nextPct = next ? positions.get(next) : Infinity;

                if (options.collide === 'stop') {
                    newPct = Math.max(prevPct, Math.min(nextPct, newPct));
                } else if (options.collide === 'push') {
                    handlePush(newPct, prev, next, prevPct, nextPct);
                } else if (options.collide === 'snap') {
                    handleSnap(el, idx, newPct, next, nextPct, ctx.originalEvent);
                }

                positions.set(el, newPct);
                el.style[prop] = (newPct * 100) + '%';
                el.setAttribute('aria-valuenow', newPct.toFixed(4));
                if (options.onMove) {
                    options.onMove({ el, pct: { x: newPct, y: 0 }, value: newPct, allPositions: Object.fromEntries(positions) });
                }
            },

            onEnd(ctx) {
                if (options.onEnd) {
                    options.onEnd({ el, pct: ctx.pct, value: ctx.value, allPositions: Object.fromEntries(positions) });
                }
            }
        }));

        return {
            getPositions: () => Object.fromEntries(positions),
            setPosition(el, pct) {
                positions.set(el, pct);
                el.style[prop] = (pct * 100) + '%';
            },
            destroy() {
                handles.forEach((h) => h.destroy());
            }
        };
    };
})();
;
/* === SOURCE: j0505f-drag-init.js === */
// PATH: j0/src/0500-ui-patterns/j0505f-drag-init.js
(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || !j0.bus || !j0.ui || !j0.ui.draggable) {
        return;
    }

    function emitBoundMove(target, value) {
        const key = target.getAttribute('data-j0-bind');
        if (key && j0.ui.bind) {
            j0.ui.bind(key, value, target.closest('[data-j0-bind-scope]') || document);
        }
    }

    function initGroupTrack(track) {
        if (track._j0DragHandle) {
            return;
        }
        const orderAttr = track.getAttribute('data-j0-drag-order');
        const thumbs = orderAttr
            ? orderAttr.split(',').map((k) => track.querySelector('[data-j0-bind="' + k.trim() + '"]')).filter(Boolean)
            : Array.from(track.querySelectorAll('[data-j0-draggable]'));
        if (thumbs.length < 2) {
            return;
        }
        track._j0DragHandle = j0.ui.draggableGroup(thumbs, {
            axis: track.getAttribute('data-j0-drag-axis') || 'x',
            collide: track.getAttribute('data-j0-drag-collide') || 'push',
            snap: parseFloat(track.getAttribute('data-j0-drag-snap') || '0'),
            bounds: track,
            onMove({ el, value }) { emitBoundMove(el, value); }
        });
    }

    function initSingleDraggable(el) {
        if (el._j0DraggableBound || el.closest('[data-j0-drag-group-container]')) {
            return;
        }
        el._j0DraggableBound = true;
        const axis = el.getAttribute('data-j0-drag-axis') || 'xy';
        const transform = axis === 'x'
            ? j0.ui.dragTransform.axisX()
            : (axis === 'y' ? j0.ui.dragTransform.axisY() : j0.ui.dragTransform.cartesian());
        j0.ui.draggable(el, {
            axis,
            ghost: el.hasAttribute('data-j0-drag-ghost'),
            snap: parseFloat(el.getAttribute('data-j0-drag-snap') || '0'),
            transform,
            onMove({ el: target, value }) { emitBoundMove(target, value); }
        });
    }

    function autoInit() {
        document.querySelectorAll('[data-j0-drag-group-container]').forEach(initGroupTrack);
        document.querySelectorAll('[data-j0-draggable]').forEach(initSingleDraggable);
    }

    j0.bus.on('system:ready', autoInit);

    j0.bus.on('dom:updated', ({ container }) => {
        if (container && container.querySelector('[data-j0-drag-group-container], [data-j0-draggable]')) {
            autoInit();
        }
    });

    j0.bus.on('window:close', ({ trigger }) => {
        const win = trigger && trigger.closest ? trigger.closest('j0-window') : null;
        if (!win) {
            return;
        }
        win.querySelectorAll('[data-j0-drag-group-container]').forEach((track) => {
            if (track._j0DragHandle) {
                track._j0DragHandle.destroy();
                track._j0DragHandle = null;
            }
        });
    });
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

    function closeAll(exceptEl) {
        activeFloaters.forEach(function (el) {
            if (exceptEl && el === exceptEl) {
                return;
            }
            el.setAttribute('data-j0-hidden', 'true');
            el.setAttribute('data-j0-floater', 'closed');
            activeFloaters.delete(el);
        });
    }

    function openAt(el, x, y) {
        if (!el) {
            return;
        }
        j0.bus.emit('ui:dismiss', { source: el });
        teleportToBody(el);
        el.setAttribute('data-j0-hidden', 'false');
        el.setAttribute('data-j0-floater', 'open');

        let targetY = y;
        const headerEl = el.firstElementChild;
        if (headerEl && headerEl.classList.contains('j0-menu-header')) {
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
        j0.bus.emit('ui:floater:open', { target: el, x: pos.x, y: pos.y });
    }

    function openForTrigger(trigger, el) {
        if (!trigger || !el) {
            return;
        }
        const rect = trigger.getBoundingClientRect();
        openAt(el, rect.left, rect.bottom + 4);
    }

    j0.ui.floatAt = openAt;
    j0.ui.floatOpen = openForTrigger;
    j0.ui.floatCloseAll = function () {
        closeAll(null);
    };

    j0.bus.on('ui:dismiss', function (payload) {
        const exceptEl = payload && payload.source ? payload.source : null;
        closeAll(exceptEl);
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
