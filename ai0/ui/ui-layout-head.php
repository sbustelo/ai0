<?php
// PATH: ai0/ui/ui-layout-head.php
declare(strict_types=1);

/** @param array<string, mixed> $ctx */
function ai0_render_root_chip_menu(array $ctx, string $projectRoot, string $activeTool, string $filesUrl): void
{
    $ai0Dir = (string) ($ctx['ai0_dir'] ?? dirname(__DIR__));
    $iconCtx = ['root' => $projectRoot, 'ai0_dir' => $ai0Dir];
    $rootIcon = function_exists('ai0_resolve_icon')
        ? ai0_resolve_icon($projectRoot, $iconCtx, 'dir', 'j0ui-tree-icon')['html']
        : '<span aria-hidden="true">📁</span>';
    $declaredRoots = function_exists('ai0_list_declared_roots')
        ? ai0_list_declared_roots((string) ($ctx['temp_dir'] ?? ''), $projectRoot)
        : [];
    ?>
    <div class="j0-dropdown j0ui-root-dropdown">
        <button type="button" class="j0-dropdown-trigger j0ui-root-chip" data-j0-dropdown-trigger="ai0-global-root" data-j0-project-root-chip="<?= ai0_ui_h($projectRoot) ?>" aria-haspopup="listbox" aria-expanded="false" title="<?= ai0_ui_h(L('Active Project Root: {0}', 'Project Root activo: {0}', [$projectRoot])) ?>">
            <?= $rootIcon ?>
            <span class="j0ui-root-chip-name"><?= ai0_ui_h(basename($projectRoot) ?: '/') ?></span>
            <span class="j0-dropdown-caret" aria-hidden="true">▾</span>
        </button>
        <div class="j0-dropdown-menu" role="listbox" data-j0-dropdown-menu="ai0-global-root" data-j0-hidden="true">
            <div class="j0-menu-header" role="presentation"><?= ai0_ui_h(L('Project roots', 'Raíces de proyecto')) ?></div>
            <?php foreach ($declaredRoots as $dRoot): ?>
                <?php
                $dPath = (string) ($dRoot['path'] ?? '');
                $dLabel = (string) ($dRoot['label'] ?? basename($dPath) ?: '/');
                $dHref = $activeTool === 'files'
                    ? ($filesUrl . '?browse=' . rawurlencode($dPath) . '&set_root=' . rawurlencode($dPath))
                    : ('?set_root=' . rawurlencode($dPath));
                $dIconHtml = function_exists('ai0_resolve_icon')
                    ? ai0_resolve_icon($dPath, $iconCtx, 'dir', 'j0ui-tree-icon')['html']
                    : '<span aria-hidden="true">📁</span>';
                ?>
                <button type="button" role="option" class="j0-dropdown-option" data-j0-dropdown-option data-j0-value="<?= ai0_ui_h($dPath) ?>" data-j0-href="<?= ai0_ui_h($dHref) ?>" data-j0-selected="<?= $dPath === $projectRoot ? 'true' : 'false' ?>" title="<?= ai0_ui_h($dPath) ?>">
                    <?= $dIconHtml ?>
                    <span class="j0-dropdown-label"><?= ai0_ui_h($dLabel) ?></span>
                </button>
            <?php endforeach; ?>
        </div>
    </div>
    <?php
}

/**
 * @param array<string, mixed> $ctx
 * @param array<int, string> $langs
 */
function ai0_is_topbar_tab_active(string $tabId, bool $isFiles, string $activeTab, string $activeTool): bool
{
    if ($isFiles) {
        return $activeTab === $tabId;
    }
    $toolMap = ['patcher' => 'patcher', 'i18n-batch' => 'i18n', 'settings' => 'config'];
    return ($toolMap[$activeTool] ?? '') === $tabId;
}

