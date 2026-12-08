<?php
// PATH: ai0/core/ai0-root-paths.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

/**
 * Resolves a filename icon (svg/png/webp) to its public web URL across ai0 and user icon folders.
 */
function ai0_resolve_icon_url(string $iconValue, string $projectRoot = '', string $ai0Dir = ''): ?string
{
    $bs = chr(92);
    $clean = ltrim(trim(str_replace($bs, '/', $iconValue)), '/');
    if ($clean === '' || str_contains($clean, '..') || preg_match('/\.(svg|png|webp|jpg|jpeg|gif)$/i', $clean) !== 1) {
        return null;
    }

    $ai0Base = $ai0Dir !== '' ? rtrim(str_replace($bs, '/', $ai0Dir), '/') : str_replace($bs, '/', dirname(__DIR__));
    $ai0Parent = rtrim(dirname($ai0Base), '/');
    $rootBase = $projectRoot !== '' ? rtrim(str_replace($bs, '/', $projectRoot), '/') : '';

    $dirs = array_values(array_unique(array_filter([
        $rootBase !== '' ? ($rootBase . '/_ai0src/assets/icons') : '',
        $rootBase !== '' ? ($rootBase . '/ai0src/assets/icons') : '',
        $ai0Parent !== '' ? ($ai0Parent . '/_ai0src/assets/icons') : '',
        $ai0Parent !== '' ? ($ai0Parent . '/ai0src/assets/icons') : '',
        $ai0Base . '/ai0src/assets/icons',
    ])));

    $baseOnly = basename($clean);
    foreach ($dirs as $dir) {
        foreach ([$clean, $baseOnly] as $relCand) {
            $abs = $dir . '/' . $relCand;
            if (is_file($abs) && function_exists('j0_path_to_web_url')) {
                $url = j0_path_to_web_url($abs);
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