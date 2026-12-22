<?php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    define('J0_EXEC', true);
}

$root = dirname(__DIR__, 2);
require_once $root . '/ai0/tools/patcher/patcher-parser.php';
require_once $root . '/ai0/tools/patcher/patcher-engine.php';
require_once $root . '/ai0/tools/audit/audit-test-orphans.php';

function l0c_assert(bool $cond, string $msg): void
{
    if (!$cond) {
        fwrite(STDERR, "FAIL: {$msg}\n");
        exit(1);
    }
}

// 1. Real repo module-mirror resolution: j0/src/0100-vfs--io -> j0/tests/0100-vfs/*.test.mjs.
$resVfs = PatcherTestResolve::resolve($root, 'j0/src/0100-vfs--io');
l0c_assert($resVfs['error'] === null, 'resolving j0/src/0100-vfs--io must succeed');
l0c_assert(count($resVfs['files']) >= 15, 'must discover j0/tests/0100-vfs mirror test files');
l0c_assert($resVfs['missing'] === [], '0100-vfs--io must map to existing 0100-vfs mirror');

// 2. Parse and execute a passing === TEST on a temp fixture project (both tests/ and _tests/).
$tmp = rtrim(sys_get_temp_dir(), '/') . '/ai0_l0c_' . uniqid('', true);
mkdir($tmp . '/src/0200-alpha', 0775, true);
mkdir($tmp . '/src/0300-nomirror', 0775, true);
mkdir($tmp . '/tests/0200-alpha', 0775, true);
mkdir($tmp . '/_tests/0200-alpha', 0775, true);
mkdir($tmp . '/tests/0999-ghost', 0775, true);

file_put_contents($tmp . '/j0.build.json', json_encode([
    'tiers' => ['order' => ['public', 'god']],
    'tests' => ['full_suite_triggers' => ['core/missing-file.php']],
]));
file_put_contents($tmp . '/src/0200-alpha/p0010-alpha.php', "<?php\nif (!defined('J0_EXEC')) { exit; }\nfunction alpha_val(): int { return 7; }\n");
file_put_contents($tmp . '/tests/0200-alpha/alpha.test.php', "<?php\ndefine('J0_EXEC', true);\nrequire_once dirname(__DIR__, 2) . '/src/0200-alpha/p0010-alpha.php';\nif (alpha_val() !== 7) { exit(1); }\n");
file_put_contents($tmp . '/_tests/0200-alpha/local.test.php', "<?php\nif (2 + 2 !== 4) { exit(1); }\n");

$passOps = PatcherParser::parse("=== TEST src/0200-alpha\n")['operations'];
$eng = new PatcherEngine($tmp, '2026-12-13T12-00-00', $tmp . '/_j0-temp');
$okOut = $eng->execute($passOps);
l0c_assert($okOut['errors'] === [], 'passing mirror suite (tests/ + _tests/) must succeed');
l0c_assert(str_contains((string) $okOut['read_output'], 'pass:2 fail:0'), 'both tests/ and _tests/ must execute');

// 3. Missing mirror reporting.
$noMirrorOut = $eng->execute(PatcherParser::parse("=== TEST src/0300-nomirror\n")['operations']);
l0c_assert(str_contains((string) $noMirrorOut['read_output'], '[NO MIRROR SUITE] src/0300-nomirror'), 'missing mirror must be reported');

// 4. Failing deterministic test in a mutation batch triggers rollback + saves _j0-temp/failed-tests/ snapshot.
$badBatch = implode("\n", [
    '===' . ' PATCH src/0200-alpha/p0010-alpha.php',
    '=OLD',
    'function alpha_val(): int { return 7; }',
    '=NEW',
    'function alpha_val(): int { return 99; }',
    '===' . ' END',
    '===' . ' TEST src/0200-alpha',
]);
$engFail = new PatcherEngine($tmp, '2026-12-13T12-05-00', $tmp . '/_j0-temp');
$failOut = $engFail->execute(PatcherParser::parse($badBatch)['operations']);
l0c_assert($failOut['errors'] !== [] && $failOut['rolled_back'] === true, 'red fast test must roll back batch');
$diskAfter = (string) file_get_contents($tmp . '/src/0200-alpha/p0010-alpha.php');
l0c_assert(str_contains($diskAfter, 'return 7;'), 'working tree file must be restored to pre-batch state');
$snapFile = $tmp . '/_j0-temp/failed-tests/2026-12-13T12-05-00/files/src/0200-alpha/p0010-alpha.php';
l0c_assert(is_file($snapFile) && str_contains((string) file_get_contents($snapFile), 'return 99;'), 'failed batch snapshot must be saved in _j0-temp');

// 5. Orphan test mirror & stale manifest trigger detection.
$orphans = AuditTestOrphans::scan($tmp);
l0c_assert(count($orphans) === 2, 'must detect both orphan tests/0999-ghost and stale full_suite_triggers path');

PatcherTmp::rmTree($tmp);
echo "OK: level0-test-runner.test.php passed\n";