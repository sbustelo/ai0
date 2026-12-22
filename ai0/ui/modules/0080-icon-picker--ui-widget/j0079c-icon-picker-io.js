// PATH: ai0/ui/modules/0080-icon-picker--ui-widget/j0079c-icon-picker-io.js
(function () {
    'use strict';

    const root = typeof globalThis !== 'undefined' ? globalThis : {};

    function buildPinnedItems(ctx, items) {
        const pinned = [{ value: '', label: 'No icon', isNone: true, pinned: true }];
        const curVal = String((ctx && ctx.current) || '');
        if (curVal === '' || curVal === '📁') {
            return pinned;
        }
        const match = items.find(function (it) { return it.value === curVal; });
        const isAssetVal = /\.(svg|png|webp|jpg|jpeg|gif)$/i.test(curVal);
        const url = (match && match.url) ? match.url : (isAssetVal ? (ctx.currentUrl || '') : '');
        pinned.push({ value: curVal, label: 'Current', url: url, pinned: true });
        return pinned;
    }

    async function loadProviderItems(ctx) {
        let collections = [];
        let items = [];
        const provider = (root.j0 && typeof root.j0.optional === 'function') ? root.j0.optional('iconProvider') : null;
        if (provider && typeof provider.listCollections === 'function') {
            try {
                const loaded = await provider.listCollections(ctx);
                if (loaded && Array.isArray(loaded.collections)) { collections = loaded.collections; }
                if (loaded && Array.isArray(loaded.items)) { items = loaded.items; }
            } catch (err) {
                collections = [];
                items = [];
            }
        }
        return { collections: collections, items: buildPinnedItems(ctx, items).concat(items) };
    }

    function mountModalElement() {
        const placeholder = document.createElement('div');
        placeholder.setAttribute('data-h', 'icon-picker');
        document.body.appendChild(placeholder);
        if (root.j0 && typeof root.j0.mountTemplate === 'function') {
            root.j0.mountTemplate('icon-picker', placeholder);
        }
        return document.querySelector('[data-j0-icon-modal]');
    }

    async function uploadIconFile(file, ctx) {
        const provider = (root.j0 && typeof root.j0.optional === 'function') ? root.j0.optional('iconProvider') : null;
        if (!file || !provider || typeof provider.uploadIcon !== 'function') {
            return null;
        }
        try {
            return await provider.uploadIcon(file, ctx || {});
        } catch (err) {
            console.error('[ai0:icon-picker] upload failed:', err);
            return null;
        }
    }

    function resolveSelectedSource(selectedValue, allItems, activeCtx) {
        if (!selectedValue) { return ''; }
        const found = allItems.find(function (it) { return it.value === selectedValue; });
        if (found && found.url) { return found.url; }
        if (activeCtx && activeCtx.current === selectedValue && activeCtx.currentUrl) { return activeCtx.currentUrl; }
        return selectedValue;
    }

    function buildSelectedPayload(chosen, selectedFrame, tfCtrl, activeCtx) {
        const frameOut = chosen !== '' ? selectedFrame : '';
        const useFrame = frameOut !== '';
        return {
            value: chosen,
            customIconFrame: frameOut,
            customIconTransform: (chosen !== '' && tfCtrl) ? tfCtrl.getValue() : null,
            customIconBox: (useFrame && tfCtrl) ? tfCtrl.getBoxValue() : null,
            customIconTint: (useFrame && tfCtrl) ? tfCtrl.getTintValue() : null,
            context: activeCtx
        };
    }

    const ns = (root.j0 && typeof root.j0.ns === 'function') ? root.j0.ns('ai0.iconPickerIo') : {};
    ns.loadProviderItems = loadProviderItems;
    ns.uploadIconFile = uploadIconFile;
    ns.mountModalElement = mountModalElement;
    ns.resolveSelectedSource = resolveSelectedSource;
    ns.buildSelectedPayload = buildSelectedPayload;
})();