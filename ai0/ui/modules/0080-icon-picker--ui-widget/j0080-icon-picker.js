// PATH: ai0/ui/modules/0080-icon-picker--ui-widget/j0080-icon-picker.js
(function () {
    'use strict';

    const root = typeof globalThis !== 'undefined' ? globalThis : {};
    if (!root.j0 || !root.j0.bus || !root.ai0 || !root.ai0._iconPickerRender) {
        return;
    }

    const r = root.ai0._iconPickerRender;
    const io = root.ai0._iconPickerIo;
    let modalEl = null;
    let tfCtrl = null;
    let activeCtx = null;
    let selectedValue = null;
    let selectedFrame = '';
    let selectedCollection = 'all';
    let allCollections = [];
    let allItems = [];

    function syncTransformVisuals() {
        if (!modalEl || !tfCtrl) { return; }
        const grid = modalEl.querySelector('[data-j0-icon-grid]');
        if (grid) { grid.style.setProperty('--ai0i-picker-filter', tfCtrl.getFilterCss() || 'none'); }
        tfCtrl.updatePreview({
            name: (activeCtx && activeCtx.itemName) || 'folder',
            iconSrc: io ? io.resolveSelectedSource(selectedValue, allItems, activeCtx) : '',
            frameName: selectedValue ? selectedFrame : ''
        });
    }

    function renderGrid(query) {
        if (!modalEl) { return; }
        r.renderGridItems(modalEl, allItems, selectedCollection, selectedValue, query);
        const rawTyped = (query || '').trim();
        if (rawTyped !== '' && !/^[a-zA-Z0-9._\s-]+$/.test(rawTyped)) { selectedValue = rawTyped; }
        const applyBtn = modalEl.querySelector('[data-j0-icon-apply]');
        if (applyBtn) { applyBtn.disabled = selectedValue === null; }
        r.renderFrameStrip(modalEl, selectedFrame, selectedValue);
        syncTransformVisuals();
    }

    function closeModal() {
        if (modalEl) { modalEl.setAttribute('data-j0-hidden', 'true'); }
        activeCtx = null;
        selectedValue = null;
    }

    function applySelection() {
        const payload = io.buildSelectedPayload(selectedValue, selectedFrame, tfCtrl, activeCtx);
        closeModal();
        root.j0.bus.emit('ai0:icon-picker:selected', payload);
    }

    function handleModalClick(wrap, filterInput, event) {
        const colTab = event.target.closest('[data-j0-col-tab]');
        if (colTab) {
            selectedCollection = colTab.getAttribute('data-j0-col-tab') || 'all';
            r.renderCollectionStrip(modalEl, allCollections, selectedCollection);
            renderGrid(filterInput ? filterInput.value : '');
            return;
        }
        const frameTile = event.target.closest('[data-j0-frame-tile]');
        if (frameTile && !frameTile.disabled) {
            selectedFrame = frameTile.getAttribute('data-j0-frame-tile') || '';
            r.renderFrameStrip(modalEl, selectedFrame, selectedValue);
            syncTransformVisuals();
            return;
        }
        const tile = event.target.closest('[data-j0-icon-tile]');
        if (tile) {
            selectedValue = tile.getAttribute('data-j0-icon-tile') || '';
            wrap.querySelectorAll('.j0ui-icon-tile--selected').forEach(function (el) { el.classList.remove('j0ui-icon-tile--selected'); });
            tile.classList.add('j0ui-icon-tile--selected');
            const applyBtn = wrap.querySelector('[data-j0-icon-apply]');
            if (applyBtn) { applyBtn.disabled = false; }
            r.renderFrameStrip(modalEl, selectedFrame, selectedValue);
            syncTransformVisuals();
            return;
        }
        if (event.target.closest('[data-j0-icon-apply]') && selectedValue !== null) { applySelection(); }
    }

    async function handleUpload(uploadInput, filterInput) {
        const file = uploadInput.files && uploadInput.files[0];
        const uploaded = io ? await io.uploadIconFile(file, activeCtx) : null;
        uploadInput.value = '';
        if (!uploaded) {
            return;
        }
        allItems.push(uploaded);
        selectedValue = uploaded.value;
        if (uploaded.collection && !allCollections.some(function (c) { return c.id === uploaded.collection; })) {
            allCollections.push({ id: uploaded.collection, label: 'Custom' });
            r.renderCollectionStrip(modalEl, allCollections, selectedCollection);
        }
        renderGrid(filterInput ? filterInput.value : '');
    }

    function bindModalEvents(wrap) {
        const filterInput = wrap.querySelector('[data-j0-icon-filter]');
        const uploadInput = wrap.querySelector('[data-j0-icon-upload]');
        if (filterInput) {
            ['keyup', 'input'].forEach(function (ev) { filterInput.addEventListener(ev, function () { renderGrid(filterInput.value); }); });
        }
        let backdropDown = false;
        wrap.addEventListener('pointerdown', function (event) { backdropDown = event.target === wrap; });
        wrap.addEventListener('click', function (event) {
            const clickedBackdrop = event.target === wrap && backdropDown;
            backdropDown = false;
            if (clickedBackdrop || event.target.closest('[data-j0-icon-cancel]')) {
                closeModal();
                return;
            }
            handleModalClick(wrap, filterInput, event);
        });
        if (uploadInput) {
            uploadInput.addEventListener('change', function () { handleUpload(uploadInput, filterInput); });
        }
        document.addEventListener('keydown', function (event) {
            if (event.key === 'Escape' && modalEl && modalEl.getAttribute('data-j0-hidden') === 'false') { closeModal(); }
        });
    }

    function ensureModal() {
        if (modalEl) { return modalEl; }
        const wrap = io ? io.mountModalElement() : null;
        if (!wrap) { return null; }
        modalEl = wrap;
        const panelSvc = root.j0.services && root.j0.services.iconTransformPanel;
        if (panelSvc && typeof panelSvc.createController === 'function') {
            const tfSlot = wrap.querySelector('[data-j0-tf-slot]');
            if (tfSlot && typeof root.j0.mountTemplate === 'function') {
                root.j0.mountTemplate('icon-transform-panel', tfSlot);
            }
            tfCtrl = panelSvc.createController(wrap, syncTransformVisuals);
        }
        bindModalEvents(wrap);
        return wrap;
    }

    root.j0.bus.on('ai0:icon-picker:open', async function (payload) {
        const wrap = ensureModal();
        if (!wrap) { return; }
        activeCtx = payload || {};
        selectedValue = String(activeCtx.current || '');
        const filterInput = wrap.querySelector('[data-j0-icon-filter]');
        if (filterInput) { filterInput.value = ''; }
        selectedFrame = typeof activeCtx.customIconFrame === 'string'
            ? activeCtx.customIconFrame
            : (activeCtx.customIconFrame === true ? 'folder' : '');
        if (tfCtrl) {
            tfCtrl.load(activeCtx.customIconTransform || null, activeCtx.customIconBox || null, activeCtx.customIconTint || null);
        }
        selectedCollection = 'all';
        const loaded = io ? await io.loadProviderItems(activeCtx) : { collections: [], items: [] };
        allCollections = loaded.collections;
        allItems = loaded.items;
        r.renderCollectionStrip(modalEl, allCollections, selectedCollection);
        renderGrid('');
        wrap.setAttribute('data-j0-hidden', 'false');
        if (filterInput) { filterInput.focus(); }
    });
})();