(function () {
    'use strict';

    const MODES = ['cascade', 'independent'];

    function leavesOf(c, id) {
        const leaves = [];
        c.h.collectLeaves(c.st, id, leaves);
        return leaves;
    }

    function hiddenCount(c, id) {
        return leavesOf(c, id).filter(function (leaf) {
            return !c.h.isVisible(c.st, leaf.id);
        }).length;
    }

    function cascadeState(c, id) {
        let eligible = 0;
        let checked = 0;
        leavesOf(c, id).forEach(function (leaf) {
            if (c.h.isDetached(c.st, leaf.id)) {
                return;
            }
            eligible++;
            if (c.st.intent.get(leaf.id)) {
                checked++;
            }
        });
        if (eligible === 0) {
            return { checked: false, indeterminate: false };
        }
        const allChecked = checked === eligible;
        return { checked: allChecked, indeterminate: !allChecked && checked > 0 };
    }

    function getBranchState(c, id) {
        const base = c.st.propagation === 'independent'
            ? { checked: Boolean(c.st.own.get(id)), indeterminate: false }
            : cascadeState(c, id);
        const forced = c.st.mixed.get(id) === true;
        return {
            checked: forced ? false : base.checked,
            indeterminate: forced ? true : base.indeterminate,
            hiddenCount: hiddenCount(c, id)
        };
    }

    function toggleBranch(c, id, checked) {
        if (c.st.propagation === 'independent') {
            c.st.own.set(id, Boolean(checked));
            return;
        }
        leavesOf(c, id).forEach(function (leaf) {
            if (c.h.isVisible(c.st, leaf.id) && !c.h.isDetached(c.st, leaf.id)) {
                c.st.intent.set(leaf.id, Boolean(checked));
            }
        });
    }

    function setPropagation(c, mode) {
        if (MODES.indexOf(mode) < 0) {
            throw new Error('j0 selection model: unknown propagation "' + mode + '"');
        }
        if (mode === c.st.propagation) {
            return;
        }
        c.st.own.clear();
        if (mode === 'independent') {
            c.st.nodes.forEach(function (node) {
                if (node.type === 'branch') {
                    c.st.own.set(node.id, cascadeState(c, node.id).checked);
                }
            });
        }
        c.st.propagation = mode;
    }

    function setMixed(st, id, value) {
        const node = st.nodes.get(id);
        if (!node || node.type !== 'branch') {
            throw new Error('j0 selection model: setMixed needs a branch id, got "' + id + '"');
        }
        if (value === true) {
            st.mixed.set(id, true);
        } else if (value === null) {
            st.mixed.delete(id);
        } else {
            throw new Error('j0 selection model: setMixed value must be true or null');
        }
    }

    function getSelectedIds(c) {
        const out = [];
        c.st.nodes.forEach(function (node) {
            const isOn = node.type === 'leaf'
                ? c.h.isLeafChecked(c.st, node.id)
                : (c.st.propagation === 'independent' && Boolean(c.st.own.get(node.id)));
            if (isOn) {
                out.push(node.id);
            }
        });
        return out;
    }

    function createBranchPolicy(st, helpers) {
        const c = { st: st, h: helpers };
        return {
            getBranchState: function (id) { return getBranchState(c, id); },
            toggleBranch: function (id, checked) { toggleBranch(c, id, checked); },
            setPropagation: function (mode) { setPropagation(c, mode); },
            setMixed: function (id, value) { setMixed(c.st, id, value); },
            getSelectedIds: function () { return getSelectedIds(c); }
        };
    }

    globalThis.j0 = globalThis.j0 || {};
    globalThis.j0.createBranchPolicy = createBranchPolicy;
})();