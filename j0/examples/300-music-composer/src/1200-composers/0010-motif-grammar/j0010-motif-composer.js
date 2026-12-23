(function () {
    'use strict';

    // [2026-12-22 ai0-strategy] Pure Motif-Grammar Composer generating arch-shaped call/response phrases with leap recovery.
    const j0 = globalThis.j0;
    if (!j0 || typeof j0.provide !== 'function') {
        return;
    }

    function pickChordPlan(frame, variantIdx) {
        const sc = frame.scaleId;
        const resolve = frame.cadenceOrder === 'authentic-resolve';
        let base = ['Imaj7', 'vi7', 'ii7', 'V7'];
        if (sc === 'phrygian-dominant' || (frame.flags && frame.flags.tension)) {
            base = variantIdx === 0 ? ['i', 'bII', 'iv', 'V7b9'] : ['i', 'iv', '#IVdim7', 'V7b9'];
            if (resolve) {
                base = ['iv', 'V7b9', 'i', 'i'];
            }
        } else if (sc === 'natural-minor' || sc === 'harmonic-minor' || sc === 'dorian') {
            base = resolve
                ? (variantIdx === 0 ? ['iv7', 'V7b9', 'im', 'im'] : ['iim7b5', 'V7b9', 'im7', 'im7'])
                : (variantIdx === 0 ? ['im7', 'iv7', 'bVI7', 'V7b9'] : ['im7', 'iim7b5', 'iv7', 'V7']);
        } else if (sc === 'lydian-dominant' || sc === 'blues') {
            base = resolve
                ? (variantIdx === 0 ? ['I7', 'IV7', 'V7', 'I7'] : ['ii7', 'V7', 'I7', 'I7'])
                : (variantIdx === 0 ? ['I7', 'IV7', '#IVdim7', 'V7'] : ['I7', 'ii7', '#IVdim7', 'V7']);
        } else if (resolve) {
            base = variantIdx === 0 ? ['ii7', 'V7', 'Imaj7', 'Imaj7'] : ['IVmaj7', 'V7', 'Imaj7', 'Imaj7'];
        }
        const plan = base.slice();
        if (frame.pivoted) {
            plan[0] = (sc === 'natural-minor' || sc === 'phrygian-dominant') ? 'iim7b5' : 'ii7';
        }
        return plan;
    }

    function pickCellPlan(frame, variantIdx) {
        const resolve = frame.cadenceOrder === 'authentic-resolve';
        if (variantIdx === 0) {
            return [
                'klezmer-bulgar',
                'bebop-burst',
                'syncopated-answer',
                resolve ? 'cadence-long' : 'enclosure-lead'
            ];
        }
        return [
            'charleston',
            'klezmer-bulgar',
            'rest-half',
            resolve ? 'cadence-long' : 'charleston'
        ];
    }

    function chooseMotifToken(ctx) {
        if (ctx.isFinalNote) {
            if (ctx.cadenceOrder === 'authentic-resolve') {
                return { role: 'C', slot: 0, forcePc: ctx.keyPc };
            }
            if (ctx.cadenceOrder === 'half-tense') {
                return { role: ctx.chord.colorPcs.length > 0 ? 'L' : 'C', slot: 1, forcePc: null };
            }
        }
        if (Math.abs(ctx.lastInterval) >= 5) {
            const stepDir = ctx.lastInterval > 0 ? -1 : 1;
            return { role: 'S', slot: ctx.scaleIdx + stepDir, forcePc: null };
        }
        if (ctx.hitIdx === ctx.hitCount - 2 && ctx.hitCount >= 3) {
            return { role: 'A', slot: -1, targetSlot: 1, forcePc: null };
        }
        if (ctx.halfIdx === 1 && ctx.hitIdx === 1) {
            return { role: 'L', slot: 0, forcePc: null };
        }
        const chordSlot = ctx.vocab.mod(ctx.hitIdx + ctx.halfIdx + ctx.variantIdx, 3);
        return { role: 'C', slot: chordSlot, forcePc: null };
    }

    function renderMotifSketch(frame, variantIdx, vocab, rhythm) {
        const scale = vocab.buildScale(frame.activeKeyPc, frame.scaleId);
        const baseChords = pickChordPlan(frame, variantIdx);
        const baseCells = pickCellPlan(frame, variantIdx);
        const halfCount = frame.windowBars * 2;
        const chords = [];
        const cells = [];
        const notes = [];
        const archTargets = [64, 72, 67, 62];
        let prevMidi = 64 + variantIdx * 2;
        let lastInterval = 0;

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
                const isFinal = (h === halfCount - 1) && (i === expanded.hits.length - 1);
                const curScaleIdx = Math.max(0, scale.pcs.indexOf(vocab.mod(prevMidi, 12)));
                const tok = chooseMotifToken({
                    isFinalNote: isFinal,
                    cadenceOrder: frame.cadenceOrder,
                    keyPc: frame.activeKeyPc,
                    chord: chord,
                    lastInterval: lastInterval,
                    scaleIdx: curScaleIdx,
                    hitIdx: i,
                    hitCount: expanded.hits.length,
                    halfIdx: idx4,
                    variantIdx: variantIdx,
                    vocab: vocab
                });
                const targetRef = Math.abs(lastInterval) >= 5
                    ? prevMidi + (lastInterval > 0 ? -2 : 2)
                    : archTargets[idx4];
                const midi = tok.forcePc !== null
                    ? vocab.nearestMidiForPc(tok.forcePc, 62, 55, 79)
                    : vocab.realizeToken(tok, chord, scale.pcs, targetRef, { min: 55, max: 79 }).midi;
                lastInterval = notes.length > 0 ? (midi - prevMidi) : 0;
                prevMidi = midi;
                notes.push({
                    barOffset: barOffset,
                    halfIdx: halfInBar,
                    startTick: hit.startTick,
                    durTicks: hit.durTicks,
                    midi: midi,
                    velocity: Math.round(76 + hit.accent * 34),
                    role: tok.role,
                    slot: tok.slot,
                    chordSymbol: chordSym
                });
            }
        }
        return {
            composerId: 'motif-grammar',
            candidateIdx: variantIdx,
            keyPc: frame.activeKeyPc,
            scaleId: frame.scaleId,
            chords: chords,
            cells: cells,
            notes: notes,
            suggestedBpmDelta: 0
        };
    }

    function proposeMotif(frame) {
        const vocab = j0.require('mc.vocab');
        const rhythm = j0.require('mc.rhythm');
        return [
            renderMotifSketch(frame, 0, vocab, rhythm),
            renderMotifSketch(frame, 1, vocab, rhythm)
        ];
    }

    j0.provide('mc.composer.motif-grammar', Object.freeze({
        id: 'motif-grammar',
        label: 'Motif Grammar',
        defaultWeight: 1.0,
        propose: proposeMotif
    }), { tier: 'core' });
})();