/** @param array{id: string, label: string, icon: bool} $tab */
function ai0_render_topbar_tab_item(array $tab, bool $isFiles, bool $isActive, string $filesUrl): void
{
    $tId = $tab['id'];
    $safeLbl = ai0_ui_h($tab['label']);
    $actCls = $isActive ? ($isFiles ? ' j0ui-active' : ' j0ui-btn--active') : '';
    $cls = 'j0ui-btn' . ($tab['icon'] ? ' j0ui-btn--icon' : '') . $actCls;
    $inner = $tab['icon']
        ? '<span class="material-symbols-outlined j0ui-gear-icon" aria-hidden="true">settings</span>'
        : $safeLbl;
    if ($isFiles) {
        echo '<button type="button" class="' . $cls . '" data-j0-target="' . $tId . '"'
            . ' title="' . $safeLbl . '" aria-label="' . $safeLbl . '">' . $inner . '</button>';
        return;
    }
    $href = ai0_ui_h($filesUrl . '?tab=' . $tId);
    echo '<a class="' . $cls . '" href="' . $href . '" title="' . $safeLbl . '" aria-label="' . $safeLbl . '">' . $inner . '</a>';
}

/**
 * @param array<string, mixed> $ctx
 * @param array<int, string> $langs
 */
function ai0_render_topbar_nav(array $ctx, string $activeTool, string $theme, array $langs, string $lang): void
{
    $filesUrl = ai0_url($ctx, 'tools/files/index.php');
    $activeTab = (string) ($ctx['active_tab'] ?? 'view');
    $isFiles = $activeTool === 'files';
    $serverTab = !empty($ctx['has_explicit_tab']) ? ai0_ui_h($activeTab) : '';
    $navAttrs = $isFiles ? (' data-j0-tab-group="explorer-workspace" data-j0-server-tab="' . $serverTab . '"') : '';
    $tabs = [
        ['id' => 'view',    'label' => L('Selected', 'Seleccionado'), 'icon' => false],
        ['id' => 'dump',    'label' => L('Checked', 'Marcados'),      'icon' => false],
        ['id' => 'patcher', 'label' => 'Patcher',                     'icon' => false],
        ['id' => 'i18n',    'label' => 'i18n',                        'icon' => false],
        ['id' => 'config',  'label' => L('Config', 'Configuración'),  'icon' => true],
    ];
    $themeAria = ai0_ui_h(L('Toggle color theme', 'Alternar tema de color'));
    ?>
    <div class="j0ui-topbar-end">
        <nav class="j0ui-nav"<?= $navAttrs ?>>
            <?php foreach ($tabs as $tab): ?>
                <?php ai0_render_topbar_tab_item($tab, $isFiles, ai0_is_topbar_tab_active($tab['id'], $isFiles, $activeTab, $activeTool), $filesUrl); ?>
            <?php endforeach; ?>
        </nav>
        <j0-theme-switch>
            <div class="theme-pill" role="switch" aria-checked="<?= $theme === 'dark' ? 'true' : 'false' ?>" aria-label="<?= $themeAria ?>" tabindex="0" data-j0-action="ui:toggle-theme">
                <span class="pill-icon pill-sun" aria-hidden="true">☀️</span>
                <span class="pill-indicator"></span>
                <span class="pill-icon pill-moon" aria-hidden="true">🌙</span>
            </div>
        </j0-theme-switch>
        <select class="j0ui-btn" aria-label="<?= ai0_ui_h(L('Language', 'Idioma')) ?>" data-j0-lang-select>
            <?php foreach ($langs as $code): ?>
                <?php $safeCode = ai0_ui_h((string) $code); ?>
                <option value="<?= $safeCode ?>" <?= ((string) $code === $lang) ? 'selected' : '' ?>><?= strtoupper($safeCode) ?></option>
            <?php endforeach; ?>
        </select>
    </div>
    <?php
}

/** @param array<string, mixed> $ctx */
function ai0_resolve_head_lang(array $ctx): array
{
    $i18nCfg = (function_exists('j0_config_json') && isset($ctx['domains']) && is_array($ctx['domains']))
        ? j0_config_json('i18n', $ctx['domains'])
        : [];
    $langs = (isset($i18nCfg['langs']) && is_array($i18nCfg['langs']) && $i18nCfg['langs'] !== [])
        ? $i18nCfg['langs']
        : ['en', 'es'];
    j0_i18n_config(['langs' => $langs]);
    return ['langs' => $langs, 'lang' => j0_get_userlang()];
}

