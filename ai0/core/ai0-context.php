<?php
// PATH: ai0/core/ai0-context.php
declare(strict_types=1);

require_once __DIR__ . '/ai0-boot.php';
require_once __DIR__ . '/ai0-state.php';
require_once __DIR__ . '/ai0-dir-meta.php';
require_once __DIR__ . '/ai0-root.php';
require_once __DIR__ . '/ai0-icons.php';
require_once __DIR__ . '/ai0-actions.php';
require_once __DIR__ . '/ai0-path-resolver.php';
require_once __DIR__ . '/ai0-context-helpers.php';

/**
 * Resolves project root, active ai0 directory, 4-tier [_]ai0config domains, and _j0-temp vault.
 *
 * @return array{
 *   root: string,
 *   ai0_dir: string,
 *   domains: array<int, string>,
 *   temp_dir: string,
 *   match: string,
 *   base_dir: string,
 *   target_abs: string,
 *   origin_abs: string,
 *   up_rel: string,
 *   down_rel: string,
 *   via_stub: bool
 * }
 */
/**
 * Walks upward lexically from $startDir to $docRoot looking for an ai0/_ai0 mount.
 *
 * @return array{base_dir: string, root: string}|null
 */
function ai0_find_mount_upward(string $startDir, string $docRoot): ?array
{
    $cursor = $startDir;
    for ($lvl = 0; $lvl <= 12; $lvl++) {
        $bName = basename($cursor);
        if (in_array($bName, ['ai0', '_ai0'], true) && is_file($cursor . '/core/ai0-context.php')) {
            return ['base_dir' => $bName, 'root' => rtrim(dirname($cursor), '/') ?: '/'];
        }
        $parent = dirname($cursor);
        if ($cursor === $docRoot || $parent === $cursor) {
            break;
        }
        $cursor = $parent;
    }
    return null;
}

function ai0_mount_self_assets(string $ai0Logical): void
{
    if (!function_exists('j0_mount')) {
        return;
    }
    $chain = function_exists('j0_self_chain') ? j0_self_chain($ai0Logical) : [$ai0Logical];
    foreach ($chain as $layer) {
        if (is_dir($layer . '/ai0src/assets')) {
            j0_mount([$layer . '/ai0src/assets']);
        }
    }
}

/** @param array<string, mixed> $ctx */
function ai0_bind_context_mounts(array &$ctx, string $rootClean, string $mountPath, string $ai0Dir): void
{
    j0_locate_init($rootClean !== '' ? $rootClean : (string) $ctx['project_root']);
    if (function_exists('j0_register_mount')) {
        if (is_dir($mountPath)) {
            j0_register_mount('ai0', $ai0Dir, $mountPath);
        }
        if (function_exists('j0_auto_bind_core_mounts')) {
            j0_auto_bind_core_mounts();
        }
    }
    $ai0Logical = is_dir($mountPath) ? $mountPath : $ai0Dir;
    $ctx['ai0_logical_dir'] = $ai0Logical;
    $GLOBALS['ai0_logical_dir'] = $ai0Logical;
    ai0_mount_self_assets($ai0Logical);
    $mapped = function_exists('j0_path_to_web_url') ? j0_path_to_web_url($ai0Logical) : null;
    $ctx['ai0_web_root'] = (is_string($mapped) && $mapped !== '')
        ? (rtrim($mapped, '/') . '/')
        : (($ctx['up_rel'] ?? '') . ($ctx['base_dir'] ?? 'ai0') . '/');
}

/** @return array<string, mixed> */
function ai0_resolve_context(string $fallbackDir): array
{
    ai0_guard_localhost();
    $bs = chr(92);
    $ai0Dir = str_replace($bs, '/', dirname(__DIR__));
    $docRoot = isset($_SERVER['DOCUMENT_ROOT']) ? rtrim(str_replace($bs, '/', (string) $_SERVER['DOCUMENT_ROOT']), '/') : '';
    $scriptName = isset($_SERVER['SCRIPT_NAME']) ? str_replace($bs, '/', (string) $_SERVER['SCRIPT_NAME']) : '';

    $ctx = (isset($GLOBALS['ai0_context']) && is_array($GLOBALS['ai0_context']))
        ? ai0_resolve_stub_context($GLOBALS['ai0_context'], $docRoot, $scriptName)
        : ai0_resolve_fresh_context($ai0Dir, $docRoot, $scriptName, $fallbackDir);

    $rootClean = rtrim((string) $ctx['root'], '/');
    $mountPath = $rootClean . '/' . ($ctx['base_dir'] ?? basename($ai0Dir));
    $isContained = !is_link($mountPath)
        && !is_dir($rootClean . '/_ai0config')
        && !is_dir($rootClean . '/ai0config')
        && (is_dir($ai0Dir . '/_ai0config') || is_dir($ai0Dir . '/_j0-temp'));

    $ctx['ai0_dir'] = $ai0Dir;
    $ctx['temp_dir'] = $isContained ? ($ai0Dir . '/_j0-temp') : ($rootClean . '/_j0-temp');
    ai0_is_simulate_core($ctx);
    $ctx['domains'] = j0_config_domains($rootClean, $ai0Dir, 'ai0');
    $i18nCfg = j0_config_json('i18n', $ctx['domains']);
    $langs = (isset($i18nCfg['langs']) && is_array($i18nCfg['langs']) && $i18nCfg['langs'] !== [])
        ? $i18nCfg['langs']
        : ['en', 'es'];
    $ctx['langs'] = $langs;
    j0_i18n_config(['langs' => $langs]);

    $ctx['project_root'] = ai0_resolve_active_project_root($ctx, $rootClean);
    ai0_bind_context_mounts($ctx, $rootClean, $mountPath, $ai0Dir);
    return $ctx;
}

/**
 * @param array<string, mixed> $ctx
 * @return array<string, mixed>
 */
