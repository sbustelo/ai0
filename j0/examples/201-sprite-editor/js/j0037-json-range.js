(function () {
    'use strict';

    const root = typeof globalThis !== 'undefined' ? globalThis : {};
    const GLOBAL_TARGETS = new Set([
        'actor-shadow', 'tank-pivot', 'tank-shadow', 'ladder-pivot', 'ladder-shadow'
    ]);

    function countBrackets(line) {
        let delta = 0;
        let inStr = false;
        for (let i = 0; i < line.length; i++) {
            const ch = line[i];
            if (ch === '"' && line[i - 1] !== '\\') {
                inStr = !inStr;
            } else if (!inStr && (ch === '{' || ch === '[')) {
                delta++;
            } else if (!inStr && (ch === '}' || ch === ']')) {
                delta--;
            }
        }
        return delta;
    }

    function findBlockRange(lines, key, fromLine, toLine) {
        const rx = new RegExp('^\\s*"' + key + '"\\s*:');
        for (let i = fromLine; i <= toLine; i++) {
            if (!rx.test(lines[i])) {
                continue;
            }
            let depth = countBrackets(lines[i]);
            if (depth <= 0) {
                return { start: i, end: i };
            }
            for (let j = i + 1; j <= toLine; j++) {
                depth += countBrackets(lines[j]);
                if (depth <= 0) {
                    return { start: i, end: j };
                }
            }
            return { start: i, end: toLine };
        }
        return null;
    }

    function findArrayItemRange(lines, arrStart, arrEnd, targetIdx) {
        let depth = 0;
        let itemIdx = -1;
        let itemStart = -1;
        for (let i = arrStart + 1; i < arrEnd; i++) {
            const prev = depth;
            depth += countBrackets(lines[i]);
            if (prev === 0 && depth > 0) {
                itemIdx++;
                itemStart = i;
            } else if (prev > 0 && depth === 0 && itemIdx === targetIdx) {
                return { start: itemStart, end: i };
            }
        }
        return null;
    }

    function resolveGlobalRange(lines, tgt) {
        const max = lines.length - 1;
        const map = {
            'actor-shadow': ['actor_shadow', null, 'global_config.actor_shadow'],
            'tank-pivot': ['tank', 'transform', 'global_config.tank.transform'],
            'tank-shadow': ['tank_shadow', null, 'global_config.tank_shadow'],
            'ladder-pivot': ['ladder', 'transform', 'global_config.ladder.transform'],
            'ladder-shadow': ['ladder_shadow', null, 'global_config.ladder_shadow']
        };
        const spec = map[tgt] || map['actor-shadow'];
        const outer = findBlockRange(lines, spec[0], 0, max);
        if (!outer) {
            return { start: 0, end: Math.min(3, max), path: 'global_config' };
        }
        const inner = spec[1] ? findBlockRange(lines, spec[1], outer.start, outer.end) : null;
        const rng = inner || outer;
        return { start: rng.start, end: rng.end, path: spec[2] };
    }

    function resolveSeqRange(lines, st, tgt) {
        const max = lines.length - 1;
        const base = 'sequences.' + st.seq;
        const meta = findBlockRange(lines, 'meta', 0, max);
        const frames = findBlockRange(lines, 'frames', 0, max);
        const frameRng = frames ? findArrayItemRange(lines, frames.start, frames.end, st.fIdx) : null;
        if (tgt === 'stride' && meta) {
            const r = findBlockRange(lines, 'stride', meta.start, meta.end) || meta;
            return { start: r.start, end: r.end, path: base + '.meta.stride' };
        }
        if ((tgt === 'tank-position' || tgt === 'ladder-position') && meta) {
            const key = tgt === 'tank-position' ? 'tank' : 'ladder';
            const props = findBlockRange(lines, 'props', meta.start, meta.end) || meta;
            const sub = findBlockRange(lines, key, props.start, props.end) || props;
            return { start: sub.start, end: sub.end, path: base + '.meta.props.' + key };
        }
        const subMap = { 'actor-pivot': 'body', 'brush-offset': 'brush', 'actor-delta': 'delta' };
        if (frameRng && subMap[tgt]) {
            const sub = findBlockRange(lines, subMap[tgt], frameRng.start, frameRng.end) || frameRng;
            return { start: sub.start, end: sub.end, path: base + '.frames[' + st.fIdx + '].' + subMap[tgt] };
        }
        return frameRng
            ? { start: frameRng.start, end: frameRng.end, path: base + '.frames[' + st.fIdx + ']' }
            : { start: 0, end: max, path: base };
    }

    const ns = root.j0 && typeof root.j0.ns === 'function' ? root.j0.ns('pintor.jsonRange') : (root.PintorJsonRange = {});
    Object.assign(ns, {
        isGlobalTarget: function (tgt) { return GLOBAL_TARGETS.has(tgt); },
        resolveRange: function (lines, scope, st, tgt) {
            return scope === 'global' ? resolveGlobalRange(lines, tgt) : resolveSeqRange(lines, st, tgt);
        }
    });
})();