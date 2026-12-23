import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const natural = (a, b) => a.localeCompare(b, 'en', { numeric: true });

function bootCoreWorld() {
    const ctx = vm.createContext({
        console,
        Math,
        Object,
        Array,
        Number,
        String,
        Boolean,
        Map,
        Set,
        Error,
        Uint8Array,
        ArrayBuffer
    });
    ctx.globalThis = ctx;
    const dirs = [
        join(ROOT, 'src/0010-kernel'),
        join(ROOT, 'examples/300-music-composer/src/1000-music-core')
    ];
    for (const dir of dirs) {
        const files = readdirSync(dir)
            .filter((f) => f.endsWith('.js') && !f.startsWith('_'))
            .sort(natural);
        for (const file of files) {
            const code = readFileSync(join(dir, file), 'utf8');
            vm.runInContext(code, ctx, { filename: file });
        }
    }
    return ctx.j0;
}

test('mc.vocab resolves modal scales, Roman chords, and C/L/A/S functional pitch tokens across modulations', () => {
    const j0 = bootCoreWorld();
    const vocab = j0.require('mc.vocab');

    const lydian = vocab.buildScale('C', 'lydian-dominant');
    assert.equal(lydian.ok, true);
    assert.deepEqual(Array.from(lydian.pcs), [0, 2, 4, 6, 7, 9, 10]);

    const phryg = vocab.buildScale('D', 'phrygian-dominant');
    assert.equal(phryg.ok, true);
    assert.deepEqual(Array.from(phryg.pcs), [2, 3, 6, 7, 9, 10, 0]);

    const badScale = vocab.buildScale('H#', 'unknown-mode');
    assert.equal(badScale.ok, false);

    const ii7 = vocab.resolveChord(0, 'ii7');
    assert.equal(ii7.ok, true);
    assert.equal(ii7.qualityId, 'm7');
    assert.deepEqual(Array.from(ii7.chordPcs), [2, 5, 9, 0]);

    const dim = vocab.resolveChord(0, '#IVdim7');
    assert.equal(dim.ok, true);
    assert.deepEqual(Array.from(dim.chordPcs), [6, 9, 0, 3]);
    assert.equal(vocab.resolveChord(0, 'XYZ99').ok, false);

    const c7 = vocab.resolveChord(0, 'I7');
    const d7 = vocab.resolveChord(2, 'I7');
    const tokenThird = vocab.classifyPitch(64, c7, lydian.pcs);
    assert.equal(tokenThird.role, 'C');
    assert.equal(tokenThird.slot, 1);

    const transposed = vocab.realizeToken(tokenThird, d7, phryg.pcs, 64, { min: 48, max: 84 });
    assert.equal(transposed.ok, true);
    assert.equal(transposed.midi, 66);

    const approach = vocab.classifyPitch(63, c7, lydian.pcs);
    assert.equal(approach.role, 'A');
    assert.equal(approach.slot, -1);
    const realizedApproach = vocab.realizeToken(approach, d7, phryg.pcs, 66, { min: 48, max: 84 });
    assert.equal(realizedApproach.midi, 65);
});

test('mc.rhythm expands swung 16th-note cells monotonically and quantizes MIDI onsets back to cell IDs', () => {
    const j0 = bootCoreWorld();
    const rhythm = j0.require('mc.rhythm');

    const straight = rhythm.expandCell('swing-walk', 0, 0, 0.50);
    const swung = rhythm.expandCell('swing-walk', 0, 0, 0.62);
    assert.equal(straight.ok, true);
    assert.equal(straight.hits[1].startTick, 240);
    assert.equal(swung.hits[1].startTick, 298);

    const ind = rhythm.expandCell('industrial-16th', 1, 1, 0.64);
    for (let i = 1; i < ind.hits.length; i += 1) {
        assert.equal(ind.hits[i].startTick > ind.hits[i - 1].startTick, true);
        assert.equal(ind.hits[i].durTicks > 0, true);
    }

    const bulgar = rhythm.expandCell('klezmer-bulgar', 0, 0, 0.50);
    const quant = rhythm.quantizeHalfBar(bulgar.hits, 0);
    assert.equal(quant.cellId, 'klezmer-bulgar');
    assert.equal(quant.distance, 0);
    assert.equal(rhythm.expandCell('nonexistent', 0, 0, 0.5).ok, false);
});

test('mc.smfEncode and mc.smfDecode round-trip multi-track SMF Format 1, running status, and reject corrupt binaries', () => {
    const j0 = bootCoreWorld();
    const enc = j0.require('mc.smfEncode');
    const dec = j0.require('mc.smfDecode');

    const score = {
        tpq: 480,
        tempoMap: [{ tick: 0, bpm: 120 }, { tick: 1920, bpm: 132 }],
        tracks: [
            {
                name: 'klezmer-clarinet',
                channel: 0,
                program: 71,
                notes: [
                    { startTick: 0, durTicks: 360, midi: 64, velocity: 98 },
                    { startTick: 360, durTicks: 360, midi: 67, velocity: 92 }
                ]
            },
            {
                name: 'brush-drummer',
                channel: 9,
                program: 0,
                notes: [{ startTick: 0, durTicks: 120, midi: 42, velocity: 80 }]
            }
        ]
    };

    const encoded = enc.encodeSmf(score);
    assert.equal(encoded.ok, true);
    assert.equal(encoded.trackCount, 3);

    const decoded = dec.decodeSmf(encoded.bytes);
    assert.equal(decoded.ok, true);
    assert.equal(decoded.tpq, 480);
    assert.equal(decoded.tempoMap.length, 2);
    assert.equal(decoded.tempoMap[1].bpm, 132);
    assert.equal(decoded.tracks[1].name, 'klezmer-clarinet');
    assert.equal(decoded.tracks[1].program, 71);
    assert.equal(decoded.notes.length, 3);

    const runningStatus96Tpq = new Uint8Array([
        0x4D, 0x54, 0x68, 0x64, 0x00, 0x00, 0x00, 0x06, 0x00, 0x00, 0x00, 0x01, 0x00, 0x60,
        0x4D, 0x54, 0x72, 0x6B, 0x00, 0x00, 0x00, 0x0B,
        0x00, 0x90, 0x3C, 0x64,
        0x60, 0x3C, 0x00,
        0x00, 0xFF, 0x2F, 0x00
    ]);
    const rsDec = dec.decodeSmf(runningStatus96Tpq);
    assert.equal(rsDec.ok, true);
    assert.equal(rsDec.notes.length, 1);
    assert.equal(rsDec.notes[0].durTicks, 480);

    assert.equal(enc.encodeSmf({ tracks: [] }).ok, false);
    assert.equal(dec.decodeSmf(new Uint8Array([1, 2, 3])).ok, false);
    assert.equal(dec.decodeSmf(encoded.bytes.slice(0, 24)).ok, false);
});