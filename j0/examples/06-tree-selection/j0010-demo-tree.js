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