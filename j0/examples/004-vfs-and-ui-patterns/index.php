<?php
// PATH: j0/examples/04-vfs-and-ui-patterns/index.php
declare(strict_types=1);

/**
 * Example 04: Isomorphic VFS & Declarative UI Patterns
 *
 * Copy this folder anywhere:
 * - With j0/ nearby (sibling or ancestor): compiles dist/j0-runtime.min.{css,js} + SSR theme sync.
 * - Without j0/ (standalone folder): serves pre-compiled dist/j0-runtime.min.{css,js} directly.
 * - Pass ?debug=1 to inspect unminified bundles.
 */
if (!function_exists('j0_boot')) {
    function j0_boot(string $dir = __DIR__, array $options = []): bool
    {
        if (function_exists('j0_api')) {
            return true;
        }
        if (!defined('J0_EXEC')) {
            define('J0_EXEC', true);
        }
        $targets = ['_j0/api.php', 'j0/api.php', 'vendors/j0/api.php', 'vendor/j0/api.php', '_ai0/j0/api.php', 'ai0/j0/api.php'];
        $origin = rtrim(str_replace(chr(92), '/', $dir), '/');
        $route = $origin . '/.j0route.php';
        $routes = [];

        if (@is_file($route)) {
            $loaded = @include $route;
            if (is_array($loaded) && ($loaded['__j0_origin__'] ?? '') === $origin) {
                $routes = $loaded;
                if (isset($routes['__j0_api__']) && is_string($routes['__j0_api__']) && @is_file($routes['__j0_api__'])) {
                    require_once $routes['__j0_api__'];
                    return true;
                }
                unset($routes['__j0_api__']);
            }
        }

        for ($cursor = $origin, $i = 0; $i <= 12; $i++, $cursor = dirname($cursor)) {
            foreach ($targets as $rel) {
                if (@is_file($hit = $cursor . '/' . $rel)) {
                    if (is_writable($origin)) {
                        $routes['__j0_origin__'] = $origin;
                        $routes['__j0_api__'] = $hit;
                        ksort($routes, SORT_NATURAL);
                        $payload = "<?php\nif (!defined('J0_EXEC')) {\n    exit;\n}\nreturn " . var_export($routes, true) . ";\n";
                        @file_put_contents($route, $payload, LOCK_EX);
                    }
                    require_once $hit;
                    return true;
                }
            }
            if (dirname($cursor) === $cursor) {
                break;
            }
        }

        if (($options['on_missing'] ?? 'strict') === 'strict') {
            http_response_code(500);
            exit('This application requires j0 (https://j0.bustelo.com.ar/).');
        }
        return false;
    }
}

$isDebug = isset($_GET['debug']) && in_array(strtolower(trim((string) $_GET['debug'])), ['1', 'true', 'yes', 'on'], true);
$hasJ0 = j0_boot(__DIR__, ['on_missing' => 'silent']);

if ($hasJ0) {
    j0_use('core', 'assets', 'bundler', 'vfs');
    $theme = j0_vfs_ui_attr('theme', 'dark');
    $cssSources = [
        j0_asset_dir('ipax'),
        __DIR__ . '/c0010-demo-vfs.css',
    ];
    $jsSources = [
        j0_asset_path('j0010-kernel.js'),
        j0_asset_dir('vfs'),
        j0_asset_dir('0500-ui-patterns'),
    ];
    $cssTags = j0_asset_tags($cssSources, __DIR__ . '/dist/j0-runtime', 'dist', 'css', $isDebug);
    $scriptTags = j0_asset_tags($jsSources, __DIR__ . '/dist/j0-runtime', 'dist', 'js', $isDebug);
} else {
    $theme = 'dark';
    $cssVer = is_file(__DIR__ . '/dist/j0-runtime.min.css') ? (int) filemtime(__DIR__ . '/dist/j0-runtime.min.css') : 1;
    $jsVer = is_file(__DIR__ . '/dist/j0-runtime.min.js') ? (int) filemtime(__DIR__ . '/dist/j0-runtime.min.js') : 1;
    $cssTags = '<link rel="stylesheet" href="dist/j0-runtime.min.css?v=' . $cssVer . '">';
    $scriptTags = '<script src="dist/j0-runtime.min.js?v=' . $jsVer . '"></script>';
}

header('Content-Type: text/html; charset=utf-8');
?>
<!DOCTYPE html>
<html lang="en" data-ipax="mode:<?= htmlspecialchars($theme, ENT_QUOTES, 'UTF-8') ?>">
<head>
    <meta charset="utf-8">
    <title>j0 Example 04 — VFS &amp; Declarative UI Patterns</title>
    <?= $cssTags . "\n" ?>
    <?= $scriptTags . "\n" ?>
