(function () {
    'use strict';

    // [2026-12-22 ai0-strategy] Pure primary lead clarinetist with expressive klezmer grace notes, muting on cue handoff.
    const j0 = globalThis.j0;
    if (!j0 || typeof j0.provide !== 'function') {
        return;
    }

    function renderClarinet(section, frame) {
        const active = !frame.leadMusician || frame.leadMusician === 'klezmer-clarinet';
        const notes = [];
        if (active) {
            for (let i = 0; i < section.leadNotes.length; i += 1) {
                const n = section.leadNotes[i];
                if (n.durTicks >= 300 && n.startTick >= 55 && (i === 0 || n.role === 'L')) {
                    notes.push({ startTick: n.startTick - 50, durTicks: 48, midi: n.midi - 1, velocity: 70 });
                }
                notes.push({
                    startTick: n.startTick,
                    durTicks: Math.max(80, Math.round(n.durTicks * 0.90)),
                    midi: n.midi,
                    velocity: n.velocity
                });
            }
        }
        return {
            id: 'klezmer-clarinet',
            name: 'Klezmer Clarinet',
            channel: 0,
            program: 71,
            instrumentStack: ['sampler:clarinet', 'midi:ch1', 'synth:odd-harmonic-reed'],
            notes: notes
        };
    }

    j0.provide('mc.musician.klezmer-clarinet', Object.freeze({
        id: 'klezmer-clarinet',
        role: 'lead',
        perform: renderClarinet
    }), { tier: 'core' });
})();