<?php
// PATH: ai0/tools/patcher/patcher-staging.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

final class PatcherStaging
{
    private const MAX_BATCHES = 10;
    private const TTL_SECONDS = 86400;

    /**
     * Computes deterministic SHA-1 over LF-normalized file contents.
     */
    public static function hashFile(string $fullPath): ?string
    {
        if (!is_file($fullPath) || !is_readable($fullPath)) {
            return null;
        }
        $raw = (string) @file_get_contents($fullPath);
        return sha1(str_replace(["\r\n", "\r"], "\n", $raw));
    }

    /**
     * Saves or updates staged failed PATCH files for a batch and enforces TTL + cap pruning.
     *
     * @param array<string, array{sha1: string, hunks: array<int, array<string, mixed>>, failed_hunk: int}> $files
     */
    public static function saveBatch(string $stagingDir, string $batchId, string $projectRoot, array $files): bool
    {
        if ($files === [] || !self::isValidBatchId($batchId)) {
            return false;
        }
        if (!is_dir($stagingDir) && !@mkdir($stagingDir, 0775, true) && !is_dir($stagingDir)) {
            return false;
        }

        $payload = [
            'batch_id'     => $batchId,
            'project_root' => rtrim(str_replace(chr(92), '/', $projectRoot), '/'),
            'created_at'   => time(),
            'files'        => $files,
        ];

        $target = rtrim($stagingDir, '/') . '/' . $batchId . '.json';
        $tmp = rtrim($stagingDir, '/') . '/.__stage_' . uniqid('', true);
        $json = json_encode($payload, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE) . "\n";
        if (@file_put_contents($tmp, $json) === false || !@rename($tmp, $target)) {
            @unlink($tmp);
            return false;
        }

        self::prune($stagingDir);
        return true;
    }

    /**
     * Loads a staged batch if it exists and has not expired.
     *
     * @return array{batch_id: string, project_root: string, created_at: int, files: array<string, array<string, mixed>>}|null
     */
    public static function loadBatch(string $stagingDir, string $batchId): ?array
    {
        if (!self::isValidBatchId($batchId)) {
            return null;
        }
        $file = rtrim($stagingDir, '/') . '/' . $batchId . '.json';
        if (!is_file($file) || !is_readable($file)) {
            return null;
        }
        $decoded = json_decode((string) @file_get_contents($file), true);
        if (!is_array($decoded) || !isset($decoded['files']) || !is_array($decoded['files'])) {
            return null;
        }
        $createdAt = (int) ($decoded['created_at'] ?? (int) @filemtime($file));
        if ((time() - $createdAt) > self::TTL_SECONDS) {
            @unlink($file);
            return null;
        }
        return $decoded;
    }

    /**
     * Removes a resolved file from a staged batch and deletes the batch JSON when empty.
     */
    public static function removeFile(string $stagingDir, string $batchId, string $relPath): void
    {
        $batch = self::loadBatch($stagingDir, $batchId);
        if ($batch === null || !isset($batch['files'][$relPath])) {
            return;
        }
        unset($batch['files'][$relPath]);
        $file = rtrim($stagingDir, '/') . '/' . $batchId . '.json';
        if ($batch['files'] === []) {
            @unlink($file);
            return;
        }
        self::saveBatch($stagingDir, $batchId, (string) ($batch['project_root'] ?? ''), $batch['files']);
    }

    /**
     * Enforces 24h TTL and maximum batch cap so _j0-temp never accumulates stale staging files.
     */
    public static function prune(string $stagingDir): void
    {
        if (!is_dir($stagingDir)) {
            return;
        }
        $entries = @scandir($stagingDir);
        if (!is_array($entries)) {
            return;
        }

        $now = time();
        $active = [];
        foreach ($entries as $entry) {
            if (!str_ends_with($entry, '.json') || str_starts_with($entry, '.')) {
                continue;
            }
            $abs = rtrim($stagingDir, '/') . '/' . $entry;
            if (!is_file($abs)) {
                continue;
            }
            $mtime = (int) @filemtime($abs);
            if (($now - $mtime) > self::TTL_SECONDS) {
                @unlink($abs);
                continue;
            }
            $active[$abs] = $mtime;
        }

        if (count($active) > self::MAX_BATCHES) {
            arsort($active, SORT_NUMERIC);
            $excess = array_slice(array_keys($active), self::MAX_BATCHES);
            foreach ($excess as $oldFile) {
                @unlink($oldFile);
            }
        }
    }

    private static function isValidBatchId(string $batchId): bool
    {
        return preg_match('/^[A-Za-z0-9._-]{4,64}\z/', $batchId) === 1;
    }
}