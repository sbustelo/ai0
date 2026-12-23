(function () {
    'use strict';

    // [2026-12-22 ai0-strategy] Pure Hammond organist voicing Harmonizer upper guide tones with rest-window conversational fills.
    const j0 = globalThis.j0;
    if (!j0 || typeof j0.provide !== 'function') {
        return;
    }

    function pushChord(notes, upper, tick, dur, vel) {
        for (let v = 0; v < upper.length; v += 1) {
            notes.push({ startTick: tick, durTicks: dur, midi: upper[v], velocity: vel });
        }
    }

    function renderOrganist(section, frame) {
        const rhythm = j0.require('mc.rhythm');
        const mode = (frame.musicianMode && frame.musicianMode['hammond-organist']) || 'comp-warm';
        const staccato = mode === 'staccato';
        const notes = [];
        for (let i = 0; i < section.halfBars.length; i += 1) {
            const hb = section.halfBars[i];
            const upper = [hb.voices[1], hb.voices[2], hb.voices[3]];
            const barIdx = section.barIndex + hb.barOffset;
            const baseStep = hb.halfIdx * 8;
            const hit1 = rhythm.stepToTick(barIdx, baseStep, section.swing);
            const hit2 = rhythm.stepToTick(barIdx, baseStep + 6, section.swing);
            pushChord(notes, upper, hit1, staccato ? 180 : 420, staccato ? 82 : 68);
            pushChord(notes, upper, hit2, staccato ? 150 : 280, staccato ? 74 : 60);
            const fill = section.fillWindows[i];
            if (fill && fill.openForFill && fill.fillDurTicks >= 360) {
                notes.push({ startTick: fill.fillStartTick, durTicks: 180, midi: upper[2], velocity: 74 });
                notes.push({ startTick: fill.fillStartTick + 190, durTicks: 170, midi: upper[1], velocity: 70 });
            }
        }
        return {
            id: 'hammond-organist',
            name: 'Hammond Organist',
            channel: 1,
            program: 16,
            instrumentStack: ['sampler:hammond-b3', 'midi:ch2', 'synth:drawbar-organ'],
            notes: notes
        };
    }

    j0.provide('mc.musician.hammond-organist', Object.freeze({
        id: 'hammond-organist',
        role: 'harmony',
        perform: renderOrganist
    }), { tier: 'core' });
})();