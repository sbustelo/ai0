import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const natural = (a, b) => a.localeCompare(b, 'en', { numeric: true });

function bootComposerPipeline() {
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
        join(ROOT, 'examples/300-music-composer/src/1000-music-core'),
        join(ROOT, 'examples/300-music-composer/src/1100-conductor'),
        join(ROOT, 'examples/300-music-composer/src/1200-composers/0010-motif-grammar'),
        join(ROOT, 'examples/300-music-composer/src/1200-composers/0030-industrial-ostinato'),
        join(ROOT, 'examples/300-music-composer/src/1300-judge'),
        join(ROOT, 'examples/300-music-composer/src/1350-harmonizer')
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
    ctx.j0.QA = true;
    return ctx.j0;
}

const SAMPLE_SONG = {
    settings: {
        mood: 'playful-workday',
        style: 'klezmer-cartoon-jazz',
        bpm: 120,
        key: 'C',
        scale: 'lydian-dominant',
        swing: 0.62,
        leadMusician: 'klezmer-clarinet'
    },
    conductor: {
        cues: {
            'entra-capataz': {
                quantize: 'bar',
                flags: { tension: true, foremanActive: true },
                tensionLevel: 0.85,
                keyShiftSemitones: 2,
                targetScale: 'phrygian-dominant',
                bpmDelta: 8,
                swingOverride: 0.54,
                cadenceOrder: 'half-tense',
                composerBoost: { 'industrial-ostinato': 1.6 },
                judgeBias: { tonicGravity: 0.18, dissonanceTarget: 0.75 },
                leadMusician: 'foreman-trombone',
                musicianMode: { 'brush-drummer': 'woodblock-alert' }
            },
            'capataz-observa': {
                quantize: 'bar',
                flags: { tension: false, foremanActive: false },
                tensionLevel: 0.30,
                resolveToBaseKey: true,
                targetScale: 'natural-minor',
                bpmDelta: 0,
                swingOverride: 0.62,
                cadenceOrder: 'authentic-resolve',
                composerBoost: { 'motif-grammar': 1.4 },
                judgeBias: { tonicGravity: 0.88, dissonanceTarget: 0.15 },
                leadMusician: 'klezmer-clarinet',
                musicianMode: { 'brush-drummer': 'brushes-warm' }
            }
        }
    }
};

test('Conductor processes static j0.bus cues under QA mode, modulating upward on tension and resolving downward on observation', () => {
    const j0 = bootComposerPipeline();
    const emittedFrames = [];
    j0.bus.on('music:conductor-frame', (ev) => {
        emittedFrames.push(ev.frame);
    });

    j0.bus.emit('music:song-data', { song: SAMPLE_SONG });
    j0.bus.emit('music:request-frame', { barIndex: 0 });
    assert.equal(emittedFrames[0].activeKeyPc, 0);
    assert.equal(emittedFrames[0].scaleId, 'lydian-dominant');
    assert.equal(emittedFrames[0].leadMusician, 'klezmer-clarinet');

    j0.bus.emit('music:cue', { cue: 'entra-capataz', intensity: 1 });
    j0.bus.emit('music:request-frame', { barIndex: 2 });
    assert.equal(emittedFrames[1].activeKeyPc, 2);
    assert.equal(emittedFrames[1].pivoted, true);
    assert.equal(emittedFrames[1].scaleId, 'phrygian-dominant');
    assert.equal(emittedFrames[1].flags.tension, true);
    assert.equal(emittedFrames[1].leadMusician, 'foreman-trombone');
    assert.equal(emittedFrames[1].bpm, 128);

    j0.bus.emit('music:cue', { cue: 'capataz-observa', intensity: 1 });
    j0.bus.emit('music:request-frame', { barIndex: 4 });
    assert.equal(emittedFrames[2].activeKeyPc, 0);
    assert.equal(emittedFrames[2].scaleId, 'natural-minor');
    assert.equal(emittedFrames[2].flags.tension, false);
    assert.equal(emittedFrames[2].leadMusician, 'klezmer-clarinet');
});

test('Competing composers, Judge, and Harmonizer select tense vs resolving phrases and voice-lead four parts with fill masks', () => {
    const j0 = bootComposerPipeline();
    const conductor = j0.require('mc.conductor');
    const judge = j0.require('mc.judge');
    const harmonizer = j0.require('mc.harmonizer');
    const vocab = j0.require('mc.vocab');

    const composers = judge.listActiveComposers();
    assert.equal(composers.length, 2);

    let st = conductor.createState(SAMPLE_SONG);
    st = conductor.queueCue(st, 'entra-capataz', 1).state;
    const tensePlan = conductor.planWindow(st, 2);
    st = tensePlan.state;

    const tenseCandidates = [];
    for (const comp of composers) {
        tenseCandidates.push(...comp.propose(tensePlan.frame));
    }
    const tenseVerdict = judge.evaluateCandidates(tenseCandidates, tensePlan.frame, {}, null);
    assert.equal(tenseVerdict.ok, true);
    assert.equal(tenseVerdict.winner.composerId, 'industrial-ostinato');
    const tenseEndPc = vocab.mod(tenseVerdict.winner.notes[tenseVerdict.winner.notes.length - 1].midi, 12);
    assert.notEqual(tenseEndPc, tensePlan.frame.activeKeyPc);

    st = conductor.queueCue(st, 'capataz-observa', 1).state;
    const resolvePlan = conductor.planWindow(st, 4);
    const resolveCandidates = [];
    for (const comp of composers) {
        resolveCandidates.push(...comp.propose(resolvePlan.frame));
    }
    const flatDrone = {
        composerId: 'motif-grammar',
        candidateIdx: 99,
        keyPc: 0,
        scaleId: 'natural-minor',
        chords: ['im', 'im', 'im', 'im'],
        cells: ['swing-walk', 'swing-walk', 'swing-walk', 'swing-walk'],
        notes: [0, 240, 480, 720, 960, 1200].map((t) => ({ startTick: 7680 + t, durTicks: 200, midi: 60, role: 'C', slot: 0 })),
        suggestedBpmDelta: 0
    };
    resolveCandidates.push(flatDrone);

    const resolveVerdict = judge.evaluateCandidates(resolveCandidates, resolvePlan.frame, {}, { lastChordPcs: [9, 1, 4] });
    assert.equal(resolveVerdict.ok, true);
    assert.equal(resolveVerdict.winner.composerId, 'motif-grammar');
    assert.notEqual(resolveVerdict.winner.candidateIdx, 99);
    const resolvedEndPc = vocab.mod(resolveVerdict.winner.notes[resolveVerdict.winner.notes.length - 1].midi, 12);
    assert.equal(resolvedEndPc, 0);

    const harmonized = harmonizer.harmonizeSketch(resolveVerdict.winner, resolvePlan.frame, null);
    assert.equal(harmonized.ok, true);
    assert.equal(harmonized.section.halfBars.length, 4);
    for (let h = 0; h < harmonized.section.halfBars.length; h += 1) {
        const v = harmonized.section.halfBars[h].voices;
        assert.equal(v[0] < v[1] && v[1] < v[2] && v[2] < v[3], true);
        if (h > 0) {
            assert.equal(harmonized.section.halfBars[h].motionSemitones <= 12, true);
        }
    }
    const hasOpenFill = harmonized.section.fillWindows.some((w) => w.openForFill === true);
    assert.equal(hasOpenFill, true);
});