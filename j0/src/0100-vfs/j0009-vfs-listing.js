(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || typeof j0.ns !== 'function') {
        return;
    }
    const ns = j0.ns('vfs.internal');
    if (!ns.errors || ns.listing) {
        return;
    }

    const { VfsError } = ns.errors;
    const DEFAULT_LIMIT = 500;
    const MAX_LIMIT = 5000;
    const HIDDEN = ['/.j0', '/.cas'];

    function invalid(message) {
        return new VfsError('EINVAL', message, { op: 'list' });
    }

    function options(opts) {
        const o = opts || {};
        const limit = o.limit === undefined ? DEFAULT_LIMIT : o.limit;
        if (!Number.isInteger(limit) || limit < 1) {
            throw invalid('limit must be a positive integer.');
        }
        if (o.cursor !== undefined && o.cursor !== null && typeof o.cursor !== 'string') {
            throw invalid('cursor must be a string.');
        }
        return {
            limit: Math.min(limit, MAX_LIMIT),
            cursor: typeof o.cursor === 'string' ? o.cursor : null,
            recursive: o.recursive === true,
            hidden: o.hidden === true
        };
    }

    function isHidden(path) {
        return HIDDEN.some((root) => path === root || path.startsWith(root + '/'));
    }

    function byPath(a, b) {
        if (a.path < b.path) {
            return -1;
        }
        return a.path > b.path ? 1 : 0;
    }

    function firstAfter(sorted, cursor) {
        let lo = 0;
        let hi = sorted.length;
        while (lo < hi) {
            const mid = (lo + hi) >>> 1;
            if (sorted[mid].path > cursor) {
                hi = mid;
            } else {
                lo = mid + 1;
            }
        }
        return lo;
    }

    // From a flat set of file stats: direct children of `dir`, or every descendant file when recursive.
    function shape(stats, dir, recursive) {
        const prefix = dir === '/' ? '/' : dir + '/';
        const out = [];
        const seen = new Set();
        stats.forEach((stat) => {
            if (!stat.path.startsWith(prefix)) {
                return;
            }
            const rest = stat.path.slice(prefix.length);
            const cut = rest.indexOf('/');
            if (recursive || cut < 0) {
                out.push(stat);
                return;
            }
            const sub = prefix + rest.slice(0, cut);
            if (!seen.has(sub)) {
                seen.add(sub);
                out.push({ path: sub, kind: 'dir' });
            }
        });
        return out;
    }

    // Keyset pagination: the cursor is the last path returned, so concurrent writes never duplicate an entry.
    function page(entries, opt) {
        const sorted = entries.slice().sort(byPath);
        const start = opt.cursor === null ? 0 : firstAfter(sorted, opt.cursor);
        const slice = sorted.slice(start, start + opt.limit);
        const more = start + opt.limit < sorted.length;
        return { entries: slice, cursor: more ? slice[slice.length - 1].path : null };
    }

    // For flat stores without a change feed (memory, cookie, webStorage, idb in E1).
    function run(stats, dir, opts) {
        const opt = options(opts);
        if (opts && opts.since !== undefined) {
            throw new VfsError('EUNSUPPORTED', 'This backend has no change feed.', { path: dir, op: 'list', unmet: ['changes'] });
        }
        const visible = opt.hidden ? stats : stats.filter((stat) => !isHidden(stat.path));
        return page(shape(visible, dir, opt.recursive), opt);
    }

    ns.listing = Object.freeze({ options, isHidden, shape, page, run });
})();