(function () {
    'use strict';

    // [2026-12-22 ai0-strategy] Pure leaf Standard MIDI File (Format 1) encoder converting symbolic scores into .mid bytes.
    const j0 = globalThis.j0;
    if (!j0 || typeof j0.provide !== 'function') {
        return;
    }

    function pushVlq(out, value) {
        const v = Math.max(0, value | 0);
        const stack = [v & 0x7F];
        let rem = v >>> 7;
        while (rem > 0) {
            stack.push((rem & 0x7F) | 0x80);
            rem >>>= 7;
        }
        for (let i = stack.length - 1; i >= 0; i -= 1) {
            out.push(stack[i]);
        }
    }

    function encodeAscii(text) {
        const str = String(text || '');
        const bytes = [];
        for (let i = 0; i < str.length; i += 1) {
            const code = str.charCodeAt(i);
            bytes.push(code < 128 ? code : 63);
        }
        return bytes;
    }

    function collectTrackEvents(track, isConductor, tempoMap) {
        const events = [];
        const nameBytes = encodeAscii(isConductor ? 'conductor' : (track.name || 'track'));
        const namePkt = [0xFF, 0x03];
        pushVlq(namePkt, nameBytes.length);
        events.push({ tick: 0, prio: 1, bytes: namePkt.concat(nameBytes) });

        if (isConductor) {
            const tempos = Array.isArray(tempoMap) && tempoMap.length > 0 ? tempoMap : [{ tick: 0, bpm: 120 }];
            for (let t = 0; t < tempos.length; t += 1) {
                const bpm = Math.max(20, Math.min(300, Number(tempos[t].bpm) || 120));
                const mpq = Math.round(60000000 / bpm);
                events.push({
                    tick: Math.max(0, tempos[t].tick | 0),
                    prio: 1,
                    bytes: [0xFF, 0x51, 0x03, (mpq >>> 16) & 0xFF, (mpq >>> 8) & 0xFF, mpq & 0xFF]
                });
            }
            return events;
        }

        const ch = Math.max(0, Math.min(15, track.channel | 0));
        if (typeof track.program === 'number' && ch !== 9) {
            events.push({ tick: 0, prio: 1, bytes: [0xC0 | ch, Math.max(0, Math.min(127, track.program | 0))] });
        }
        const notes = Array.isArray(track.notes) ? track.notes : [];
        for (let i = 0; i < notes.length; i += 1) {
            const n = notes[i];
            const start = Math.max(0, n.startTick | 0);
            const dur = Math.max(1, n.durTicks | 0);
            const pitch = Math.max(0, Math.min(127, n.midi | 0));
            const vel = Math.max(1, Math.min(127, typeof n.velocity === 'number' ? (n.velocity | 0) : 92));
            events.push({ tick: start, prio: 2, bytes: [0x90 | ch, pitch, vel] });
            events.push({ tick: start + dur, prio: 0, bytes: [0x80 | ch, pitch, 0] });
        }
        return events;
    }

    function serializeMTrk(events) {
        const sorted = events.slice().sort(function (a, b) {
            if (a.tick !== b.tick) {
                return a.tick - b.tick;
            }
            return a.prio - b.prio;
        });
        const body = [];
        let prevTick = 0;
        for (let i = 0; i < sorted.length; i += 1) {
            const delta = Math.max(0, sorted[i].tick - prevTick);
            pushVlq(body, delta);
            for (let b = 0; b < sorted[i].bytes.length; b += 1) {
                body.push(sorted[i].bytes[b]);
            }
            prevTick = sorted[i].tick;
        }
        pushVlq(body, 0);
        body.push(0xFF, 0x2F, 0x00);
        const len = body.length;
        const chunk = new Uint8Array(8 + len);
        chunk.set([0x4D, 0x54, 0x72, 0x6B, (len >>> 24) & 0xFF, (len >>> 16) & 0xFF, (len >>> 8) & 0xFF, len & 0xFF], 0);
        chunk.set(body, 8);
        return chunk;
    }

    function encodeSmf(score) {
        if (!score || typeof score !== 'object' || !Array.isArray(score.tracks) || score.tracks.length === 0) {
            return { ok: false, type: 'invalid-score', reason: 'Score requires at least one track.', bytes: null, trackCount: 0, noteCount: 0 };
        }
        const tpq = Math.max(24, Math.min(9600, Number(score.tpq) || 480)) | 0;
        const chunks = [serializeMTrk(collectTrackEvents(null, true, score.tempoMap))];
        let noteCount = 0;
        for (let i = 0; i < score.tracks.length; i += 1) {
            const tr = score.tracks[i] || {};
            noteCount += Array.isArray(tr.notes) ? tr.notes.length : 0;
            chunks.push(serializeMTrk(collectTrackEvents(tr, false, null)));
        }
        const ntrks = chunks.length;
        let totalBytes = 14;
        for (let c = 0; c < chunks.length; c += 1) {
            totalBytes += chunks[c].length;
        }
        const out = new Uint8Array(totalBytes);
        out.set([
            0x4D, 0x54, 0x68, 0x64, 0x00, 0x00, 0x00, 0x06,
            0x00, 0x01, (ntrks >>> 8) & 0xFF, ntrks & 0xFF,
            (tpq >>> 8) & 0xFF, tpq & 0xFF
        ], 0);
        let offset = 14;
        for (let c = 0; c < chunks.length; c += 1) {
            out.set(chunks[c], offset);
            offset += chunks[c].length;
        }
        return { ok: true, type: 'smf-bytes', bytes: out, trackCount: ntrks, noteCount: noteCount };
    }

    j0.provide('mc.smfEncode', Object.freeze({
        encodeSmf: encodeSmf
    }), { tier: 'core' });
})();