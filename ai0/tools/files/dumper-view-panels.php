<?php
// PATH: ai0/tools/files/dumper-view-panels.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit;
}

/**
 * @param array<string, mixed> $vm
 * @param array<string, mixed> $ctxForIcon
 */
function dumper_render_shallow_right_pane(array $vm, string $currentRoot, array $ctxForIcon): void
{
    $setRootUrl = '?root=' . rawurlencode($currentRoot) . '&scan=1&init_root=1';
    $declaredRoots = function_exists('ai0_list_declared_roots')
        ? ai0_list_declared_roots((string) ($vm['tempDir'] ?? ''), (string) ($vm['defaultRoot'] ?? ''))
        : [];
    ?>
    <j0-region role="body" class="j0ui-scroll-area">
        <h2><?= dumper_h(L('Outside Project Root', 'Fuera de la Raíz del Proyecto')) ?></h2>
        <p class="j0ui-muted"><?= dumper_h(L('You are browsing outside the active project root: recursive tree scanning is disabled here.', 'Estás navegando fuera de la raíz activa del proyecto: el escaneo recursivo del árbol está desactivado acá.')) ?></p>
        <p class="j0ui-muted"><?= dumper_h(L('Double-click folders on the left to navigate to the target directory before confirming below.', 'Hacé doble clic en las carpetas de la izquierda hasta llegar al directorio deseado antes de confirmar abajo.')) ?></p>
        <div class="j0ui-actions">
            <a class="j0ui-btn j0ui-btn--primary" href="<?= dumper_h($setRootUrl) ?>"><?= dumper_h(L('Set this as project root', 'Usar esta carpeta como raíz')) ?></a>
        </div>
        <?php if ($declaredRoots !== []): ?>
            <hr class="j0ui-divider">
            <h3><?= dumper_h(L('Declared Project Roots', 'Raíces de Proyecto Declaradas')) ?></h3>
            <ul class="j0ui-cat-list">
                <?php foreach ($declaredRoots as $dRoot): ?>
                    <?php
                    $dIcon = function_exists('ai0_resolve_icon')
                        ? ai0_resolve_icon((string) $dRoot['path'], $ctxForIcon, 'dir', 'j0ui-tree-icon')['html']
                        : ('<span>' . dumper_h((string) $dRoot['icon']) . '</span>');
                    ?>
                    <li class="j0ui-cat-item">
                        <a class="j0ui-tree-label" href="?browse=<?= rawurlencode((string) $dRoot['path']) ?>&init_root=1">
                            <?= $dIcon ?>
                            <span class="j0ui-tree-name"><?= dumper_h((string) $dRoot['label']) ?></span>
                        </a>
                    </li>
                <?php endforeach; ?>
            </ul>
        <?php endif; ?>
    </j0-region>
    <?php
}

/**
 * @param array<string, mixed> $scan
 * @param array<string, array<string, mixed>> $categories
 */
/**
 * @param array<string, mixed> $def
 */
function dumper_render_cat_item(string $catId, array $def, int $count): void
{
    $isInc = !((bool) ($def['default_excluded'] ?? true));
    $rawLbl = $def['label'] ?? $catId;
    $catLabel = is_array($rawLbl) ? L($rawLbl) : (string) $rawLbl;
    $fallbackHint = isset($def['j0_artifact'])
        ? ('j0 artifact: ' . $def['j0_artifact'])
        : ('prefix: ' . ($def['prefix_state'] ?? $catId));
    $hint = (string) ($def['pattern'] ?? $fallbackHint);
    $safeId = dumper_h($catId);
    ?>
    <li class="j0ui-cat-item">
        <label class="j0ui-cat-main">
            <input type="checkbox" data-j0-cat-check="<?= $safeId ?>" <?= $isInc ? 'checked' : '' ?>>
            <span>
                <span class="j0ui-cat-title"><?= dumper_h($catLabel) ?></span>
                <span class="j0ui-cat-pattern"><?= dumper_h($hint) ?></span>
            </span>
        </label>
        <span class="j0ui-badge" data-j0-cat-count="<?= $safeId ?>"><?= $count ?></span>
    </li>
    <?php
}

