<?php
// PATH: ai0/tools/patcher/patcher-post-exec.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

require_once __DIR__ . '/patcher-staging.php';
require_once __DIR__ . '/patcher-inspect.php';
require_once __DIR__ . '/patcher-guard.php';
require_once __DIR__ . '/patcher-history.php';
require_once dirname(__DIR__) . '/audit/audit-runner.php';
require_once dirname(__DIR__) . '/audit/audit-map-diff.php';

final class PatcherPostExec
{
    /** @param array<string, mixed> $op */
    public static function captureTargets(
        string $projectRoot,
        PatcherRollback $rollback,
        array $op,
        string $timestamp = ''
    ): void {
        $type = (string) ($op['type'] ?? '');
        foreach (self::opTargetPaths($op) as $rel) {
            $full = $rel !== '' ? PatcherFsUtil::resolveSafePath($projectRoot, $rel) : null;
            if ($full === null) {
                continue;
            }
            $rollback->capture($full);
            if ($type === 'DISABLE' || $type === 'DISCARD') {
                $pfx = $type === 'DISABLE' ? '_' : "_\u{1F5D1}";
                $rollback->capture(PatcherFsUtil::buildPrefixedPath($full, $pfx, $timestamp));
            }
        }
    }

    /**
     * @param array<string, mixed> $op
     * @return array<int, string>
     */
    private static function opTargetPaths(array $op): array
    {
        $type = (string) ($op['type'] ?? '');
        if (!in_array($type, ['CREATE', 'PATCH', 'MOVE', 'DISABLE', 'DISCARD', 'RESOLVE', 'RETRY_HUNK'], true)) {
            return [];
        }
        $rels = [(string) ($op['path'] ?? ''), (string) ($op['dest'] ?? '')];
        foreach ((array) ($op['entries'] ?? []) as $entry) {
            if (is_array($entry) && isset($entry['path'])) {
                $rels[] = (string) $entry['path'];
            }
        }
        return $rels;
    }

    /**
     * @param array<int, array<string, mixed>> $operations
     * @return array<string, mixed>|null
     */
    public static function prepareBaseline(string $projectRoot, string $tempDir, array $operations): ?array
    {
        $norm = rtrim(str_replace(chr(92), '/', $projectRoot), '/');
        foreach ($operations as $op) {
            if (!PatcherHistory::isReadOp((string) ($op['type'] ?? ''))) {
                AuditMapDiff::rebuild($norm, $tempDir);
                return AuditMapDiff::snapshot($tempDir);
            }
        }
        return AuditMapDiff::snapshot($tempDir);
    }

    /**
     * @param array<int, array<string, mixed>> $operations
     * @param array<string, mixed> $st
     * @param array<string, mixed>|null $beforeMap
     * @param array<int, string> $rolledBack
     * @param array<string, array{kind: string, content: string}> $preImages
     * @return array<string, mixed>
     */
    public static function finalize(
        string $projectRoot,
        string $tempDir,
        string $stagingDir,
        string $timestamp,
        array $operations,
        array $st,
        ?array $beforeMap,
        array $rolledBack,
        array $preImages = []
    ): array {
        $hasStaged = $st['staged'] !== []
            && PatcherStaging::saveBatch($stagingDir, $timestamp, $projectRoot, $st['staged']);
        $touched = array_values(array_unique((array) $st['touched']));
        if ($touched !== []) {
            PatcherDumpSession::invalidatePaths($tempDir, $touched);
        }
        $churn = self::recordPostDiagnostics($projectRoot, $tempDir, $touched, $beforeMap, $preImages, $st);
        $applied = $rolledBack !== [] ? self::keepReadLinesOnly((array) $st['applied']) : (array) $st['applied'];
        $readOut = PatcherInspect::formatOutput($projectRoot, (array) $st['dumps'], (array) $st['trees'], $tempDir);
        return [
            'timestamp'         => $timestamp,
            'applied'           => $applied,
            'warnings'          => $st['warnings'],
            'errors'            => $st['errors'],
            'staged_batch'      => $hasStaged ? $timestamp : null,
            'staged_files'      => array_keys((array) $st['staged']),
            'touched_files'     => $touched,
            'rolled_back'       => $rolledBack !== [],
            'rolled_back_files' => $rolledBack,
            'flags'             => ['tooling' => PatcherGuard::watchedHits($operations, $projectRoot), 'churn' => $churn],
            'read_output'       => $readOut,
        ];
    }

    /**
     * @param array<int, string> $touched
     * @param array<string, mixed>|null $beforeMap
     * @param array<string, array{kind: string, content: string}> $preImages
     * @param array<string, mixed> $st
     * @return array<int, string>
     */
    private static function recordPostDiagnostics(
        string $root,
        string $temp,
        array $touched,
        ?array $beforeMap,
        array $preImages,
        array &$st
    ): array {
        $churn = PatcherHistory::recentChurn($temp, $touched);
        if ($churn !== []) {
            $st['warnings'][] = 'High recent churn on touched files: ' . implode(', ', $churn);
        }
        $reg = $touched !== [] ? AuditMapDiff::checkRegressions($root, $temp, $beforeMap) : '';
        if ($reg !== '') {
            array_unshift($st['trees'], $reg);
        }
        self::appendAutoAudit($root, $temp, $touched, true, 'auto-post-patch', $st['trees'], $preImages);
        $dumpPaths = array_values(array_unique((array) $st['dumps']));
        self::appendAutoAudit($root, $temp, $dumpPaths, false, 'auto-on-dump', $st['trees']);
        return $churn;
    }

    /**
     * @param array<int, string> $lines
     * @return array<int, string>
     */
    private static function keepReadLinesOnly(array $lines): array
    {
        $kept = [];
        foreach ($lines as $line) {
            $head = strtoupper(strtok((string) $line, ': ') ?: '');
            if (PatcherHistory::isReadOp($head)) {
                $kept[] = (string) $line;
            }
        }
        return $kept;
    }

    /**
     * @param array<int, string> $relPaths
     * @param array<int, string> $trees
     * @param array<string, array{kind: string, content: string}> $preImages
     */
    private static function appendAutoAudit(
        string $root,
        string $temp,
        array $relPaths,
        bool $full,
        string $label,
        array &$trees,
        array $preImages = []
    ): void {
        if ($relPaths === []) {
            return;
        }
        $aud = AuditRunner::auditFiles($root, $temp, $relPaths, $full, $label, null, $preImages);
        if (!$aud['ok'] || $aud['report'] === '') {
            return;
        }
        $hasFix = !str_contains($aud['summary'], 'fix:0');
        $hasNew = str_contains($aud['report'], '[NEW]');
        if ($label === 'auto-on-dump' && !$hasFix) {
            return;
        }
        if ($label === 'auto-post-patch' && !$hasFix && !$hasNew) {
            $trees[] = 'AUDIT: ok (fix:0, new:0)';
            return;
        }
        $trees[] = $aud['report'];
    }
}