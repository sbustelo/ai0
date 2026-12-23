(function () {
    'use strict';

    // [2026-12-22 ai0-strategy] Pure leaf Standard MIDI File (Format 0/1) parser normalizing external .mid files to 480 TPQ.
    const j0 = globalThis.j0;
    if (!j0 || typeof j0.provide !== 'function') {
        return;
    }

    const TARGET_TPQ = 480;

    function readU32(b, p) {
        return (((b[p] << 24) | (b[p + 1] << 16) | (b[p + 2] << 8) | b[p + 3]) >>> 0);
    }

    function readVlq(bytes, pos, limit) {
        let val = 0;
        let cur = pos;
        for (let count = 0; count < 4; count += 1) {
            if (cur >= limit) {
                return { ok: false, value: 0, next: cur };
            }
            const byte = bytes[cur];
            cur += 1;
            val = (val << 7) | (byte & 0x7F);
            if ((byte & 0x80) === 0) {
                return { ok: true, value: val, next: cur };
            }
        }
        return { ok: false, value: 0, next: cur };
    }

    function decodeEventAt(bytes, pos, limit, prevStatus) {
        if (pos >= limit) {
            return { ok: false, kind: 'eof', status: 0, next: pos };
        }
        let cur = pos;
        let status = bytes[cur];
        if (status < 0x80) {
            if (prevStatus < 0x80) {
                return { ok: false, kind: 'bad-running-status', status: 0, next: cur };
            }
            status = prevStatus;
        } else {
            cur += 1;
        }
        if (status === 0xFF) {
            if (cur >= limit) {
                return { ok: false, kind: 'truncated-meta', status: 0, next: cur };
            }
            const metaType = bytes[cur];
            const lenRes = readVlq(bytes, cur + 1, limit);
            if (!lenRes.ok || lenRes.next + lenRes.value > limit) {
                return { ok: false, kind: 'truncated-meta-body', status: 0, next: cur };
            }
            return { ok: true, kind: 'meta', status: 0, metaType: metaType, dataStart: lenRes.next, dataLen: lenRes.value, next: lenRes.next + lenRes.value };
        }
        if (status === 0xF0 || status === 0xF7) {
            const sxLen = readVlq(bytes, cur, limit);
            if (!sxLen.ok || sxLen.next + sxLen.value > limit) {
                return { ok: false, kind: 'truncated-sysex', status: 0, next: cur };
            }
            return { ok: true, kind: 'sysex', status: 0, next: sxLen.next + sxLen.value };
        }
        const hi = status & 0xF0;
        const width = (hi === 0xC0 || hi === 0xD0) ? 1 : 2;
        if (cur + width > limit) {
            return { ok: false, kind: 'truncated-midi', status: 0, next: cur };
        }
        return { ok: true, kind: 'midi', status: status, hi: hi, channel: status & 0x0F, a: bytes[cur], b: width === 2 ? bytes[cur + 1] : 0, next: cur + width };
    }

    function applyTrackEvent(acc, pkt, bytes, scaledTick) {
        if (pkt.kind === 'meta') {
            if (pkt.metaType === 0x03 && pkt.dataLen > 0) {
                let title = '';
                for (let i = 0; i < pkt.dataLen; i += 1) {
                    title += String.fromCharCode(bytes[pkt.dataStart + i]);
                }
                acc.name = title.trim() || acc.name;
            } else if (pkt.metaType === 0x51 && pkt.dataLen === 3) {
                const s = pkt.dataStart;
                const mpq = (bytes[s] << 16) | (bytes[s + 1] << 8) | bytes[s + 2];
                if (mpq > 0) {
                    acc.tempos.push({ tick: scaledTick, bpm: Math.round(60000000 / mpq) });
                }
            }
            return;
        }
        if (pkt.kind !== 'midi') {
            return;
        }
        acc.channel = acc.channel === null ? pkt.channel : acc.channel;
        if (pkt.hi === 0xC0) {
            acc.program = pkt.a;
            return;
        }
        const key = String(pkt.channel * 128 + pkt.a);
        if (pkt.hi === 0x90 && pkt.b > 0) {
            if (!acc.open[key]) {
                acc.open[key] = [];
            }
            acc.open[key].push({ startTick: scaledTick, velocity: pkt.b, channel: pkt.channel, midi: pkt.a });
        } else if (pkt.hi === 0x80 || (pkt.hi === 0x90 && pkt.b === 0)) {
            const stack = acc.open[key];
            if (stack && stack.length > 0) {
                const hit = stack.shift();
                acc.notes.push({ startTick: hit.startTick, durTicks: Math.max(1, scaledTick - hit.startTick), midi: hit.midi, velocity: hit.velocity, channel: hit.channel, trackIdx: acc.trackIdx });
            }
        }
    }

    function parseTrackSlice(bytes, start, end, scale, trackIdx) {
        const acc = { trackIdx: trackIdx, name: 'track-' + String(trackIdx), channel: null, program: null, notes: [], tempos: [], open: Object.create(null) };
        let cur = start;
        let rawTick = 0;
        let prevStatus = 0;
        while (cur < end) {
            const dRes = readVlq(bytes, cur, end);
            if (!dRes.ok) {
                return { ok: false, reason: 'Invalid VLQ delta in MTrk.' };
            }
            rawTick += dRes.value;
            const pkt = decodeEventAt(bytes, dRes.next, end, prevStatus);
            if (!pkt.ok) {
                return { ok: false, reason: 'Malformed MIDI event (' + pkt.kind + ').' };
            }
            prevStatus = pkt.status > 0 ? pkt.status : prevStatus;
            cur = pkt.next;
            applyTrackEvent(acc, pkt, bytes, Math.round(rawTick * scale));
            if (pkt.kind === 'meta' && pkt.metaType === 0x2F) {
                break;
            }
        }
        const endTick = Math.round(rawTick * scale);
        const openKeys = Object.keys(acc.open);
        for (let k = 0; k < openKeys.length; k += 1) {
            const rem = acc.open[openKeys[k]];
            for (let r = 0; r < rem.length; r += 1) {
                acc.notes.push({ startTick: rem[r].startTick, durTicks: Math.max(60, endTick - rem[r].startTick), midi: rem[r].midi, velocity: rem[r].velocity, channel: rem[r].channel, trackIdx: trackIdx });
            }
        }
        return { ok: true, track: { name: acc.name, channel: acc.channel === null ? 0 : acc.channel, program: acc.program, notes: acc.notes }, tempos: acc.tempos };
    }

    function decodeSmf(input) {
        const bytes = input instanceof Uint8Array ? input : (input instanceof ArrayBuffer ? new Uint8Array(input) : null);
        if (!bytes || bytes.length < 18 || readU32(bytes, 0) !== 0x4D546864 || readU32(bytes, 4) < 6) {
            return { ok: false, type: 'invalid-smf-header', reason: 'Missing or truncated MThd header.' };
        }
        const format = (bytes[8] << 8) | bytes[9];
        const ntrks = (bytes[10] << 8) | bytes[11];
        const div = (bytes[12] << 8) | bytes[13];
        if ((format !== 0 && format !== 1) || ntrks < 1 || (div & 0x8000) !== 0 || div === 0) {
            return { ok: false, type: 'unsupported-smf', reason: 'Only positive TPQ Format 0/1 SMF files are supported.' };
        }
        const scale = TARGET_TPQ / div;
        let pos = 8 + readU32(bytes, 4);
        const tracks = [];
        const tempoMap = [];
        const allNotes = [];
        for (let t = 0; t < ntrks && pos + 8 <= bytes.length; t += 1) {
            const tag = readU32(bytes, pos);
            const len = readU32(bytes, pos + 4);
            if (pos + 8 + len > bytes.length) {
                return { ok: false, type: 'truncated-mtrk', reason: 'MTrk chunk exceeds file length.' };
            }
            if (tag === 0x4D54726B) {
                const parsed = parseTrackSlice(bytes, pos + 8, pos + 8 + len, scale, t);
                if (!parsed.ok) {
                    return { ok: false, type: 'corrupt-mtrk', reason: parsed.reason };
                }
                tracks.push(parsed.track);
                Array.prototype.push.apply(tempoMap, parsed.tempos);
                Array.prototype.push.apply(allNotes, parsed.track.notes);
            }
            pos += 8 + len;
        }
        return { ok: true, type: 'smf-score', format: format, sourceTpq: div, tpq: TARGET_TPQ, tempoMap: tempoMap, tracks: tracks, notes: allNotes };
    }

    j0.provide('mc.smfDecode', Object.freeze({
        decodeSmf: decodeSmf
    }), { tier: 'core' });
})();