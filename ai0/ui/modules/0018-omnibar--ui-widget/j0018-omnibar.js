// PATH: ai0/ui/modules/0018-omnibar--ui-widget/j0018-omnibar.js
(function () {
    'use strict';

    const root = typeof globalThis !== 'undefined' ? globalThis : {};
    const helper = (root.j0 && typeof root.j0.ns === 'function') ? root.j0.ns('ai0.omnibar') : null;
    if (typeof document === 'undefined' || !helper || typeof helper.detectIntent !== 'function') {
        return;
    }

    function setOmnibarBadge(formEl, badgeEl, mode, text) {
        if (mode) {
            formEl.setAttribute('data-j0-mode', mode);
        } else {
            formEl.removeAttribute('data-j0-mode');
        }
        if (badgeEl) {
            badgeEl.textContent = text;
            badgeEl.setAttribute('data-j0-hidden', text === '' ? 'true' : 'false');
        }
    }

    function syncOmnibarUi(ctx) {
        const val = ctx.inputEl.value;
        if (ctx.clearBtn) {
            ctx.clearBtn.setAttribute('data-j0-hidden', (val === '' && ctx.staged === null) ? 'true' : 'false');
        }
        if (ctx.staged !== null) {
            setOmnibarBadge(ctx.formEl, ctx.badgeEl, 'commands', 'ai0 (' + helper.countCommandBlocks(ctx.staged) + ') ↵');
            return;
        }
        const intent = helper.detectIntent(val);
        const isCmd = intent.kind === 'commands';
        setOmnibarBadge(ctx.formEl, ctx.badgeEl, isCmd ? 'commands' : '', isCmd ? 'ai0 ↵' : '');
    }

    function clearOmnibarState(ctx, notifyTree) {
        ctx.staged = null;
        ctx.inputEl.value = '';
        syncOmnibarUi(ctx);
        if (notifyTree && ctx.cfg.activeTool === 'files') {
            helper.emitSearch('');
        }
    }

    function handleOmnibarPaste(ctx, ev) {
        const clip = ev.clipboardData ? ev.clipboardData.getData('text/plain') : '';
        if (!clip || !helper.COMMAND_HEADER_RE.test(clip)) {
            ctx.staged = null;
            return;
        }
        ev.preventDefault();
        ctx.staged = clip;
        const hdr = clip.split(/\r?\n/).find(function (ln) {
            return ln.trim().startsWith('===');
        }) || '=== AI0 ===';
        ctx.inputEl.value = hdr.trim();
        syncOmnibarUi(ctx);
    }

    function bindOmnibarEvents(ctx) {
        ctx.inputEl.addEventListener('paste', function (ev) {
            handleOmnibarPaste(ctx, ev);
        });
        ctx.inputEl.addEventListener('input', function () {
            ctx.staged = null;
            syncOmnibarUi(ctx);
        });
        ctx.inputEl.addEventListener('keydown', function (ev) {
            if (ev.key === 'Escape') {
                ev.preventDefault();
                clearOmnibarState(ctx, true);
            }
        });
        if (ctx.clearBtn) {
            ctx.clearBtn.addEventListener('click', function () {
                clearOmnibarState(ctx, true);
                ctx.inputEl.focus();
            });
        }
        ctx.formEl.addEventListener('submit', function (ev) {
            ev.preventDefault();
            const raw = ctx.staged !== null ? ctx.staged : ctx.inputEl.value;
            helper.dispatchIntent(helper.detectIntent(raw), ctx.cfg);
        });
        if (root.j0 && root.j0.bus && typeof root.j0.bus.on === 'function') {
            root.j0.bus.on('ai0:omnibar:clear', function () {
                clearOmnibarState(ctx, false);
            });
        }
    }

    function initOmnibar() {
        const formEl = document.querySelector('[data-j0-omnibar-form]');
        const inputEl = formEl ? formEl.querySelector('[data-j0-omnibar-input]') : null;
        if (!formEl || !inputEl) {
            return;
        }
        const ctx = {
            formEl: formEl,
            inputEl: inputEl,
            badgeEl: formEl.querySelector('[data-j0-omnibar-badge]'),
            clearBtn: formEl.querySelector('[data-j0-omnibar-clear]'),
            staged: null,
            cfg: {
                filesUrl: formEl.getAttribute('data-j0-files-url') || '',
                patcherUrl: formEl.getAttribute('data-j0-patcher-url') || '',
                activeTool: formEl.getAttribute('data-j0-active-tool') || ''
            }
        };
        bindOmnibarEvents(ctx);
        syncOmnibarUi(ctx);
    }

    helper.initLangSwitcher();
    initOmnibar();
})();