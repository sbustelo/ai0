<?php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

require_once __DIR__ . '/patcher-proc.php';
require_once __DIR__ . '/patcher-runtime.php';
require_once __DIR__ . '/patcher-fs-util.php';
require_once __DIR__ . '/patcher-test-resolve.php';

final class PatcherTestRunner
{
    /**
     * Simulates `=== TEST [path]` during dry-run without executing binaries.
     *
     * @param array<string, mixed> $op
     * @param array<int, string> $trees
     * @return array{ok: bool, message: string}
     */
    public static function simulate(string $projectRoot, string $targetSpec, array $op, array &$trees): array
    {
        $res = PatcherTestResolve::resolve($projectRoot, $targetSpec);
        if ($res['error'] !== null) {
            return ['ok' => false, 'message' => $res['error']];
        }
        $cnt = count($res['files']);
        $label = $targetSpec !== '' ? $targetSpec : 'all';
        $lines = ["// ========== DRY-RUN TEST ({$label}): {$cnt} test file(s) =========="];
        foreach ($res['files'] as $f) {
            $lines[] = '  ' . $f;
        }
        foreach ($res['missing'] as $m) {
            $lines[] = '  [NO MIRROR SUITE] ' . $m;
        }
        $trees[] = implode("\n", $lines);
        return ['ok' => true, 'message' => "DRY-RUN TEST ({$label}): {$cnt} file(s)"];
    }

    /**
     * Executes resolved PHP and Node test files via fixed runtime capabilities.
     *
     * @param array<string, mixed> $op
     * @param array<int, string> $touched
     * @param array<int, string> $trees
     * @param array<int, string> $warnings
     * @return array{ok: bool, message: string}
     */
    public static function execute(
        string $projectRoot, string $tempDir, string $timestamp, string $targetSpec,
        array $op, array $touched, array &$trees, array &$warnings
    ): array {
        $res = PatcherTestResolve::resolve($projectRoot, $targetSpec, $touched);
        if ($res['error'] !== null) {
            return ['ok' => false, 'message' => $res['error']];
        }
        $label = $targetSpec !== '' ? $targetSpec : ($touched !== [] ? 'touched' : 'all');
        $phpTests = array_values(array_filter($res['files'], static fn(string $r): bool => str_ends_with(strtolower($r), '.php')));
        $jsTests = array_values(array_filter($res['files'], static fn(string $r): bool => !str_ends_with(strtolower($r), '.php')));
        $report = ["// ========== TEST REPORT ({$label}) =========="];
        $st = ['pass' => 0, 'fail' => 0, 'skip' => 0, 'timedOut' => false];
        self::runPhpSuite($projectRoot, $phpTests, $st, $report);
        self::runJsSuite($projectRoot, $jsTests, $st, $report);
        foreach ($res['missing'] as $m) {
            $report[] = "  [NO MIRROR SUITE] {$m}";
        }
        foreach ($res['hints'] as $h) {
            $report[] = '  ' . $h;
        }
        $summary = "TEST ({$label}): pass:{$st['pass']} fail:{$st['fail']} skip:{$st['skip']} missing_mirrors:" . count($res['missing']);
        array_splice($report, 1, 0, [$summary]);
        $trees[] = implode("\n", $report);
        if ($st['fail'] === 0) {
            return ['ok' => true, 'message' => $summary];
        }
        $flags = is_array($op['flags'] ?? null) ? $op['flags'] : [];
        if (!empty($flags['slow']) || !empty($flags['no-rollback']) || $st['timedOut']) {
            $warnings[] = $summary . ' (non-rollback policy: slow/timed-out suite)';
            return ['ok' => true, 'message' => $summary . ' [WARN-ONLY]'];
        }
        if ($touched !== []) {
            $snap = PatcherTestResolve::saveFailureSnapshot($projectRoot, $tempDir, $timestamp, $touched, implode("\n", $report));
            $summary .= " (diagnostic snapshot: {$snap})";
        }
        return ['ok' => false, 'message' => $summary];
    }

    /**
     * @param array<int, string> $phpTests
     * @param array<int, string> $report
     */
    /**
     * @param array<int, string> $phpTests
     * @param array{pass: int, fail: int, skip: int, timedOut: bool} $st
     * @param array<int, string> $report
     */
    private static function runPhpSuite(string $root, array $phpTests, array &$st, array &$report): void
    {
        if ($phpTests === []) {
            return;
        }
        $cap = Ai0Runtime::probe('runtime.php');
        if (!$cap['enabled'] || $cap['status'] === 'missing') {
            $st['skip'] += count($phpTests);
            $report[] = '  [SKIP PHP] ' . ($cap['reason'] ?: 'runtime.php unavailable');
            return;
        }
        if ($cap['status'] !== 'active') {
            $st['fail'] += count($phpTests);
            $report[] = '  [BROKEN runtime.php] ' . $cap['reason'];
            return;
        }
        foreach ($phpTests as $rel) {
            $r = PatcherProc::run([$cap['path'], $root . '/' . $rel], 20, $root);
            if ($r['rc'] === 0) {
                $st['pass']++;
                $report[] = "  [PASS] {$rel}";
            } else {
                $st['fail']++;
                $st['timedOut'] = $st['timedOut'] || $r['timed_out'];
                $out = trim($r['err'] . "\n" . $r['out']);
                $report[] = "  [FAIL] {$rel} (rc={$r['rc']})" . ($out !== '' ? "\n    " . str_replace("\n", "\n    ", $out) : '');
            }
        }
    }

    /**
     * @param array<int, string> $jsTests
     * @param array{pass: int, fail: int, skip: int, timedOut: bool} $st
     * @param array<int, string> $report
     */
    private static function runJsSuite(string $root, array $jsTests, array &$st, array &$report): void
    {
        if ($jsTests === []) {
            return;
        }
        $cap = Ai0Runtime::probe('runtime.node');
        if (!$cap['enabled'] || $cap['status'] === 'missing') {
            $st['skip'] += count($jsTests);
            $report[] = '  [SKIP JS] ' . ($cap['reason'] ?: 'runtime.node unavailable');
            return;
        }
        if ($cap['status'] !== 'active') {
            $st['fail'] += count($jsTests);
            $report[] = '  [BROKEN runtime.node] ' . $cap['reason'];
            return;
        }
        $absArgs = array_map(static fn(string $rel): string => $root . '/' . $rel, $jsTests);
        $r = PatcherProc::run(array_merge([$cap['path'], '--test'], $absArgs), 30, $root);
        if ($r['rc'] === 0) {
            $st['pass'] += count($jsTests);
            $report[] = '  [PASS JS] ' . count($jsTests) . ' file(s) via node --test';
            return;
        }
        $st['fail']++;
        $st['timedOut'] = $st['timedOut'] || $r['timed_out'];
        $tail = array_slice(preg_split('/\r?\n/', trim($r['err'] . "\n" . $r['out'])) ?: [], -12);
        $report[] = '  [FAIL JS] node --test (rc=' . $r['rc'] . ")\n    " . implode("\n    ", $tail);
    }
}