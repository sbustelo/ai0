import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const natural = (a, b) => a.localeCompare(b, 'en', { numeric: true });

function bootEnsembleWorld() {
    const ctx = vm.createContext({
        console, Math, Object, Array, Number, String, Boolean, Map, Set, Error, Uint8Array, ArrayBuffer,
        setTimeout: () => 0, setInterval: () => 0, clearInterval: () => {}
    });
    ctx.globalThis = ctx;
    const dirs = [
        'src/0010-kernel',
        'examples/300-music-composer/src/1000-music-core',
        'examples/300-music-composer/src/1100-conductor',
        'examples/300-music-composer/src/1200-composers/0010-motif-grammar',
        'examples/300-music-composer/src/1200-composers/0030-industrial-ostinato',
        'examples/300-music-composer/src/1300-judge',
        'examples/300-music-composer/src/1350-harmonizer',
        'examples/300-music-composer/src/1400-musicians/0010-brush-drummer',
        'examples/300-music-composer/src/1400-musicians/0020-walking-bassist',
        'examples/300-music-composer/src/1400-musicians/0030-hammond-organist',
        'examples/300-music-composer/src/1400-musicians/0040-klezmer-clarinet',
        'examples/300-music-composer/src/1400-musicians/0060-foreman-trombone',
        'examples/300-music-composer/src/1500-sound-engine'
    ];
    for (const rel of dirs) {
        const abs = join(ROOT, rel);
        for (const f of readdirSync(abs).filter((n) => n.endsWith('.js') && !n.startsWith('_')).sort(natural)) {
            vm.runInContext(readFileSync(join(abs, f), 'utf8'), ctx, { filename: f });
        }
    }
    ctx.j0.QA = true;
    return ctx.j0;
}

test('Ensemble hands off lead from Clarinet to Foreman Trombone on entra-capataz and exports valid SMF .mid', () => {
    const j0 = bootEnsembleWorld();
    const song = JSON.parse(readFileSync(join(ROOT, 'examples/300-music-composer/data/songs/shlemiel-workday.json'), 'utf8'));
    const conductor = j0.require('mc.conductor');
    const player = j0.require('mc.player');
    const smfEnc = j0.require('mc.smfEncode');
    const smfDec = j0.require('mc.smfDecode');

    let st = conductor.createState(song);
    const basePlan = conductor.planWindow(st, 0);
    st = basePlan.state;
    const baseOut = player.composeWindow(basePlan.frame, {}, null, null);
    const clarBase = baseOut.tracks.find((t) => t.id === 'klezmer-clarinet');
    const trombBase = baseOut.tracks.find((t) => t.id === 'foreman-trombone');
    assert.equal(clarBase.notes.length > 0, true);
    assert.equal(trombBase.notes.length, 0);

    st = conductor.queueCue(st, 'entra-capataz', 1).state;
    const tensePlan = conductor.planWindow(st, 2);
    const tenseOut = player.composeWindow(tensePlan.frame, {}, { lastChordPcs: baseOut.section.lastChordPcs }, baseOut.section.lastVoicing);
    const clarTense = tenseOut.tracks.find((t) => t.id === 'klezmer-clarinet');
    const trombTense = tenseOut.tracks.find((t) => t.id === 'foreman-trombone');
    assert.equal(clarTense.notes.length, 0);
    assert.equal(trombTense.notes.length > 0, true);

    const encoded = smfEnc.encodeSmf({ tpq: 480, tempoMap: [{ tick: 0, bpm: 120 }], tracks: baseOut.tracks });
    assert.equal(encoded.ok, true);
    assert.equal(smfDec.decodeSmf(encoded.bytes).ok, true);
});