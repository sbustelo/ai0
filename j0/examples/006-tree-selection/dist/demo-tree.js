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
/* === SOURCE: j0010-selection-model.js === */
// PATH: j0/src/0550-ui-tree/j0010-selection-model.js
(function () {
    'use strict';

    function indexTree(items, parentId, map, roots) {
        items.forEach(function (raw) {
            const node = {
                id: String(raw.id),
                parentId: parentId,
                label: String(raw.label || raw.id),
                icon: String(raw.icon || ''),
                type: raw.type === 'branch' ? 'branch' : 'leaf',
                ruleTag: raw.ruleTag ? String(raw.ruleTag) : '',
                children: []
            };
            map.set(node.id, node);
            if (parentId === null) {
                roots.push(node.id);
            } else {
                map.get(parentId).children.push(node.id);
            }
            if (Array.isArray(raw.children) && raw.children.length > 0) {
                indexTree(raw.children, node.id, map, roots);
            }
        });
    }

    function isDetached(st, id) {
        const node = st.nodes.get(id);
        return Boolean(node && node.ruleTag && st.activeRules.has(node.ruleTag));
    }

    function isVisible(st, id) {
        return st.visibleIds === null || st.visibleIds.has(id);
    }

    function isLeafChecked(st, id) {
        return isDetached(st, id) ? Boolean(st.overrides.get(id)) : Boolean(st.intent.get(id));
    }

    function collectLeaves(st, id, out) {
        const node = st.nodes.get(id);
        if (!node) {
            return;
        }
        if (node.type === 'leaf') {
            out.push(node);
            return;
        }
        node.children.forEach(function (cid) {
            collectLeaves(st, cid, out);
        });
    }

    function getBranchState(st, id) {
        const leaves = [];
        collectLeaves(st, id, leaves);
        let eligible = 0;
        let checked = 0;
        let hidden = 0;

        leaves.forEach(function (leaf) {
            if (!isVisible(st, leaf.id)) {
                hidden++;
            }
            if (isDetached(st, leaf.id)) {
                return;
            }
            eligible++;
            if (st.intent.get(leaf.id)) {
                checked++;
            }
        });

        if (eligible === 0) {
            return { checked: false, indeterminate: false, hiddenCount: hidden };
        }
        const allChecked = checked === eligible;
        return { checked: allChecked, indeterminate: !allChecked && checked > 0, hiddenCount: hidden };
    }

    function toggleNode(st, id, checked) {
        const node = st.nodes.get(id);
        if (!node) {
            return;
        }
        if (node.type === 'leaf') {
            (isDetached(st, id) ? st.overrides : st.intent).set(id, Boolean(checked));
            return;
        }
        const leaves = [];
        collectLeaves(st, id, leaves);
        leaves.forEach(function (leaf) {
            if (isVisible(st, leaf.id) && !isDetached(st, leaf.id)) {
                st.intent.set(leaf.id, Boolean(checked));
            }
        });
    }

    function setRuleBlocked(st, ruleTag, blocked) {
        if (blocked) {
            st.activeRules.add(ruleTag);
            return;
        }
        st.activeRules.delete(ruleTag);
        st.nodes.forEach(function (node) {
            if (node.ruleTag === ruleTag) {
                st.overrides.delete(node.id);
            }
        });
    }

    function getEffectiveLeaves(st) {
        const out = [];
        st.nodes.forEach(function (node) {
            if (node.type === 'leaf' && isLeafChecked(st, node.id)) {
                out.push(node);
            }
        });
        return out;
    }

    function getBlockedCounts(st) {
        const counts = Object.create(null);
        st.nodes.forEach(function (node) {
            if (node.type === 'leaf' && node.ruleTag && isDetached(st, node.id) && st.intent.get(node.id) && !st.overrides.get(node.id)) {
                counts[node.ruleTag] = (counts[node.ruleTag] || 0) + 1;
            }
        });
        return counts;
    }

    function createSelectionModel(config) {
        const st = {
            nodes: new Map(),
            rootIds: [],
            activeRules: new Set(Array.isArray(config.activeRules) ? config.activeRules : []),
            intent: new Map(),
            overrides: new Map(),
            visibleIds: null
        };
        indexTree(Array.isArray(config.items) ? config.items : [], null, st.nodes, st.rootIds);
        st.nodes.forEach(function (node) {
            if (node.type === 'leaf') {
                st.intent.set(node.id, config.defaultChecked !== false);
            }
        });
        return {
            nodes: st.nodes,
            rootIds: st.rootIds,
            isDetached: function (id) { return isDetached(st, id); },
            isVisible: function (id) { return isVisible(st, id); },
            isLeafChecked: function (id) { return isLeafChecked(st, id); },
            getBranchState: function (id) { return getBranchState(st, id); },
            toggleNode: function (id, checked) { toggleNode(st, id, checked); },
            setRuleBlocked: function (tag, blocked) { setRuleBlocked(st, tag, blocked); },
            setVisibleIds: function (setOrNull) { st.visibleIds = setOrNull; },
            getEffectiveLeaves: function () { return getEffectiveLeaves(st); },
            getBlockedCounts: function () { return getBlockedCounts(st); }
        };
    }

    globalThis.j0 = globalThis.j0 || {};
    globalThis.j0.createSelectionModel = createSelectionModel;
})();
;
/* === SOURCE: j0020-j0-tree.js === */
// PATH: j0/src/0550-ui-tree/j0020-j0-tree.js
(function () {
    'use strict';

    function defaultRenderItem(node) {
        const wrap = document.createElement('span');
        wrap.className = 'j0-tree-item';
        if (node.icon) {
            const ic = document.createElement('span');
            ic.textContent = node.icon;
            wrap.appendChild(ic);
        }
        const lbl = document.createElement('span');
        lbl.className = 'j0-tree-label';
        lbl.textContent = node.label;
        wrap.appendChild(lbl);
        return wrap;
    }

    function createCaretEl(ctx, node) {
        if (node.type !== 'branch') {
            const sp = document.createElement('span');
            sp.className = 'j0-tree-caret-spacer';
            return sp;
        }
        const caret = document.createElement('button');
        caret.type = 'button';
        caret.className = 'j0-tree-caret';
        caret.textContent = ctx.collapsed.has(node.id) ? '▸' : '▾';
        caret.addEventListener('click', function () {
            if (ctx.collapsed.has(node.id)) {
                ctx.collapsed.delete(node.id);
            } else {
                ctx.collapsed.add(node.id);
            }
            renderTree(ctx);
        });
        return caret;
    }

    function createCheckboxEl(ctx, node) {
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        if (ctx.model.isDetached(node.id)) {
            cb.setAttribute('data-j0-check-detached', '');
            if (ctx.detachedHintId) {
                cb.setAttribute('aria-describedby', ctx.detachedHintId);
            }
        }
        if (node.type === 'branch') {
            const st = ctx.model.getBranchState(node.id);
            cb.checked = st.checked;
            cb.indeterminate = st.indeterminate;
        } else {
            cb.checked = ctx.model.isLeafChecked(node.id);
        }
        cb.addEventListener('change', function () {
            ctx.model.toggleNode(node.id, cb.checked);
            renderTree(ctx);
            if (globalThis.j0 && globalThis.j0.bus) {
                globalThis.j0.bus.emit('j0:tree:selection-changed', { id: node.id });
            }
        });
        return cb;
    }

    function buildRow(ctx, node) {
        const row = document.createElement('div');
        row.className = 'j0-tree-row';
        row.setAttribute('data-j0-detached', ctx.model.isDetached(node.id) ? 'true' : 'false');
        row.appendChild(createCaretEl(ctx, node));
        row.appendChild(createCheckboxEl(ctx, node));

        const itemEl = ctx.renderItem(node);
        itemEl.addEventListener('click', function () {
            ctx.selectedId = node.id;
            renderTree(ctx);
            if (globalThis.j0 && globalThis.j0.bus) {
                globalThis.j0.bus.emit('j0:tree:select', { id: node.id, node: node });
            }
        });
        row.appendChild(itemEl);

        if (ctx.activeQuery !== '' && node.label.toLowerCase().includes(ctx.activeQuery)) {
            const rev = document.createElement('button');
            rev.type = 'button';
            rev.className = 'j0-tree-reveal';
            rev.textContent = '↺ Reveal';
            rev.addEventListener('click', function (ev) {
                ev.stopPropagation();
                revealNode(ctx, node.id);
            });
            row.appendChild(rev);
        }
        return row;
    }

    function buildNodeEl(ctx, id) {
        const node = ctx.model.nodes.get(id);
        const li = document.createElement('li');
        li.className = 'j0-tree-node';
        li.setAttribute('data-j0-node-id', id);
        li.setAttribute('data-j0-hidden', ctx.model.isVisible(id) ? 'false' : 'true');
        li.setAttribute('data-j0-collapsed', ctx.collapsed.has(id) ? 'true' : 'false');
        li.setAttribute('data-j0-selected', ctx.selectedId === id ? 'true' : 'false');
        li.appendChild(buildRow(ctx, node));

        if (node.type === 'branch') {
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
                const note = document.createElement('li');
                note.className = 'j0-tree-hidden-note';
                note.textContent = '… ' + hiddenDirect + ' hidden item' + (hiddenDirect === 1 ? '' : 's');
                ul.appendChild(note);
            }
            li.appendChild(ul);
        }
        return li;
    }

    function renderTree(ctx) {
        ctx.hostEl.textContent = '';
        const ul = document.createElement('ul');
        ul.className = 'j0-tree';
        ctx.model.rootIds.forEach(function (rid) {
            ul.appendChild(buildNodeEl(ctx, rid));
        });
        ctx.hostEl.appendChild(ul);
    }

    function searchTree(ctx, rawQuery) {
        ctx.activeQuery = String(rawQuery || '').trim().toLowerCase();
        if (ctx.activeQuery === '') {
            ctx.model.setVisibleIds(null);
            renderTree(ctx);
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
        renderTree(ctx);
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
        renderTree(ctx);
        const target = ctx.hostEl.querySelector('[data-j0-node-id="' + id + '"] > .j0-tree-row');
        if (target && typeof target.scrollIntoView === 'function') {
            target.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
        if (globalThis.j0 && globalThis.j0.bus) {
            globalThis.j0.bus.emit('j0:tree:reveal', { id: id });
        }
    }

    function mountTree(hostEl, options) {
        const ctx = {
            hostEl: hostEl,
            model: options.model,
            renderItem: typeof options.renderItem === 'function' ? options.renderItem : defaultRenderItem,
            detachedHintId: String(options.detachedHintId || ''),
            collapsed: new Set(),
            selectedId: '',
            activeQuery: ''
        };
        renderTree(ctx);
        return {
            render: function () { renderTree(ctx); },
            search: function (q) { searchTree(ctx, q); },
            revealNode: function (id) { revealNode(ctx, id); }
        };
    }

    globalThis.j0 = globalThis.j0 || {};
    globalThis.j0.mountTree = mountTree;
})();
;
/* === SOURCE: j0010-demo-tree.js === */
// PATH: j0/examples/06-tree-selection/j0010-demo-tree.js
(function () {
    'use strict';

    const SAMPLE_TREE = [
        {
            id: 'src',
            label: 'src',
            icon: '📁',
            type: 'branch',
            children: [
                { id: 'src/app.js', label: 'app.js', icon: '📄', type: 'leaf' },
                { id: 'src/inspect.php', label: 'patcher-inspect.php', icon: '📄', type: 'leaf' },
                { id: 'src/_draft.js', label: '_draft.js', icon: '📄', type: 'leaf', ruleTag: 'disabled' },
                { id: 'src/.env', label: '.env', icon: '🔒', type: 'leaf', ruleTag: 'hidden' }
            ]
        },
        {
            id: 'docs',
            label: 'docs',
            icon: '📁',
            type: 'branch',
            children: [
                { id: 'docs/readme.md', label: 'README.md', icon: '📝', type: 'leaf' },
                { id: 'docs/backlog.md', label: 'backlog.md', icon: '📝', type: 'leaf' },
                { id: 'docs/bak', label: '_📦backlog-backup.md', icon: '📦', type: 'leaf', ruleTag: 'backup' }
            ]
        }
    ];

    const RULES = [
        { tag: 'disabled', label: 'Disabled (_*)' },
        { tag: 'hidden', label: 'Hidden / Dotfiles (.*)' },
        { tag: 'backup', label: 'Backups (_📦)' }
    ];

    const treeHost = document.querySelector('[data-demo-tree-host]');
    const flatList = document.querySelector('[data-demo-flat-list]');
    const countEl = document.querySelector('[data-demo-checked-count]');
    const rulesList = document.querySelector('[data-demo-rules-list]');
    const searchInput = document.querySelector('[data-demo-search]');
    const themeBtn = document.querySelector('[data-demo-theme-toggle]');

    if (!treeHost || !globalThis.j0 || typeof globalThis.j0.createSelectionModel !== 'function') {
        return;
    }

    const model = globalThis.j0.createSelectionModel({
        items: SAMPLE_TREE,
        activeRules: ['disabled', 'hidden', 'backup'],
        defaultChecked: true
    });

    function renderItem(node) {
        const wrap = document.createElement('span');
        wrap.className = 'j0-tree-item';
        if (node.icon) {
            const ic = document.createElement('span');
            ic.textContent = node.icon;
            wrap.appendChild(ic);
        }
        const lbl = document.createElement('span');
        lbl.className = 'j0-tree-label';
        const suffix = model.isDetached(node.id) && model.isLeafChecked(node.id) ? ' (override)' : '';
        lbl.textContent = node.label + suffix;
        wrap.appendChild(lbl);
        return wrap;
    }

    const tree = globalThis.j0.mountTree(treeHost, {
        model: model,
        renderItem: renderItem,
        detachedHintId: 'demo-detached-hint'
    });

    function renderFlatList() {
        const leaves = model.getEffectiveLeaves();
        countEl.textContent = String(leaves.length);
        flatList.textContent = '';
        leaves.forEach(function (leaf) {
            const li = document.createElement('li');
            li.className = 'demo-flat-row';
            const cb = document.createElement('input');
            cb.type = 'checkbox';
            cb.checked = true;
            if (model.isDetached(leaf.id)) {
                cb.setAttribute('data-j0-check-detached', '');
            }
            cb.addEventListener('change', function () {
                model.toggleNode(leaf.id, false);
                syncAll();
            });
            li.appendChild(cb);
            li.appendChild(renderItem(leaf));
            flatList.appendChild(li);
        });
    }

    function renderRules() {
        const blocked = model.getBlockedCounts();
        rulesList.textContent = '';
        RULES.forEach(function (rule) {
            const li = document.createElement('li');
            li.className = 'demo-rule-row';
            const lbl = document.createElement('label');
            lbl.className = 'demo-rule-label';
            const cb = document.createElement('input');
            cb.type = 'checkbox';
            cb.checked = !model.isDetached(findSampleByRule(rule.tag));
            cb.addEventListener('change', function () {
                model.setRuleBlocked(rule.tag, !cb.checked);
                syncAll();
            });
            const txt = document.createElement('span');
            txt.textContent = rule.label;
            lbl.appendChild(cb);
            lbl.appendChild(txt);

            const badge = document.createElement('span');
            badge.className = 'demo-badge';
            badge.textContent = String(blocked[rule.tag] || 0);

            li.appendChild(lbl);
            li.appendChild(badge);
            rulesList.appendChild(li);
        });
    }

    function findSampleByRule(tag) {
        let hit = '';
        model.nodes.forEach(function (n) {
            if (!hit && n.ruleTag === tag) {
                hit = n.id;
            }
        });
        return hit;
    }

    function syncAll() {
        tree.render();
        renderFlatList();
        renderRules();
    }

    if (searchInput) {
        searchInput.addEventListener('input', function () {
            tree.search(searchInput.value);
        });
    }

    if (themeBtn) {
        themeBtn.addEventListener('click', function () {
            const html = document.documentElement;
            const cur = html.getAttribute('data-ipax') || 'mode:dark';
            html.setAttribute('data-ipax', cur.includes('mode:dark') ? 'mode:light' : 'mode:dark');
        });
    }

    if (globalThis.j0.bus && typeof globalThis.j0.bus.on === 'function') {
        globalThis.j0.bus.on('j0:tree:selection-changed', syncAll);
        globalThis.j0.bus.on('j0:tree:reveal', function () {
            if (searchInput) {
                searchInput.value = '';
            }
        });
    }

    syncAll();
})();
