<?php
// PATH: ai0/tools/patcher/patcher-engine.php
declare(strict_types=1);

if (function_exists('j0_use')) {
    j0_use('fs-io');
}
require_once __DIR__ . '/patcher-katex-guard.php';
require_once __DIR__ . '/patcher-staging.php';
require_once __DIR__ . '/patcher-fs-ops.php';
require_once __DIR__ . '/patcher-inspect.php';
require_once __DIR__ . '/patcher-search.php';
require_once __DIR__ . '/patcher-staged-ops.php';
require_once __DIR__ . '/patcher-dryrun.php';
require_once __DIR__ . '/patcher-guard.php';
require_once __DIR__ . '/patcher-rollback.php';
require_once __DIR__ . '/patcher-gate.php';
require_once __DIR__ . '/patcher-history.php';
require_once dirname(__DIR__) . '/audit/audit-runner.php';
require_once dirname(__DIR__) . '/audit/audit-map-diff.php';

final class PatcherEngine
{
    private string $projectRoot;
    private string $timestamp;
    private ?string $phpCli;
    private string $stagingDir;
    private string $tempDir;

    public function __construct(string $projectRoot, ?string $timestamp = null, ?string $tempDir = null)
    {
        $this->projectRoot = rtrim($projectRoot, '/');
        $this->timestamp = $timestamp ?? date('Y-m-d\TH-i-s');
        $this->phpCli = PatcherFsUtil::resolvePhpCli();
        $cleanTemp = ($tempDir !== null && trim($tempDir) !== '')
            ? rtrim(str_replace(chr(92), '/', $tempDir), '/')
            : ($this->projectRoot . '/_j0-temp');
        $this->tempDir = $cleanTemp;
        $this->stagingDir = $cleanTemp . '/patcher-staging';
    }

    /**
     * @param array<int, array<string, mixed>> $operations
     * @return array<string, mixed>
     */
    public function dryRun(array $operations): array
    {
        return PatcherDryRun::run($this->projectRoot, $this->stagingDir, $this->tempDir, $this->timestamp, $this->phpCli, $operations);
    }

    /**
     * @param array<int, array<string, mixed>> $operations
     * @return array<string, mixed>
     */
    public function execute(array $operations): array
    {
        $beforeMap = AuditMapDiff::snapshot($this->tempDir);
        $rollback = new PatcherRollback($this->timestamp);
        $st = ['applied' => [], 'warnings' => [], 'errors' => [], 'dumps' => [], 'trees' => [], 'staged' => [], 'touched' => []];
        foreach ($operations as $op) {
            $this->captureRollbackTargets($rollback, $op);
            $this->executeSingleOp($op, $st);
        }

        $gateErrors = PatcherGate::lintTouched($this->projectRoot, $st['touched']);
        $rolledBack = [];
        if ($gateErrors !== []) {
            $st['errors'] = array_merge($st['errors'], $gateErrors);
            $rolledBack = $rollback->restoreAll();
            $st['touched'] = [];
        } else {
            $rollback->cleanup();
        }

        $stagedId = ($st['staged'] !== [] && PatcherStaging::saveBatch($this->stagingDir, $this->timestamp, $this->projectRoot, $st['staged']))
            ? $this->timestamp
            : null;

        $reg = $st['touched'] !== [] ? AuditMapDiff::checkRegressions($this->projectRoot, $this->tempDir, $beforeMap) : '';
        if ($reg !== '') {
            array_unshift($st['trees'], $reg);
        }
        $this->appendAutoAudit($st['touched'], true, 'auto-post-patch', $st['trees']);
        $this->appendAutoAudit(array_values($st['dumps']), false, 'auto-on-dump', $st['trees']);

        return [
            'timestamp'         => $this->timestamp,
            'applied'           => $st['applied'],
            'warnings'          => $st['warnings'],
            'errors'            => $st['errors'],
            'staged_batch'      => $stagedId,
            'staged_files'      => array_keys($st['staged']),
            'rolled_back'       => $rolledBack !== [],
            'rolled_back_files' => $rolledBack,
            'flags'             => [
                'tooling' => PatcherGuard::watchedHits($operations),
                'churn'   => PatcherHistory::recentChurn($this->tempDir, $st['touched']),
            ],
            'read_output'       => PatcherInspect::formatOutput($this->projectRoot, $st['dumps'], $st['trees']),
        ];
    }

    /** @param array<string, mixed> $op */
    private function captureRollbackTargets(PatcherRollback $rollback, array $op): void
    {
        $type = (string) ($op['type'] ?? '');
        if (!in_array($type, ['CREATE', 'PATCH', 'MOVE', 'DISABLE', 'DISCARD'], true)) {
            return;
        }
        foreach ([(string) ($op['path'] ?? ''), (string) ($op['dest'] ?? '')] as $rel) {
            $full = $rel !== '' ? PatcherFsUtil::resolveSafePath($this->projectRoot, $rel) : null;
            if ($full !== null) {
                $rollback->capture($full);
            }
        }
    }

