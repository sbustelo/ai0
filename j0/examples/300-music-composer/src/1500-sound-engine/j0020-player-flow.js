(function () {
    'use strict';

    // [2026-12-22 ai0-strategy] Flow + IO playback orchestrator running lookahead scheduling, musician roster, provider stack, and SMF export.
    const j0 = globalThis.j0;
    if (!j0 || !j0.bus || typeof j0.provide !== 'function') {
        return;
    }

    function listRegistryByPrefix(prefix) {
        const out = [];
        j0.registry.forEach(function (val, key) {
            if (typeof key === 'string' && key.indexOf(prefix) === 0 && val) {
                out.push(val);
            }
        });
        return out.sort(function (a, b) { return String(a.id).localeCompare(String(b.id)); });
    }

    function resolveProvider(stack) {
        const providers = listRegistryByPrefix('mc.sound.');
        const list = Array.isArray(stack) ? stack : [];
        for (let i = 0; i < list.length; i += 1) {
            const parts = String(list[i]).split(':');
            const provId = parts[0];
            const patch = parts[1] || 'odd-harmonic-reed';
            for (let p = 0; p < providers.length; p += 1) {
                if (providers[p].id === provId && providers[p].isReady()) {
                    return { provider: providers[p], patch: patch };
                }
            }
        }
        const fallback = j0.optional('mc.sound.synth');
        return fallback ? { provider: fallback, patch: 'odd-harmonic-reed' } : null;
    }

    function composeWindow(frame, judgeCfg, prevSummary, prevVoicing) {
        const judge = j0.require('mc.judge');
        const harmonizer = j0.require('mc.harmonizer');
        const composers = judge.listActiveComposers();
        const candidates = [];
        for (let c = 0; c < composers.length; c += 1) {
            Array.prototype.push.apply(candidates, composers[c].propose(frame, prevSummary));
        }
        const verdict = judge.evaluateCandidates(candidates, frame, judgeCfg, prevSummary);
        const harm = harmonizer.harmonizeSketch(verdict.winner, frame, prevVoicing);
        const musicians = listRegistryByPrefix('mc.musician.');
        const tracks = musicians.map(function (m) { return m.perform(harm.section, frame); });
        return { section: harm.section, tracks: tracks, verdict: verdict };
    }

    function scheduleTracks(tracks, section, winStartSec) {
        const rhythm = j0.require('mc.rhythm');
        const secPerTick = 60 / (section.bpm * rhythm.TPQ);
        const winStartTick = section.barIndex * rhythm.BAR_TICKS;
        for (let t = 0; t < tracks.length; t += 1) {
            const tr = tracks[t];
            const resolved = resolveProvider(tr.instrumentStack);
            if (!resolved) {
                continue;
            }
            for (let n = 0; n < tr.notes.length; n += 1) {
                const ev = tr.notes[n];
                const when = winStartSec + Math.max(0, ev.startTick - winStartTick) * secPerTick;
                resolved.provider.scheduleNote(resolved.patch, ev, when, ev.durTicks * secPerTick);
            }
        }
        return section.windowBars * rhythm.BAR_TICKS * secPerTick;
    }

    function appendRecorded(recorded, tracks, section) {
        recorded.tempoMap.push({ tick: section.barIndex * 1920, bpm: section.bpm });
        for (let i = 0; i < tracks.length; i += 1) {
            const tr = tracks[i];
            if (!recorded.byId[tr.id]) {
                recorded.byId[tr.id] = { name: tr.name, channel: tr.channel, program: tr.program, notes: [] };
            }
            Array.prototype.push.apply(recorded.byId[tr.id].notes, tr.notes);
        }
    }

    function wirePlayerFlow() {
        let timer = null;
        let playing = false;
        let nextBar = 0;
        let nextWinSec = 0;
        let prevSummary = null;
        let prevVoicing = null;
        let judgeCfg = {};
        let recorded = { tempoMap: [], byId: Object.create(null) };

        j0.bus.schema['music:transport'] = { action: 'string' };
        j0.bus.schema['music:judge-config'] = { archWeight: 'number', tensionWeight: 'number', cohesionWeight: 'number' };
        j0.bus.schema['music:export-mid'] = { format: 'string' };
        j0.bus.schema['music:section-ready'] = { barIndex: 'number', composerId: 'string', keyName: 'string', scaleId: 'string', bpm: 'number', leadMusician: 'string', activeCue: 'string' };
        j0.bus.schema['music:midi-ready'] = { ok: 'boolean', filename: 'string', noteCount: 'number', bytes: 'object' };

        function stopPlayback() {
            playing = false;
            if (timer !== null) {
                globalThis.clearInterval(timer);
                timer = null;
            }
            const synth = j0.optional('mc.sound.synth');
            if (synth) {
                synth.stopAll();
            }
        }

        function tickScheduler() {
            const synth = j0.optional('mc.sound.synth');
            if (!playing || !synth) {
                return;
            }
            if (synth.getTime() + 0.35 >= nextWinSec) {
                j0.bus.emit('music:request-frame', { barIndex: nextBar });
            }
        }

        j0.bus.on('music:conductor-frame', function (ev) {
            if (!playing) {
                return;
            }
            const built = composeWindow(ev.frame, judgeCfg, prevSummary, prevVoicing);
            prevSummary = { lastChordPcs: built.section.lastChordPcs };
            prevVoicing = built.section.lastVoicing;
            const durSec = scheduleTracks(built.tracks, built.section, nextWinSec);
            appendRecorded(recorded, built.tracks, built.section);
            nextWinSec += durSec;
            nextBar += built.section.windowBars;
            j0.bus.emit('music:section-ready', {
                barIndex: built.section.barIndex,
                composerId: built.section.composerId,
                keyName: ev.frame.activeKeyName,
                scaleId: built.section.scaleId,
                bpm: built.section.bpm,
                leadMusician: ev.frame.leadMusician,
                activeCue: ev.frame.activeCue
            });
        });

        j0.bus.on('music:transport', function (ev) {
            if (ev.action === 'stop') {
                stopPlayback();
                return;
            }
            if (ev.action === 'play') {
                stopPlayback();
                const synth = j0.require('mc.sound.synth');
                synth.ensureAudio();
                playing = true;
                nextBar = 0;
                prevSummary = null;
                prevVoicing = null;
                recorded = { tempoMap: [], byId: Object.create(null) };
                nextWinSec = synth.getTime() + 0.08;
                j0.bus.emit('music:request-frame', { barIndex: 0 });
                timer = globalThis.setInterval(tickScheduler, 60);
            }
        });

        j0.bus.on('music:judge-config', function (ev) {
            judgeCfg = Object.assign({}, judgeCfg, ev);
        });

        j0.bus.on('music:export-mid', function () {
            const enc = j0.require('mc.smfEncode');
            const tracks = Object.keys(recorded.byId).map(function (k) { return recorded.byId[k]; });
            const res = enc.encodeSmf({ tpq: 480, tempoMap: recorded.tempoMap, tracks: tracks });
            j0.bus.emit('music:midi-ready', {
                ok: res.ok,
                filename: 'shlemiel-composed.mid',
                noteCount: res.noteCount,
                bytes: res.bytes || new Uint8Array(0)
            });
        });

        j0.provide('mc.player', Object.freeze({
            composeWindow: composeWindow,
            stop: stopPlayback
        }), { tier: 'core' });
    }

    j0.when(['mc.conductor', 'mc.judge', 'mc.harmonizer', 'mc.smfEncode'], wirePlayerFlow);
})();