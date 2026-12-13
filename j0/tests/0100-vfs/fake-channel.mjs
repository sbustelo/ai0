// Test double for BroadcastChannel: channels with the same name hear each other, never themselves, and asynchronously.
export function channelHub() {
    const peers = new Map();

    function create(name) {
        const listeners = new Set();
        const channel = {
            postMessage(data) {
                for (const peer of peers.get(name)) {
                    if (peer !== channel) {
                        setTimeout(() => peer.deliver(data), 0);
                    }
                }
            },
            deliver: (data) => Array.from(listeners).forEach((fn) => fn({ data })),
            addEventListener: (type, fn) => { if (type === 'message') { listeners.add(fn); } },
            removeEventListener: (type, fn) => { listeners.delete(fn); }
        };
        if (!peers.has(name)) {
            peers.set(name, new Set());
        }
        peers.get(name).add(channel);
        return channel;
    }

    return { create };
}