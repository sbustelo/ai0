<?php
// PATH: ai0/tools/files/dumper-view-toolbar.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit;
}

/**
 * @param array<string, mixed> $ctxForIcon
 * @param array<int, array<string, string>> $pathLevels
 */
function dumper_render_root_dropdown(string $currentRoot, array $pathLevels, bool $isShallowMode, array $ctxForIcon): void
{
    if ($pathLevels === []) {
        return;
    }
    $rootIconCls = 'j0ui-toolbar-icon' . ($isShallowMode ? ' j0ui-icon-mono' : '');
    $rootIconHtml = function_exists('ai0_resolve_icon')
        ? ai0_resolve_icon($currentRoot, $ctxForIcon, 'dir', $rootIconCls)['html']
        : '<span aria-hidden="true">📁</span>';
    $rootBase = basename($currentRoot) ?: '/';
    ?>
    <div class="j0-dropdown j0ui-root-header-path">
        <span class="j0ui-root-header-name" data-j0-root-select-self title="<?= dumper_h($currentRoot) ?>">
            <?= $rootIconHtml ?>
            <span class="j0-dropdown-label" data-j0-root-header-label><?= dumper_h($rootBase) ?></span>
        </span>
        <button type="button" class="j0-dropdown-trigger j0ui-root-caret-btn" data-j0-dropdown-trigger="ai0-files-root" aria-haspopup="listbox" aria-expanded="false" aria-label="<?= dumper_h(L('Root path level', 'Nivel de ruta raíz')) ?>">
            <span class="j0-dropdown-caret" aria-hidden="true">▾</span>
        </button>
        <div class="j0-dropdown-menu" role="listbox" data-j0-dropdown-menu="ai0-files-root" data-j0-hidden="true">
            <div class="j0-menu-header" role="presentation"><?= dumper_h(L('Folder path', 'Ruta de carpeta')) ?></div>
            <?php foreach ($pathLevels as $lvlIdx => $lvl): ?>
                <?php
                $lvlPath = (string) ($lvl['path'] ?? '');
                $lvlName = trim((string) ($lvl['label'] ?? '')) ?: (basename($lvlPath) ?: '/');
                $lvlIcon = function_exists('ai0_resolve_icon')
                    ? ai0_resolve_icon($lvlPath, $ctxForIcon, 'dir', 'j0ui-tree-icon')['html']
                    : '<span aria-hidden="true">📁</span>';
                ?>
                <button type="button" role="option" class="j0-dropdown-option" style="--j0-dd-depth: <?= (int) $lvlIdx ?>;" data-j0-dropdown-option data-j0-value="<?= dumper_h($lvlPath) ?>" data-j0-selected="<?= $lvlPath === $currentRoot ? 'true' : 'false' ?>">
                    <?= $lvlIcon ?>
                    <span class="j0-dropdown-label"><?= dumper_h($lvlName) ?></span>
                </button>
            <?php endforeach; ?>
            <div class="j0ui-menu-divider" role="separator" data-j0-search-dd-sep data-j0-hidden="true"></div>
            <div class="j0-dropdown-option" role="option" data-j0-search-dd-item data-j0-hidden="true" data-j0-selected="true" data-j0-search-prefix="<?= dumper_h(L('🔍 Search results in', '🔍 Resultados en')) ?>" data-j0-root-label="<?= dumper_h($rootBase) ?>">
                <?php if (!$isShallowMode): ?>
                    <input type="checkbox" data-j0-search-dd-check aria-label="<?= dumper_h(L('Select all search matches', 'Seleccionar todas las coincidencias')) ?>">
                <?php endif; ?>
                <span class="j0-dropdown-label" data-j0-search-dd-label></span>
            </div>
        </div>
    </div>
    <?php
}

/**
 * @param array<string, mixed> $vm
 * @param array<string, mixed> $ctxForIcon
 */
