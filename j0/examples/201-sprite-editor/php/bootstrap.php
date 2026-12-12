<?php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

function app_match_j0_target(string $dir): string
{
    $targets = ['j0/api.php', '_j0/api.php', 'vendors/j0/api.php', 'vendor/j0/api.php'];
    foreach ($targets as $rel) {
        $candidate = $dir . '/' . $rel;
        if (is_file($candidate)) {
            return $candidate;
        }
    }
    return '';
}

function app_find_j0_api(string $origin): string
{
    $cursor = rtrim(str_replace(chr(92), '/', $origin), '/');
    for ($level = 0; $level <= 12; $level++) {
        $hit = app_match_j0_target($cursor);
        if ($hit !== '') {
            return $hit;
        }
        $parent = dirname($cursor);
        if ($parent === $cursor) {
            break;
        }
        $cursor = $parent;
    }
    return '';
}

function app_boot_j0(string $appRoot): bool
{
    if (function_exists('j0_api')) {
        return true;
    }
    $apiFile = app_find_j0_api($appRoot);
    if ($apiFile === '') {
        return false;
    }
    require_once $apiFile;
    return function_exists('j0_api');
}

define('APP_ROOT', rtrim(str_replace(chr(92), '/', dirname(__DIR__)), '/'));
define('APP_HAS_J0', app_boot_j0(APP_ROOT));

if (APP_HAS_J0) {
    j0_use('core', 'assets', 'bundler', 'cache', 'vfs', 'templates');
}

function app_is_debug(): bool
{
    if (!isset($_GET['debug'])) {
        return false;
    }
    return in_array(strtolower(trim((string) $_GET['debug'])), ['1', 'true', 'yes', 'on'], true);
}

/** @param array<int, string|null> $sources */
function app_asset_tags(array $sources, string $bundleName, string $ext): string
{
    $outBase = APP_ROOT . '/dist/' . $bundleName;
    if (APP_HAS_J0) {
        $valid = array_values(array_filter($sources, static fn(?string $s): bool => $s !== null && $s !== ''));
        return j0_asset_tags($valid, $outBase, 'dist', $ext, app_is_debug(), ['backup' => false]);
    }
    $minFile = $outBase . '.min.' . $ext;
    $ver = is_file($minFile) ? (int) filemtime($minFile) : 1;
    $href = 'dist/' . htmlspecialchars($bundleName, ENT_QUOTES, 'UTF-8') . '.min.' . $ext . '?v=' . $ver;
    return $ext === 'css'
        ? '<link rel="stylesheet" href="' . $href . '">'
        : '<script src="' . $href . '"></script>';
}

/** @param array<int, string> $extraDeps */
function app_render_page(string $phpFile, callable $renderCallback, array $extraDeps = []): void
{
    if (APP_HAS_J0) {
        j0_static_html($phpFile, $renderCallback, $extraDeps, app_is_debug());
        return;
    }
    $htmlFile = (string) preg_replace('/\.php$/i', '.html', $phpFile);
    if (is_file($htmlFile) && !app_is_debug()) {
        readfile($htmlFile);
        exit;
    }
    $renderCallback();
}