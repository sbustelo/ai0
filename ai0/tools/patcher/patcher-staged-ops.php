<?php
// PATH: ai0/tools/patcher/patcher-staged-ops.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

require_once __DIR__ . '/patcher-staging.php';
require_once __DIR__ . '/patcher-fs-ops.php';

final class PatcherStagedOps
{
    /**
     * @param array<string, mixed> $op
     * @return array{applied: array<int, string>, errors: array<int, array{path: string, reason: string}>}
     */
    /**
     * @param array<string, mixed> $op
     * @return array{applied: array<int, string>, errors: array<int, array{path: string, reason: string}>}
     */
    public static function executeResolve(
        string $projectRoot,
        string $stagingDir,
        string $timestamp,
        ?string $phpCli,
        array $op
    ): array {
        $batchId = (string) ($op['batch_id'] ?? '');
        $entries = is_array($op['entries'] ?? null) ? $op['entries'] : [];
        $batch = PatcherStaging::loadBatch($stagingDir, $batchId);
        if ($batch === null) {
            $err = ['path' => $batchId, 'reason' => "Staged batch not found or expired: {$batchId}"];
            return ['applied' => [], 'errors' => [$err], 'touched' => [], 'unstage' => []];
        }
        $byFile = [];
        foreach ($entries as $entry) {
            $byFile[(string) $entry['path']][] = $entry;
        }
        $out = ['applied' => [], 'errors' => [], 'touched' => [], 'unstage' => []];
        $ctx = [
            'root' => $projectRoot, 'staging' => $stagingDir,
            'ts' => $timestamp, 'phpCli' => $phpCli, 'batchId' => $batchId,
        ];
        foreach ($byFile as $relPath => $fileEntries) {
            self::resolveSingleFile($ctx, $relPath, $fileEntries, $batch, $out);
        }
        return $out;
    }

    /**
     * @param array<string, mixed> $ctx
     * @param array<int, array<string, mixed>> $fileEntries
     * @param array<string, mixed> $batch
     * @param array<string, mixed> $out
     */
    private static function resolveSingleFile(
        array $ctx,
        string $relPath,
        array $fileEntries,
        array &$batch,
        array &$out
    ): void {
        $batchId = (string) $ctx['batchId'];
        if (!isset($batch['files'][$relPath])) {
            $out['errors'][] = ['path' => $relPath, 'reason' => "File not found in staged batch {$batchId}."];
            return;
        }
        $expectedHash = (string) ($batch['files'][$relPath]['sha1'] ?? '');
        if (!self::verifyFileHash((string) $ctx['root'], $relPath, $expectedHash)) {
            $msg = "File changed on disk since batch {$batchId} (SHA-1 mismatch). Re-issue full PATCH.";
            $out['errors'][] = ['path' => $relPath, 'reason' => $msg];
            return;
        }
        $hunks = $batch['files'][$relPath]['hunks'];
        $errMsg = self::applyMatchOverrides($hunks, $fileEntries, $batchId);
        if ($errMsg !== null) {
            $out['errors'][] = ['path' => $relPath, 'reason' => $errMsg];
            return;
        }
        $op = ['type' => 'PATCH', 'path' => $relPath, 'hunks' => $hunks];
        $res = PatcherFsOps::executeWriteOp((string) $ctx['root'], (string) $ctx['ts'], $ctx['phpCli'], $relPath, $op);
        if ($res['ok']) {
            $out['applied'][] = $res['message'] . " (resolved {$batchId})";
            $out['touched'][] = $relPath;
            $out['unstage'][] = ['batch' => $batchId, 'path' => $relPath];
            return;
        }
        $batch['files'][$relPath]['hunks'] = $hunks;
        PatcherStaging::saveBatch((string) $ctx['staging'], $batchId, (string) $ctx['root'], $batch['files']);
        $out['errors'][] = ['path' => $relPath, 'reason' => $res['message']];
    }

