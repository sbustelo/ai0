// PATH: j0/src/0010-kernel/j0016-services.js
(function () {
    'use strict';

    const root = typeof globalThis !== 'undefined' ? globalThis : {};
    const j0 = root.j0;
    if (!j0 || !j0.bus || !j0.registry || typeof j0.provide === 'function') {
        return;
    }

    const TIER_RANK = { core: 10, plus: 20, pro: 30, god: 40 };
    const serviceTiers = new Map();
    const namespaces = new Map();

    function resolveRank(options) {
        if (!options || typeof options !== 'object') {
            return TIER_RANK.core;
        }
        if (typeof options.rank === 'number') {
            return options.rank;
        }
        const key = String(options.tier || 'core').toLowerCase();
        return TIER_RANK[key] || TIER_RANK.core;
    }

    j0.provide = function (name, instance, options) {
        const key = String(name || '').trim();
        if (key === '') {
            throw new Error('[j0.provide] Service name must be a non-empty string.');
        }
        const rank = resolveRank(options);
        const prevRank = serviceTiers.has(key) ? serviceTiers.get(key) : -1;
        if (rank < prevRank) {
            return j0.get(key);
        }
        const tier = (options && options.tier) ? String(options.tier).toLowerCase() : 'core';
        serviceTiers.set(key, rank);
        j0.register(key, instance);
        j0.bus.emit('j0:service:provided', { name: key, tier: tier });
        return instance;
    };

    j0.optional = function (name) {
        return j0.get(String(name || '').trim());
    };

    j0.require = function (name) {
        const key = String(name || '').trim();
        if (!j0.has(key)) {
            const msg = '[j0.require] Missing required service: ' + key;
            j0.logger.error(msg);
            throw new Error(msg);
        }
        return j0.get(key);
    };

    j0.ns = function (nsName) {
        const key = String(nsName || '').trim();
        if (key === '') {
            throw new Error('[j0.ns] Namespace key must be a non-empty string.');
        }
        if (!namespaces.has(key)) {
            namespaces.set(key, Object.create(null));
        }
        return namespaces.get(key);
    };

    j0.bus.schema['j0:service:provided'] = { name: 'string', tier: 'string' };

    const priorServices = (j0.services && typeof j0.services === 'object') ? j0.services : null;
    if (priorServices) {
        Object.keys(priorServices).forEach(function (k) {
            if (!j0.has(k)) {
                j0.provide(k, priorServices[k], { tier: 'core' });
            }
        });
    }

    if (typeof Proxy === 'function') {
        j0.services = new Proxy(Object.create(null), {
            get: function (_t, prop) {
                return typeof prop === 'string' ? j0.optional(prop) : undefined;
            },
            set: function (_t, prop, value) {
                if (typeof prop === 'string') {
                    j0.provide(prop, value, { tier: 'core' });
                }
                return true;
            },
            has: function (_t, prop) {
                return typeof prop === 'string' && j0.has(prop);
            }
        });
    }
})();