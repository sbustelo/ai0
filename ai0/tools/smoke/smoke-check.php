<?php
// PATH: ai0/tools/smoke/smoke-check.php
declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit('CLI only.');
}

define('J0_EXEC', true);
require_once dirname(__DIR__, 2) . '/core/ai0-boot.php';
require_once dirname(__DIR__, 2) . '/ui/ui-layout.php';
require_once dirname(__DIR__) . '/patcher/patcher-fs-util.php';
require_once dirname(__DIR__) . '/patcher/patcher-gate.php';

/** @param array<int, string> $failures */
function smoke_assert(bool $cond, string $label, array &$failures): void
{
    echo ($cond ? '[OK] ' : '[FAIL] ') . $label . "\n";
    if (!$cond) {
        $failures[] = $label;
    }
}

$failures = [];
smoke_assert(function_exists('j0_strip_order_prefix'), 'j0_strip_order_prefix loaded', $failures);
smoke_assert(j0_strip_order_prefix('h0019z-item-row') === 'item-row', 'order prefix strips 0019z-', $failures);
smoke_assert(j0_parse_entry_head('zz05-test')['order'] === 10005, 'order prefix parses zz05- as 10005', $failures);
smoke_assert(function_exists('j0_has_disabled_tag') && j0_has_disabled_tag('self--disabled'), '--disabled tag detected on self--disabled', $failures);
smoke_assert(j0_parse_entry('0010-self--disabled')['state'] === 'disabled', 'j0_parse_entry marks --disabled as disabled state', $failures);
smoke_assert(function_exists('j0_self_chain') && count(j0_self_chain(J0_DIR)) >= 1, 'j0_self_chain resolves active j0 layer stack', $failures);

$jsSources = ai0_ui_js_sources();
$cssSources = ai0_ui_css_sources();
smoke_assert($jsSources !== [], 'ai0_ui_js_sources resolved (' . count($jsSources) . ')', $failures);
smoke_assert($cssSources !== [], 'ai0_ui_css_sources resolved (' . count($cssSources) . ')', $failures);

$missing = [];
foreach (array_merge($jsSources, $cssSources) as $src) {
    if (!file_exists($src)) {
        $missing[] = $src;
    }
}
smoke_assert($missing === [], 'all UI asset sources exist on disk', $failures);
smoke_assert(PatcherFsUtil::resolvePhpCli() !== null, 'PHP CLI available for PatcherGate', $failures);
smoke_assert(PatcherGate::resolveNodeCli() !== null, 'Node CLI available for PatcherGate', $failures);

if ($failures !== []) {
    fwrite(STDERR, "\nSmoke check failed (" . count($failures) . ").\n");
    exit(1);
}
echo "\nSmoke check passed.\n";