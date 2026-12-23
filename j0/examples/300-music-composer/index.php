<?php
declare(strict_types=1);

// [2026-12-22 ai0-strategy] Minimal playable Milestone 1 entrypoint assembling j0 runtime, IPAX shell, and seed song JSON.
define('J0_EXEC', true);
require_once __DIR__ . '/php/bootstrap.php';

$theme = (MC_HAS_J0 && function_exists('j0_vfs_ui_attr')) ? j0_vfs_ui_attr('theme', 'dark') : 'dark';
$cssSources = [
    MC_HAS_J0 ? j0_asset_dir('0500-ipax') : null,
    MC_HAS_J0 ? j0_asset_dir('0540-ui-controls') : null,
    MC_APP_ROOT . '/src',
];
$jsSources = [
    MC_HAS_J0 ? j0_asset_dir('0010-kernel') : null,
    MC_HAS_J0 ? j0_asset_dir('0100-vfs') : null,
    MC_HAS_J0 ? j0_asset_dir('0100-vfs--io') : null,
    MC_HAS_J0 ? j0_asset_dir('0140-templates') : null,
    MC_HAS_J0 ? j0_asset_dir('0500-ui-patterns') : null,
    MC_HAS_J0 ? j0_asset_dir('0540-ui-controls') : null,
    MC_APP_ROOT . '/src',
];

$cssTags = mc_asset_tags($cssSources, 'music-composer', 'css');
$jsTags = mc_asset_tags($jsSources, 'music-composer', 'js');
$tplHtml = (MC_HAS_J0 && function_exists('j0_render_client_templates'))
    ? j0_render_client_templates([MC_APP_ROOT . '/src'])
    : '';

$songFile = MC_APP_ROOT . '/data/songs/shlemiel-workday.json';
$rawSong = is_file($songFile) ? (string) file_get_contents($songFile) : '{}';
$decSong = json_decode($rawSong, true);
$safeSong = json_encode(
    is_array($decSong) ? $decSong : [],
    JSON_HEX_TAG | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE
);

header('Content-Type: text/html; charset=utf-8');
?>
<!DOCTYPE html>
<html lang="en" data-ipax="mode:<?= $theme ?> density:compact">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>300 · Music Composer Engine (j0)</title>
    <?= $cssTags . "\n" ?>
    <?= $tplHtml . "\n" ?>
</head>
<body class="ink-on-paper mc-shell">
    <div data-h="player-shell"></div>
    <script type="application/json" data-mc-song><?= $safeSong ?></script>
    <?= $jsTags . "\n" ?>
</body>
</html>