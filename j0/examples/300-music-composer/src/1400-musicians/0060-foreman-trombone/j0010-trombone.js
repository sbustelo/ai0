(function () {
    'use strict';

    // [2026-12-22 ai0-strategy] Pure cue-lead foreman trombonist taking solo ownership an octave lower with plunger phrasing.
    const j0 = globalThis.j0;
    if (!j0 || typeof j0.provide !== 'function') {
        return;
    }

    function renderTrombone(section, frame) {
        const active = frame.leadMusician === 'foreman-trombone';
        const notes = [];
        if (active) {
            for (let i = 0; i < section.leadNotes.length; i += 1) {
                const n = section.leadNotes[i];
                const lowMidi = Math.max(44, Math.min(62, n.midi - 12));
                notes.push({
                    startTick: n.startTick,
                    durTicks: Math.max(90, Math.round(n.durTicks * 0.78)),
                    midi: lowMidi,
                    velocity: Math.min(122, n.velocity + 12)
                });
            }
        }
        return {
            id: 'foreman-trombone',
            name: 'Foreman Trombone',
            channel: 3,
            program: 57,
            instrumentStack: ['sampler:plunger-trombone', 'midi:ch4', 'synth:formant-brass'],
            notes: notes
        };
    }

    j0.provide('mc.musician.foreman-trombone', Object.freeze({
        id: 'foreman-trombone',
        role: 'lead',
        perform: renderTrombone
    }), { tier: 'core' });
})();