function dumper_render_dump_panel(string $activeTab, array $scan, array $categories, bool $compact): void
{
    $filesLbl = dumper_h(L('files', 'archivos'));
    $incFiles = (int) ($scan['included_files'] ?? 0);
    $totFiles = (int) ($scan['total_files'] ?? 0);
    ?>
    <j0-pane class="<?= $activeTab === 'dump' ? 'j0ui-active' : '' ?>" data-j0-panel="dump">
        <j0-region role="head">
            <div class="j0ui-dump-cta">
                <button type="button" class="j0ui-btn j0ui-btn--primary j0ui-btn--cta" data-j0-action="submit-dump">
                    <?= dumper_h(L('Generate Dump', 'Generar Dump')) ?>
                </button>
                <span class="j0ui-badge" data-j0-tree-stats data-j0-label-files="<?= $filesLbl ?>">
                    <?= $incFiles ?> / <?= $totFiles ?> <?= $filesLbl ?>
                </span>
                <label class="j0ui-cat-main">
                    <input type="checkbox" data-j0-resolve-symlinks-toggle>
                    <span><?= dumper_h(L('Resolve symlinks', 'Resolver symlinks')) ?></span>
                </label>
            </div>
            <h2><?= dumper_h(L('Exclusion Categories', 'Categorías de Exclusión')) ?></h2>
            <p class="j0ui-muted"><?= dumper_h(L('Checked = include in dump. Unchecked = exclude.', 'Marcado = incluir en el dump. Desmarcado = excluir.')) ?></p>
        </j0-region>
        <j0-region role="body" class="j0ui-scroll-area">
            <ul class="j0ui-cat-list">
                <?php foreach ($categories as $catId => $def): ?>
                    <?php dumper_render_cat_item((string) $catId, $def, (int) ($scan['counts'][$catId] ?? 0)); ?>
                <?php endforeach; ?>
            </ul>
        </j0-region>
    </j0-pane>
    <?php
}

/**
 * @param array<string, mixed> $iconsCfg
 */
/** @return array<string, mixed>|null */
function dumper_load_build_json(string $currentRoot, string $defaultRoot): ?array
{
    $candidates = array_values(array_unique(array_filter([
        $currentRoot !== '' ? (rtrim($currentRoot, '/') . '/j0.build.json') : '',
        $defaultRoot !== '' ? (rtrim($defaultRoot, '/') . '/j0.build.json') : '',
    ])));
    foreach ($candidates as $bFile) {
        if (is_file($bFile)) {
            $parsed = json_decode((string) @file_get_contents($bFile), true);
            if (is_array($parsed)) {
                return $parsed;
            }
        }
    }
    return null;
}

/**
 * @param array<string, mixed> $framesCfg
 * @return array<string, array{svg: string}>
 */
function dumper_preload_frames(array $framesCfg, string $iconsDirAbs): array
{
    if (defined('J0_SIMULATE_CORE') && J0_SIMULATE_CORE === true) {
        return [];
    }
    $logical = (string) ($GLOBALS['ai0_logical_dir'] ?? dirname(__DIR__, 2));
    $layers = function_exists('j0_self_chain') ? j0_self_chain($logical) : [$logical];
    $dirs = [$iconsDirAbs];
    foreach ($layers as $layer) {
        $layerIcons = rtrim($layer, '/') . '/ai0src/assets/icons';
        if (is_dir($layerIcons)) {
            $dirs[] = $layerIcons;
            $dirs = array_merge($dirs, glob($layerIcons . '/frames--*', GLOB_ONLYDIR) ?: []);
        }
    }
    $dirs = array_values(array_unique($dirs));
    $out = [];
    foreach ($framesCfg as $fKey => $fDef) {
        $srcRel = is_string($fDef) ? $fDef : (string) ($fDef['src'] ?? '');
        $base = basename($srcRel);
        $hit = array_values(array_filter(array_map(static fn(string $d): string => $d . '/' . $base, $dirs), 'is_file'));
        if ($srcRel !== '') {
            $out[(string) $fKey] = ['svg' => isset($hit[0]) ? (string) @file_get_contents($hit[0]) : ''];
        }
    }
    return $out;
}

/** @param array<string, mixed> $iconsCfg */
function dumper_render_ssot_boot(array $iconsCfg, string $currentRoot, string $defaultRoot): void
{
    $fsItemsCfg = is_array($iconsCfg['fs_items'] ?? null) ? $iconsCfg['fs_items'] : [];
    $iconsDirAbs = dirname(__DIR__, 2) . '/ai0src/assets/icons';
    $preloadedFrames = dumper_preload_frames((array) ($fsItemsCfg['frames'] ?? []), $iconsDirAbs);
    $webBase = function_exists('j0_path_to_web_url') ? (j0_path_to_web_url($iconsDirAbs) ?? '') : '';
    $payload = [
        'fs_items'       => $fsItemsCfg,
        'frames'         => $preloadedFrames,
        'build'          => dumper_load_build_json($currentRoot, $defaultRoot),
        'icons_web_base' => $webBase !== '' ? (rtrim($webBase, '/') . '/') : '',
    ];
    echo '<script type="application/json" data-j0-ssot-boot>'
        . json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_HEX_TAG)
        . "</script>\n";
}