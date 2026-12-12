<?php
// PATH: j0/examples/06-tree-selection/index.php
declare(strict_types=1);

define('J0_EXEC', true);
require_once dirname(__DIR__, 2) . '/api.php';

j0_use('core', 'assets', 'bundler');

$isDebug = isset($_GET['debug']) && in_array(strtolower(trim((string) $_GET['debug'])), ['1', 'true', 'yes'], true);

$cssSources = [
    j0_asset_dir('ipax'),
    j0_asset_path('c0010-j0-tree.css'),
    __DIR__ . '/c0010-demo-tree.css',
];
$jsSources = [
    j0_asset_path('j0010-kernel.js'),
    j0_asset_path('j0010-selection-model.js'),
    j0_asset_path('j0012-selection-branch.js'),
    j0_asset_path('j0019-j0-tree-row.js'),
    j0_asset_path('j0020-j0-tree.js'),
    j0_asset_path('j0021-j0-tree-nav.js'),
    __DIR__ . '/j0010-demo-tree.js',
];

$cssTags = j0_asset_tags($cssSources, __DIR__ . '/dist/demo-tree', 'dist', 'css', $isDebug);
$jsTags = j0_asset_tags($jsSources, __DIR__ . '/dist/demo-tree', 'dist', 'js', $isDebug);

header('Content-Type: text/html; charset=utf-8');
?>
<!DOCTYPE html>
<html lang="en" data-ipax="mode:dark">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>j0 Example 06 - Tree Selection, Detached Checkboxes and Dual-List</title>
    <?= $cssTags . "\n" ?>
</head>
<body>
<main class="demo-shell">
    <header class="demo-head">
        <h1>j0 Example 06 - Tree Selection and Detached Checkboxes</h1>
        <p class="demo-muted">
            Dashed checkboxes are detached by active exclusion rules: they do not inherit parent clicks and do not weight parent state,
            but can be manually overridden. Filtered branches show hidden counts and a Reveal action.
        </p>
        <div class="demo-bar">
            <input type="search" class="demo-search" placeholder="Filter tree (try: inspect, backup, env)..." data-demo-search>
            <button type="button" class="demo-btn" data-demo-theme-toggle>Light / Dark</button>
        </div>
    </header>

    <div class="demo-split">
        <section class="demo-pane">
            <h2>Source Tree</h2>
            <div class="demo-tree-host" data-demo-tree-host></div>
            <p class="demo-sr-only" id="demo-detached-hint">Excluded from parent cascade by an active rule. Click to override manually.</p>
        </section>

        <aside class="demo-pane demo-sidebar">
            <details class="demo-section" open>
                <summary class="demo-summary">
                    <span>Checked Items (Flat Payload)</span>
                    <span class="demo-badge" data-demo-checked-count>0</span>
                </summary>
                <ul class="demo-flat-list" data-demo-flat-list></ul>
            </details>

            <details class="demo-section" open>
                <summary class="demo-summary">
                    <span>Exclusion Rules</span>
                </summary>
                <p class="demo-muted">Unchecked = block from cascade. Badge shows blocked items inside current selection.</p>
                <ul class="demo-rules-list" data-demo-rules-list></ul>
            </details>
        </aside>
    </div>
</main>
<?= $jsTags . "\n" ?>
</body>
</html>