    private static function verifyFileHash(string $projectRoot, string $relPath, string $expectedHash): bool
    {
        $fullPath = PatcherFsUtil::resolveSafePath($projectRoot, $relPath);
        $curHash = $fullPath !== null ? PatcherStaging::hashFile($fullPath) : null;
        return $curHash !== null && $curHash === $expectedHash;
    }

    /**
     * @param array<int, array<string, mixed>> $hunks
     * @param array<int, array<string, mixed>> $fileEntries
     */
    private static function applyMatchOverrides(array &$hunks, array $fileEntries, string $batchId): ?string
    {
        foreach ($fileEntries as $fe) {
            $hIdx = ((int) $fe['hunk']) - 1;
            if (!isset($hunks[$hIdx])) {
                return "Hunk #{$fe['hunk']} does not exist in staged batch {$batchId}.";
            }
            if ((int) ($fe['start_match'] ?? 0) > 0) {
                $hunks[$hIdx]['start_match'] = (int) $fe['start_match'];
            }
            if ((int) ($fe['end_match'] ?? 0) > 0) {
                $hunks[$hIdx]['end_match'] = (int) $fe['end_match'];
            }
        }
        return null;
    }

    /**
     * @param array<string, mixed> $op
     * @return array{ok: bool, message: string, touched: array<int, string>, unstage: array<int, array{batch: string, path: string}>}
     */
    public static function executeRetryHunk(
        string $projectRoot,
        string $stagingDir,
        string $timestamp,
        ?string $phpCli,
        array $op
    ): array {
        $fail = ['ok' => false, 'message' => '', 'touched' => [], 'unstage' => []];
        $batchId = (string) ($op['batch_id'] ?? '');
        $relPath = (string) ($op['path'] ?? '');
        $hunkNum = (int) ($op['hunk'] ?? 0);
        $hunkDef = is_array($op['hunk_def'] ?? null) ? $op['hunk_def'] : null;
        $batch = PatcherStaging::loadBatch($stagingDir, $batchId);
        if ($batch === null || !isset($batch['files'][$relPath])) {
            $msg = $batch === null ? "Staged batch not found or expired: {$batchId}" : "File not found in staged batch {$batchId}.";
            return array_replace($fail, ['message' => $msg]);
        }
        $hIdx = $hunkNum - 1;
        if ($hunkDef === null || !isset($batch['files'][$relPath]['hunks'][$hIdx])) {
            return array_replace($fail, ['message' => "Hunk #{$hunkNum} does not exist in staged batch {$batchId}."]);
        }
        $expected = (string) ($batch['files'][$relPath]['sha1'] ?? '');
        if (!self::verifyFileHash($projectRoot, $relPath, $expected)) {
            $msg = "File changed on disk since batch {$batchId} (SHA-1 mismatch). Re-issue full PATCH.";
            return array_replace($fail, ['message' => $msg]);
        }
        $hunks = $batch['files'][$relPath]['hunks'];
        $hunks[$hIdx] = $hunkDef;
        $patchOp = ['type' => 'PATCH', 'path' => $relPath, 'hunks' => $hunks];
        $res = PatcherFsOps::executeWriteOp($projectRoot, $timestamp, $phpCli, $relPath, $patchOp);
        if ($res['ok']) {
            return [
                'ok' => true, 'message' => $res['message'] . " (retried {$batchId} #{$hunkNum})",
                'touched' => [$relPath], 'unstage' => [['batch' => $batchId, 'path' => $relPath]],
            ];
        }
        $batch['files'][$relPath]['hunks'] = $hunks;
        PatcherStaging::saveBatch($stagingDir, $batchId, $projectRoot, $batch['files']);
        return array_replace($fail, ['message' => $res['message']]);
    }

    /** @param array<int, array{batch: string, path: string}> $items */
    public static function commitUnstage(string $stagingDir, array $items): void
    {
        foreach ($items as $item) {
            PatcherStaging::removeFile($stagingDir, (string) $item['batch'], (string) $item['path']);
        }
    }
}