function dumper_render_tree_toolbar(array $vm, string $currentRoot, bool $isShallowMode, array $ctxForIcon): void
{
    $pathLevels = is_array($vm['pathLevels'] ?? null) ? $vm['pathLevels'] : [];
    $fullProjectUrl = isset($vm['fullProjectUrl']) && is_string($vm['fullProjectUrl']) ? $vm['fullProjectUrl'] : null;
    $rootHints = DumperHints::extractSingleNodeHints($currentRoot, basename($currentRoot) ?: '/', true, '', (string) ($vm['defaultRoot'] ?? $currentRoot), dirname(__DIR__, 2));
    $iconAttrs = dumper_render_custom_icon_attrs($rootHints);
    $toolbarCls = !$isShallowMode ? 'j0ui-tree-toolbar--root' : 'j0ui-tree-toolbar--shallow';
    $lblExpand = dumper_h(L('Expand all', 'Expandir todo'));
    $lblCollapse = dumper_h(L('Collapse all', 'Colapsar todo'));
    ?>
    <div class="j0ui-tree-toolbar <?= $toolbarCls ?>" <?= $iconAttrs ?> data-j0-tree-node data-j0-node-type="dir" data-j0-node-path="" data-j0-node-name="<?= dumper_h(basename($currentRoot) ?: '/') ?>">
        <?php if (!$isShallowMode): ?>
            <input type="checkbox" data-j0-tree-check-all aria-label="<?= dumper_h(L('Select all files', 'Seleccionar todos los archivos')) ?>">
        <?php endif; ?>
        <input type="hidden" value="<?= dumper_h($currentRoot) ?>" data-j0-root-select>
        <?php dumper_render_root_dropdown($currentRoot, $pathLevels, $isShallowMode, $ctxForIcon); ?>
        <?php if (!$isShallowMode): ?>
            <div class="j0ui-toolbar-icons">
                <button type="button" class="j0ui-btn j0ui-btn--toolbar-text" data-j0-action="tree-toggle-all" data-j0-collapsed-state="true" data-j0-label-expand="<?= $lblExpand ?>" data-j0-label-collapse="<?= $lblCollapse ?>" title="<?= $lblExpand ?>" aria-label="<?= $lblExpand ?>"><?= $lblExpand ?></button>
                <div class="j0-segmented" role="group" aria-label="<?= dumper_h(L('Explorer view mode', 'Modo de vista del explorador')) ?>" data-j0-segmented="files-view-mode">
                    <button type="button" class="j0-segment-btn j0-active" data-j0-segment="tree" aria-pressed="true" title="<?= dumper_h(L('Tree view', 'Vista de árbol')) ?>">
                        <span class="material-symbols-outlined" aria-hidden="true">format_list_bulleted</span>
                    </button>
                    <button type="button" class="j0-segment-btn" data-j0-segment="columns" aria-pressed="false" title="<?= dumper_h(L('Columns view', 'Vista de columnas')) ?>">
                        <span class="material-symbols-outlined" aria-hidden="true">view_column</span>
                    </button>
                </div>
                <?php if ($fullProjectUrl !== null): ?>
                    <a class="j0ui-btn j0ui-btn--icon" href="<?= dumper_h($fullProjectUrl) ?>" title="<?= dumper_h(L('Expand to root', 'Expandir a raíz')) ?>" aria-label="<?= dumper_h(L('Expand to root', 'Expandir a raíz')) ?>">⤴️</a>
                <?php endif; ?>
            </div>
        <?php endif; ?>
        <button type="button" class="j0ui-row-menu-trigger" data-j0-row-menu-trigger aria-label="<?= dumper_h(L('Folder actions', 'Acciones de la carpeta')) ?>">▾</button>
    </div>

    <div class="j0ui-tree-search-banner" data-j0-search-banner data-j0-hidden="true" data-j0-label-matches="<?= dumper_h(L('matches for', 'coincidencias para')) ?>">
        <label class="j0ui-cat-main">
            <?php if (!$isShallowMode): ?>
                <input type="checkbox" data-j0-search-check-all aria-label="<?= dumper_h(L('Select all search matches', 'Seleccionar todas las coincidencias')) ?>">
            <?php endif; ?>
            <span class="j0ui-mono" data-j0-search-banner-text></span>
        </label>
        <button type="button" class="j0ui-btn j0ui-btn--icon" data-j0-action="clear-tree-search" title="<?= dumper_h(L('Clear search', 'Limpiar búsqueda')) ?>">×</button>
    </div>
    <?php
}

/**
 * @param array<int, array<string, mixed>> $shallowItems
 * @param array<string, mixed> $ctxForIcon
 */
function dumper_render_shallow_list(array $shallowItems, string $currentRoot, string $highlightedRel, array $ctxForIcon): void
{
    ?>
    <ul class="j0ui-tree-root j0ui-shallow-list">
        <?php foreach ($shallowItems as $item): ?>
            <?php
            $isDir = !empty($item['is_dir']);
            $rawName = (string) ($item['name'] ?? '');
            $safeName = dumper_h($rawName);
            $isDimmed = str_starts_with($rawName, '_') || str_starts_with($rawName, '.');
            $isSel = $highlightedRel !== '' && $highlightedRel === $rawName;
            $iconHtml = ($isDir && function_exists('ai0_resolve_icon'))
                ? ai0_resolve_icon(rtrim($currentRoot, '/') . '/' . $rawName, $ctxForIcon, 'dir', 'j0ui-tree-icon')['html']
                : ('<span class="j0ui-shallow-icon">' . ($isDir ? '📁' : '📄') . '</span>');
            ?>
            <li class="j0ui-tree-node j0ui-shallow-item <?= $isSel ? 'j0ui-tree-node--selected' : '' ?>"
                <?= $isDir ? 'data-j0-shallow-dir' : '' ?>
                data-j0-node-type="<?= $isDir ? 'dir' : 'file' ?>"
                data-j0-node-path="<?= $safeName ?>"
                data-j0-node-name="<?= $safeName ?>">
                <div class="j0ui-tree-row">
                    <?= $iconHtml ?>
                    <span class="j0ui-tree-label <?= $isDimmed ? 'j0ui-item-dimmed' : '' ?>"><?= $safeName ?></span>
                    <button type="button" class="j0ui-row-menu-trigger" data-j0-row-menu-trigger aria-label="<?= dumper_h(L('Item actions', 'Acciones del elemento')) ?>">▾</button>
                </div>
            </li>
        <?php endforeach; ?>
    </ul>
    <?php
}