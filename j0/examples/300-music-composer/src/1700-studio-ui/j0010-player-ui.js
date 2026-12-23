(function () {
    'use strict';

    // [2026-12-22 ai0-strategy] Minimal Milestone 1 UI flow wiring declarative template controls to static music:* EventBus topics.
    const j0 = globalThis.j0;
    if (!j0 || !j0.bus || typeof document === 'undefined') {
        return;
    }

    function readSeedSong() {
        const el = document.querySelector('[data-mc-song]');
        if (!el) {
            return {};
        }
        try {
            return JSON.parse(el.textContent || '{}');
        } catch (_err) {
            return {};
        }
    }

    function saveMidiBytes(ev) {
        if (!ev.ok || !ev.bytes || ev.bytes.length === 0) {
            return;
        }
        const blob = new Blob([ev.bytes], { type: 'audio/midi' });
        if (j0.vfs && j0.vfs.io && typeof j0.vfs.io.save === 'function') {
            j0.vfs.io.save(blob, { name: ev.filename, mime: 'audio/midi' });
        }
    }

    function bootUi() {
        if (j0.templates && typeof j0.templates.mountSubtree === 'function') {
            j0.templates.mountSubtree(document.body);
        }
        const root = document.querySelector('[data-mc-root]');
        const statusEl = document.querySelector('[data-mc-status]');
        if (!root) {
            return;
        }
        if (j0.ui && typeof j0.ui.initBindings === 'function') {
            j0.ui.initBindings(root);
        }
        const judgeState = { archWeight: 1.0, tensionWeight: 1.3, cohesionWeight: 1.0 };
        j0.bus.emit('music:song-data', { song: readSeedSong() });

        root.addEventListener('click', function (e) {
            const btn = e.target.closest('button');
            if (!btn) {
                return;
            }
            if (btn.hasAttribute('data-mc-transport')) {
                j0.bus.emit('music:transport', { action: btn.getAttribute('data-mc-transport') });
            } else if (btn.hasAttribute('data-mc-cue')) {
                const cue = btn.getAttribute('data-mc-cue');
                j0.bus.emit('music:cue', { cue: cue, intensity: 1 });
                if (statusEl) {
                    statusEl.textContent = 'Queued cue: ' + cue + ' (applies on next phrase barline)';
                }
            } else if (btn.hasAttribute('data-mc-export')) {
                j0.bus.emit('music:export-mid', { format: 'mid' });
            }
        });

        j0.bus.on('j0:ui:bind-change', function (ev) {
            const val = Number(ev.val);
            if (!Number.isFinite(val)) {
                return;
            }
            if (ev.key === 'bpm' || ev.key === 'swing') {
                j0.bus.emit('music:macro', {
                    bpm: ev.key === 'bpm' ? val : 0,
                    swing: ev.key === 'swing' ? val : 0,
                    tensionLevel: -1,
                    key: '',
                    scale: ''
                });
            } else if (ev.key === 'archWeight' || ev.key === 'tensionWeight') {
                judgeState[ev.key] = val;
                j0.bus.emit('music:judge-config', Object.assign({}, judgeState));
            }
        });

        j0.bus.on('music:section-ready', function (ev) {
            if (statusEl) {
                statusEl.textContent = 'Bar ' + ev.barIndex + ' · ' + ev.keyName + ' ' + ev.scaleId
                    + ' · ' + Math.round(ev.bpm) + ' BPM · Composer: ' + ev.composerId
                    + ' · Lead: ' + ev.leadMusician + (ev.activeCue ? ' · Cue: ' + ev.activeCue : '');
            }
        });

        j0.bus.on('music:midi-ready', saveMidiBytes);
    }

    j0.when(['mc.player'], function () {
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', bootUi, { once: true });
        } else {
            bootUi();
        }
    });
})();