    /**
     * @param array<string, mixed> $op
     * @param array<string, mixed> $st
     */
    private function executeSingleOp(array $op, array &$st): void
    {
        $type = (string) ($op['type'] ?? '');
        $relPath = (string) ($op['path'] ?? '');
        $scanOp = ($type === 'RETRY_HUNK' && isset($op['hunk_def']))
            ? ['type' => 'PATCH', 'path' => $relPath, 'hunks' => [$op['hunk_def']]]
            : $op;
        $st['warnings'] = array_merge($st['warnings'], PatcherKatexGuard::scanOperation($scanOp));

        if ($type === 'RESOLVE') {
            $resBatch = PatcherStagedOps::executeResolve($this->projectRoot, $this->stagingDir, $this->timestamp, $this->phpCli, $op);
            $st['applied'] = array_merge($st['applied'], $resBatch['applied']);
            $st['errors'] = array_merge($st['errors'], $resBatch['errors']);
            return;
        }
        if ($type === 'RETRY_HUNK') {
            $resRetry = PatcherStagedOps::executeRetryHunk($this->projectRoot, $this->stagingDir, $this->timestamp, $this->phpCli, $op);
            if ($resRetry['ok']) {
                $st['applied'][] = $resRetry['message'];
            } else {
                $st['errors'][] = ['path' => $relPath, 'reason' => $resRetry['message']];
            }
            return;
        }

        if ($type === 'MAP' && $st['touched'] !== []) {
            AuditMapDiff::rebuild($this->projectRoot, $this->tempDir);
        }
        $res = $this->dispatchOp($type, $relPath, $op, $st['dumps'], $st['trees']);
        $this->recordOutcome($type, $relPath, $op, $res, $st);
    }

    /**
     * @param array<string, mixed> $op
     * @param array<string, string> $dumps
     * @param array<int, string> $trees
     * @return array<string, mixed>
     */
    private function dispatchOp(string $type, string $relPath, array $op, array &$dumps, array &$trees): array
    {
        if ($type === 'AUDIT') {
            $aud = AuditRunner::run($this->projectRoot, $this->tempDir, $relPath);
            if ($aud['ok'] && $aud['report'] !== '') {
                $trees[] = $aud['report'];
            }
            return ['ok' => $aud['ok'], 'message' => $aud['summary']];
        }
        if ($type === 'DUMP' || $type === 'TREE') {
            return PatcherInspect::collect($this->projectRoot, $type, $relPath, $dumps, $trees);
        }
        if ($type === 'GREP') {
            return PatcherSearch::grep($this->projectRoot, $relPath, $trees);
        }
        if ($type === 'MAP') {
            return PatcherSearch::map($this->tempDir, $relPath, $trees);
        }
        return match ($type) {
            'MOVE'    => PatcherFsOps::executeMove($this->projectRoot, $relPath, (string) ($op['dest'] ?? '')),
            'DISABLE' => PatcherFsOps::executePrefixRename($this->projectRoot, $this->timestamp, $relPath, '_', 'DISABLED'),
            'DISCARD' => PatcherFsOps::executePrefixRename($this->projectRoot, $this->timestamp, $relPath, "_\u{1F5D1}", 'DISCARDED'),
            default   => PatcherFsOps::executeWriteOp($this->projectRoot, $this->timestamp, $this->phpCli, $relPath, $op),
        };
    }

    /**
     * @param array<string, mixed> $op
     * @param array<string, mixed> $res
     * @param array<string, mixed> $st
     */
    private function recordOutcome(string $type, string $relPath, array $op, array $res, array &$st): void
    {
        if ($res['ok']) {
            $st['applied'][] = $res['message'];
            if (in_array($type, ['CREATE', 'PATCH', 'DISABLE', 'DISCARD'], true)) {
                $st['touched'][] = $relPath;
            } elseif ($type === 'MOVE') {
                $st['touched'][] = (string) ($op['dest'] ?? '');
            }
            return;
        }
        $st['errors'][] = ['path' => $relPath, 'reason' => $res['message']];
        if ($type !== 'PATCH' || empty($res['stageable'])) {
            return;
        }
        $fullPath = PatcherFsUtil::resolveSafePath($this->projectRoot, $relPath);
        $sha1 = $fullPath !== null ? PatcherStaging::hashFile($fullPath) : null;
        if ($sha1 !== null) {
            $st['staged'][$relPath] = ['sha1' => $sha1, 'hunks' => $op['hunks'], 'failed_hunk' => (int) ($res['failed_hunk'] ?? 1)];
        }
    }

    /**
     * @param array<int, string> $relPaths
     * @param array<int, string> $trees
     */
    private function appendAutoAudit(array $relPaths, bool $forceFull, string $label, array &$trees): void
    {
        if ($relPaths === []) {
            return;
        }
        $aud = AuditRunner::auditFiles($this->projectRoot, $this->tempDir, $relPaths, $forceFull, $label);
        if ($aud['ok'] && $aud['report'] !== '') {
            $trees[] = $aud['report'];
        }
    }
}