(function () {
    'use strict';

    // [2026-12-22 ai0-strategy] Clean Web Audio SoundProvider using PeriodicWave harmonics and smooth formants with zero laser sweeps.
    const j0 = globalThis.j0;
    if (!j0 || typeof j0.provide !== 'function') {
        return;
    }

    let ctx = null;
    let masterBus = null;
    let comp = null;
    let waves = null;

    function midiToHz(midi) {
        return 440 * Math.pow(2, (midi - 69) / 12);
    }

    function buildWaves(ac) {
        const mk = function (imag) {
            return ac.createPeriodicWave(new Float32Array(imag.length), new Float32Array(imag));
        };
        const buf = ac.createBuffer(1, Math.floor(ac.sampleRate * 0.25), ac.sampleRate);
        const ch = buf.getChannelData(0);
        for (let i = 0; i < ch.length; i += 1) {
            ch[i] = Math.random() * 2 - 1;
        }
        return {
            reed: mk([0, 1.0, 0.06, 0.44, 0.04, 0.16, 0.02, 0.06]),
            organ: mk([0, 0.90, 0.72, 0.50, 0.22, 0.0, 0.10]),
            bass: mk([0, 1.0, 0.42, 0.12, 0.05]),
            brass: mk([0, 0.85, 0.70, 0.52, 0.34, 0.18, 0.10]),
            noise: buf
        };
    }

    function ensureAudio() {
        const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
        if (!AC) {
            return null;
        }
        if (!ctx) {
            ctx = new AC();
            comp = ctx.createDynamicsCompressor();
            comp.threshold.value = -14;
            comp.ratio.value = 4;
            comp.connect(ctx.destination);
            waves = buildWaves(ctx);
        }
        if (!masterBus) {
            masterBus = ctx.createGain();
            masterBus.gain.value = 0.42;
            masterBus.connect(comp);
        }
        if (ctx.state === 'suspended') {
            ctx.resume();
        }
        return ctx;
    }

    function playPercussion(ac, dest, note, when) {
        const g = ac.createGain();
        const vel = Math.max(0.15, (note.velocity || 80) / 127);
        g.connect(dest);
        if (note.midi === 36 || note.midi === 76) {
            const osc = ac.createOscillator();
            const isWood = note.midi === 76;
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(isWood ? 940 : 108, when);
            if (!isWood) {
                osc.frequency.exponentialRampToValueAtTime(48, when + 0.08);
            }
            g.gain.setValueAtTime(0.001, when);
            g.gain.linearRampToValueAtTime(vel * (isWood ? 0.20 : 0.34), when + 0.006);
            g.gain.exponentialRampToValueAtTime(0.001, when + (isWood ? 0.042 : 0.11));
            osc.connect(g);
            osc.start(when);
            osc.stop(when + (isWood ? 0.05 : 0.13));
            return;
        }
        const src = ac.createBufferSource();
        src.buffer = waves.noise;
        const flt = ac.createBiquadFilter();
        const isHat = note.midi === 42;
        flt.type = isHat ? 'highpass' : 'bandpass';
        flt.frequency.setValueAtTime(isHat ? 6400 : 2200, when);
        flt.Q.value = isHat ? 0.7 : 1.1;
        g.gain.setValueAtTime(0.001, when);
        g.gain.linearRampToValueAtTime(vel * (isHat ? 0.07 : 0.14), when + 0.008);
        g.gain.exponentialRampToValueAtTime(0.001, when + (isHat ? 0.055 : 0.095));
        src.connect(flt);
        flt.connect(g);
        src.start(when);
        src.stop(when + 0.12);
    }

    function playMelodic(ac, dest, patch, note, when, dur) {
        const osc = ac.createOscillator();
        const flt = ac.createBiquadFilter();
        const g = ac.createGain();
        const vel = Math.max(0.15, (note.velocity || 85) / 127);
        const hz = midiToHz(note.midi);
        const spec = patch === 'acoustic-bass'
            ? { w: waves.bass, cut: 680, endCut: 240, atk: 0.012, amp: 0.36, rel: 0.05, q: 0.8 }
            : patch === 'drawbar-organ'
                ? { w: waves.organ, cut: 1750, endCut: 1650, atk: 0.016, amp: 0.10, rel: 0.045, q: 0.7 }
                : patch === 'formant-brass'
                    ? { w: waves.brass, cut: 420, endCut: 860, atk: 0.022, amp: 0.28, rel: 0.055, q: 1.8 }
                    : { w: waves.reed, cut: 1550, endCut: 1400, atk: 0.018, amp: 0.22, rel: 0.045, q: 0.9 };
        osc.setPeriodicWave(spec.w);
        osc.frequency.setValueAtTime(hz, when);
        flt.type = 'lowpass';
        flt.Q.value = spec.q;
        flt.frequency.setValueAtTime(spec.cut, when);
        flt.frequency.linearRampToValueAtTime(spec.endCut, when + Math.min(dur * 0.55, 0.16));
        g.gain.setValueAtTime(0.0008, when);
        g.gain.linearRampToValueAtTime(vel * spec.amp, when + spec.atk);
        g.gain.setValueAtTime(vel * spec.amp * 0.82, when + Math.max(spec.atk + 0.01, dur));
        g.gain.exponentialRampToValueAtTime(0.0008, when + dur + spec.rel);
        osc.connect(flt);
        flt.connect(g);
        g.connect(dest);
        osc.start(when);
        osc.stop(when + dur + spec.rel + 0.02);
    }

    function scheduleNote(patch, note, when, dur) {
        const ac = ensureAudio();
        if (!ac || !masterBus) {
            return;
        }
        if (patch === 'percussion') {
            playPercussion(ac, masterBus, note, when);
            return;
        }
        playMelodic(ac, masterBus, patch, note, when, Math.max(0.045, dur));
    }

    function stopAll() {
        if (!ctx || !masterBus) {
            return;
        }
        const dead = masterBus;
        masterBus = null;
        const now = ctx.currentTime;
        dead.gain.cancelScheduledValues(now);
        dead.gain.setValueAtTime(Math.max(0.001, dead.gain.value), now);
        dead.gain.exponentialRampToValueAtTime(0.0001, now + 0.025);
        globalThis.setTimeout(function () { dead.disconnect(); }, 45);
    }

    j0.provide('mc.sound.synth', Object.freeze({
        id: 'synth',
        priority: 10,
        isReady: function () { return true; },
        ensureAudio: ensureAudio,
        getTime: function () { return ctx ? ctx.currentTime : 0; },
        scheduleNote: scheduleNote,
        stopAll: stopAll
    }), { tier: 'core' });
})();