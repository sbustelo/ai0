(function () {
    'use strict';

    // [2026-12-22 ai0-strategy] Pure walking-bassist performer playing quarter walks with chromatic approaches or klezmer two-feel.
    const j0 = globalThis.j0;
    if (!j0 || typeof j0.provide !== 'function') {
        return;
    }

    function renderBassist(section, frame) {
        const vocab = j0.require('mc.vocab');
        const mode = (frame.musicianMode && frame.musicianMode['walking-bassist']) || 'walk';
        const notes = [];
        const hbs = section.halfBars;
        for (let i = 0; i < hbs.length; i += 1) {
            const hb = hbs[i];
            const rootMidi = hb.voices[0];
            const nextHb = hbs[i + 1] || hbs[0];
            const nextRoot = nextHb.voices[0];
            if (mode === 'low-two-feel') {
                const fifth = vocab.nearestMidiForPc(vocab.mod(hb.rootPc + 7, 12), rootMidi + 4, 34, 52);
                notes.push({ startTick: hb.startTick, durTicks: 440, midi: rootMidi, velocity: 92 });
                notes.push({ startTick: hb.startTick + 480, durTicks: 420, midi: fifth, velocity: 78 });
            } else {
                const approach = nextRoot > rootMidi ? nextRoot - 1 : nextRoot + 1;
                notes.push({ startTick: hb.startTick, durTicks: 430, midi: rootMidi, velocity: 94 });
                notes.push({ startTick: hb.startTick + 480, durTicks: 420, midi: Math.max(34, Math.min(54, approach)), velocity: 82 });
            }
        }
        return {
            id: 'walking-bassist',
            name: 'Walking Bassist',
            channel: 2,
            program: 32,
            instrumentStack: ['sampler:upright-bass', 'midi:ch3', 'synth:acoustic-bass'],
            notes: notes
        };
    }

    j0.provide('mc.musician.walking-bassist', Object.freeze({
        id: 'walking-bassist',
        role: 'bass',
        perform: renderBassist
    }), { tier: 'core' });
})();