<?php
// PATH: ai0/core/ai0-root-paths.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

/**
 * Resolves a filename icon (svg/png/webp) to its public web URL across ai0 and user icon folders.
 */
/** @return array<int, string> */
function ai0_icon_search_dirs(string $projectRoot, string $ai0Dir): array
{
    $bs = chr(92);
    $ai0Base = $ai0Dir !== '' ? rtrim(str_replace($bs, '/', $ai0Dir), '/') : str_replace($bs, '/', dirname(__DIR__));
    $ai0Parent = rtrim(dirname($ai0Base), '/');
    $rootBase = $projectRoot !== '' ? rtrim(str_replace($bs, '/', $projectRoot), '/') : '';
    $ctxRoot = isset($GLOBALS['ai0_context']['root']) ? rtrim(str_replace($bs, '/', (string) $GLOBALS['ai0_context']['root']), '/') : '';
    $ctxBase = isset($GLOBALS['ai0_context']['base_dir']) ? (string) $GLOBALS['ai0_context']['base_dir'] : '';
    $logicalAi0 = ($ctxRoot !== '' && $ctxBase !== '') ? ($ctxRoot . '/' . $ctxBase) : $ai0Base;
    $ai0Entry = is_dir($logicalAi0) ? $logicalAi0 : $ai0Base;
    $ai0Layers = function_exists('j0_self_chain') ? array_reverse(j0_self_chain($ai0Entry)) : [$ai0Entry];

    $rawDirs = [
        $rootBase !== '' ? ($rootBase . '/_ai0src/assets/icons') : '',
        $rootBase !== '' ? ($rootBase . '/ai0src/assets/icons') : '',
        $ai0Parent !== '' ? ($ai0Parent . '/_ai0src/assets/icons') : '',
        $ai0Parent !== '' ? ($ai0Parent . '/ai0src/assets/icons') : '',
    ];
    foreach ($ai0Layers as $layer) {
        $rawDirs[] = $layer . '/ai0src/assets/icons';
    }
    return array_values(array_unique(array_filter($rawDirs)));
}

function ai0_resolve_icon_url(string $iconValue, string $projectRoot = '', string $ai0Dir = ''): ?string
{
    $clean = ltrim(trim(str_replace(chr(92), '/', $iconValue)), '/');
    if ($clean === '' || str_contains($clean, '..') || preg_match('/\.(svg|png|webp|jpg|jpeg|gif)$/i', $clean) !== 1) {
        return null;
    }
    if (!function_exists('j0_path_to_web_url')) {
        return null;
    }
    $cands = array_values(array_unique([$clean, basename($clean)]));
    foreach (ai0_icon_search_dirs($projectRoot, $ai0Dir) as $dir) {
        foreach ($cands as $relCand) {
            if (is_file($dir . '/' . $relCand)) {
                $url = j0_path_to_web_url($dir . '/' . $relCand);
                if ($url !== null) {
                    return $url;
                }
            }
        }
    }
    return null;
}

/**
 * Formats an absolute path relative to the nearest root marker (e.g. 🏠/repo/app).
 *
 * @param array<string, mixed> $iconsCfg
 */
function ai0_format_display_path(string $absPath, array $iconsCfg = []): string
{
    $bs = chr(92);
    $clean = rtrim(str_replace($bs, '/', $absPath), '/');
    if ($clean === '') {
        return '/';
    }

    $marker = ai0_find_root_marker($clean, $iconsCfg);
    if ($marker === null) {
        return $clean;
    }

    $mDir = $marker['dir'];
    $rawIcon = (string) ($marker['data']['icon'] ?? '🏠');
    $isAssetFile = preg_match('/\.(svg|png|webp|jpg|jpeg|gif)$/i', $rawIcon) === 1;
    $prefix = $isAssetFile
        ? ((string) ($marker['data']['label'] ?? basename($mDir) ?: 'root'))
        : ($rawIcon !== '' ? $rawIcon : '🏠');

    if ($clean === $mDir) {
        return $prefix;
    }
    if (str_starts_with($clean . '/', $mDir . '/')) {
        $rel = ltrim(substr($clean, strlen($mDir)), '/');
        return $prefix . '/' . $rel;
    }

    return $clean;
}

/**
 * Parses user-pasted paths: absolute (/Users/...), tilde (~/...), or emoji-prefixed (🏠/...).
 *
 * @param array<string, mixed> $iconsCfg
 */
function ai0_parse_input_path(string $rawInput, string $fallbackDir = '', array $iconsCfg = []): string
{
    $bs = chr(92);
    $trimmed = trim(str_replace($bs, '/', $rawInput));
    if ($trimmed === '') {
        return '';
    }

    if ($trimmed === '~' || str_starts_with($trimmed, '~/')) {
        $home = (string) ($_SERVER['HOME'] ?? getenv('HOME') ?: '');
        if ($home !== '') {
            $homeClean = rtrim(str_replace($bs, '/', $home), '/');
            $trimmed = $trimmed === '~' ? $homeClean : ($homeClean . substr($trimmed, 1));
        }
    } elseif (!str_starts_with($trimmed, '/') && $fallbackDir !== '') {
        $marker = ai0_find_root_marker($fallbackDir, $iconsCfg);
        if ($marker !== null) {
            $icon = (string) ($marker['data']['icon'] ?? '🏠');
            if ($icon !== '' && ($trimmed === $icon || str_starts_with($trimmed, $icon . '/'))) {
                $rest = ltrim(substr($trimmed, strlen($icon)), '/');
                $trimmed = $rest === '' ? $marker['dir'] : ($marker['dir'] . '/' . $rest);
            }
        }
    }

    $clean = rtrim($trimmed, '/');
    return $clean === '' ? '/' : $clean;
}