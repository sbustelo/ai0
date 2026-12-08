<?php
// PATH: ai0/ui/ui-layout.php
declare(strict_types=1);

if (function_exists('j0_use')) {
    j0_use('assets', 'vfs', 'i18n', 'templates');
}

require_once __DIR__ . '/ui-layout-widgets.php';
require_once __DIR__ . '/ui-layout-head.php';

function ai0_is_simulate_core(array $ctx): bool
{
    if (defined('J0_SIMULATE_CORE')) {
        return (bool) J0_SIMULATE_CORE;
    }
    $state = function_exists('ai0_get_state') ? ai0_get_state($ctx) : [];
    $sim = (bool) ($state['simulate_core'] ?? false);
    define('J0_SIMULATE_CORE', $sim);
    return $sim;
}

function ai0_ui_modules_dir(): string
{
    $phys = __DIR__ . '/modules';
    return function_exists('j0_logical_path') ? j0_logical_path($phys) : $phys;
}

/** @return array<int, string> */
function ai0_ui_js_sources(): array
{
    $sources = [
        j0_asset_dir('kernel'),
        j0_asset_path('j0005-vfs-cookie.js'),
        j0_asset_path('j0010-vfs-core.js'),
        j0_asset_dir('i18n'),
        j0_asset_dir('templates'),
        j0_asset_path('j0501-emitter.js'),
        j0_asset_path('j0502-switcher.js'),
        j0_asset_path('j0503-binder.js'),
        j0_asset_path('j0503b-binder-runtime.js'),
        j0_asset_path('j0506-floater.js'),
        j0_asset_dir('ui-menus'),
        j0_asset_dir('ui-windows'),
        j0_asset_dir('ui-dialogs'),
        j0_asset_dir('ui-controls'),
        ai0_ui_modules_dir(),
    ];
    return array_values(array_filter($sources, static fn(mixed $p): bool => is_string($p) && $p !== ''));
}

/** @return array<int, string> */
function ai0_ui_css_sources(): array
{
    $sources = [
        j0_asset_dir('ipax'),
        j0_asset_dir('ui-menus'),
        j0_asset_dir('ui-windows'),
        j0_asset_dir('ui-dialogs'),
        j0_asset_dir('ui-controls'),
        ai0_ui_modules_dir(),
    ];
    return array_values(array_filter($sources, static fn(mixed $p): bool => is_string($p) && $p !== ''));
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

function ai0_render_foot(array $ctx, bool $debug = false): void
{
    $buildPaths = ai0_ui_build_paths($ctx);
    $jsTags = j0_asset_tags(ai0_ui_js_sources(), $buildPaths['out_base'], $buildPaths['web_base'], 'js', $debug);
    ?>
</main>
<?= $jsTags . "\n" ?>
</body>
</html>
    <?php
}