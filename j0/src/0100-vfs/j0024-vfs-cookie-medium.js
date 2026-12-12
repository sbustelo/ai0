(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || typeof j0.ns !== 'function') {
        return;
    }
    const ns = j0.ns('vfs.internal');
    if (!ns.errors || ns.cookieMedium) {
        return;
    }

    const { VfsError } = ns.errors;
    const encoder = new TextEncoder();
    const decoder = new TextDecoder('utf-8', { ignoreBOM: true });
    const PAIR = /^([A-Za-z0-9_-]+):([^|]*)$/;
    const WIRE = /^[A-Za-z0-9._-]{1,64}$/;
    const BUDGET = 3800;

    const ctx = (op, path) => ({ op, path });
    const corrupt = (message, cause) => new VfsError('ECORRUPT', message, { cause });

    function jarOf(provided) {
        return function jar() {
            const doc = provided || globalThis.document;
            if (!doc || typeof doc.cookie !== 'string') {
                const info = { unmet: ['cookie'], reason: 'cookie-unavailable' };
                throw new VfsError('EUNSUPPORTED', 'Cookies are unavailable.', info);
            }
            return doc;
        };
    }

    function rawCookie(doc, name) {
        const prefix = name + '=';
        const part = String(doc.cookie).split(';').map((piece) => piece.trim()).find((piece) => piece.startsWith(prefix));
        return part === undefined ? '' : part.slice(prefix.length);
    }

    // Strict parsing throws ECORRUPT. Lenient parsing treats a damaged cookie as empty so a write can heal it.
    function parseStrict(raw) {
        const pairs = new Map();
        if (raw === '') {
            return pairs;
        }
        let text = '';
        try {
            text = decodeURIComponent(raw);
        } catch (err) {
            throw corrupt('Cookie is not valid percent-encoding.', err);
        }
        text.split('|').forEach((piece) => {
            const match = PAIR.exec(piece);
            if (match === null) {
                throw corrupt('Cookie has a malformed pair.');
            }
            pairs.set(match[1], match[2]);
        });
        return pairs;
    }

    function parseLenient(raw) {
        try {
            return parseStrict(raw);
        } catch (err) {
            return new Map();
        }
    }

    function attrs(env, age) {
        const list = ['path=' + env.path, 'max-age=' + age, 'SameSite=Lax'];
        return list.concat(env.secure ? ['Secure'] : []).join('; ');
    }

    function persist(env, pairs, context) {
        const doc = env.jar();
        const joined = Array.from(pairs, ([short, wire]) => short + ':' + wire).join('|');
        const encoded = pairs.size === 0 ? '' : encodeURIComponent(joined);
        if (env.name.length + 1 + encoded.length > BUDGET) {
            throw new VfsError('EQUOTA', 'Cookie budget of ' + BUDGET + ' bytes exceeded.', context);
        }
        doc.cookie = env.name + '=' + encoded + '; ' + attrs(env, pairs.size === 0 ? 0 : env.maxAge);
        if (rawCookie(doc, env.name) !== encoded) {
            const info = Object.assign({ reason: 'cookie-write-blocked' }, context);
            throw new VfsError('EIO', 'The browser did not keep the cookie.', info);
        }
    }

    function toWire(spec, value, context) {
        let wire = null;
        try {
            wire = spec.encode(value);
        } catch (err) {
            throw new VfsError('EINVAL', 'Value cannot be encoded for the cookie.', Object.assign({ cause: err }, context));
        }
        if (typeof wire !== 'string' || !WIRE.test(wire)) {
            throw new VfsError('EINVAL', 'Encoded value must match [A-Za-z0-9._-]{1,64}.', context);
        }
        return wire;
    }

    function fromWire(spec, wire, path) {
        let value = null;
        try {
            value = spec.decode(wire);
        } catch (err) {
            throw new VfsError('ECORRUPT', 'Cookie value cannot be decoded.', { path, cause: err });
        }
        if (typeof value !== 'string') {
            throw new VfsError('ECORRUPT', 'The decoder must return a string.', { path });
        }
        return value;
    }

    function probe(env) {
        try {
            const doc = env.jar();
            const key = env.name + '_probe';
            doc.cookie = key + '=1; ' + attrs(env, 60);
            const kept = rawCookie(doc, key) === '1';
            doc.cookie = key + '=; ' + attrs(env, 0);
            return kept ? { ok: true } : { ok: false, reason: 'cookie-write-blocked' };
        } catch (err) {
            return { ok: false, reason: String((err && (err.reason || err.name)) || 'cookie-error') };
        }
    }

    function checkWritable(rec, context) {
        if (rec.mime !== 'text/plain' || Object.keys(rec.meta).length > 0) {
            const info = Object.assign({ unmet: ['meta'] }, context);
            throw new VfsError('EUNSUPPORTED', 'A cookie stores plain text only: no meta and no other mime.', info);
        }
    }

    // env: { name, path, maxAge, secure, map (path -> { short, encode, decode }), jar() }
    function create(env) {
        const read = (strict) => (strict ? parseStrict : parseLenient)(rawCookie(env.jar(), env.name));
        return {
            get(path) {
                const spec = env.map.get(path);
                const wire = spec === undefined ? undefined : read(true).get(spec.short);
                if (wire === undefined) {
                    return null;
                }
                return { bytes: encoder.encode(fromWire(spec, wire, path)), mime: 'text/plain', meta: {} };
            },
            has(path) {
                const spec = env.map.get(path);
                return spec !== undefined && read(false).has(spec.short);
            },
            put(path, rec) {
                const context = ctx('write', path);
                const spec = env.map.get(path);
                if (spec === undefined) {
                    throw new VfsError('EINVAL', 'Path is not in the cookie map: ' + path, context);
                }
                checkWritable(rec, context);
                const pairs = read(false);
                pairs.set(spec.short, toWire(spec, decoder.decode(rec.bytes), context));
                persist(env, pairs, context);
            },
            del(path) {
                const spec = env.map.get(path);
                const pairs = read(false);
                if (spec !== undefined && pairs.delete(spec.short)) {
                    persist(env, pairs, ctx('remove', path));
                }
            },
            paths() {
                const pairs = read(false);
                return Array.from(env.map).filter(([, spec]) => pairs.has(spec.short)).map(([path]) => path);
            },
            assertReadable: () => read(true),
            probe: () => probe(env)
        };
    }

    ns.cookieMedium = Object.freeze({ create, jarOf, BUDGET });
})();