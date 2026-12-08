<?php
// PATH: ai0/tools/patcher/patcher-staged-sim.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

require_once __DIR__ . '/patcher-staging.php';
require_once __DIR__ . '/patcher-fs-util.php';
require_once __DIR__ . '/patcher-hunk.php';

final class PatcherStagedSim
{
    /**
     * Simulates RESOLVE or RETRY_HUNK in memory without modifying disk or staging files.
     *
     * @param array<string, mixed> $op
     * @return array{applied: array<int, string>, errors: array<int, array{path: string, reason: string}>}
     */
    /**
     * @param array<string, mixed> $op
     * @return array{applied: array<int, string>, errors: array<int, array{path: string, reason: string}>}
     */
    public static function simulate(string $projectRoot, string $stagingDir, array $op): array
    {
        $type = (string) ($op['type'] ?? '');
        $batchId = (string) ($op['batch_id'] ?? '');
        $batch = PatcherStaging::loadBatch($stagingDir, $batchId);
        if ($batch === null) {
            return ['applied' => [], 'errors' => [['path' => $batchId, 'reason' => "Staged batch not found or expired: {$batchId}"]]];
        }

        $built = $type === 'RETRY_HUNK'
            ? self::buildRetryTarget($batch, $batchId, $op)
            : self::buildResolveTargets($batch, $batchId, (array) ($op['entries'] ?? []));
        if ($built['error'] !== null) {
            return ['applied' => [], 'errors' => [$built['error']]];
        }

        $applied = [];
        $errors = [];
        foreach ($built['targets'] as $relPath => $hunks) {
            self::simulateFile($projectRoot, $batchId, $type, $relPath, $hunks, $batch, $applied, $errors);
        }
        return ['applied' => $applied, 'errors' => $errors];
    }

    /**
     * @param array<string, mixed> $batch
     * @param array<string, mixed> $op
     * @return array{targets: array<string, array<int, array<string, mixed>>>, error: array{path: string, reason: string}|null}
     */
    private static function buildRetryTarget(array $batch, string $batchId, array $op): array
    {
        $rel = (string) ($op['path'] ?? '');
        $hIdx = ((int) ($op['hunk'] ?? 0)) - 1;
        if (!isset($batch['files'][$rel]['hunks'][$hIdx])) {
            return ['targets' => [], 'error' => ['path' => $rel, 'reason' => "Hunk #{$op['hunk']} not found in staged batch {$batchId}."]];
        }
        $hunks = $batch['files'][$rel]['hunks'];
        $hunks[$hIdx] = $op['hunk_def'];
        return ['targets' => [$rel => $hunks], 'error' => null];
    }

    /**
     * @param array<string, mixed> $batch
     * @param array<int, array<string, mixed>> $entries
     * @return array{targets: array<string, array<int, array<string, mixed>>>, error: array{path: string, reason: string}|null}
     */
    private static function buildResolveTargets(array $batch, string $batchId, array $entries): array
    {
        $targets = [];
        foreach ($entries as $fe) {
            $rel = (string) $fe['path'];
            if (!isset($targets[$rel])) {
                if (!isset($batch['files'][$rel])) {
                    return ['targets' => [], 'error' => ['path' => $rel, 'reason' => "File not found in staged batch {$batchId}."]];
                }
                $targets[$rel] = $batch['files'][$rel]['hunks'];
            }
            $hIdx = ((int) $fe['hunk']) - 1;
            if (!isset($targets[$rel][$hIdx])) {
                return ['targets' => [], 'error' => ['path' => $rel, 'reason' => "Hunk #{$fe['hunk']} not found in staged batch {$batchId}."]];
            }
            if ((int) ($fe['start_match'] ?? 0) > 0) {
                $targets[$rel][$hIdx]['start_match'] = (int) $fe['start_match'];
            }
            if ((int) ($fe['end_match'] ?? 0) > 0) {
                $targets[$rel][$hIdx]['end_match'] = (int) $fe['end_match'];
            }
        }
        return ['targets' => $targets, 'error' => null];
    }

    /**
     * @param array<int, array<string, mixed>> $hunks
     * @param array<string, mixed> $batch
     * @param array<int, string> $applied
     * @param array<int, array{path: string, reason: string}> $errors
     */
    private static function simulateFile(
        string $projectRoot,
        string $batchId,
        string $type,
        string $relPath,
        array $hunks,
        array $batch,
        array &$applied,
        array &$errors
    ): void {
        $fullPath = PatcherFsUtil::resolveSafePath($projectRoot, $relPath);
        $curHash = $fullPath !== null ? PatcherStaging::hashFile($fullPath) : null;
        $expectedHash = (string) ($batch['files'][$relPath]['sha1'] ?? '');
        if ($fullPath === null || $curHash === null || $curHash !== $expectedHash) {
            $errors[] = ['path' => $relPath, 'reason' => "File changed on disk since batch {$batchId} (SHA-1 mismatch)."];
            return;
        }
        $buffer = str_replace(["\r\n", "\r"], "\n", (string) file_get_contents($fullPath));
        $res = PatcherHunk::applyAll($buffer, $hunks);
        if (!$res['ok']) {
            $errors[] = ['path' => $relPath, 'reason' => $res['message']];
            return;
        }
        $applied[] = "DRY-RUN {$type}: {$relPath} (" . strlen($res['content']) . ' bytes)';
    }
}