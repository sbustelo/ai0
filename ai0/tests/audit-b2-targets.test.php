<?php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    define('J0_EXEC', true);
}

$root = dirname(__DIR__, 2);
require_once $root . '/ai0/tools/audit/audit-config.php';
require_once $root . '/ai0/tools/audit/audit-targets.php';
require_once $root . '/ai0/tools/audit/audit-map-scanners.php';
require_once $root . '/ai0/tools/audit/audit-map-diff.php';
require_once $root . '/ai0/tools/patcher/patcher-tmp.php';

function b2t_assert(bool $cond, string $msg): void
{
    if (!$cond) {
        fwrite(STDERR, "FAIL: {$msg}\n");
        exit(1);
    }
}

// 1. sanitizeFilename preserves relative directory segments and strips traversal.
b2t_assert(AuditIntake::sanitizeFilename('mod-a/app.js') === 'mod-a/app.js', 'relative path must stay intact');
b2t_assert(AuditIntake::sanitizeFilename('../etc/passwd') === 'etc/passwd.js', 'traversal must be stripped');
b2t_assert(AuditIntake::sanitizeFilename('.env') === '.env', '.env basename must stay .env');

// 2. Disk targets (path, selected, checked), zero hardcoded examples skip, exclude_globs, and 3-layer sections.
$tmp = rtrim(sys_get_temp_dir(), '/') . '/ai0_b2t_' . uniqid('', true);
mkdir($tmp . '/ai0config', 0775, true);
mkdir($tmp . '/examples', 0775, true);
mkdir($tmp . '/generated', 0775, true);
mkdir($tmp . '/src', 0775, true);

$projJson = [
    'scan' => ['exclude_globs' => ['generated/*']],
    'custom_rules' => [
        [
            'id' => 'ban-legacy-glob',
            'layer' => 'project',
            'ext' => ['js'],
            'pattern' => 'window\\.LEGACY_APP',
            'severity' => 'fix_needed',
            'message' => 'Legacy global forbidden.',
        ],
    ],
];
file_put_contents($tmp . '/ai0config/audit.json', (string) json_encode($projJson));
file_put_contents($tmp . '/examples/demo.php', "<?php\necho 'unguarded example';\n");
file_put_contents($tmp . '/generated/skip.php', "<?php\necho 'excluded by glob';\n");
$cssAtLayer = '@' . "layer bad;\n";
file_put_contents($tmp . '/src/bad.css', $cssAtLayer . ".x { color: #ff0000 !important; }\n");
file_put_contents($tmp . '/src/app.js', "'use strict';\nwindow." . "LEGACY_APP = 1;\n");

AuditConfig::resetCache();
$resPath = AuditTargets::run([
    'target' => AuditTargets::PATH,
    'project_root' => $tmp,
    'temp_dir' => $tmp . '/_j0-temp',
    'path' => '',
    'full' => true,
]);
b2t_assert($resPath['ok'] === true, 'path target must succeed');
b2t_assert(str_contains($resPath['report'], 'examples/demo.php'), 'examples/ must NOT be skipped by default');
b2t_assert(!str_contains($resPath['report'], 'generated/skip.php'), 'exclude_globs must exclude generated/*');
b2t_assert(str_contains($resPath['summary'], 'layers g:'), 'summary must expose 3-layer counts');
b2t_assert(str_contains($resPath['report'], '1. General & AI-Slop Debt'), 'report must group Layer 1');
b2t_assert(str_contains($resPath['report'], '2. Modularity & Separation Principles'), 'report must group Layer 2');
b2t_assert(str_contains($resPath['report'], '3. Project, Ecosystem & Migration Debt'), 'report must group Layer 3');

$resSelected = AuditTargets::run([
    'target' => AuditTargets::SELECTED,
    'project_root' => $tmp,
    'temp_dir' => $tmp . '/_j0-temp',
    'selected' => 'examples/demo.php',
]);
b2t_assert($resSelected['ok'] === true && str_contains($resSelected['report'], 'php-guard'), 'selected target must audit file');

$resChecked = AuditTargets::run([
    'target' => AuditTargets::CHECKED,
    'project_root' => $tmp,
    'temp_dir' => $tmp . '/_j0-temp',
    'checked' => ['src/bad.css', 'src/app.js'],
]);
b2t_assert($resChecked['ok'] === true && str_contains($resChecked['summary'], '2 files'), 'checked target must audit list');

PatcherTmp::rmTree($tmp);

// 3. RAM targets (snippet multi-file without basename collision + upload with project_overlay).
$multi = implode("\n", [
    '=== FILE: a/app.js ===',
    "'use strict';",
    'document.getElement' . "ById('x');",
    '=== FILE: b/app.js ===',
    "'use strict';",
    'const ok = 1;',
]);
$resSnippet = AuditTargets::run([
    'target' => AuditTargets::SNIPPET,
    'profile' => 'strict-ui',
    'code' => $multi,
]);
b2t_assert($resSnippet['ok'] === true && str_contains($resSnippet['summary'], '2 files'), 'multi-file snippet must not collide');
b2t_assert(str_contains($resSnippet['report'], 'a/app.js'), 'snippet report must preserve a/app.js path');

$resUpload = AuditTargets::run([
    'target' => AuditTargets::UPLOAD,
    'profile' => 'j0',
    'items' => [['name' => 'client/legacy.js', 'content' => "'use strict';\njQuery('#a');\n"]],
    'project_overlay' => [
        'custom_rules' => [
            ['id' => 'no-jquery', 'ext' => ['js'], 'pattern' => '\\bjQuery\\s*\\(', 'severity' => 'fix_needed', 'message' => 'No jQuery'],
        ],
    ],
]);
b2t_assert(str_contains($resUpload['report'], '[no-jquery]'), 'upload target must apply project_overlay rules');

// 4. [data-h] hooks scanned in both HTML and JS by AuditMapScanners.
$maps = [
    'events' => [], 'services' => [], 'service_consumers' => [], 'templates' => [],
    'template_mounts' => [], 'hooks' => [], 'php_deps' => [], 'php_symbols' => [],
    'raw_php_reqs' => [], 'raw_j0_props' => [],
];
AuditMapScanners::scanMarkup('ui/h0010-card.html', '<button data-h="saveBtn">Save</button>', false, $maps);
AuditMapScanners::scanJs('ui/j0010-card.js', "root.querySelector('[data-h=\"saveBtn\"]');", $maps);
b2t_assert(count($maps['hooks']['data-h:saveBtn'] ?? []) === 2, '[data-h] must be indexed across HTML and JS');

// 5. AuditMapDiff subset-aware dup_php_symbols allows cleanup and blocks newly added duplicate files.
$mapBefore = ['project_root' => '/p', 'scan_hash' => 'h1', 'dup_php_symbols' => ['app_boot (a.php, b.php, c.php)']];
$mapReduced = ['project_root' => '/p', 'scan_hash' => 'h1', 'dup_php_symbols' => ['app_boot (a.php, b.php)']];
$mapExpanded = ['project_root' => '/p', 'scan_hash' => 'h1', 'dup_php_symbols' => ['app_boot (a.php, b.php, c.php, d.php)']];
b2t_assert(AuditMapDiff::newBroken($mapBefore, $mapReduced) === [], 'removing a duplicate copy must NOT block MAP');
b2t_assert(count(AuditMapDiff::newBroken($mapBefore, $mapExpanded)) === 1, 'adding a duplicate copy MUST block MAP');

echo "OK: audit-b2-targets.test.php passed\n";