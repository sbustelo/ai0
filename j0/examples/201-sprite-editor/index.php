<?php
declare(strict_types=1);

define('J0_EXEC', true);
require_once __DIR__ . '/php/bootstrap.php';

$cssSources = [
    APP_HAS_J0 ? j0_asset_dir('ipax') : null,
    APP_ROOT . '/css/c0010-sprites.css',
    APP_ROOT . '/css/c0020-editor-layout.css',
    APP_ROOT . '/css/c0030-stage-canvas.css',
    APP_ROOT . '/css/c0035-stage-entities.css',
];

$jsSources = [
    APP_HAS_J0 ? j0_asset_path('j0010-kernel.js') : null,
    APP_HAS_J0 ? j0_asset_path('j0015-lifecycle.js') : null,
    APP_HAS_J0 ? j0_asset_dir('vfs') : null,
    APP_ROOT . '/js/j0010-store.js',
    APP_ROOT . '/js/j0020-render-stage.js',
    APP_ROOT . '/js/j0025-render-actor.js',
    APP_ROOT . '/js/j0030-ui.js',
    APP_ROOT . '/js/j0035-ui-authoring.js',
    APP_ROOT . '/js/j0037-json-range.js',
    APP_ROOT . '/js/j0038-json-editor.js',
    APP_ROOT . '/js/j0040-input.js',
    APP_ROOT . '/js/j0050-play-machine.js',
];

$cssTags = app_asset_tags($cssSources, 'pintor-editor', 'css');
$jsTags = app_asset_tags($jsSources, 'pintor-editor', 'js');

$seqFile = APP_ROOT . '/data/sequences.json';
$rawSeed = is_file($seqFile) ? (string) file_get_contents($seqFile) : '{"global_config":{},"sequences":{}}';
$seedHash = sha1($rawSeed);
$decodedSeed = json_decode($rawSeed, true);
$safeSeed = json_encode(
    is_array($decodedSeed) ? $decodedSeed : ['global_config' => [], 'sequences' => []],
    JSON_HEX_TAG | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE
);

$extraDeps = is_file($seqFile) ? [$seqFile] : [];

app_render_page(__FILE__, static function () use ($cssTags, $jsTags, $safeSeed, $seedHash): void {
    ?>
<!DOCTYPE html>
<html lang="en" data-ipax="mode:dark density:compact">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>201 · Shlemiel Sprite Editor (j0 + IPAX)</title>
    <?= $cssTags . "\n" ?>
</head>
<body class="ink-on-paper pintor-shell">
    <?php require __DIR__ . '/includes/editor-ui.php'; ?>
    <?php require __DIR__ . '/includes/editor-canvas.php'; ?>
    <script type="application/json" data-pintor-seed data-pintor-seed-hash="<?= htmlspecialchars($seedHash, ENT_QUOTES, 'UTF-8') ?>"><?= $safeSeed ?></script>
    <?= $jsTags . "\n" ?>
</body>
</html>
    <?php
}, $extraDeps);