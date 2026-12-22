<?php
// PATH: ai0/tools/patcher/patcher-engine.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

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
require_once __DIR__ . '/patcher-rollback.php';
require_once __DIR__ . '/patcher-gate.php';
require_once __DIR__ . '/patcher-preflight.php';
require_once __DIR__ . '/patcher-post-exec.php';
require_once __DIR__ . '/patcher-phonehome.php';
require_once __DIR__ . '/patcher-test-runner.php';
require_once dirname(__DIR__) . '/audit/audit-fn-diff.php';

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
        $st = [
            'ops' => $operations, 'applied' => [], 'warnings' => [], 'errors' => [],
            'dumps' => [], 'trees' => [], 'staged' => [], 'touched' => [], 'unstage' => [],
        ];
        if (PatcherPreflight::hasWriteOps($operations)) {
            $pf = PatcherPreflight::check($this->projectRoot, $this->stagingDir, $this->timestamp, $this->phpCli, $operations);
            if ($pf['errors'] !== []) {
                $st['errors'] = $pf['errors'];
                $st['staged'] = $pf['staged'];
                $this->runReadOpsOnly($operations, $st);
                return PatcherPostExec::finalize(
                    $this->projectRoot, $this->tempDir, $this->stagingDir, $this->timestamp, $operations, $st, null, []
                );
            }
        }
        return $this->commitVerifiedBatch($operations, $st);
    }

    /**
     * @param array<int, array<string, mixed>> $operations
     * @param array<string, mixed> $st
     * @return array<string, mixed>
     */
    private function commitVerifiedBatch(array $operations, array &$st): array
    {
        $beforeMap = PatcherPostExec::prepareBaseline($this->projectRoot, $this->tempDir, $operations);
        $rollback = new PatcherRollback($this->timestamp);
        foreach ($operations as $op) {
            PatcherPostExec::captureTargets($this->projectRoot, $rollback, $op, $this->timestamp);
            $this->executeSingleOp($op, $st);
        }
        PatcherGate::verifyPostWrite($this->projectRoot, $this->tempDir, $beforeMap, $st);
        $rolledBack = [];
        $preImages = [];
        if ($st['errors'] !== [] && $st['touched'] !== []) {
            $rolledBack = $rollback->restoreAll();
            $st['touched'] = [];
            AuditMapDiff::rebuild($this->projectRoot, $this->tempDir);
        } else {
            $preImages = $rollback->exportPreImages($this->projectRoot, $st['touched']);
            $rollback->cleanup();
            PatcherStagedOps::commitUnstage($this->stagingDir, $st['unstage']);
        }
        return PatcherPostExec::finalize(
            $this->projectRoot, $this->tempDir, $this->stagingDir, $this->timestamp,
            $operations, $st, $beforeMap, $rolledBack, $preImages
        );
    }

    /**
     * @param array<int, array<string, mixed>> $operations
     * @param array<string, mixed> $st
     */
    private function runReadOpsOnly(array $operations, array &$st): void
    {
        $readTypes = ['DUMP', 'TREE', 'GREP', 'MAP', 'AUDIT', 'FNBASE', 'FNDIFF'];
        foreach ($operations as $op) {
            $type = (string) ($op['type'] ?? '');
            $rel = (string) ($op['path'] ?? '');
            $scanOp = ($type === 'RETRY_HUNK' && isset($op['hunk_def']))
                ? ['type' => 'PATCH', 'path' => $rel, 'hunks' => [$op['hunk_def']]]
                : $op;
            $st['warnings'] = array_merge($st['warnings'], PatcherKatexGuard::scanOperation($scanOp));
            if (in_array($type, $readTypes, true)) {
                $res = $this->dispatchOp($type, $rel, $op, $st['dumps'], $st['trees']);
                $this->recordOutcome($type, $rel, $op, $res, $st);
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

        if ($type === 'PHONEHOME') {
            PatcherPhonehome::applyExecute($op, $st);
            return;
        }
        if ($type === 'RESOLVE' || $type === 'RETRY_HUNK') {
            $this->applyStagedOp($type, $relPath, $op, $st);
            return;
        }
        if ($type === 'TEST') {
            $tRes = PatcherTestRunner::execute(
                $this->projectRoot, $this->tempDir, $this->timestamp, $relPath,
                $op, $st['touched'], $st['trees'], $st['warnings']
            );
            $this->recordOutcome($type, $relPath !== '' ? $relPath : 'TEST', $op, $tRes, $st);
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
     * @param array<string, mixed> $st
     */
    private function applyStagedOp(string $type, string $relPath, array $op, array &$st): void
    {
        if ($type === 'RESOLVE') {
            $res = PatcherStagedOps::executeResolve($this->projectRoot, $this->stagingDir, $this->timestamp, $this->phpCli, $op);
            $st['applied'] = array_merge($st['applied'], $res['applied']);
            $st['errors'] = array_merge($st['errors'], $res['errors']);
            $st['touched'] = array_merge($st['touched'], $res['touched']);
            $st['unstage'] = array_merge($st['unstage'], $res['unstage']);
            return;
        }
        $retry = PatcherStagedOps::executeRetryHunk($this->projectRoot, $this->stagingDir, $this->timestamp, $this->phpCli, $op);
        if ($retry['ok']) {
            $st['applied'][] = $retry['message'];
            $st['touched'] = array_merge($st['touched'], $retry['touched']);
            $st['unstage'] = array_merge($st['unstage'], $retry['unstage']);
        } else {
            $st['errors'][] = ['path' => $relPath, 'reason' => $retry['message']];
        }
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
        $flags = is_array($op['flags'] ?? null) ? $op['flags'] : [];
        return match ($type) {
            'DUMP', 'TREE' => PatcherInspect::collect($this->projectRoot, $type, $relPath, $dumps, $trees, !empty($flags['optional']), $flags),
            'GREP'         => PatcherSearch::grep($this->projectRoot, $relPath, $trees),
            'MAP'          => PatcherSearch::map($this->tempDir, $relPath, $trees),
            'FNBASE'       => AuditFnDiff::captureBase($this->projectRoot, $relPath, $trees),
            'FNDIFF'       => AuditFnDiff::compare($this->projectRoot, $relPath, $trees),
            'MOVE'         => PatcherFsOps::executeMove($this->projectRoot, $relPath, (string) ($op['dest'] ?? '')),
            'DISABLE'      => PatcherFsOps::executePrefixRename($this->projectRoot, $this->timestamp, $relPath, '_', 'DISABLED'),
            'DISCARD'      => PatcherFsOps::executePrefixRename($this->projectRoot, $this->timestamp, $relPath, "_\u{1F5D1}", 'DISCARDED'),
            default        => PatcherFsOps::executeWriteOp($this->projectRoot, $this->timestamp, $this->phpCli, $relPath, $op),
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
}