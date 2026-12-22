<?php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    define('J0_EXEC', true);
}

$root = dirname(__DIR__, 2);
require_once $root . '/ai0/tools/audit/audit-config.php';
require_once $root . '/ai0/tools/audit/audit-rules.php';

function b2_assert(bool $cond, string $msg): void
{
    if (!$cond) {
        fwrite(STDERR, "FAIL: {$msg}\n");
        exit(1);
    }
}

$cfg = AuditConfig::load($root, $root . '/ai0');

// 1. 3-layer separation on CSS across universal, strict-ui, and j0 profiles.
$cssSample = implode("\n", [
    '@' . 'layer base {}',
    '.a { color: #ff0000 !important; }',
    '.b { color: var(' . '--ipax-this-' . 'bogus); }',
]) . "\n";

$resUniv = AuditRules::checkFile('j0/ui/btn.css', $cssSample, null, '', 'universal', $cfg);
$univRules = array_column($resUniv['issues'], 'rule');
b2_assert(in_array('compat-bleed', $univRules, true), 'universal must enforce compat-bleed');
b2_assert(!in_array('css-important', $univRules, true), 'universal must skip Layer 2 css-important');
b2_assert(!in_array('ipax-this-whitelist', $univRules, true), 'universal must skip Layer 3 token whitelist');
b2_assert($resUniv['layer_counts']['general'] >= 1, 'universal must count general issues');
b2_assert($resUniv['layer_counts']['principles'] === 0, 'universal must have 0 principles issues');
b2_assert($resUniv['layer_counts']['project'] === 0, 'universal must have 0 project issues');

$resStrict = AuditRules::checkFile('j0/ui/btn.css', $cssSample, null, '', 'strict-ui', $cfg);
$strictRules = array_column($resStrict['issues'], 'rule');
b2_assert(in_array('css-important', $strictRules, true), 'strict-ui must enforce Layer 2 css-important');
b2_assert(in_array('css-hardcoded-color', $strictRules, true), 'strict-ui must enforce Layer 2 css-hardcoded-color');
b2_assert(!in_array('ipax-this-whitelist', $strictRules, true), 'strict-ui must skip Layer 3');

$resJ0 = AuditRules::checkFile('j0/ui/btn.css', $cssSample, null, '', 'j0', $cfg);
$j0Rules = array_column($resJ0['issues'], 'rule');
b2_assert(in_array('ipax-this-whitelist', $j0Rules, true), 'j0 must enforce Layer 3 token whitelist');
b2_assert($resJ0['layer_counts']['project'] >= 1, 'j0 must count project issues');

// 2. --bleed tag opts out of compat-bleed cleanly.
$resBleed = AuditRules::checkFile('j0/ui/btn--bleed.css', '@' . "layer base {}\n", null, '', 'universal', $cfg);
$bleedRules = array_column($resBleed['issues'], 'rule');
b2_assert(!in_array('compat-bleed', $bleedRules, true), '--bleed path must opt out of compat-bleed');

// 3. js-mutation-observer belongs to Layer 2 (principles).
$jsObs = "'use strict';\nconst o = new " . 'Mutation' . "Observer(() => {});\n";
$obsUniv = array_column(AuditRules::checkFile('app/a.js', $jsObs, null, '', 'universal', $cfg)['issues'], 'rule');
$obsStrict = array_column(AuditRules::checkFile('app/a.js', $jsObs, null, '', 'strict-ui', $cfg)['issues'], 'rule');
b2_assert(!in_array('js-mutation-observer', $obsUniv, true), 'universal must skip js-mutation-observer');
b2_assert(in_array('js-mutation-observer', $obsStrict, true), 'strict-ui must flag js-mutation-observer');

// 4. .env and .json secret scanning (Layer 1 general).
$envLeak = "APP_ENV=prod\nAPI_" . "KEY=supersecretvalue123\n";
$envRes = AuditRules::checkFile('.env', $envLeak, null, '', 'universal', $cfg);
b2_assert(in_array('sec-secret-leak', array_column($envRes['issues'], 'rule'), true), '.env secret must flag sec-secret-leak');

$jsonLeak = '{"token": "sk_' . 'live_' . '1234567890abcdef123456"}' . "\n";
$jsonRes = AuditRules::checkFile('cfg/app.json', $jsonLeak, null, '', 'universal', $cfg);
b2_assert(in_array('sec-secret-leak', array_column($jsonRes['issues'], 'rule'), true), '.json secret must flag sec-secret-leak');

// 5. css_root_selectors exempts [data-ipax blocks from css-rule-size.
$decls = [];
for ($i = 1; $i <= 32; $i++) {
    $decls[] = "    --v-{$i}: {$i}px;";
}
$ipaxRootCss = "[data-ipax=\"surface:paper\"] {\n" . implode("\n", $decls) . "\n}\n";
$rootRes = AuditRules::checkFile('j0/ui/theme.css', $ipaxRootCss, null, '', 'j0', $cfg);
b2_assert(!in_array('css-rule-size', array_column($rootRes['issues'], 'rule'), true), '[data-ipax root must be exempt from css-rule-size');

// 6. AST php-guard wired end-to-end with custom constants from AuditConfig.
$wpCfg = $cfg;
$wpCfg['php_guard']['constants'][] = 'ABSPATH';
$wpCode = "<?php\nif (!defined('ABSPATH')) {\n    exit;\n}\necho 'ok';\n";
$wpRes = AuditRules::checkFile('wp/mod.php', $wpCode, null, '', 'strict-ui', $wpCfg);
b2_assert(!in_array('php-guard', array_column($wpRes['issues'], 'rule'), true), 'custom ABSPATH guard must pass AST php-guard');

echo "OK: audit-b2-layers.test.php passed\n";