</head>
<body>
<main class="demo-shell">
    <header class="demo-card">
        <h1>04. Isomorphic VFS &amp; Declarative UI Patterns</h1>
        <p class="demo-help"><strong>What this does:</strong> Shows how <code>j0.vfs</code> persists UI state across reloads (including PHP SSR theme sync) and how <code>j0</code> UI behaviors bind to HTML via <code>data-j0-*</code> attributes with minimal glue code.</p>
        <p class="demo-help"><strong>What you are seeing:</strong> Four small building blocks you can try directly below—toggle the theme and reload, drag or type a value in the synced controls, flip the ready flag, or switch tabs.</p>
        <p class="demo-help"><strong>Why it matters:</strong> Interactive UI states stay declarative and decoupled instead of scattering manual <code>querySelector</code> + event wiring everywhere.</p>
    </header>

    <section class="demo-card">
        <h2>1. Persistent Theme (j0.bus + VFS + SSR Cookie)</h2>
        <p class="demo-help">Current SSR theme on load: <strong><?= htmlspecialchars($theme, ENT_QUOTES, 'UTF-8') ?></strong>. Click to switch and reload the page—PHP reads the saved cookie so there is no flash of the wrong theme.</p>
        <button type="button" data-j0-action="demo:toggle-theme">Switch Light / Dark Theme</button>
    </section>

    <section class="demo-card" data-j0-bind-scope="opacity-demo">
        <h2>2. Two-Way Synced Controls (Binder)</h2>
        <p class="demo-help">Move the slider or edit the decimal box: both stay synchronized automatically and format the percentage output.</p>
        <div class="demo-row">
            <input type="range" data-j0-bind="opacity" min="0" max="100" value="75">
            <input type="number" data-j0-bind="opacity" data-j0-bind-scale="0.01" step="0.01" min="0" max="1" value="0.75">
            <output data-j0-bind="opacity" data-j0-bind-transform="percent">75%</output>
        </div>
    </section>

    <section class="demo-card">
        <h2>3. State-Driven Visibility (Conditioner)</h2>
        <p class="demo-help">Toggle between <code>IDLE</code> and <code>READY</code> via <code>j0.bus</code>; the matching line appears or hides without manual DOM toggling.</p>
        <div class="demo-row">
            <button type="button" data-j0-action="demo:toggle-status">Toggle Ready State</button>
            <span data-j0-show-when="demo:ready">State is <strong>READY</strong>.</span>
            <span data-j0-hide-when="demo:ready">State is <strong>IDLE</strong>.</span>
        </div>
    </section>

    <section class="demo-card">
        <h2>4. Declarative Tabs (Switcher)</h2>
        <p class="demo-help">Click <strong>Tab A</strong> or <strong>Tab B</strong> to switch panels purely through <code>data-j0-tab-group</code> and <code>data-j0-target</code> attributes.</p>
        <div data-j0-tab-group="demo-tabs">
            <button type="button" class="j0ui-active" data-j0-target="tab-a">Tab A</button>
            <button type="button" data-j0-target="tab-b">Tab B</button>
        </div>
        <div data-j0-pane-group="demo-tabs">
            <div class="j0ui-active" data-j0-panel="tab-a">Panel A content: active when Tab A is selected.</div>
            <div data-j0-panel="tab-b">Panel B content: active when Tab B is selected.</div>
        </div>
    </section>

    <footer class="demo-footer">
        Built with <strong>j0</strong> (zero-dependency PHP/JS library), part of the <a href="https://ai0.bustelo.com.ar/">ai0 DevTools suite</a> • Santiago Bustelo
    </footer>
</main>

    <script>
    (function () {
        'use strict';
        const j0 = globalThis.j0;
        if (!j0 || !j0.bus || !j0.vfs) {
            return;
        }

        j0.vfs.registerUiSync('theme', {
            shortKey: 't',
            encode: (v) => (v === 'light' ? 'l' : 'd'),
            decode: (v) => (v === 'l' ? 'light' : 'dark')
        });

        j0.bus.on('demo:toggle-theme', () => {
            const current = document.documentElement.getAttribute('data-ipax') || 'mode:dark';
            const next = current.includes('mode:dark') ? 'light' : 'dark';
            document.documentElement.setAttribute('data-ipax', 'mode:' + next);
            j0.vfs.set('theme', next, { profile: 'ui-sync' });
        });

        j0.ui.setState('demo', 'idle');
        j0.bus.on('demo:toggle-status', () => {
            const next = j0.ui.getState('demo') === 'ready' ? 'idle' : 'ready';
            j0.ui.setState('demo', next);
        });

        j0.bus.emit('system:ready', {});
    })();
    </script>
</body>
</html>