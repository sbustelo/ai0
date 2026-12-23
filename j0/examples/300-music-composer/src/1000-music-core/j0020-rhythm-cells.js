(function () {
    'use strict';

    // [2026-12-22 ai0-strategy] Pure leaf service owning quantized 16th-note rhythm cells, swing projection, and MIDI onset cell matching.
    const j0 = globalThis.j0;
    if (!j0 || typeof j0.provide !== 'function') {
        return;
    }

    const TPQ = 480;
    const STEP_TICKS = 120;
    const BAR_TICKS = 1920;
    const HALF_BAR_TICKS = 960;

    const CELLS = {
        'rest-half': { hits: [], mask: 0 },
        'pickup-two': { hits: [{ step: 6, dur: 1, accent: 0.72 }, { step: 7, dur: 1, accent: 0.84 }], mask: 192 },
        'charleston': { hits: [{ step: 0, dur: 3, accent: 1.00 }, { step: 3, dur: 3, accent: 0.86 }], mask: 9 },
        'klezmer-bulgar': { hits: [{ step: 0, dur: 3, accent: 1.00 }, { step: 3, dur: 3, accent: 0.90 }, { step: 6, dur: 2, accent: 0.85 }], mask: 73 },
        'swing-walk': { hits: [{ step: 0, dur: 2, accent: 0.95 }, { step: 2, dur: 2, accent: 0.75 }, { step: 4, dur: 2, accent: 0.90 }, { step: 6, dur: 2, accent: 0.75 }], mask: 85 },
        'bebop-burst': { hits: [{ step: 0, dur: 2, accent: 0.95 }, { step: 2, dur: 1, accent: 0.72 }, { step: 3, dur: 1, accent: 0.82 }, { step: 4, dur: 3, accent: 0.90 }], mask: 29 },
        'offbeat-ska': { hits: [{ step: 2, dur: 2, accent: 0.86 }, { step: 6, dur: 2, accent: 0.86 }], mask: 68 },
        'syncopated-answer': { hits: [{ step: 1, dur: 2, accent: 0.84 }, { step: 3, dur: 2, accent: 0.90 }, { step: 6, dur: 2, accent: 0.76 }], mask: 74 },
        'cadence-long': { hits: [{ step: 0, dur: 6, accent: 1.00 }], mask: 1 },
        'scold-prosody': { hits: [{ step: 0, dur: 2, accent: 1.00 }, { step: 2, dur: 1, accent: 0.85 }, { step: 3, dur: 3, accent: 0.96 }, { step: 6, dur: 2, accent: 0.90 }], mask: 77 },
        'industrial-16th': {
            hits: [
                { step: 0, dur: 1, accent: 0.98 }, { step: 1, dur: 1, accent: 0.68 },
                { step: 2, dur: 1, accent: 0.82 }, { step: 3, dur: 1, accent: 0.70 },
                { step: 4, dur: 1, accent: 0.94 }, { step: 5, dur: 1, accent: 0.68 },
                { step: 6, dur: 1, accent: 0.82 }, { step: 7, dur: 1, accent: 0.74 }
            ],
            mask: 255
        },
        'enclosure-lead': { hits: [{ step: 4, dur: 2, accent: 0.76 }, { step: 6, dur: 2, accent: 0.88 }], mask: 80 }
    };

    const CELL_IDS = Object.keys(CELLS);

    function stepToTick(barIdx, step16, swing) {
        const sw = Math.max(0.50, Math.min(0.72, typeof swing === 'number' ? swing : 0.50));
        const beat = Math.floor(step16 / 4);
        const sub = step16 - beat * 4;
        const eighthSplit = TPQ * sw;
        let subTicks = 0;
        if (sub === 1) {
            subTicks = Math.round(eighthSplit * 0.5);
        } else if (sub === 2) {
            subTicks = Math.round(eighthSplit);
        } else if (sub === 3) {
            subTicks = Math.round(eighthSplit + (TPQ - eighthSplit) * 0.5);
        }
        return barIdx * BAR_TICKS + beat * TPQ + subTicks;
    }

    function expandCell(cellId, barIdx, halfIdx, swing) {
        if (!Object.prototype.hasOwnProperty.call(CELLS, cellId)) {
            return { ok: false, type: 'invalid-cell', cellId: String(cellId || ''), hits: [] };
        }
        const baseStep = (halfIdx ? 1 : 0) * 8;
        const hits = CELLS[cellId].hits.map(function (h) {
            const s16 = baseStep + h.step;
            const startTick = stepToTick(barIdx, s16, swing);
            const endTick = stepToTick(barIdx, s16 + h.dur, swing);
            return {
                startTick: startTick,
                durTicks: Math.max(30, endTick - startTick),
                accent: h.accent,
                step16: s16
            };
        });
        return { ok: true, type: 'cell-hits', cellId: cellId, hits: hits };
    }

    function bitCount8(x) {
        let v = x & 255;
        let count = 0;
        while (v > 0) {
            count += v & 1;
            v >>>= 1;
        }
        return count;
    }

    function quantizeHalfBar(notes, halfStartTick) {
        const list = Array.isArray(notes) ? notes : [];
        let mask = 0;
        let matchedNotes = 0;
        for (let i = 0; i < list.length; i += 1) {
            const rel = list[i].startTick - halfStartTick;
            if (rel >= -30 && rel < HALF_BAR_TICKS - 30) {
                const step = Math.max(0, Math.min(7, Math.round(rel / STEP_TICKS)));
                mask |= (1 << step);
                matchedNotes += 1;
            }
        }
        let bestId = 'rest-half';
        let bestDist = 99;
        for (let c = 0; c < CELL_IDS.length; c += 1) {
            const id = CELL_IDS[c];
            const dist = bitCount8(mask ^ CELLS[id].mask);
            if (dist < bestDist) {
                bestDist = dist;
                bestId = id;
            }
        }
        return { ok: true, type: 'quantized-cell', cellId: bestId, mask: mask, distance: bestDist, noteCount: matchedNotes };
    }

    j0.provide('mc.rhythm', Object.freeze({
        TPQ: TPQ,
        STEP_TICKS: STEP_TICKS,
        BAR_TICKS: BAR_TICKS,
        HALF_BAR_TICKS: HALF_BAR_TICKS,
        CELLS: CELLS,
        CELL_IDS: CELL_IDS,
        stepToTick: stepToTick,
        expandCell: expandCell,
        quantizeHalfBar: quantizeHalfBar
    }), { tier: 'core' });
})();