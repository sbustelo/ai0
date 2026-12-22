// PATH: ai0/ui/modules/0050-disk-explorer--ui-widget/j0049b-disk-menu-exec.js
(function () {
    'use strict';

    var root = typeof globalThis !== 'undefined' ? globalThis : {};
    var mRender = (root.j0 && typeof root.j0.ns === 'function') ? root.j0.ns('ai0.diskMenuRender') : null;
    if (!mRender || typeof mRender.readClipboard !== 'function') { return; }

    function resolveBrowseRoot() {
        var sel = document.querySelector('[data-j0-root-select]');
        var inp = document.querySelector('input[name="browse_root"]');
        return sel ? sel.value : (inp ? inp.value : '');
    }

    function resolveColorHost(targetNode, relPath) {
        if (relPath === '') {
            return document.querySelector('[data-j0-root-pane]') || targetNode;
        }
        var treeRootEl = document.querySelector('[data-j0-tree-root]');
        if (!treeRootEl) {
            return targetNode;
        }
        return Array.from(treeRootEl.querySelectorAll('[data-j0-tree-node]')).find(function (n) {
            return (n.getAttribute('data-j0-node-path') || '') === relPath;
        }) || targetNode;
    }

    function syncColorHost(colorHost, relPath, val) {
        if (val) {
            colorHost.setAttribute('data-j0-label-color', val);
        } else {
            colorHost.removeAttribute('data-j0-label-color');
        }
        if (root.j0 && root.j0.bus && typeof root.j0.bus.emit === 'function') {
            root.j0.bus.emit('ai0:tree:visual-changed', { kind: 'color', rel: relPath, color: val || '' });
        }
    }

    function postSubmenuAction(dynamicApiUrl, body, colorCtx) {
        fetch(dynamicApiUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'same-origin',
            body: body
        })
            .then(function (r) {
                return r.json();
            })
            .then(function (res) {
                if (res && !res.ok) {
                    if (colorCtx.isColor) {
                        syncColorHost(colorCtx.host, colorCtx.relPath, colorCtx.prevColor);
                    }
                    if (res.message) {
                        root.alert(res.message);
                    }
                    return;
                }
                if (colorCtx.isColor && root.j0 && root.j0.bus) {
                    root.j0.bus.emit('ai0:node:color-changed', { rel: colorCtx.relPath, color: colorCtx.paramVal });
                }
                if (res && res.ok && res.reload) {
                    root.location.reload();
                }
            })
            .catch(function (err) {
                if (colorCtx.isColor) {
                    syncColorHost(colorCtx.host, colorCtx.relPath, colorCtx.prevColor);
                }
                root.alert('Action error: ' + String(err));
            });
    }

    function postSubmenuAction(dynamicApiUrl, body, colorCtx) {
        fetch(dynamicApiUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'same-origin',
            body: body
        })
            .then(function (r) {
                return r.json();
            })
            .then(function (res) {
                if (res && !res.ok) {
                    if (colorCtx.isColor) {
                        syncColorHost(colorCtx.host, colorCtx.relPath, colorCtx.prevColor);
                    }
                    if (res.message) {
                        root.alert(res.message);
                    }
                    return;
                }
                if (colorCtx.isColor && root.j0 && root.j0.bus) {
                    root.j0.bus.emit('ai0:node:color-changed', { rel: colorCtx.relPath, color: colorCtx.paramVal });
                }
                if (res && res.ok && res.reload) {
                    root.location.reload();
                }
            })
            .catch(function (err) {
                if (colorCtx.isColor) {
                    syncColorHost(colorCtx.host, colorCtx.relPath, colorCtx.prevColor);
                }
                root.alert('Action error: ' + String(err));
            });
    }

    function handleSubmenuClick(ev, getActiveItem, dynamicApiUrl, hideMenu) {
        var chosenBtn = ev.target.closest('[data-j0-dyn-action]');
        var activeItem = getActiveItem();
        if (!chosenBtn || !activeItem || dynamicApiUrl === '') {
            return;
        }
        ev.preventDefault();
        ev.stopPropagation();
        var actionId = chosenBtn.getAttribute('data-j0-dyn-action') || '';
        var paramKey = chosenBtn.getAttribute('data-j0-dyn-param-key') || '';
        var paramVal = chosenBtn.getAttribute('data-j0-dyn-param-val') || '';
        var relPath = activeItem.getAttribute('data-j0-node-path') || '';
        var colorHost = resolveColorHost(activeItem, relPath);
        var prevColor = colorHost.getAttribute('data-j0-label-color');
        if (paramKey === 'color') {
            syncColorHost(colorHost, relPath, paramVal);
        }
        mRender.clearDynamicSubmenus();
        hideMenu();
        var reqParams = paramKey !== '' ? { [paramKey]: paramVal } : {};
        var body = JSON.stringify({
            op: 'run_action',
            browse_root: resolveBrowseRoot(),
            rel_path: relPath,
            action_id: actionId,
            params: reqParams
        });
        postSubmenuAction(dynamicApiUrl, body, {
            isColor: paramKey === 'color',
            host: colorHost,
            relPath: relPath,
            prevColor: prevColor,
            paramVal: paramVal
        });
    }

    function promptForActionName(actionId, promptMsg, curName, params) {
        var isCreate = actionId === 'new_dir' || actionId === 'new_file';
        var msg = promptMsg;
        var defVal = isCreate ? '' : curName;
        while (true) {
            var entered = root.prompt(msg, defVal);
            if (entered === null) {
                return 'cancel';
            }
            var trimmed = entered.trim();
            if (trimmed !== '') {
                if (!isCreate && trimmed === curName) {
                    return 'cancel';
                }
                params.new_name = trimmed;
                return 'ok';
            }
            msg = 'Please provide a name:\n' + promptMsg;
            defVal = '';
        }
    }

    function applyActionResponseSideEffects(res, clip) {
        if (res.clipboard) {
            mRender.writeClipboard(res.clipboard);
        } else if (res.clipboard_clear) {
            mRender.writeClipboard(null);
        } else if (res.clipboard_used && clip) {
            clip.used = true;
            mRender.writeClipboard(clip);
        }
        if (res.open_url) {
            root.open(res.open_url, '_blank', 'noopener');
        }
    }

    async function runDynamicAction(dynBtn, activeItem, dynamicApiUrl, refreshTreeInPlace) {
        var actionId = dynBtn.getAttribute('data-j0-dyn-action') || '';
        var promptMsg = dynBtn.getAttribute('data-j0-dyn-prompt') || '';
        var relPath = activeItem.getAttribute('data-j0-node-path') || '';
        var curName = activeItem.getAttribute('data-j0-node-name') || '';
        var paramKey = dynBtn.getAttribute('data-j0-dyn-param-key') || '';
        var paramVal = dynBtn.getAttribute('data-j0-dyn-param-val') || '';
        var params = paramKey !== '' ? { [paramKey]: paramVal } : {};
        if (promptMsg !== '' && promptForActionName(actionId, promptMsg, curName, params) !== 'ok') {
            return;
        }
        var clip = mRender.readClipboard();
        var payload = {
            op: 'run_action',
            browse_root: resolveBrowseRoot(),
            rel_path: relPath,
            action_id: actionId,
            params: params,
            clipboard_abs: clip ? clip.abs : ''
        };
        var r = await fetch(dynamicApiUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify(payload)
        });
        var res = JSON.parse(await r.text());
        if (res && !res.ok && res.message) {
            root.alert(res.message);
            return;
        }
        if (res && res.ok) {
            applyActionResponseSideEffects(res, clip);
            if (res.refresh_tree) {
                await refreshTreeInPlace(res.select_rel || '', Boolean(res.reveal_force));
            } else if (res.reload) {
                root.location.reload();
            }
        }
    }

    var ns = (root.j0 && typeof root.j0.ns === 'function') ? root.j0.ns('ai0.diskMenuExec') : {};
    ns.resolveBrowseRoot = resolveBrowseRoot;
    ns.handleSubmenuClick = handleSubmenuClick;
    ns.runDynamicAction = runDynamicAction;
})();