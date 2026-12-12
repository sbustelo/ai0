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

    function toggleNode(st, policy, id, checked) {
        const node = st.nodes.get(id);
        if (!node) {
            return;
        }
        if (node.type === 'leaf') {
            (isDetached(st, id) ? st.overrides : st.intent).set(id, Boolean(checked));
            return;
        }
        policy.toggleBranch(id, checked);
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

    function createState(config) {
        const st = {
            nodes: new Map(),
            rootIds: [],
            activeRules: new Set(Array.isArray(config.activeRules) ? config.activeRules : []),
            intent: new Map(),
            overrides: new Map(),
            visibleIds: null,
            propagation: 'cascade',
            own: new Map(),
            mixed: new Map()
        };
        indexTree(Array.isArray(config.items) ? config.items : [], null, st.nodes, st.rootIds);
        st.nodes.forEach(function (node) {
            if (node.type === 'leaf') {
                st.intent.set(node.id, config.defaultChecked !== false);
            }
        });
        return st;
    }

    function buildApi(st, policy) {
        return {
            nodes: st.nodes,
            rootIds: st.rootIds,
            isDetached: function (id) { return isDetached(st, id); },
            isVisible: function (id) { return isVisible(st, id); },
            isLeafChecked: function (id) { return isLeafChecked(st, id); },
            getBranchState: policy.getBranchState,
            toggleNode: function (id, checked) { toggleNode(st, policy, id, checked); },
            setRuleBlocked: function (tag, blocked) { setRuleBlocked(st, tag, blocked); },
            setVisibleIds: function (setOrNull) { st.visibleIds = setOrNull; },
            getEffectiveLeaves: function () { return getEffectiveLeaves(st); },
            getBlockedCounts: function () { return getBlockedCounts(st); },
            setPropagation: policy.setPropagation,
            getPropagation: function () { return st.propagation; },
            setMixed: policy.setMixed,
            getSelectedIds: policy.getSelectedIds
        };
    }

    function createSelectionModel(config) {
        const st = createState(config);
        const policy = globalThis.j0.createBranchPolicy(st, {
            collectLeaves: collectLeaves,
            isDetached: isDetached,
            isVisible: isVisible,
            isLeafChecked: isLeafChecked
        });
        if (config.propagation !== undefined) {
            policy.setPropagation(config.propagation);
        }
        return buildApi(st, policy);
    }

    globalThis.j0 = globalThis.j0 || {};
    globalThis.j0.createSelectionModel = createSelectionModel;
})();