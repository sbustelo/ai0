<?php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    define('J0_EXEC', true);
}

$root = dirname(__DIR__, 2);
require_once $root . '/ai0/tools/audit/audit-rules.php';
require_once $root . '/ai0/tools/audit/audit-map-graph.php';
require_once $root . '/ai0/tools/audit/audit-config.php';
require_once $root . '/ai0/tools/audit/audit-map-diff.php';

function l0_assert(bool $cond, string $msg): void
{
    if (!$cond) {
        fwrite(STDERR, "FAIL: {$msg}\n");
        exit(1);
    }
}

// 1. Promise swallowing flagged as fix_needed in AuditRulesHygiene.
$jsSwallow = "fetch('/x').cat" . "ch(() => {});\nfetch('/y').cat" . "ch(function() {});\n";
$resJs = AuditRules::checkFile('mod/a.js', $jsSwallow);
$rulesJs = array_column($resJs['issues'], 'rule');
l0_assert(in_array('empty-catch', $rulesJs, true), 'empty arrow and anon .catch must flag empty-catch');

// 2. Executable PHP without guard triggers php-guard; pure declarations pass cleanly.
$resPhp = AuditRules::checkFile('mod/exec.php', "<?php\necho 1;\n");
$rulesPhp = array_column($resPhp['issues'], 'rule');
l0_assert(in_array('php-guard', $rulesPhp, true), 'unguarded top-level PHP execution must flag php-guard');

$resPure = AuditRules::checkFile('mod/pure.php', "<?php\nfunction foo(): int\n{\n    return 1;\n}\n");
$rulesPure = array_column($resPure['issues'], 'rule');
l0_assert(!in_array('php-guard', $rulesPure, true), 'pure PHP declarations must pass php-guard');

// 3. Cycle detection in AuditMapGraph::findCycles().
$cycles = AuditMapGraph::findCycles([
    'a.php' => ['b.php'],
    'b.php' => ['a.php'],
    'c.php' => [],
]);
l0_assert(count($cycles) === 1, 'mutual dependency a.php <-> b.php must produce 1 cycle');

// 4. Removed service detected by AuditMapDiff::newBroken().
$before = ['project_root' => '/tmp/p', 'services' => ['svc:one' => ['a.js'], 'svc:two' => ['b.js']]];
$after = ['project_root' => '/tmp/p', 'services' => ['svc:one' => ['a.js']]];
$broken = AuditMapDiff::newBroken($before, $after);
l0_assert(count($broken) === 1 && str_contains($broken[0], 'svc:two'), 'removed service must appear in newBroken');

// 5. Declarative dogfood-bypass rules in ai0config/audit.json & 1:1 icons.json rule coverage.
AuditConfig::resetCache();
$cfg = AuditConfig::load($root, $root . '/ai0');

$phpGlob = "<?php\nif (!defined('J0_EXEC')) {\n    exit;\n}\n" . chr(36) . "f = glob(__DIR__ . '/*.php');\n";
$globRules = array_column(AuditRules::checkFile('j0/examples/demo/load.php', $phpGlob, null, '', 'j0', $cfg)['issues'], 'rule');
l0_assert(in_array('j0-raw-glob', $globRules, true), 'glob() inside j0/examples must flag j0-raw-glob');

$htmlCustomAct = '<button data-editor-action="save">Save</button>' . "\n";
$actRules = array_column(AuditRules::checkFile('j0/examples/demo/view.html', $htmlCustomAct, null, '', 'j0', $cfg)['issues'], 'rule');
l0_assert(in_array('j0-custom-action-attr', $actRules, true), 'data-*-action must flag j0-custom-action-attr');

$htmlStdAct = '<button data-j0-action="editor:save">Save</button>' . "\n";
$stdActRules = array_column(AuditRules::checkFile('j0/examples/demo/view.html', $htmlStdAct, null, '', 'j0', $cfg)['issues'], 'rule');
l0_assert(!in_array('j0-custom-action-attr', $stdActRules, true), 'data-j0-action must pass j0-custom-action-attr');

$jsGlobalMod = "'use strict';\nglobalThis.PintorStore = { ok: 1 };\n";
$modRules = array_column(AuditRules::checkFile('j0/examples/demo/store.js', $jsGlobalMod, null, '', 'j0', $cfg)['issues'], 'rule');
l0_assert(in_array('j0-global-module-fallback', $modRules, true), 'globalThis.Mod export must flag j0-global-module-fallback');

$iconsJson = json_decode((string) file_get_contents($root . '/ai0/ai0config/icons.json'), true);
$iconRules = is_array($iconsJson['audit']['rules'] ?? null) ? $iconsJson['audit']['rules'] : [];
foreach (['token_whitelists', 'scoped_patterns', 'path_boundaries', 'custom_rules'] as $group) {
    foreach ((array) ($cfg[$group] ?? []) as $r) {
        $id = (string) ($r['id'] ?? '');
        l0_assert($id !== '' && isset($iconRules[$id]), "icons.json missing audit.rules entry for '{$id}'");
    }
}

echo "OK: level0-rules.test.php passed\n";