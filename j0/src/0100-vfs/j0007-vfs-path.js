(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || typeof j0.ns !== 'function') {
        return;
    }
    const ns = j0.ns('vfs.internal');
    if (!ns.errors || ns.path) {
        return;
    }

    const { VfsError } = ns.errors;
    const encoder = new TextEncoder();
    const FORBIDDEN = /[\u0000-\u001f\u007f\\]/;
    const LONE_SURROGATE = /[\ud800-\udbff](?![\udc00-\udfff])|(?:^|[^\ud800-\udbff])[\udc00-\udfff]/;
    const MOUNT = /^[a-z][a-z0-9-]{0,31}$/;
    const MAX_SEGMENT = 255;
    const MAX_PATH = 1024;

    function invalid(message, path) {
        return new VfsError('EINVAL', message, { path: typeof path === 'string' ? path : '' });
    }

    function byteLength(text) {
        return encoder.encode(text).length;
    }

    function checkSegment(segment, whole) {
        if (segment === '' || segment === '.' || segment === '..') {
            throw invalid('Path has an empty, "." or ".." segment.', whole);
        }
        if (byteLength(segment) > MAX_SEGMENT) {
            throw invalid('Path segment exceeds ' + MAX_SEGMENT + ' bytes.', whole);
        }
    }

    function norm(input, options = {}) {
        if (typeof input !== 'string' || input.charAt(0) !== '/') {
            throw invalid('Path must be a string starting with "/".', input);
        }
        if (FORBIDDEN.test(input) || LONE_SURROGATE.test(input)) {
            throw invalid('Path has control characters, backslash or invalid Unicode.', input);
        }
        if (input === '/') {
            return '/';
        }
        const trimmed = options.trailing && input.endsWith('/') ? input.slice(0, -1) : input;
        const segments = trimmed.slice(1).split('/');
        segments.forEach((segment) => checkSegment(segment, input));
        const out = '/' + segments.join('/');
        if (byteLength(out) > MAX_PATH) {
            throw invalid('Path exceeds ' + MAX_PATH + ' bytes.', input);
        }
        return out;
    }

    function join(...parts) {
        const cleaned = parts
            .map((part) => String(part).replace(/^\/+|\/+$/g, ''))
            .filter((part) => part !== '');
        return norm('/' + cleaned.join('/'));
    }

    function parent(path) {
        const p = norm(path);
        const idx = p.lastIndexOf('/');
        return idx <= 0 ? '/' : p.slice(0, idx);
    }

    function base(path) {
        const p = norm(path);
        return p === '/' ? '' : p.slice(p.lastIndexOf('/') + 1);
    }

    function ext(path) {
        const name = base(path);
        const idx = name.lastIndexOf('.');
        return idx <= 0 ? '' : name.slice(idx + 1);
    }

    function under(path, dir) {
        const p = norm(path);
        const d = norm(dir);
        return d === '/' || p === d || p.startsWith(d + '/');
    }

    function segmentsOf(path) {
        return path === '/' ? [] : path.slice(1).split('/');
    }

    function globSegments(glob) {
        const out = [];
        segmentsOf(norm(glob)).forEach((segment) => {
            if (segment.includes('*') && segment !== '*' && segment !== '**') {
                throw invalid('Glob wildcard must be a whole segment ("*" or "**").', glob);
            }
            if (segment !== '**' || out[out.length - 1] !== '**') {
                out.push(segment);
            }
        });
        return out;
    }

    function cell(g, s, dp, gi, si) {
        const more = si < s.length;
        if (g[gi] === '**') {
            return dp[gi + 1][si] || (more && dp[gi][si + 1]);
        }
        return more && (g[gi] === '*' || g[gi] === s[si]) && dp[gi + 1][si + 1];
    }

    function matchSegments(g, s) {
        const dp = Array.from({ length: g.length + 1 }, () => new Array(s.length + 1).fill(false));
        dp[g.length][s.length] = true;
        for (let gi = g.length - 1; gi >= 0; gi--) {
            for (let si = s.length; si >= 0; si--) {
                dp[gi][si] = Boolean(cell(g, s, dp, gi, si));
            }
        }
        return dp[0][0];
    }

    function match(glob, path) {
        return matchSegments(globSegments(glob), segmentsOf(norm(path)));
    }

    function isMount(name) {
        return typeof name === 'string' && MOUNT.test(name);
    }

    function parseSpec(spec, options) {
        const text = typeof spec === 'string' ? spec : '';
        const idx = text.indexOf(':/');
        const mount = idx < 0 ? text : text.slice(0, idx);
        if (!isMount(mount)) {
            throw invalid('Invalid mount name in spec.', text);
        }
        return { mount, path: idx < 0 ? '/' : norm(text.slice(idx + 1), options) };
    }

    ns.path = Object.freeze({ norm, join, parent, base, ext, under, match, isMount, parseSpec });
})();