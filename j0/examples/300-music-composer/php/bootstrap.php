<?php
declare(strict_types=1);

// [2026-12-22 ai0-strategy] Thin IO bootstrap delegating upward discovery to j0/quickstart/j0-bootstrap.php without local route cache files.
if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

function mc_boot_j0(string $appRoot): bool
{
    if (function_exists('j0_use')) {
        return true;
    }
    $candidates = [
        $appRoot . '/_j0/quickstart/j0-bootstrap.php',
        $appRoot . '/j0/quickstart/j0-bootstrap.php',
        dirname($appRoot) . '/j0/quickstart/j0-bootstrap.php',
        dirname($appRoot, 2) . '/quickstart/j0-bootstrap.php',
    ];
    foreach ($candidates as $bootFile) {
        if (is_file($bootFile)) {
            require_once $bootFile;
            break;
        }
    }
    if (!function_exists('j0_boot')) {
        return false;
    }
    return j0_boot($appRoot, [
        'on_missing'  => 'silent',
        'cache_route' => false,
        'targets'     => ['_j0/api.php', 'j0/api.php', 'api.php', 'vendors/j0/api.php', 'vendor/j0/api.php'],
    ]);
}

define('MC_APP_ROOT', rtrim(str_replace(chr(92), '/', dirname(__DIR__)), '/'));
define('MC_HAS_J0', mc_boot_j0(MC_APP_ROOT));

if (MC_HAS_J0) {
    j0_use('core', 'vfs', 'assets', 'templates', 'bundler');
}

function mc_is_debug(): bool
{
    if (!isset($_GET['debug'])) {
        return false;
    }
    return in_array(strtolower(trim((string) $_GET['debug'])), ['1', 'true', 'yes', 'on'], true);
}

/** @param array<int, string|null> $sources */
function mc_asset_tags(array $sources, string $bundleName, string $ext): string
{
    $outBase = MC_APP_ROOT . '/dist/' . $bundleName;
    if (MC_HAS_J0) {
        $valid = array_values(array_filter($sources, static fn(?string $s): bool => $s !== null && $s !== ''));
        return j0_asset_tags($valid, $outBase, 'dist', $ext, mc_is_debug(), ['backup' => false]);
    }
    $minFile = $outBase . '.min.' . $ext;
    $ver = is_file($minFile) ? (int) filemtime($minFile) : 1;
    $href = 'dist/' . htmlspecialchars($bundleName, ENT_QUOTES, 'UTF-8') . '.min.' . $ext . '?v=' . $ver;
    return $ext === 'css'
        ? '<link rel="stylesheet" href="' . $href . '">'
        : '<script src="' . $href . '"></script>';
}