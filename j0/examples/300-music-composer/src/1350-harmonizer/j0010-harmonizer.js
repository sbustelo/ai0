(function () {
    'use strict';

    // [2026-12-22 ai0-strategy] Pure four-part Harmonizer computing minimum-motion voice leading and soloist rest masks.
    const j0 = globalThis.j0;
    if (!j0 || typeof j0.provide !== 'function') {
        return;
    }

    function buildUpperTriads(chord, vocab) {
        const g0 = chord.guidePcs[0];
        const g1 = chord.guidePcs.length > 1 ? chord.guidePcs[1] : chord.chordPcs[0];
        const thirdTone = chord.colorPcs.length > 0 ? chord.colorPcs[0] : chord.chordPcs[0];
        const targetSet = [g0, g1, thirdTone];
        const perms = [
            [targetSet[0], targetSet[1], targetSet[2]],
            [targetSet[1], targetSet[0], targetSet[2]],
            [targetSet[1], targetSet[2], targetSet[0]],
            [targetSet[2], targetSet[0], targetSet[1]]
        ];
        const triads = [];
        for (let p = 0; p < perms.length; p += 1) {
            const pcs = perms[p];
            for (let baseOct = 52; baseOct <= 62; baseOct += 3) {
                const t = vocab.nearestMidiForPc(pcs[0], baseOct, 52, 64);
                const a = vocab.nearestMidiForPc(pcs[1], t + 4, t + 2, 70);
                const s = vocab.nearestMidiForPc(pcs[2], a + 4, a + 2, 76);
                if (t < a && a < s && (s - t) <= 16) {
                    triads.push([t, a, s]);
                }
            }
        }
        return triads.length > 0 ? triads : [[55, 60, 64]];
    }

    function scoreUpperTransition(triad, prevUpper, leadPcs, vocab) {
        const motion = Math.abs(triad[0] - prevUpper[0])
            + Math.abs(triad[1] - prevUpper[1])
            + Math.abs(triad[2] - prevUpper[2]);
        let clashPenalty = 0;
        for (let v = 0; v < 3; v += 1) {
            const vPc = vocab.mod(triad[v], 12);
            for (let l = 0; l < leadPcs.length; l += 1) {
                const diff = vocab.mod(vPc - leadPcs[l], 12);
                if (diff === 1 || diff === 11) {
                    clashPenalty += 2.5;
                }
            }
        }
        return motion + clashPenalty;
    }

    function chooseFourPartVoicing(chord, prevVoicing, leadPcs, vocab) {
        const prevBass = Array.isArray(prevVoicing) && prevVoicing.length === 4 ? prevVoicing[0] : 43;
        const prevUpper = Array.isArray(prevVoicing) && prevVoicing.length === 4
            ? [prevVoicing[1], prevVoicing[2], prevVoicing[3]]
            : [55, 60, 64];
        const bassMidi = vocab.nearestMidiForPc(chord.rootPc, prevBass, 36, 51);
        const candidates = buildUpperTriads(chord, vocab);
        let best = candidates[0];
        let bestCost = 999;
        for (let i = 0; i < candidates.length; i += 1) {
            const cost = scoreUpperTransition(candidates[i], prevUpper, leadPcs, vocab);
            if (cost < bestCost) {
                bestCost = cost;
                best = candidates[i];
            }
        }
        const upperMotion = Math.abs(best[0] - prevUpper[0])
            + Math.abs(best[1] - prevUpper[1])
            + Math.abs(best[2] - prevUpper[2]);
        return {
            voices: [bassMidi, best[0], best[1], best[2]],
            motionSemitones: upperMotion
        };
    }

    function computeFillWindows(notes, baseBarIndex, halfCount, vocab, rhythm) {
        const list = Array.isArray(notes) ? notes : [];
        const windows = [];
        for (let h = 0; h < halfCount; h += 1) {
            const barOffset = Math.floor(h / 2);
            const halfInBar = vocab.mod(h, 2);
            const startTick = (baseBarIndex + barOffset) * rhythm.BAR_TICKS + halfInBar * rhythm.HALF_BAR_TICKS;
            const endTick = startTick + rhythm.HALF_BAR_TICKS;
            let covered = 0;
            let lastEnd = startTick;
            const leadPcs = [];
            for (let i = 0; i < list.length; i += 1) {
                const n = list[i];
                if (n.startTick >= startTick - 15 && n.startTick < endTick - 15) {
                    covered += Math.min(n.durTicks, endTick - n.startTick);
                    lastEnd = Math.max(lastEnd, Math.min(endTick, n.startTick + n.durTicks));
                    leadPcs.push(vocab.mod(n.midi, 12));
                }
            }
            const freeTicks = endTick - lastEnd;
            const openForFill = covered === 0 || freeTicks >= 360;
            windows.push({
                halfIndex: h,
                barOffset: barOffset,
                halfIdx: halfInBar,
                startTick: startTick,
                fillStartTick: covered === 0 ? startTick : lastEnd,
                fillDurTicks: covered === 0 ? rhythm.HALF_BAR_TICKS : Math.max(0, freeTicks),
                openForFill: openForFill,
                leadPcs: leadPcs
            });
        }
        return windows;
    }

    function harmonizeSketch(sketch, frame, prevVoicing) {
        const vocab = j0.require('mc.vocab');
        const rhythm = j0.require('mc.rhythm');
        if (!sketch || !Array.isArray(sketch.chords) || sketch.chords.length === 0) {
            return { ok: false, type: 'invalid-sketch', section: null };
        }
        const halfCount = sketch.chords.length;
        const fillWindows = computeFillWindows(sketch.notes, frame.barIndex, halfCount, vocab, rhythm);
        const halfBars = [];
        let curVoicing = Array.isArray(prevVoicing) && prevVoicing.length === 4 ? prevVoicing.slice() : null;
        let lastChordPcs = [0, 4, 7];

        for (let h = 0; h < halfCount; h += 1) {
            const win = fillWindows[h];
            const chord = vocab.resolveChord(sketch.keyPc, sketch.chords[h]);
            const voiced = chooseFourPartVoicing(chord, curVoicing, win.leadPcs, vocab);
            curVoicing = voiced.voices;
            lastChordPcs = chord.chordPcs.slice();
            halfBars.push({
                halfIndex: h,
                barOffset: win.barOffset,
                halfIdx: win.halfIdx,
                startTick: win.startTick,
                durTicks: rhythm.HALF_BAR_TICKS,
                chordSymbol: sketch.chords[h],
                rootPc: chord.rootPc,
                qualityId: chord.qualityId,
                voices: voiced.voices,
                motionSemitones: voiced.motionSemitones,
                openForFill: win.openForFill
            });
        }

        const effectiveBpm = Math.max(40, Math.min(240, frame.bpm + (Number(sketch.suggestedBpmDelta) || 0)));
        return {
            ok: true,
            type: 'voiced-section',
            section: {
                barIndex: frame.barIndex,
                windowBars: frame.windowBars,
                composerId: sketch.composerId,
                keyPc: sketch.keyPc,
                scaleId: sketch.scaleId,
                bpm: effectiveBpm,
                swing: frame.swing,
                leadNotes: sketch.notes.slice(),
                halfBars: halfBars,
                fillWindows: fillWindows,
                lastVoicing: curVoicing,
                lastChordPcs: lastChordPcs
            }
        };
    }

    j0.provide('mc.harmonizer', Object.freeze({
        harmonizeSketch: harmonizeSketch
    }), { tier: 'core' });
})();