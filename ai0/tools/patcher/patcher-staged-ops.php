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
    public static function executeResolve(string $projectRoot, string $stagingDir, string $timestamp, ?string $phpCli, array $op): array
    {
        $batchId = (string) ($op['batch_id'] ?? '');
        $entries = is_array($op['entries'] ?? null) ? $op['entries'] : [];
        $batch = PatcherStaging::loadBatch($stagingDir, $batchId);
        if ($batch === null) {
            return ['applied' => [], 'errors' => [['path' => $batchId, 'reason' => "Staged batch not found or expired: {$batchId}"]]];
        }

        $byFile = [];
        foreach ($entries as $entry) {
            $byFile[(string) $entry['path']][] = $entry;
        }

        $applied = [];
        $errors = [];
        foreach ($byFile as $relPath => $fileEntries) {
            self::resolveSingleFile($projectRoot, $stagingDir, $timestamp, $phpCli, $batchId, $relPath, $fileEntries, $batch, $applied, $errors);
        }
        return ['applied' => $applied, 'errors' => $errors];
    }

    /**
     * @param array<int, array<string, mixed>> $fileEntries
     * @param array<string, mixed> $batch
     * @param array<int, string> $applied
     * @param array<int, array{path: string, reason: string}> $errors
     */
    private static function resolveSingleFile(
        string $projectRoot,
        string $stagingDir,
        string $timestamp,
        ?string $phpCli,
        string $batchId,
        string $relPath,
        array $fileEntries,
        array &$batch,
        array &$applied,
        array &$errors
    ): void {
        if (!isset($batch['files'][$relPath])) {
            $errors[] = ['path' => $relPath, 'reason' => "File not found in staged batch {$batchId}."];
            return;
        }
        $expectedHash = (string) ($batch['files'][$relPath]['sha1'] ?? '');
        if (!self::verifyFileHash($projectRoot, $relPath, $expectedHash)) {
            $errors[] = ['path' => $relPath, 'reason' => "File changed on disk since batch {$batchId} (SHA-1 mismatch). Re-issue full PATCH."];
            return;
        }

        $hunks = $batch['files'][$relPath]['hunks'];
        $errMsg = self::applyMatchOverrides($hunks, $fileEntries, $batchId);
        if ($errMsg !== null) {
            $errors[] = ['path' => $relPath, 'reason' => $errMsg];
            return;
        }

        $res = PatcherFsOps::executeWriteOp($projectRoot, $timestamp, $phpCli, $relPath, ['type' => 'PATCH', 'path' => $relPath, 'hunks' => $hunks]);
        if ($res['ok']) {
            $applied[] = $res['message'] . " (resolved {$batchId})";
            PatcherStaging::removeFile($stagingDir, $batchId, $relPath);
            return;
        }
        $batch['files'][$relPath]['hunks'] = $hunks;
        PatcherStaging::saveBatch($stagingDir, $batchId, $projectRoot, $batch['files']);
        $errors[] = ['path' => $relPath, 'reason' => $res['message']];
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
     * @return array{ok: bool, message: string}
     */
    public static function executeRetryHunk(string $projectRoot, string $stagingDir, string $timestamp, ?string $phpCli, array $op): array
    {
        $batchId = (string) ($op['batch_id'] ?? '');
        $relPath = (string) ($op['path'] ?? '');
        $hunkNum = (int) ($op['hunk'] ?? 0);
        $hunkDef = is_array($op['hunk_def'] ?? null) ? $op['hunk_def'] : null;

        $batch = PatcherStaging::loadBatch($stagingDir, $batchId);
        if ($batch === null) {
            return ['ok' => false, 'message' => "Staged batch not found or expired: {$batchId}"];
        }
        if (!isset($batch['files'][$relPath])) {
            return ['ok' => false, 'message' => "File not found in staged batch {$batchId}."];
        }
        $hIdx = $hunkNum - 1;
        if ($hunkDef === null || !isset($batch['files'][$relPath]['hunks'][$hIdx])) {
            return ['ok' => false, 'message' => "Hunk #{$hunkNum} does not exist in staged batch {$batchId}."];
        }

        $fullPath = PatcherFsUtil::resolveSafePath($projectRoot, $relPath);
        $curHash = $fullPath !== null ? PatcherStaging::hashFile($fullPath) : null;
        $expectedHash = (string) ($batch['files'][$relPath]['sha1'] ?? '');
        if ($curHash === null || $curHash !== $expectedHash) {
            return ['ok' => false, 'message' => "File changed on disk since batch {$batchId} (SHA-1 mismatch). Re-issue full PATCH."];
        }

        $hunks = $batch['files'][$relPath]['hunks'];
        $hunks[$hIdx] = $hunkDef;

        $res = PatcherFsOps::executeWriteOp($projectRoot, $timestamp, $phpCli, $relPath, ['type' => 'PATCH', 'path' => $relPath, 'hunks' => $hunks]);
        if ($res['ok']) {
            PatcherStaging::removeFile($stagingDir, $batchId, $relPath);
            return ['ok' => true, 'message' => $res['message'] . " (retried {$batchId} #{$hunkNum})"];
        }

        $batch['files'][$relPath]['hunks'] = $hunks;
        PatcherStaging::saveBatch($stagingDir, $batchId, $projectRoot, $batch['files']);
        return ['ok' => false, 'message' => $res['message']];
    }
}