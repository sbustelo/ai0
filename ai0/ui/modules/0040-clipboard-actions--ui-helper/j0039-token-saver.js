(function () {
    'use strict';

    const PREF_KEY = 'ai0_patcher_save_tokens';
    const ACTION_RE = /^(CREATED|UPDATED|MOVED|DISABLED|DISCARDED|DUMP DIR|DUMP|TREE|GREP|MAP|AUDIT):\s+(.+)$/;

    function readPref() {
        const vfs = globalThis.j0 && globalThis.j0.vfs;
        let raw = null;
        if (vfs && typeof vfs.kv === 'function') {
            raw = vfs.kv().get(PREF_KEY, null);
        } else {
            try {
                raw = globalThis.localStorage.getItem(PREF_KEY);
            } catch (e) {
                raw = null;
            }
        }
        return raw === null ? true : (raw !== '0' && raw !== 'false');
    }

    function writePref(enabled) {
        const val = enabled ? '1' : '0';
        const vfs = globalThis.j0 && globalThis.j0.vfs;
        if (vfs && typeof vfs.kv === 'function') {
            vfs.kv().set(PREF_KEY, val);
            return;
        }
        try {
            globalThis.localStorage.setItem(PREF_KEY, val);
        } catch (e) {
            return;
        }
    }

    function stripLeadingEmoji(line) {
        return line.replace(/^[^\x20-\x7E]+\s*/, '');
    }

    function compactSummary(block) {
        const groups = new Map();
        const order = [];
        const rest = [];
        block.split('\n').forEach((raw) => {
            const clean = stripLeadingEmoji(raw).trimEnd();
            if (!clean) {
                return;
            }
            if (clean.startsWith('AUDIT (')) {
                return;
            }
            const m = clean.match(ACTION_RE);
            if (!m) {
                rest.push(clean);
                return;
            }
            if (!groups.has(m[1])) {
                groups.set(m[1], []);
                order.push(m[1]);
            }
            groups.get(m[1]).push(m[2]);
        });
        const grouped = order.map((k) => k + ': ' + groups.get(k).join(', '));
        return rest.concat(grouped).join('\n');
    }

    function compactAudit(block) {
        const out = [];
        let curFile = '';
        let curFix = false;
        block.split('\n').forEach((line) => {
            if (line.startsWith('AUDIT (')) {
                out.push(line.replace(/\s+waived:\d+\s+cached:\d+/g, ''));
                return;
            }
            const fm = line.match(/^\S+\s+(\S+)\s+\[(warning|fix_needed),/);
            if (fm) {
                curFile = fm[1];
                curFix = fm[2] === 'fix_needed';
                return;
            }
            const im = line.match(/^\s+.*?(?:(\[NEW\])\s+)?L(\d+)\s+\[([^\]]+)\]\s+(.*)$/);
            if (im && (im[1] || curFix)) {
                const tag = im[1] ? 'NEW ' : '';
                out.push('  ' + tag + curFile + ':L' + im[2] + ' [' + im[3] + '] ' + im[4]);
            }
        });
        return out.join('\n');
    }

    function compactMapBanner(line) {
        const m = line.match(/^\/\/ ========== MAP CHECK[^:]*:\s*([A-Z]+)\s*\(([^)]*)\)/);
        if (!m) {
            return null;
        }
        const stats = m[2].replace(/\s*\|\s*/g, ' ').replace(/broken_deps:/g, 'broken:').replace(/existing_orphans:/g, 'orphans:');
        return 'MAP: ' + m[1] + (stats ? ' (' + stats + ')' : '');
    }

    function compactForAi(text) {
        let body = text;
        let prefix = '';
        const sepIdx = text.indexOf('\n---\n');
        if (sepIdx !== -1 && sepIdx < 600) {
            const head = text.slice(0, sepIdx);
            const alert = head.split('\n').find((l) => l.startsWith('ROLLED BACK:') || l.includes('ALREADY APPLIED'));
            if (alert) {
                prefix = stripLeadingEmoji(alert).trim() + '\n';
            }
            body = text.slice(sepIdx + 5);
        }
        const chunks = body.split(/\n\n(?=\/\/ (?:========== |FILE: ))/);
        if (chunks.length > 0 && !chunks[0].startsWith('// ')) {
            chunks[0] = compactSummary(chunks[0]);
        }
        const seenBanners = new Set();
        const compacted = chunks.map((chunk) => {
            if (chunk.startsWith('// ========== AUDIT REPORT')) {
                const aud = compactAudit(chunk);
                const first = aud.split('\n')[0] || '';
                if (first && seenBanners.has(first) && !aud.includes('\n')) {
                    return '';
                }
                if (first) {
                    seenBanners.add(first);
                }
                return aud;
            }
            if (chunk.startsWith('// ========== MAP CHECK')) {
                const lines = chunk.split('\n');
                const head = compactMapBanner(lines[0]) || stripLeadingEmoji(lines[0]);
                const tail = lines.slice(1).filter(Boolean).join('\n');
                return tail ? head + '\n' + tail : head;
            }
            if (chunk.startsWith('// FILE: ')) {
                return stripRedundantFilePathHeader(chunk);
            }
            return chunk;
        }).filter(Boolean);
        return (prefix + compacted.join('\n\n')).trim();
    }

    function stripRedundantFilePathHeader(chunk) {
        const lines = chunk.split('\n');
        if (lines[1] && lines[1].trim().startsWith('// PATH:')) {
            lines.splice(1, 1);
        } else if (lines[1] && lines[1].trim() === '<?php' && lines[2] && lines[2].trim().startsWith('// PATH:')) {
            lines.splice(2, 1);
        }
        return lines.join('\n');
    }

    function isEnabled(targetKey) {
        if (!targetKey) {
            return false;
        }
        const cb = document.querySelector('[data-j0-save-tokens="' + targetKey + '"]');
        return cb ? Boolean(cb.checked) : false;
    }

    function syncCheckboxes() {
        const enabled = readPref();
        document.querySelectorAll('[data-j0-save-tokens]').forEach((cb) => {
            cb.checked = enabled;
        });
    }

    document.addEventListener('change', (event) => {
        const cb = event.target.closest('[data-j0-save-tokens]');
        if (cb) {
            writePref(Boolean(cb.checked));
        }
    });

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', syncCheckboxes);
    } else {
        syncCheckboxes();
    }

    const api = { isEnabled, compact: compactForAi };
    if (globalThis.j0 && typeof globalThis.j0.provide === 'function') {
        globalThis.j0.provide('clipboard.tokenSaver', api);
    } else if (globalThis.j0 && typeof globalThis.j0.ns === 'function') {
        globalThis.j0.ns('clipboard').tokenSaver = api;
    }
})();