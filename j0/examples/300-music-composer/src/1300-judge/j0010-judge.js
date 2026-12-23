(function () {
    'use strict';

    // [2026-12-22 ai0-strategy] Pure musicological Judge scoring candidate phrase sketches across arch, leap recovery, cohesion, and tension bias.
    const j0 = globalThis.j0;
    if (!j0 || typeof j0.provide !== 'function') {
        return;
    }

    function scoreMelodicArch(notes, startTick, totalTicks) {
        if (!Array.isArray(notes) || notes.length < 3 || totalTicks <= 0) {
            return 0.10;
        }
        let minM = 127;
        let maxM = 0;
        let peakTick = startTick;
        let peakHits = 0;
        let covered = 0;
        for (let i = 0; i < notes.length; i += 1) {
            const m = notes[i].midi;
            covered += notes[i].durTicks;
            if (m < minM) {
                minM = m;
            }
            if (m > maxM) {
                maxM = m;
                peakTick = notes[i].startTick;
                peakHits = 1;
            } else if (m === maxM) {
                peakHits += 1;
            }
        }
        const span = maxM - minM;
        const spanScore = (span >= 5 && span <= 18) ? 1.0 : (span < 3 ? 0.12 : 0.55);
        const uniqueScore = peakHits <= 2 ? 1.0 : Math.max(0.20, 1.0 - (peakHits - 2) * 0.22);
        const relPos = (peakTick - startTick) / totalTicks;
        const posScore = (relPos >= 0.18 && relPos <= 0.85) ? 1.0 : 0.55;
        const density = covered / totalTicks;
        const breathScore = (density >= 0.35 && density <= 0.88) ? 1.0 : 0.50;
        return (spanScore * 0.35) + (uniqueScore * 0.30) + (posScore * 0.20) + (breathScore * 0.15);
    }

    function scoreLeapRecovery(notes) {
        if (!Array.isArray(notes) || notes.length < 3) {
            return 0.40;
        }
        let leaps = 0;
        let recovered = 0;
        for (let i = 1; i < notes.length; i += 1) {
            const d0 = notes[i].midi - notes[i - 1].midi;
            if (Math.abs(d0) >= 5) {
                leaps += 1;
                if (i + 1 >= notes.length) {
                    recovered += 0.60;
                } else {
                    const d1 = notes[i + 1].midi - notes[i].midi;
                    const contrary = (d0 > 0 && d1 < 0) || (d0 < 0 && d1 > 0);
                    if (contrary && Math.abs(d1) >= 1 && Math.abs(d1) <= 4) {
                        recovered += 1.0;
                    }
                }
            }
        }
        return leaps === 0 ? 0.82 : (recovered / leaps);
    }

    function scoreMotifCohesion(cells, notes) {
        if (!Array.isArray(notes) || notes.length < 4) {
            return 0.25;
        }
        const seenCells = Object.create(null);
        let cellRepeats = 0;
        const cList = Array.isArray(cells) ? cells : [];
        for (let c = 0; c < cList.length; c += 1) {
            if (seenCells[cList[c]]) {
                cellRepeats += 1;
            }
            seenCells[cList[c]] = true;
        }
        const seenIntervals = Object.create(null);
        let ivRepeats = 0;
        for (let i = 1; i < notes.length; i += 1) {
            const key = String(notes[i].midi - notes[i - 1].midi);
            if (seenIntervals[key]) {
                ivRepeats += 1;
            }
            seenIntervals[key] = true;
        }
        const ratio = ((cList.length > 1 ? cellRepeats / (cList.length - 1) : 0) * 0.5)
            + ((ivRepeats / (notes.length - 1)) * 0.5);
        if (ratio >= 0.25 && ratio <= 0.72) {
            return 1.0;
        }
        return ratio < 0.25 ? Math.max(0.20, ratio * 3.5) : Math.max(0.15, 1.0 - (ratio - 0.72) * 2.8);
    }

    function scoreTensionAlignment(sketch, frame, vocab) {
        const notes = sketch.notes;
        if (!Array.isArray(notes) || notes.length === 0) {
            return 0.10;
        }
        const bias = frame.judgeBias || { tonicGravity: 0.65, dissonanceTarget: 0.28 };
        const lastPc = vocab.mod(notes[notes.length - 1].midi, 12);
        const relEnd = vocab.mod(lastPc - frame.activeKeyPc, 12);
        const tonicAffinity = relEnd === 0 ? 1.0 : ((relEnd === 3 || relEnd === 4 || relEnd === 7) ? 0.55 : 0.08);
        let cadScore = 1.0 - Math.abs(bias.tonicGravity - tonicAffinity);
        if (frame.cadenceOrder === 'authentic-resolve' && relEnd === 0) {
            cadScore = Math.min(1.0, cadScore + 0.20);
        } else if (frame.cadenceOrder === 'half-tense' && relEnd !== 0) {
            cadScore = Math.min(1.0, cadScore + 0.20);
        }
        let colorHits = 0;
        for (let i = 0; i < notes.length; i += 1) {
            const rel = vocab.mod(notes[i].midi - frame.activeKeyPc, 12);
            if (notes[i].role === 'L' || notes[i].role === 'A' || rel === 1 || rel === 6 || rel === 8) {
                colorHits += 1;
            }
        }
        const disRatio = Math.min(1.0, (colorHits / notes.length) * 1.6);
        const disScore = 1.0 - Math.abs(bias.dissonanceTarget - disRatio);
        return (cadScore * 0.58) + (disScore * 0.42);
    }

    function scoreModulationSmoothness(sketch, prevSummary, vocab) {
        if (!prevSummary || !Array.isArray(prevSummary.lastChordPcs) || !Array.isArray(sketch.chords) || sketch.chords.length === 0) {
            return 0.85;
        }
        const first = vocab.resolveChord(sketch.keyPc, sketch.chords[0]);
        let shared = 0;
        for (let i = 0; i < first.chordPcs.length; i += 1) {
            if (prevSummary.lastChordPcs.indexOf(first.chordPcs[i]) !== -1) {
                shared += 1;
            }
        }
        const prevRoot = prevSummary.lastChordPcs[0] || 0;
        const rawDist = vocab.mod(first.rootPc - prevRoot, 12);
        const rootStep = Math.min(rawDist, 12 - rawDist);
        return Math.min(1.0, 0.45 + shared * 0.22 + (rootStep <= 5 ? 0.20 : 0.05));
    }

    function listActiveComposers() {
        const plugins = [];
        if (!j0.registry || typeof j0.registry.forEach !== 'function') {
            return plugins;
        }
        j0.registry.forEach(function (val, key) {
            if (typeof key === 'string' && key.indexOf('mc.composer.') === 0 && val && typeof val.propose === 'function') {
                plugins.push(val);
            }
        });
        return plugins.sort(function (a, b) { return String(a.id).localeCompare(String(b.id)); });
    }

    function evaluateCandidates(candidates, frame, judgeConfig, prevSummary) {
        const vocab = j0.require('mc.vocab');
        const rhythm = j0.require('mc.rhythm');
        const list = Array.isArray(candidates) ? candidates : [];
        if (list.length === 0) {
            return { ok: false, type: 'empty-candidates', winner: null, rankings: [] };
        }
        const cfg = judgeConfig && typeof judgeConfig === 'object' ? judgeConfig : {};
        const wArch = typeof cfg.archWeight === 'number' ? cfg.archWeight : 1.0;
        const wRec = typeof cfg.recoveryWeight === 'number' ? cfg.recoveryWeight : 1.0;
        const wCoh = typeof cfg.cohesionWeight === 'number' ? cfg.cohesionWeight : 1.0;
        const wTen = typeof cfg.tensionWeight === 'number' ? cfg.tensionWeight : 1.3;
        const wMod = typeof cfg.voiceWeight === 'number' ? cfg.voiceWeight : 0.9;
        const wSum = Math.max(0.01, wArch + wRec + wCoh + wTen + wMod);
        const startTick = frame.barIndex * rhythm.BAR_TICKS;
        const totalTicks = frame.windowBars * rhythm.BAR_TICKS;

        const rankings = list.map(function (sketch, idx) {
            const metrics = {
                melodicArch: scoreMelodicArch(sketch.notes, startTick, totalTicks),
                leapRecovery: scoreLeapRecovery(sketch.notes),
                motifCohesion: scoreMotifCohesion(sketch.cells, sketch.notes),
                tensionAlignment: scoreTensionAlignment(sketch, frame, vocab),
                modulationSmoothness: scoreModulationSmoothness(sketch, prevSummary, vocab)
            };
            const baseScore = (metrics.melodicArch * wArch + metrics.leapRecovery * wRec + metrics.motifCohesion * wCoh
                + metrics.tensionAlignment * wTen + metrics.modulationSmoothness * wMod) / wSum;
            const rawBoost = frame.composerBoost && typeof frame.composerBoost[sketch.composerId] === 'number'
                ? frame.composerBoost[sketch.composerId]
                : 1.0;
            const boost = Math.max(0.55, Math.min(1.85, rawBoost));
            return { sketch: sketch, totalScore: baseScore * boost, baseScore: baseScore, boost: boost, metrics: metrics, order: idx };
        });

        rankings.sort(function (a, b) {
            if (Math.abs(b.totalScore - a.totalScore) > 1e-6) {
                return b.totalScore - a.totalScore;
            }
            return a.order - b.order;
        });
        return { ok: true, type: 'judge-verdict', winner: rankings[0].sketch, rankings: rankings };
    }

    j0.provide('mc.judge', Object.freeze({
        listActiveComposers: listActiveComposers,
        evaluateCandidates: evaluateCandidates
    }), { tier: 'core' });
})();