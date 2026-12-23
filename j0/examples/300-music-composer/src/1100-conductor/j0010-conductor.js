(function () {
    'use strict';

    // [2026-12-22 ai0-strategy] Flow + Pure Conductor translating static j0.bus cues into quantized harmonic and roster frames.
    const j0 = globalThis.j0;
    if (!j0 || !j0.bus || typeof j0.provide !== 'function') {
        return;
    }

    function clampNum(val, min, max, fallback) {
        const n = typeof val === 'number' && Number.isFinite(val) ? val : fallback;
        return Math.max(min, Math.min(max, n));
    }

    function normalizeSettings(raw, vocab) {
        const src = raw && typeof raw === 'object' ? raw : {};
        const keyRes = vocab.parseKeyPc(typeof src.key === 'string' ? src.key : 'C');
        const scaleId = src.scale && Object.prototype.hasOwnProperty.call(vocab.SCALES, src.scale)
            ? src.scale
            : 'lydian-dominant';
        return {
            mood: typeof src.mood === 'string' && src.mood !== '' ? src.mood : 'playful-workday',
            style: typeof src.style === 'string' && src.style !== '' ? src.style : 'klezmer-cartoon-jazz',
            bpm: clampNum(src.bpm, 40, 240, 120),
            key: keyRes.name,
            keyPc: keyRes.pc,
            scale: scaleId,
            swing: clampNum(src.swing, 0.50, 0.68, 0.62),
            windowBars: clampNum(src.windowBars, 2, 4, 2) | 0,
            seed: (typeof src.seed === 'number' ? src.seed : 20261222) >>> 0,
            defaultLead: typeof src.leadMusician === 'string' && src.leadMusician !== '' ? src.leadMusician : 'klezmer-clarinet'
        };
    }

    function createState(song) {
        const vocab = j0.require('mc.vocab');
        const doc = song && typeof song === 'object' ? song : {};
        const cfg = normalizeSettings(doc.settings, vocab);
        const cond = doc.conductor && typeof doc.conductor === 'object' ? doc.conductor : {};
        const cues = cond.cues && typeof cond.cues === 'object' ? Object.assign({}, cond.cues) : {};
        return {
            settings: cfg,
            cues: cues,
            baseKeyPc: cfg.keyPc,
            activeKeyPc: cfg.keyPc,
            prevKeyPc: cfg.keyPc,
            pivoted: false,
            scaleId: cfg.scale,
            bpm: cfg.bpm,
            swing: cfg.swing,
            tensionLevel: 0.30,
            cadenceOrder: 'open',
            activeCue: '',
            pendingCue: null,
            cueEpoch: 0,
            flags: { tension: false, foremanActive: false },
            composerBoost: {},
            judgeBias: { tonicGravity: 0.65, dissonanceTarget: 0.28 },
            leadMusician: cfg.defaultLead,
            musicianMode: {}
        };
    }

    function resolveModulatedKey(state, cueName, spec, vocab) {
        const shift = typeof spec.keyShiftSemitones === 'number' ? (spec.keyShiftSemitones | 0) : 0;
        if (spec.resolveToBaseKey === true) {
            return vocab.mod(state.baseKeyPc + shift, 12);
        }
        if (shift !== 0 && state.activeCue !== cueName) {
            return vocab.mod(state.activeKeyPc + shift, 12);
        }
        return state.activeKeyPc;
    }

    function applyCue(state, cueName, intensity) {
        const vocab = j0.require('mc.vocab');
        const name = typeof cueName === 'string' ? cueName.trim() : '';
        if (name === '' || !Object.prototype.hasOwnProperty.call(state.cues, name)) {
            return { ok: false, type: 'unknown-cue', state: state };
        }
        const spec = state.cues[name] || {};
        const gain = clampNum(intensity, 0.2, 1.5, 1.0);
        const nextKeyPc = resolveModulatedKey(state, name, spec, vocab);
        const nextScale = spec.targetScale && Object.prototype.hasOwnProperty.call(vocab.SCALES, spec.targetScale)
            ? spec.targetScale
            : state.scaleId;
        const bias = spec.judgeBias && typeof spec.judgeBias === 'object' ? spec.judgeBias : {};
        const nextState = Object.assign({}, state, {
            prevKeyPc: state.activeKeyPc,
            activeKeyPc: nextKeyPc,
            pivoted: nextKeyPc !== state.activeKeyPc,
            scaleId: nextScale,
            bpm: clampNum(state.settings.bpm + (Number(spec.bpmDelta) || 0) * gain, 40, 240, state.bpm),
            swing: typeof spec.swingOverride === 'number' ? clampNum(spec.swingOverride, 0.50, 0.68, state.swing) : state.settings.swing,
            tensionLevel: clampNum((typeof spec.tensionLevel === 'number' ? spec.tensionLevel : state.tensionLevel) * gain, 0, 1, 0.5),
            cadenceOrder: typeof spec.cadenceOrder === 'string' ? spec.cadenceOrder : 'open',
            activeCue: name,
            pendingCue: null,
            cueEpoch: state.cueEpoch + 1,
            flags: Object.assign({}, state.flags, spec.flags && typeof spec.flags === 'object' ? spec.flags : {}),
            composerBoost: Object.assign({}, spec.composerBoost && typeof spec.composerBoost === 'object' ? spec.composerBoost : {}),
            judgeBias: {
                tonicGravity: clampNum(bias.tonicGravity, 0, 1, state.judgeBias.tonicGravity),
                dissonanceTarget: clampNum(bias.dissonanceTarget, 0, 1, state.judgeBias.dissonanceTarget)
            },
            leadMusician: typeof spec.leadMusician === 'string' && spec.leadMusician !== '' ? spec.leadMusician : state.settings.defaultLead,
            musicianMode: Object.assign({}, spec.musicianMode && typeof spec.musicianMode === 'object' ? spec.musicianMode : {})
        });
        return { ok: true, type: 'cue-applied', state: nextState };
    }

    function queueCue(state, cueName, intensity) {
        const name = typeof cueName === 'string' ? cueName.trim() : '';
        if (name === '' || !Object.prototype.hasOwnProperty.call(state.cues, name)) {
            return { ok: false, type: 'unknown-cue', state: state };
        }
        const spec = state.cues[name] || {};
        if (spec.quantize === 'immediate') {
            return applyCue(state, name, intensity);
        }
        return {
            ok: true,
            type: 'cue-queued',
            state: Object.assign({}, state, { pendingCue: { cue: name, intensity: clampNum(intensity, 0.2, 1.5, 1.0) } })
        };
    }

    function applyMacro(state, macro) {
        const vocab = j0.require('mc.vocab');
        const m = macro && typeof macro === 'object' ? macro : {};
        const keyRes = typeof m.key === 'string' && m.key !== '' ? vocab.parseKeyPc(m.key) : { ok: false, pc: state.activeKeyPc };
        const nextKey = keyRes.ok ? keyRes.pc : state.activeKeyPc;
        const nextScale = typeof m.scale === 'string' && Object.prototype.hasOwnProperty.call(vocab.SCALES, m.scale) ? m.scale : state.scaleId;
        return Object.assign({}, state, {
            prevKeyPc: state.activeKeyPc,
            activeKeyPc: nextKey,
            pivoted: nextKey !== state.activeKeyPc,
            scaleId: nextScale,
            bpm: m.bpm > 0 ? clampNum(m.bpm, 40, 240, state.bpm) : state.bpm,
            swing: m.swing >= 0.50 ? clampNum(m.swing, 0.50, 0.68, state.swing) : state.swing,
            tensionLevel: m.tensionLevel >= 0 ? clampNum(m.tensionLevel, 0, 1, state.tensionLevel) : state.tensionLevel
        });
    }

    function planWindow(state, barIndex) {
        const vocab = j0.require('mc.vocab');
        const bar = Math.max(0, barIndex | 0);
        let working = state;
        if (working.pendingCue) {
            const flushed = applyCue(working, working.pendingCue.cue, working.pendingCue.intensity);
            working = flushed.ok ? flushed.state : Object.assign({}, working, { pendingCue: null });
        } else if (working.pivoted) {
            working = Object.assign({}, working, { pivoted: false });
        }
        const r1 = vocab.nextRand((working.settings.seed ^ Math.imul(bar + 1, 0x45D9F3B) ^ Math.imul(working.cueEpoch + 1, 0x119DE1F3)) >>> 0);
        const winIdx = Math.floor(bar / working.settings.windowBars);
        const frame = {
            barIndex: bar,
            windowBars: working.settings.windowBars,
            phrasePhase: vocab.mod(winIdx, 2) === 0 ? 'call' : 'answer',
            baseKeyPc: working.baseKeyPc,
            activeKeyPc: working.activeKeyPc,
            activeKeyName: vocab.PC_NAMES[working.activeKeyPc],
            prevKeyPc: working.prevKeyPc,
            pivoted: working.pivoted,
            scaleId: working.scaleId,
            bpm: working.bpm,
            swing: working.swing,
            tensionLevel: working.tensionLevel,
            cadenceOrder: working.cadenceOrder,
            activeCue: working.activeCue,
            flags: Object.assign({}, working.flags),
            composerBoost: Object.assign({}, working.composerBoost),
            judgeBias: Object.assign({}, working.judgeBias),
            leadMusician: working.leadMusician,
            musicianMode: Object.assign({}, working.musicianMode),
            seed: r1.seed
        };
        return { ok: true, type: 'conductor-frame', state: working, frame: frame };
    }

    function wireConductorFlow() {
        let liveState = null;
        j0.bus.schema['music:song-data'] = { song: 'object' };
        j0.bus.schema['music:cue'] = { cue: 'string', intensity: 'number' };
        j0.bus.schema['music:macro'] = { bpm: 'number', swing: 'number', tensionLevel: 'number', key: 'string', scale: 'string' };
        j0.bus.schema['music:request-frame'] = { barIndex: 'number' };
        j0.bus.schema['music:conductor-frame'] = { barIndex: 'number', frame: 'object' };

        j0.bus.on('music:song-data', function (ev) {
            liveState = createState(ev && ev.song ? ev.song : {});
        });
        j0.bus.on('music:cue', function (ev) {
            if (!liveState) {
                liveState = createState({});
            }
            const res = queueCue(liveState, ev.cue, ev.intensity);
            liveState = res.state;
        });
        j0.bus.on('music:macro', function (ev) {
            if (!liveState) {
                liveState = createState({});
            }
            liveState = applyMacro(liveState, ev);
        });
        j0.bus.on('music:request-frame', function (ev) {
            if (!liveState) {
                liveState = createState({});
            }
            const planned = planWindow(liveState, ev.barIndex);
            liveState = planned.state;
            j0.bus.emit('music:conductor-frame', { barIndex: planned.frame.barIndex, frame: planned.frame });
        });

        j0.provide('mc.conductor', Object.freeze({
            createState: createState,
            applyCue: applyCue,
            queueCue: queueCue,
            applyMacro: applyMacro,
            planWindow: planWindow,
            getLiveState: function () { return liveState; }
        }), { tier: 'core' });
    }

    j0.when(['mc.vocab'], wireConductorFlow);
})();