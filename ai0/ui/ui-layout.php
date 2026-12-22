<?php
// PATH: ai0/ui/ui-layout.php
declare(strict_types=1);

if (function_exists('j0_use')) {
    j0_use('assets', 'vfs', 'i18n', 'templates');
}

require_once __DIR__ . '/ui-layout-widgets.php';
require_once __DIR__ . '/ui-layout-head.php';

function ai0_ui_modules_dir(): string
{
    return function_exists('j0_logical_path') ? j0_logical_path(__DIR__ . '/modules') : (__DIR__ . '/modules');
}

/** @return array<int, string> */
function ai0_base_ui_module_dirs(): array
{
    $logical = (string) ($GLOBALS['ai0_logical_dir'] ?? dirname(__DIR__));
    $layers = function_exists('j0_self_chain') ? j0_self_chain($logical) : [$logical];
    $out = [];
    foreach ($layers as $layer) {
        if (is_dir($layer . '/ui/modules')) {
            $out[] = function_exists('j0_logical_path') ? j0_logical_path($layer . '/ui/modules') : ($layer . '/ui/modules');
        }
    }
    return $out !== [] ? $out : [ai0_ui_modules_dir()];
}

/**
 * Returns ordered UI module directories (Core -> higher tiers), optionally filtered to layers containing .$ext files.
 *
 * @return array<int, string>
 */
/** @return array<int, string> */
function ai0_extra_ui_module_dirs(): array
{
    if ((defined('J0_SIMULATE_CORE') && J0_SIMULATE_CORE) || !is_array($GLOBALS['ai0_extra_ui_module_dirs'] ?? null)) {
        return [];
    }
    $out = [];
    foreach ($GLOBALS['ai0_extra_ui_module_dirs'] as $extra) {
        $mapped = function_exists('j0_logical_path') ? j0_logical_path((string) $extra) : (string) $extra;
        if ($mapped !== '' && is_dir($mapped)) {
            $out[] = $mapped;
        }
    }
    return $out;
}

function ai0_ui_module_dirs(string $ext = ''): array
{
    $dirs = array_values(array_unique(array_merge(ai0_base_ui_module_dirs(), ai0_extra_ui_module_dirs())));
    if ($ext === '') {
        return $dirs;
    }
    $filtered = [];
    foreach ($dirs as $idx => $dir) {
        if ($idx === 0 || j0_scan_files($dir, [$ext], ['_', '.']) !== []) {
            $filtered[] = $dir;
        }
    }
    return $filtered;
}

/**
 * @param array<string, string|null> $keyed
 * @return array<int, string>
 */
function ai0_ui_require_sources(array $keyed): array
{
    $out = [];
    foreach ($keyed as $label => $path) {
        if (!is_string($path) || $path === '') {
            throw new RuntimeException('ai0: unresolved asset source: ' . $label);
        }
        $out[] = $path;
    }
    return $out;
}

/** @return array<int, string> */
function ai0_ui_js_sources(): array
{
    $base = ai0_ui_require_sources([
        'kernel' => j0_asset_dir('kernel'),
        'vfs' => j0_asset_dir('vfs'),
        'i18n' => j0_asset_dir('i18n'),
        'templates' => j0_asset_dir('templates'),
        'emitter' => j0_asset_path('j0501-emitter.js'),
        'switcher' => j0_asset_path('j0502-switcher.js'),
        'binder' => j0_asset_path('j0503-binder.js'),
        'binder-runtime' => j0_asset_path('j0503b-binder-runtime.js'),
        'floater' => j0_asset_path('j0506-floater.js'),
        'ui-menus' => j0_asset_dir('ui-menus'),
        'ui-windows' => j0_asset_dir('ui-windows'),
        'ui-dialogs' => j0_asset_dir('ui-dialogs'),
        'ui-controls' => j0_asset_dir('ui-controls'),
    ]);
    return array_merge($base, ai0_ui_module_dirs('js'));
}

/** @return array<int, string> */
function ai0_ui_css_sources(): array
{
    $base = ai0_ui_require_sources([
        'ipax' => j0_asset_dir('ipax'),
        'ui-menus' => j0_asset_dir('ui-menus'),
        'ui-windows' => j0_asset_dir('ui-windows'),
        'ui-dialogs' => j0_asset_dir('ui-dialogs'),
        'ui-controls' => j0_asset_dir('ui-controls'),
    ]);
    return array_merge($base, ai0_ui_module_dirs('css'));
}

/** Returns a canonical root-anchored web URL inside the mounted ai0 directory (zero ../ traversal). */
function ai0_url(array $ctx, string $subPath = ''): string
{
    $base = (string) ($ctx['ai0_web_root'] ?? '');
    if ($base === '') {
        $up = (string) ($ctx['up_rel'] ?? '');
        $baseDir = (string) ($ctx['base_dir'] ?? 'ai0');
        $base = $up . $baseDir . '/';
    }
    return rtrim($base, '/') . '/' . ltrim($subPath, '/');
}

function ai0_ui_web_base(array $ctx): string
{
    return ai0_url($ctx, 'ui/');
}

/**
 * Resolves writable build output base and matching relative web URL inside <temp_dir>/ai0-ui/.
 *
 * @return array{out_base: string, web_base: string}
 */
function ai0_ui_build_paths(array $ctx): array
{
    $bs = chr(92);
    $root = rtrim(str_replace($bs, '/', (string) ($ctx['root'] ?? '')), '/');
    $tempDir = rtrim(str_replace($bs, '/', (string) ($ctx['temp_dir'] ?? ($root . '/_j0-temp'))), '/');
    $outDir = $tempDir . '/ai0-ui';

    if (!is_dir($outDir)) {
        @mkdir($outDir, 0775, true);
    }

    $mappedWeb = function_exists('j0_path_to_web_url') ? j0_path_to_web_url($outDir) : null;
    if ($mappedWeb !== null && $mappedWeb !== '') {
        $webBase = rtrim($mappedWeb, '/') . '/';
    } else {
        $up = (string) ($ctx['up_rel'] ?? '');
        $tempRel = ($root !== '' && str_starts_with($tempDir, $root . '/'))
            ? substr($tempDir, strlen($root) + 1)
            : '_j0-temp';
        $webBase = $up . $tempRel . '/ai0-ui/';
    }

    $bundleName = ai0_is_simulate_core($ctx) ? 'modules-core' : 'modules';
    return ['out_base' => $outDir . '/' . $bundleName, 'web_base' => $webBase];
}

/** @return array<string, mixed> */
function ai0_ui_js_build_options(): array
{
    return ['isolate' => true, 'minify' => true];
}

function ai0_render_foot(array $ctx, bool $debug = false): void
{
    $bp = ai0_ui_build_paths($ctx);
    $jsTags = j0_asset_tags(ai0_ui_js_sources(), $bp['out_base'], $bp['web_base'], 'js', $debug, ai0_ui_js_build_options());
    ?>
</main>
<?= $jsTags . "\n" ?>
</body>
</html>
    <?php
}