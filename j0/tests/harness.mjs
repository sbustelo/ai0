// Run: node --test j0/tests/0100-vfs/*.test.mjs (Node 20+)
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = fileURLToPath(new URL('../src/', import.meta.url));
const natural = (a, b) => a.localeCompare(b, 'en', { numeric: true });

function scripts(dir, only) {
    const names = readdirSync(join(SRC, dir)).filter((name) => name.endsWith('.js') && !name.startsWith('_'));
    const missing = (only || []).filter((name) => !names.includes(name));
    if (missing.length > 0) {
        throw new Error('Missing script(s) in ' + dir + ': ' + missing.join(', '));
    }
    return names
        .filter((name) => !only || only.includes(name))
        .sort(natural)
        .map((name) => ({ name, code: readFileSync(join(SRC, dir, name), 'utf8') }));
}

// One isolated "window": each world owns its own j0, so tests can model several tabs.
// `only` limits the 0100-vfs scripts; the kernel always loads in full.
export function createWorld({ only = null, extra = [], globals = {} } = {}) {
    const world = Object.create(globalThis);
    const props = Object.assign({ j0: undefined, crypto: globalThis.crypto, navigator: globalThis.navigator }, globals);
    for (const [key, value] of Object.entries(props)) {
        Object.defineProperty(world, key, { value, configurable: true, writable: true, enumerable: true });
    }
    const dirs = [['0010-kernel', null], ['0100-vfs', only], ...extra.map((dir) => [dir, null])];
    for (const [dir, filter] of dirs) {
        for (const { name, code } of scripts(dir, filter)) {
            new Function('globalThis', code + '\n//# sourceURL=' + dir + '/' + name)(world);
        }
    }
    return world;
}