(function () {
    'use strict';

    // [2026-12-22 ai0-strategy] Pure brush-drummer performer switching between jazz brushes, woodblock tension, and turnaround fills.
    const j0 = globalThis.j0;
    if (!j0 || typeof j0.provide !== 'function') {
        return;
    }

    function renderDrummer(section, frame) {
        const rhythm = j0.require('mc.rhythm');
        const mode = (frame.musicianMode && frame.musicianMode['brush-drummer']) || 'brushes-warm';
        const alert = mode === 'woodblock-alert' || Boolean(frame.flags && frame.flags.tension);
        const notes = [];
        for (let b = 0; b < section.windowBars; b += 1) {
            const barIdx = section.barIndex + b;
            for (let beat = 0; beat < 4; beat += 1) {
                const s = beat * 4;
                const t0 = rhythm.stepToTick(barIdx, s, section.swing);
                const tOff = rhythm.stepToTick(barIdx, s + 2, section.swing);
                notes.push({ startTick: t0, durTicks: 110, midi: 42, velocity: beat === 0 ? 84 : 66 });
                if (beat === 1 || beat === 3) {
                    notes.push({ startTick: t0, durTicks: 120, midi: 38, velocity: alert ? 88 : 74 });
                    notes.push({ startTick: tOff, durTicks: 90, midi: alert ? 76 : 42, velocity: alert ? 92 : 58 });
                } else {
                    notes.push({ startTick: t0, durTicks: 140, midi: 36, velocity: beat === 0 ? 94 : 78 });
                }
            }
        }
        const lastFill = section.fillWindows[section.fillWindows.length - 1];
        if (lastFill && lastFill.openForFill && lastFill.fillDurTicks >= 360) {
            notes.push({ startTick: lastFill.fillStartTick, durTicks: 90, midi: 38, velocity: 70 });
            notes.push({ startTick: lastFill.fillStartTick + 160, durTicks: 90, midi: alert ? 76 : 38, velocity: 82 });
        }
        return {
            id: 'brush-drummer',
            name: 'Brush Drummer',
            channel: 9,
            program: 0,
            instrumentStack: ['sampler:brush-kit', 'midi:ch10', 'synth:percussion'],
            notes: notes
        };
    }

    j0.provide('mc.musician.brush-drummer', Object.freeze({
        id: 'brush-drummer',
        role: 'rhythm',
        perform: renderDrummer
    }), { tier: 'core' });
})();