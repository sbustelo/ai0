// Test double for document.cookie. `blocked` makes the setter ignore every write, like a browser with cookies disabled.
export function fakeDocument({ blocked = false } = {}) {
    const jar = new Map();
    const sets = [];
    return {
        jar,
        sets,
        get cookie() {
            return Array.from(jar, ([key, value]) => key + '=' + value).join('; ');
        },
        set cookie(line) {
            sets.push(line);
            if (blocked) {
                return;
            }
            const [pair, ...attrs] = line.split(';').map((piece) => piece.trim());
            const eq = pair.indexOf('=');
            const age = attrs.find((attr) => /^max-age=/i.test(attr));
            if (age !== undefined && Number(age.split('=')[1]) <= 0) {
                jar.delete(pair.slice(0, eq));
                return;
            }
            jar.set(pair.slice(0, eq), pair.slice(eq + 1));
        }
    };
}