/** @param array<string, mixed> $ctx */
function ai0_render_head(string $title, array $ctx, string $activeTool = '', bool $debug = false): void
{
    $simCore = ai0_is_simulate_core($ctx);
    $buildPaths = ai0_ui_build_paths($ctx);
    $cssTags = j0_asset_tags(ai0_ui_css_sources(), $buildPaths['out_base'], $buildPaths['web_base'], 'css', $debug);
    $projectRoot = rtrim(str_replace(chr(92), '/', (string) ($ctx['project_root'] ?? $ctx['active_root'] ?? $ctx['root'] ?? '')), '/') ?: '/';

    $filesUrl = ai0_url($ctx, 'tools/files/index.php');
    $patcherUrl = $filesUrl;
    $prefsApiUrl = ai0_url($ctx, 'tools/settings/api.php');
    $initialSearch = trim((string) ($_GET['q'] ?? ''));
    $theme = j0_vfs_ui_attr('theme', 'dark') === 'light' ? 'light' : 'dark';
    $langInfo = ai0_resolve_head_lang($ctx);
    $isViewportApp = in_array($activeTool, ['files', 'patcher'], true);
    $brandIcon = function_exists('ai0_resolve_icon') ? ai0_resolve_icon('', $ctx, 'brand', 'j0ui-brand-logo')['html'] : '';
    ?>
<!DOCTYPE html>
<html lang="<?= ai0_ui_h($langInfo['lang']) ?>" data-ipax="mode:<?= $theme ?><?= $isViewportApp ? ' viewport:app' : '' ?>" data-ai0-prefs-api="<?= ai0_ui_h($prefsApiUrl) ?>"<?= $isViewportApp ? ' data-j0-viewport="app"' : '' ?>>
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:opsz,wght,FILL,GRAD@20,400,0,0&family=Playpen+Sans:wght@400;500&display=swap">
    <title><?= ai0_ui_h($title) ?></title>
    <?= $cssTags . "\n" ?>
    <?= function_exists('j0_render_client_templates') ? (j0_render_client_templates(array_reverse(ai0_ui_module_dirs('html'))) . "\n") : '' ?>
</head>
<body>
<main class="j0ui-shell">
    <header class="j0ui-topbar">
        <div class="j0ui-brand">
            <?= $brandIcon ?>
            <h1 class="j0ui-brand-title">ai0</h1>
            <?php ai0_render_root_chip_menu($ctx, $projectRoot, $activeTool, $filesUrl); ?>
            <form class="j0ui-omnibar" role="search" data-j0-omnibar-form data-j0-files-url="<?= ai0_ui_h($filesUrl) ?>" data-j0-patcher-url="<?= ai0_ui_h($patcherUrl) ?>" data-j0-active-tool="<?= ai0_ui_h($activeTool) ?>">
                <input type="text" class="j0ui-input-text j0ui-omnibar-input" value="<?= ai0_ui_h($initialSearch) ?>" autocomplete="off" spellcheck="false" placeholder="<?= ai0_ui_h(L('Path, ai0 commands, or terms to search for...', 'Ruta, comandos ai0 o términos a buscar...')) ?>" aria-label="<?= ai0_ui_h(L('Omnibar: path, ai0 commands, or search', 'Omnibar: ruta, comandos ai0 o búsqueda')) ?>" data-j0-omnibar-input>
                <span class="j0ui-badge j0ui-badge-accent j0ui-omnibar-badge" data-j0-omnibar-badge data-j0-hidden="true"></span>
                <button type="button" class="j0ui-omnibar-clear" title="<?= ai0_ui_h(L('Clear (Esc)', 'Limpiar (Esc)')) ?>" aria-label="<?= ai0_ui_h(L('Clear omnibar', 'Limpiar omnibar')) ?>" data-j0-omnibar-clear data-j0-hidden="<?= $initialSearch === '' ? 'true' : 'false' ?>">×</button>
            </form>
            <?php if ($debug): ?>
                <span class="j0ui-badge j0ui-badge-warning">DEBUG</span>
            <?php endif; ?>
            <?php if ($simCore): ?>
                <span class="j0ui-badge j0ui-badge-accent">CORE</span>
            <?php endif; ?>
        </div>
        <?php ai0_render_topbar_nav($ctx, $activeTool, $theme, $langInfo['langs'], $langInfo['lang']); ?>
    </header>
    <?php
}