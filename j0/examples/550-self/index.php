<?php
// PATH: j0/examples/550-self/index.php
declare(strict_types=1);

require_once dirname(__DIR__, 2) . '/quickstart/j0-bootstrap.php';
j0_boot(__DIR__);
j0_locate_init(__DIR__);
j0_use('core', 'assets', 'bundler', 'templates');

$appChain = j0_self_chain(__DIR__);
$srcStack = array_merge(j0_self_src_dirs(j0_root(), true), j0_self_src_dirs(__DIR__, true));
$bannerHit = j0_locate('banner', 'tpl', ['cache' => false]);
$bannerPath = $bannerHit !== null ? $bannerHit['path'] : 'not-found';
$cssTags = j0_asset_tags(
    [j0_asset_dir('ipax'), __DIR__ . '/c0010-demo-self.css'],
    __DIR__ . '/dist/j0-self-demo',
    'dist',
    'css',
    true
);

header('Content-Type: text/html; charset=utf-8');
?>
<!DOCTYPE html>
<html lang="en" data-ipax="mode:dark">
<head>
    <meta charset="utf-8">
    <title>j0 Example 550 - self Overlay Cascade</title>
    <?= $cssTags . "\n" ?>
</head>
<body>
<main class="demo-shell">
    <header class="demo-card">
        <h1>550. Vendorized Overlay Cascade (<code>self</code> &amp; <code>--disabled</code>)</h1>
        <p class="demo-muted">Rename <code>self--disabled</code> to <code>self</code> and place a base app inside it to see lower layers appear before this folder.</p>
    </header>

    <?= T('banner', ['layer_source' => $bannerPath], ['cache' => false]) ?>

    <section class="demo-card">
        <h2>Resolved App <code>j0_self_chain()</code> (Lowest -> Highest)</h2>
        <ol class="demo-list">
            <?php foreach ($appChain as $dir): ?>
                <li><?= htmlspecialchars($dir, ENT_QUOTES, 'UTF-8') ?></li>
            <?php endforeach; ?>
        </ol>
    </section>

    <section class="demo-card">
        <h2>Resolved Modular <code>src/</code> Stack (Lowest -> Highest)</h2>
        <ol class="demo-list">
            <?php foreach ($srcStack as $srcDir): ?>
                <li><?= htmlspecialchars($srcDir, ENT_QUOTES, 'UTF-8') ?></li>
            <?php endforeach; ?>
        </ol>
    </section>
</main>
</body>
</html>