<?php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    define('J0_EXEC', true);
}

$root = dirname(__DIR__, 2);
require_once $root . '/ai0/tools/patcher/patcher-engine.php';
require_once $root . '/ai0/tools/patcher/patcher-guard.php';
require_once $root . '/ai0/tools/patcher/patcher-report.php';
require_once $root . '/ai0/tools/patcher/patcher-tmp.php';

function pad_assert(bool $cond, string $msg): void
{
    if (!$cond) {
        fwrite(STDERR, "FAIL: {$msg}\n");
        exit(1);
    }
}

$tmp = rtrim(sys_get_temp_dir(), '/') . '/ai0_pad_' . uniqid('', true);
mkdir($tmp . '/mod-a', 0775, true);
mkdir($tmp . '/examples', 0775, true);
$origPhp = "<?php\ndeclare(strict_types=1);\n\nif (!defined('J0_EXEC')) {\n    exit;\n}\n\nfunction mod_val(): int\n{\n    return 1;\n}\n";
file_put_contents($tmp . '/mod-a/p0010-main.php', $origPhp);
file_put_contents($tmp . '/examples/svc.js', "'use strict';\nj0.provide('pge.crud', {});\n");

// 1. Pre-Flight ACID: MOVE + failing PATCH must abort in RAM with ZERO disk writes or half-applied MOVEs.
$eng1 = new PatcherEngine($tmp, '2026-12-15T20-00-01', $tmp . '/_j0-temp');
$res1 = $eng1->execute([
    ['type' => 'MOVE', 'path' => 'mod-a', 'dest' => 'mod-b'],
    [
        'type' => 'PATCH',
        'path' => 'mod-b/p0010-main.php',
        'hunks' => [['start' => 'NONEXISTENT_ANCHOR_LINE', 'end' => null, 'replace' => '    return 2;']],
    ],
]);
pad_assert($res1['errors'] !== [] && $res1['rolled_back'] === false, 'Pre-Flight abort must halt before touching disk');
pad_assert(is_file($tmp . '/mod-a/p0010-main.php') && !file_exists($tmp . '/mod-b'), 'mod-a must remain untouched on disk');
pad_assert($res1['staged_batch'] === null, 'Multi-op batch with unstageable MOVE must not emit partial staged_batch');

// 2. Non-blocking AUDIT + exact Pre-Image [NEW] delta + fresh pre-batch MAP baseline across external edits.
AuditMapDiff::rebuild($tmp, $tmp . '/_j0-temp');
@unlink($tmp . '/examples/svc.js');
file_put_contents($tmp . '/mod-a/j0010-view.js', "const preExisting = document.getElement" . "ById('old');\nconst x = 1;\n");
$eng2 = new PatcherEngine($tmp, '2026-12-15T20-00-02', $tmp . '/_j0-temp');
$newHtmlLine = "el.inner" . "HTML = '<div>bad</div>';";
$res2 = $eng2->execute([
    [
        'type' => 'PATCH',
        'path' => 'mod-a/j0010-view.js',
        'hunks' => [['start' => 'const x = 1;', 'end' => null, 'replace' => $newHtmlLine]],
    ],
]);
pad_assert($res2['errors'] === [] && $res2['rolled_back'] === false, 'AUDIT debt must NEVER block or roll back functional patches');
pad_assert($res2['warnings'] === [], 'External service removal before batch must not trigger false MAP regression');
pad_assert(str_contains($res2['read_output'], '+1 new'), 'Auto-post-patch must report +1 new issue against pre-image');
pad_assert(str_contains($res2['read_output'], '[NEW] L2 [html-in-js]'), 'Newly added html-in-js must carry [NEW] marker');

// 3. Single-file PATCH stages on anchor failure; RETRY_HUNK enforces functional MAP gate & rolls back broken_php_deps.
$eng3 = new PatcherEngine($tmp, '2026-12-15T20-00-03', $tmp . '/_j0-temp');
$res3 = $eng3->execute([
    [
        'type' => 'PATCH',
        'path' => 'mod-a/p0010-main.php',
        'hunks' => [['start' => 'MISSING_SINGLE_FILE_ANCHOR', 'end' => null, 'replace' => '    return 9;']],
    ],
]);
$batchId = (string) ($res3['staged_batch'] ?? '');
pad_assert($batchId !== '', 'Single-file PATCH anchor failure must emit staged_batch');

$eng4 = new PatcherEngine($tmp, '2026-12-15T20-00-04', $tmp . '/_j0-temp');
$brokenReq = "    require_once __DIR__ . '/missing-dep.php';\n    return 2;";
$res4 = $eng4->execute([
    [
        'type' => 'RETRY_HUNK',
        'batch_id' => $batchId,
        'path' => 'mod-a/p0010-main.php',
        'hunk' => 1,
        'hunk_def' => ['start' => '    return 1;', 'end' => null, 'replace' => $brokenReq],
    ],
]);
pad_assert($res4['rolled_back'] === true, 'RETRY_HUNK introducing broken_php_deps must roll back atomically');
pad_assert((string) file_get_contents($tmp . '/mod-a/p0010-main.php') === $origPhp, 'Rolled-back RETRY_HUNK must restore pre-image');

$nonAnchorReport = patcher_build_report_output([], $res4, null, $tmp, []);
pad_assert(!str_contains($nonAnchorReport, 'Regenerate only the failed blocks'), 'Non-anchor errors must omit anchor prompt');

$eng5 = new PatcherEngine($tmp, '2026-12-15T20-00-05', $tmp . '/_j0-temp');
$res5 = $eng5->execute([
    [
        'type' => 'RETRY_HUNK',
        'batch_id' => $batchId,
        'path' => 'mod-a/p0010-main.php',
        'hunk' => 1,
        'hunk_def' => ['start' => '    return 1;', 'end' => null, 'replace' => '    return 2;'],
    ],
]);
pad_assert($res5['errors'] === [] && $res5['touched_files'] === ['mod-a/p0010-main.php'], 'Valid RETRY_HUNK must commit after rollback');

// 4. PatcherGuard reads watched_prefixes declaratively from AuditConfig (including ai0/ai0config/ and RESOLVE entries).
AuditConfig::resetCache();
$hits = PatcherGuard::watchedHits([
    ['type' => 'RESOLVE', 'batch_id' => 'b', 'entries' => [['path' => 'ai0/ai0config/audit.json', 'hunk' => 1]]],
], $root);
pad_assert($hits === ['ai0/ai0config/audit.json'], 'PatcherGuard must detect watched_prefixes from AuditConfig');

PatcherTmp::rmTree($tmp);
echo "OK: patcher-acid-and-delta.test.php passed\n";