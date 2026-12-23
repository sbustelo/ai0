(function () {
    'use strict';

    // [2026-12-22 ai0-strategy] Pure leaf service owning bounded modal scales, Roman chords, and C/L/A/S functional pitch tokens.
    const j0 = globalThis.j0;
    if (!j0 || typeof j0.provide !== 'function') {
        return;
    }

    const NOTE_TO_PC = {
        C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5,
        'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11
    };
    const PC_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
    const ROMAN_BASE = { I: 0, II: 2, III: 4, IV: 5, V: 7, VI: 9, VII: 11 };

    const SCALES = {
        'major': { intervals: [0, 2, 4, 5, 7, 9, 11], signature: [4, 11], tension: 0.15 },
        'natural-minor': { intervals: [0, 2, 3, 5, 7, 8, 10], signature: [3, 8], tension: 0.30 },
        'harmonic-minor': { intervals: [0, 2, 3, 5, 7, 8, 11], signature: [3, 8, 11], tension: 0.55 },
        'dorian': { intervals: [0, 2, 3, 5, 7, 9, 10], signature: [3, 9], tension: 0.35 },
        'lydian-dominant': { intervals: [0, 2, 4, 6, 7, 9, 10], signature: [6, 10], tension: 0.45 },
        'phrygian-dominant': { intervals: [0, 1, 4, 5, 7, 8, 10], signature: [1, 4, 8], tension: 0.78 },
        'blues': { intervals: [0, 3, 5, 6, 7, 10], signature: [3, 6, 10], tension: 0.50 },
        'diminished': { intervals: [0, 2, 3, 5, 6, 8, 9, 11], signature: [3, 6, 9], tension: 0.90 }
    };

    const QUALITIES = {
        'maj': { chord: [0, 4, 7], color: [2, 9], guide: [4, 7] },
        '7': { chord: [0, 4, 7, 10], color: [2, 6, 9], guide: [4, 10] },
        'maj7': { chord: [0, 4, 7, 11], color: [2, 6, 9], guide: [4, 11] },
        'm': { chord: [0, 3, 7], color: [2, 5, 8], guide: [3, 7] },
        'm7': { chord: [0, 3, 7, 10], color: [2, 5, 9], guide: [3, 10] },
        'm7b5': { chord: [0, 3, 6, 10], color: [2, 5, 8], guide: [3, 10] },
        'dim7': { chord: [0, 3, 6, 9], color: [2, 5, 8], guide: [3, 9] },
        '7b9': { chord: [0, 4, 7, 10], color: [1, 8], guide: [4, 10] }
    };

    function mod(n, m) {
        return n - Math.floor(n / m) * m;
    }

    function nextRand(seed) {
        const next = (seed + 0x9E3779B9) | 0;
        let z = next;
        z = Math.imul(z ^ (z >>> 16), 0x85EBCA6B);
        z = Math.imul(z ^ (z >>> 13), 0xC2B2AE35);
        const u = (z ^ (z >>> 16)) >>> 0;
        return { seed: next >>> 0, value: u / 4294967296 };
    }

    function parseKeyPc(keyName) {
        const clean = typeof keyName === 'string' ? keyName.trim() : '';
        if (!Object.prototype.hasOwnProperty.call(NOTE_TO_PC, clean)) {
            return { ok: false, type: 'invalid-key', pc: 0, name: 'C' };
        }
        const pc = NOTE_TO_PC[clean];
        return { ok: true, type: 'key', pc: pc, name: PC_NAMES[pc] };
    }

    function buildScale(keyName, scaleId) {
        const keyRes = typeof keyName === 'number'
            ? { ok: true, pc: mod(keyName, 12) }
            : parseKeyPc(keyName);
        const spec = Object.prototype.hasOwnProperty.call(SCALES, scaleId) ? SCALES[scaleId] : null;
        if (!keyRes.ok || !spec) {
            return { ok: false, type: 'invalid-scale', keyPc: 0, scaleId: 'major', pcs: [0, 2, 4, 5, 7, 9, 11], signaturePcs: [4, 11], tension: 0.15 };
        }
        const pcs = spec.intervals.map(function (iv) { return mod(keyRes.pc + iv, 12); });
        const sig = spec.signature.map(function (iv) { return mod(keyRes.pc + iv, 12); });
        return { ok: true, type: 'scale', keyPc: keyRes.pc, scaleId: scaleId, pcs: pcs, signaturePcs: sig, tension: spec.tension };
    }

    function parseRomanToken(symbol) {
        const str = typeof symbol === 'string' ? symbol.trim() : '';
        let pos = 0;
        let acc = 0;
        while (pos < str.length && (str[pos] === 'b' || str[pos] === '#')) {
            acc += str[pos] === '#' ? 1 : -1;
            pos += 1;
        }
        const numStart = pos;
        while (pos < str.length && 'IViv'.indexOf(str[pos]) !== -1) {
            pos += 1;
        }
        const rawNum = str.slice(numStart, pos);
        const upper = rawNum.toUpperCase();
        if (!rawNum || !Object.prototype.hasOwnProperty.call(ROMAN_BASE, upper)) {
            return { ok: false, offset: 0, qualityId: 'maj' };
        }
        const isLower = rawNum === rawNum.toLowerCase();
        const suffix = str.slice(pos);
        const map = { '': isLower ? 'm' : 'maj', '7': isLower ? 'm7' : '7', 'maj7': 'maj7', 'm': 'm', 'm7': 'm7', 'm7b5': 'm7b5', '0': 'm7b5', 'dim7': 'dim7', '07': 'dim7', '7b9': '7b9' };
        if (!Object.prototype.hasOwnProperty.call(map, suffix)) {
            return { ok: false, offset: 0, qualityId: 'maj' };
        }
        return { ok: true, offset: mod(ROMAN_BASE[upper] + acc, 12), qualityId: map[suffix] };
    }

    function resolveChord(keyPc, romanSymbol) {
        const parsed = parseRomanToken(romanSymbol);
        if (!parsed.ok) {
            return { ok: false, type: 'invalid-chord', symbol: String(romanSymbol || ''), rootPc: 0, qualityId: 'maj', chordPcs: [0, 4, 7], colorPcs: [2, 9], guidePcs: [4, 7] };
        }
        const rootPc = mod(keyPc + parsed.offset, 12);
        const q = QUALITIES[parsed.qualityId];
        return {
            ok: true,
            type: 'chord',
            symbol: romanSymbol.trim(),
            rootPc: rootPc,
            qualityId: parsed.qualityId,
            chordPcs: q.chord.map(function (iv) { return mod(rootPc + iv, 12); }),
            colorPcs: q.color.map(function (iv) { return mod(rootPc + iv, 12); }),
            guidePcs: q.guide.map(function (iv) { return mod(rootPc + iv, 12); })
        };
    }

    function nearestMidiForPc(targetPc, refMidi, minMidi, maxMidi) {
        let best = minMidi;
        let bestDist = 999;
        for (let m = minMidi; m <= maxMidi; m += 1) {
            if (mod(m, 12) === targetPc) {
                const dist = Math.abs(m - refMidi);
                if (dist < bestDist) {
                    bestDist = dist;
                    best = m;
                }
            }
        }
        return best;
    }

    function classifyPitch(midi, chord, scalePcs) {
        const pc = mod(midi, 12);
        const cIdx = chord.chordPcs.indexOf(pc);
        if (cIdx !== -1) {
            return { role: 'C', slot: cIdx, targetSlot: cIdx, midi: midi };
        }
        const lIdx = chord.colorPcs.indexOf(pc);
        if (lIdx !== -1) {
            return { role: 'L', slot: lIdx, targetSlot: 0, midi: midi };
        }
        const sIdx = Array.isArray(scalePcs) ? scalePcs.indexOf(pc) : -1;
        if (sIdx !== -1) {
            return { role: 'S', slot: sIdx, targetSlot: 0, midi: midi };
        }
        const upTarget = chord.chordPcs.indexOf(mod(pc + 1, 12));
        if (upTarget !== -1) {
            return { role: 'A', slot: -1, targetSlot: upTarget, midi: midi };
        }
        const downTarget = chord.chordPcs.indexOf(mod(pc - 1, 12));
        return { role: 'A', slot: 1, targetSlot: downTarget !== -1 ? downTarget : 0, midi: midi };
    }

    function realizeToken(token, chord, scalePcs, refMidi, range) {
        if (!token || typeof token !== 'object' || !chord || !Array.isArray(chord.chordPcs)) {
            return { ok: false, type: 'invalid-token', midi: 60, role: 'C' };
        }
        const minM = range && typeof range.min === 'number' ? range.min : 48;
        const maxM = range && typeof range.max === 'number' ? range.max : 84;
        const ref = typeof refMidi === 'number' ? refMidi : 64;
        const role = token.role || 'C';
        const slot = typeof token.slot === 'number' ? token.slot : 0;
        if (role === 'A') {
            const tSlot = typeof token.targetSlot === 'number' ? token.targetSlot : 0;
            const anchorPc = chord.chordPcs[mod(tSlot, chord.chordPcs.length)];
            const baseMidi = typeof token.targetMidi === 'number' ? token.targetMidi : nearestMidiForPc(anchorPc, ref, minM, maxM);
            const raw = baseMidi + (slot < 0 ? -1 : 1);
            return { ok: true, type: 'pitch', midi: Math.max(minM, Math.min(maxM, raw)), role: 'A' };
        }
        const pool = role === 'L' && chord.colorPcs.length > 0
            ? chord.colorPcs
            : (role === 'S' && Array.isArray(scalePcs) && scalePcs.length > 0 ? scalePcs : chord.chordPcs);
        const pc = pool[mod(slot, pool.length)];
        return { ok: true, type: 'pitch', midi: nearestMidiForPc(pc, ref, minM, maxM), role: role };
    }

    j0.provide('mc.vocab', Object.freeze({
        SCALES: SCALES,
        PC_NAMES: PC_NAMES,
        mod: mod,
        nextRand: nextRand,
        parseKeyPc: parseKeyPc,
        buildScale: buildScale,
        resolveChord: resolveChord,
        nearestMidiForPc: nearestMidiForPc,
        classifyPitch: classifyPitch,
        realizeToken: realizeToken
    }), { tier: 'core' });
})();