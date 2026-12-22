<?php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    define('J0_EXEC', true);
}

$root = dirname(__DIR__, 2);
require_once $root . '/ai0/tools/audit/audit-config.php';
require_once $root . '/ai0/tools/audit/audit-rules-project.php';

function cfg_assert(bool $cond, string $msg): void
{
    if (!$cond) {
        fwrite(STDERR, "FAIL: {$msg}\n");
        exit(1);
    }
}

// 1. Real repository cascade loads compat, profiles, IPAX whitelist, and local rules.
AuditConfig::resetCache();
$repoCfg = AuditConfig::load($root, $root . '/ai0');
cfg_assert(count((array) $repoCfg['compat_rules']) >= 15, 'compat-universal.json must load universal rules');
cfg_assert(in_array('ai0/tools/audit/', (array) $repoCfg['watched_prefixes'], true), 'Root audit.json must merge watched_prefixes');
cfg_assert(AuditConfig::activeLayers($repoCfg, 'universal') === ['general'], 'universal profile must activate general only');
cfg_assert(AuditConfig::activeLayers($repoCfg, 'strict-ui') === ['general', 'principles'], 'strict-ui profile must activate general + principles');
cfg_assert(AuditConfig::activeLayers($repoCfg, 'j0') === ['general', 'principles', 'project'], 'j0 profile must activate all 3 layers');

// 2. Deterministic hash ignores associative key order and changes on rule mutation.
$h1 = AuditConfig::hash(['b' => 2, 'a' => ['y' => 1, 'x' => 0]]);
$h2 = AuditConfig::hash(['a' => ['x' => 0, 'y' => 1], 'b' => 2]);
$h3 = AuditConfig::hash(['a' => ['x' => 0, 'y' => 9], 'b' => 2]);
cfg_assert($h1 === $h2, 'AuditConfig::hash must be key-order deterministic');
cfg_assert($h1 !== $h3, 'AuditConfig::hash must change when config changes');

// 3. Cascade override precedence: project/_ai0config > project/ai0config > ai0/ai0config.
$tmp = rtrim(sys_get_temp_dir(), '/') . '/ai0_cfg_' . uniqid('', true);
mkdir($tmp . '/ai0config', 0775, true);
mkdir($tmp . '/_ai0config', 0775, true);
$baseProj = [
    'php_guard' => ['constants' => ['APP_EXEC']],
    'custom_rules' => [
        ['id' => 'demo-ban', 'ext' => ['js'], 'pattern' => 'badCall\\(', 'severity' => 'fix_needed', 'message' => 'v1'],
    ],
];
$overProj = [
    'custom_rules' => [
        ['id' => 'demo-ban', 'ext' => ['js'], 'pattern' => 'badCall\\(', 'severity' => 'warning', 'message' => 'v2'],
    ],
];
file_put_contents($tmp . '/ai0config/audit.json', (string) json_encode($baseProj));
file_put_contents($tmp . '/_ai0config/audit.json', (string) json_encode($overProj));
AuditConfig::resetCache();
$tmpCfg = AuditConfig::load($tmp, $root . '/ai0');
cfg_assert(in_array('APP_EXEC', (array) $tmpCfg['php_guard']['constants'], true), 'Project php_guard constants must union with defaults');
$demoRule = null;
foreach ((array) $tmpCfg['custom_rules'] as $r) {
    if (($r['id'] ?? '') === 'demo-ban') {
        $demoRule = $r;
    }
}
cfg_assert(is_array($demoRule) && ($demoRule['severity'] ?? '') === 'warning', '_ai0config must override ai0config rule by id');
@unlink($tmp . '/ai0config/audit.json');
@unlink($tmp . '/_ai0config/audit.json');
@rmdir($tmp . '/ai0config');
@rmdir($tmp . '/_ai0config');
@rmdir($tmp);

// 4. Declarative Layer 3 evaluator: token_whitelists, scoped_patterns, path_boundaries, custom_rules.
final class ProjectTestSink
{
    /** @var array<int, string> */
    public array $out = [];

    public function add(string $rule): void
    {
        $this->out[] = $rule;
    }
}

/** @param array<int, string> $lines @param array<string, mixed> $cfg @return array<int, string> */
function cfg_collect(string $path, string $ext, array $lines, array $cfg, string $profile): array
{
    $sink = new ProjectTestSink();
    AuditRulesProject::check($path, $ext, $lines, $cfg, $profile, [$sink, 'add']);
    return $sink->out;
}

$badTok = 'color: var(' . '--ipax-this-' . 'bogus);';
$goodTok = 'color: var(' . '--ipax-this-' . 'paper);';
$badTokHits = cfg_collect('j0/ui/btn.css', 'css', [$badTok], $repoCfg, 'j0');
cfg_assert(in_array('ipax-this-whitelist', $badTokHits, true), 'Unapproved --ipax-this-* token must fail');
cfg_assert(cfg_collect('j0/ui/btn.css', 'css', [$goodTok], $repoCfg, 'j0') === [], 'Approved token must pass');

$lvlLeak = 'color: var(' . '--ipax-0-' . 'ink);';
$lvlHits = cfg_collect('j0/ui/btn.css', 'css', [$lvlLeak], $repoCfg, 'j0');
cfg_assert(in_array('ipax-level-leak', $lvlHits, true), 'Direct --ipax-0-* read in component CSS must fail');
cfg_assert(cfg_collect('j0/ui/tokens.css', 'css', [$lvlLeak], $repoCfg, 'j0') === [], 'tokens.css must allow level read');

$depLeak = chr(36) . 'x = ' . 'ai0_' . 'helper();';
$depHits = cfg_collect('j0/core/a.php', 'php', [$depLeak], $repoCfg, 'j0');
cfg_assert(in_array('j0-dep-leak', $depHits, true), 'ai0 ref inside j0/ must flag j0-dep-leak');
cfg_assert(cfg_collect('ai0/src/a.php', 'php', [$depLeak], $repoCfg, 'j0') === [], 'ai0 ref outside j0/ must pass');

$legacyCss = '.' . 'j0ui-btn { color: inherit; }';
$legacyComment = '/* .' . 'j0ui-btn ignored in comment */';
$legacyHits = cfg_collect('ai0/src/a.css', 'css', [$legacyCss], $repoCfg, 'j0');
cfg_assert(in_array('legacy-j0ui', $legacyHits, true), 'Legacy j0ui class must flag legacy-j0ui');
cfg_assert(cfg_collect('ai0/src/a.css', 'css', [$legacyComment], $repoCfg, 'j0') === [], 'Commented legacy id ignored');

// 5. Profile gating: universal and strict-ui skip Layer 3 rules.
$allBad = [$badTok, $lvlLeak, $legacyCss];
cfg_assert(cfg_collect('j0/ui/btn.css', 'css', $allBad, $repoCfg, 'universal') === [], 'universal skips Layer 3');
cfg_assert(cfg_collect('j0/ui/btn.css', 'css', $allBad, $repoCfg, 'strict-ui') === [], 'strict-ui skips Layer 3');

echo "OK: audit-config-and-project.test.php passed\n";