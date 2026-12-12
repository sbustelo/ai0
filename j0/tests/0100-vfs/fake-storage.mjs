// Test doubles for Web Storage and the window `storage` event.
const quotaError = () => Object.assign(new Error('Quota exceeded'), { name: 'QuotaExceededError', code: 22 });

export function fakeStorage({ quota = Infinity } = {}) {
    const raw = new Map();
    const size = () => Array.from(raw).reduce((sum, [k, v]) => sum + k.length + v.length, 0);
    return {
        raw,
        get length() { return raw.size; },
        key: (index) => Array.from(raw.keys())[index] ?? null,
        getItem: (key) => (raw.has(key) ? raw.get(key) : null),
        setItem(key, value) {
            const text = String(value);
            const freed = raw.has(key) ? key.length + raw.get(key).length : 0;
            if (size() - freed + key.length + text.length > quota) {
                throw quotaError();
            }
            raw.set(key, text);
        },
        removeItem: (key) => { raw.delete(key); },
        clear: () => raw.clear()
    };
}

export function fakeTarget() {
    const handlers = new Set();
    return {
        addEventListener: (type, fn) => { if (type === 'storage') { handlers.add(fn); } },
        removeEventListener: (type, fn) => { if (type === 'storage') { handlers.delete(fn); } },
        fire: (event) => Array.from(handlers).forEach((fn) => fn(event)),
        count: () => handlers.size
    };
}