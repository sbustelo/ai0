import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { createWorld } from '../harness.mjs';

export const FLAT_FILES = [
    'j0005-vfs-errors.js',
    'j0007-vfs-path.js',
    'j0008-vfs-codec.js',
    'j0009-vfs-listing.js',
    'j0011-vfs-flat-core.js',
    'j0012-vfs-flat-mutate.js',
    'j0013-vfs-flat.js'
];

export const MEMORY_FILES = [...FLAT_FILES, 'j0014-vfs-memory.js'];
export const flatWorld = () => createWorld({ only: FLAT_FILES });
export const memoryWorld = () => createWorld({ only: MEMORY_FILES });

export const WEBSTORAGE_FILES = [...FLAT_FILES, 'j0022-vfs-webstorage-medium.js', 'j0023-vfs-webstorage.js'];
export const webStorageWorld = () => createWorld({ only: WEBSTORAGE_FILES });

export const COOKIE_FILES = [...FLAT_FILES, 'j0024-vfs-cookie-medium.js', 'j0025-vfs-cookie.js'];
export const cookieWorld = () => createWorld({ only: COOKIE_FILES });

export const IDB_FILES = [
    'j0005-vfs-errors.js',
    'j0007-vfs-path.js',
    'j0008-vfs-codec.js',
    'j0009-vfs-listing.js',
    'j0026-vfs-idb-tx.js',
    'j0027-vfs-idb-nodes.js',
    'j0028-vfs-idb-channel.js',
    'j0029-vfs-idb-ops.js',
    'j0030-vfs-idb.js'
];

// A factory is one isolated browser profile. Worlds that share a factory model tabs of the same profile.
export const idbWorld = (factory = new IDBFactory()) => createWorld({
    only: IDB_FILES,
    globals: { indexedDB: factory, IDBKeyRange }
});

export const ROUTER_FILES = [
    ...MEMORY_FILES,
    'j0006-vfs-hash.js',
    'j0010-vfs-core.js',
    'j0015-vfs-events.js',
    'j0016-vfs-registry.js',
    'j0017-vfs-ops.js',
    'j0019-vfs-ready.js'
];

// QA is on so the bus validates every payload against its schema, like a dev build.
export function routerWorld() {
    const world = createWorld({ only: ROUTER_FILES });
    world.j0.QA = true;
    return world;
}

export function recordEvents(world) {
    const log = [];
    ['mounted', 'unmounted', 'changed', 'storage-error', 'quota-exceeded'].forEach((name) => {
        world.j0.bus.on('j0:vfs:' + name, (payload) => log.push([name, payload]));
    });
    return { log, take: () => log.splice(0) };
}

// A bare text-only medium (no rev, no mtime): misses return undefined and paths() is an iterator.
export function plainMedium() {
    const files = new Map();
    return {
        get: (path) => files.get(path),
        put: (path, rec) => { files.set(path, rec); },
        del: (path) => { files.delete(path); },
        paths: () => files.keys()
    };
}