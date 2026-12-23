(function () {
    'use strict';

    // [2026-12-22 ai0-strategy] Pure Industrial-Ostinato Composer producing assembly-line pendulum riffs and prosodic scolding figures.
    const j0 = globalThis.j0;
    if (!j0 || typeof j0.provide !== 'function') {
        return;
    }

    function pickIndustrialChords(frame, variantIdx) {
        const tense = frame.scaleId === 'phrygian-dominant' || (frame.flags && frame.flags.tension);
        if (tense) {
            return variantIdx === 0
                ? ['i', 'bII', 'iv', 'V7b9']
                : ['i', '#IVdim7', 'bVI7', 'V7b9'];
        }
        if (frame.cadenceOrder === 'authentic-resolve') {
            return ['I7', 'IV7', 'V7', 'I7'];
        }
        return variantIdx === 0
            ? ['I7', '#IVdim7', 'I7', 'V7']
            : ['im7', 'iv7', '#IVdim7', 'V7b9'];
    }

    function pickIndustrialCells(frame, variantIdx) {
        if (variantIdx === 0) {
            return ['industrial-16th', 'offbeat-ska', 'bebop-burst', 'enclosure-lead'];
        }
        return [
            'scold-prosody',
            'offbeat-ska',
            'scold-prosody',
            frame.cadenceOrder === 'authentic-resolve' ? 'cadence-long' : 'pickup-two'
        ];
    }

    function renderIndustrialSketch(frame, variantIdx, vocab, rhythm) {
        const scale = vocab.buildScale(frame.activeKeyPc, frame.scaleId);
        const baseChords = pickIndustrialChords(frame, variantIdx);
        const baseCells = pickIndustrialCells(frame, variantIdx);
        const pendulumRoles = [
            { role: 'C', slot: 0 },
            { role: 'L', slot: 0 },
            { role: 'C', slot: 1 },
            { role: 'A', slot: -1, targetSlot: 2 },
            { role: 'C', slot: 2 },
            { role: 'S', slot: 3 },
            { role: 'L', slot: 1 },
            { role: 'C', slot: 1 }
        ];
        const halfCount = frame.windowBars * 2;
        const chords = [];
        const cells = [];
        const notes = [];
        const archRef = [62, 71, 66, 65];
        let prevMidi = 63;
        let lastJump = 0;

        for (let h = 0; h < halfCount; h += 1) {
            const idx4 = vocab.mod(h, 4);
            const barOffset = Math.floor(h / 2);
            const halfInBar = vocab.mod(h, 2);
            const chordSym = baseChords[idx4];
            const cellId = baseCells[idx4];
            chords.push(chordSym);
            cells.push(cellId);
            const chord = vocab.resolveChord(frame.activeKeyPc, chordSym);
            const expanded = rhythm.expandCell(cellId, frame.barIndex + barOffset, halfInBar, frame.swing);

            for (let i = 0; i < expanded.hits.length; i += 1) {
                const hit = expanded.hits[i];
                const isLast = (h === halfCount - 1) && (i === expanded.hits.length - 1);
                let tok = pendulumRoles[vocab.mod(i + idx4, pendulumRoles.length)];
                if (Math.abs(lastJump) >= 5) {
                    const sIdx = Math.max(0, scale.pcs.indexOf(vocab.mod(prevMidi, 12)));
                    tok = { role: 'S', slot: sIdx + (lastJump > 0 ? -1 : 1) };
                }
                if (isLast && frame.cadenceOrder === 'half-tense') {
                    tok = { role: chord.colorPcs.length > 0 ? 'L' : 'C', slot: 1 };
                }
                const ref = Math.abs(lastJump) >= 5 ? (prevMidi + (lastJump > 0 ? -2 : 2)) : archRef[idx4];
                const midi = vocab.realizeToken(tok, chord, scale.pcs, ref, { min: 56, max: 76 }).midi;
                lastJump = notes.length > 0 ? (midi - prevMidi) : 0;
                prevMidi = midi;
                notes.push({
                    barOffset: barOffset,
                    halfIdx: halfInBar,
                    startTick: hit.startTick,
                    durTicks: hit.durTicks,
                    midi: midi,
                    velocity: Math.round(82 + hit.accent * 36),
                    role: tok.role,
                    slot: tok.slot,
                    chordSymbol: chordSym
                });
            }
        }
        return {
            composerId: 'industrial-ostinato',
            candidateIdx: variantIdx,
            keyPc: frame.activeKeyPc,
            scaleId: frame.scaleId,
            chords: chords,
            cells: cells,
            notes: notes,
            suggestedBpmDelta: frame.flags && frame.flags.tension ? 4 : 0
        };
    }

    function proposeIndustrial(frame) {
        const vocab = j0.require('mc.vocab');
        const rhythm = j0.require('mc.rhythm');
        return [
            renderIndustrialSketch(frame, 0, vocab, rhythm),
            renderIndustrialSketch(frame, 1, vocab, rhythm)
        ];
    }

    j0.provide('mc.composer.industrial-ostinato', Object.freeze({
        id: 'industrial-ostinato',
        label: 'Industrial Ostinato',
        defaultWeight: 0.95,
        propose: proposeIndustrial
    }), { tier: 'core' });
})();