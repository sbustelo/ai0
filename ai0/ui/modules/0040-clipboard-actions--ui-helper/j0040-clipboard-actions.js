// PATH: ai0/ui/modules/0040-clipboard-actions--ui-helper/j0040-clipboard-actions.js
(function () {
    'use strict';

    function copyViaExecCommand(sourceEl, text) {
        if (typeof sourceEl.select === 'function') {
            const prevFocus = document.activeElement;
            sourceEl.focus({ preventScroll: true });
            sourceEl.select();
            if (typeof sourceEl.setSelectionRange === 'function') {
                sourceEl.setSelectionRange(0, text.length);
            }
            const ok = document.execCommand('copy');
            if (typeof sourceEl.setSelectionRange === 'function') {
                sourceEl.setSelectionRange(0, 0);
            }
            if (prevFocus && typeof prevFocus.focus === 'function') {
                prevFocus.focus({ preventScroll: true });
            }
            if (ok) {
                return true;
            }
        }
        const tmp = document.createElement('textarea');
        tmp.value = text;
        tmp.setAttribute('readonly', '');
        document.body.appendChild(tmp);
        tmp.focus({ preventScroll: true });
        tmp.select();
        tmp.setSelectionRange(0, text.length);
        const copied = document.execCommand('copy');
        tmp.remove();
        return copied;
    }

    function resolveTargetText(targetKey, sourceEl) {
        const raw = typeof sourceEl.value === 'string' ? sourceEl.value : sourceEl.textContent;
        const j0 = globalThis.j0;
        const saver = j0 && typeof j0.optional === 'function'
            ? j0.optional('clipboard.tokenSaver')
            : (j0 && typeof j0.ns === 'function' ? j0.ns('clipboard').tokenSaver : null);
        return (saver && saver.isEnabled(targetKey)) ? saver.compact(raw) : raw;
    }

    function handleCopyClick(copyBtn) {
        const targetKey = copyBtn.getAttribute('data-j0-target');
        const sourceEl = targetKey ? document.querySelector('[data-j0-copy-source="' + targetKey + '"]') : null;
        if (!sourceEl) {
            return;
        }
        const text = resolveTargetText(targetKey, sourceEl);
        const origLabel = copyBtn.textContent;
        const flashCopied = function () {
            copyBtn.textContent = 'Copied';
            setTimeout(function () { copyBtn.textContent = origLabel; }, 1500);
        };
        if (globalThis.isSecureContext && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
            navigator.clipboard.writeText(text).then(flashCopied).catch(function () {
                if (copyViaExecCommand(sourceEl, text)) {
                    flashCopied();
                }
            });
            return;
        }
        if (copyViaExecCommand(sourceEl, text)) {
            flashCopied();
        }
    }

    function handleDownloadClick(dlBtn) {
        const targetKey = dlBtn.getAttribute('data-j0-target');
        const sourceEl = targetKey ? document.querySelector('[data-j0-copy-source="' + targetKey + '"]') : null;
        if (!sourceEl) {
            return;
        }
        const text = resolveTargetText(targetKey, sourceEl);
        const fileName = dlBtn.getAttribute('data-j0-filename') || 'ai0-export.txt';
        const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        setTimeout(function () {
            URL.revokeObjectURL(url);
            a.remove();
        }, 1500);
    }

    function openConfirmModal(form, submitter, msg) {
        const isDanger = form.hasAttribute('data-j0-purge-form')
            || form.getAttribute('data-j0-confirm-danger') === 'true';
        globalThis.j0.ui.confirm({
            title: form.getAttribute('data-j0-confirm-title') || (isDanger ? 'Confirm deletion' : 'Confirm'),
            icon: isDanger ? '🗑️' : '⚠️',
            message: msg,
            confirmLabel: form.getAttribute('data-j0-confirm-ok') || (isDanger ? 'Delete' : 'Confirm'),
            cancelLabel: form.getAttribute('data-j0-confirm-cancel') || 'Cancel',
            danger: isDanger
        }).then(function (confirmed) {
            if (!confirmed) {
                return;
            }
            form.setAttribute('data-j0-confirm-bypass', 'true');
            if (typeof form.requestSubmit === 'function') {
                form.requestSubmit(submitter || undefined);
            } else {
                form.submit();
            }
        });
    }

    document.addEventListener('click', function (event) {
        const copyBtn = event.target.closest('[data-j0-action="copy-target"]');
        if (copyBtn) {
            handleCopyClick(copyBtn);
            return;
        }
        const dlBtn = event.target.closest('[data-j0-action="download-target"]');
        if (dlBtn) {
            handleDownloadClick(dlBtn);
        }
    });

    document.addEventListener('submit', function (event) {
        const form = event.target.closest('[data-j0-confirm]');
        if (!form) {
            return;
        }
        if (form.getAttribute('data-j0-confirm-bypass') === 'true') {
            form.removeAttribute('data-j0-confirm-bypass');
            return;
        }
        const msg = form.getAttribute('data-j0-confirm');
        if (!msg) {
            return;
        }
        if (globalThis.j0 && globalThis.j0.ui && typeof globalThis.j0.ui.confirm === 'function') {
            event.preventDefault();
            openConfirmModal(form, event.submitter || null, msg);
            return;
        }
        if (!globalThis.confirm(msg)) {
            event.preventDefault();
        }
    });
})();