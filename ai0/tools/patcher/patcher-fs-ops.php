<?php
// PATH: ai0/tools/patcher/patcher-fs-ops.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

require_once __DIR__ . '/patcher-fs-util.php';
require_once __DIR__ . '/patcher-hunk.php';

final class PatcherFsOps
{
    /** @return array{ok: bool, message: string} */
    public static function executeMove(string $projectRoot, string $srcRel, string $dstRel): array
    {
        $srcFull = PatcherFsUtil::resolveSafePath($projectRoot, $srcRel);
        $dstFull = PatcherFsUtil::resolveSafePath($projectRoot, $dstRel);

        if ($srcFull === null || $dstFull === null) {
            return ['ok' => false, 'message' => 'Invalid or blocked path in MOVE.'];
        }
        if (!file_exists($srcFull)) {
            return ['ok' => false, 'message' => 'Source path does not exist for MOVE.'];
        }
        if (file_exists($dstFull)) {
            return ['ok' => false, 'message' => "Destination already exists: {$dstRel}"];
        }

        $dstDir = dirname($dstFull);
        if (!is_dir($dstDir) && !mkdir($dstDir, 0775, true) && !is_dir($dstDir)) {
            return ['ok' => false, 'message' => 'Failed to create destination directory.'];
        }
        if (!rename($srcFull, $dstFull)) {
            return ['ok' => false, 'message' => 'Failed to execute rename() for MOVE.'];
        }
        self::flushPhpCache($srcFull);
        self::flushPhpCache($dstFull);

        return ['ok' => true, 'message' => "MOVED: {$srcRel} -> {$dstRel}"];
    }

    /** @return array{ok: bool, message: string} */
    public static function executePrefixRename(string $projectRoot, string $timestamp, string $relPath, string $prefix, string $verb): array
    {
        $fullPath = PatcherFsUtil::resolveSafePath($projectRoot, $relPath);
        if ($fullPath === null) {
            return ['ok' => false, 'message' => "Invalid or blocked path for {$verb}."];
        }
        if (!file_exists($fullPath)) {
            return ['ok' => false, 'message' => "Target does not exist for {$verb}."];
        }

        $targetPath = PatcherFsUtil::buildPrefixedPath($fullPath, $prefix, $timestamp);
        if (!rename($fullPath, $targetPath)) {
            return ['ok' => false, 'message' => "Failed to rename target with {$prefix} prefix."];
        }
        self::flushPhpCache($fullPath);
        return ['ok' => true, 'message' => "{$verb}: {$relPath} -> " . basename($targetPath)];
    }

    /**
     * @param array<string, mixed> $op
     * @return array<string, mixed>
     */
    /**
     * @param array<string, mixed> $op
     * @return array<string, mixed>
     */
    public static function executeWriteOp(string $projectRoot, string $timestamp, ?string $phpCli, string $relPath, array $op): array
    {
        $fullPath = PatcherFsUtil::resolveSafePath($projectRoot, $relPath);
        if ($fullPath === null) {
            return ['ok' => false, 'message' => 'Invalid or blocked path.'];
        }
        $existed = is_file($fullPath);
        $backupPath = null;
        if ($existed) {
            if (!function_exists('j0_backup_rotate')) {
            require_once dirname(__DIR__, 2) . '/core/ai0-boot.php';
        }
        $bak = j0_backup_rotate($fullPath, "_\u{1F4E6}", $timestamp, false);
            if ($bak === false) {
                return ['ok' => false, 'message' => 'Failed to create _📦 backup before modification.'];
            }
            $backupPath = is_string($bak) ? $bak : null;
        }

        $prep = self::prepareWriteBuffer($fullPath, $existed, $op);
        if (!$prep['ok']) {
            PatcherFsUtil::rollbackSingle($fullPath, $backupPath, $existed);
            return $prep;
        }

        $writeErr = self::commitAtomicBuffer($fullPath, (string) $prep['content'], $phpCli);
        if ($writeErr !== null) {
            PatcherFsUtil::rollbackSingle($fullPath, $backupPath, $existed);
            return ['ok' => false, 'message' => $writeErr];
        }

        self::flushPhpCache($fullPath);
        $tag = $existed ? 'UPDATED' : 'CREATED';
        return ['ok' => true, 'message' => "{$tag}: {$relPath}"];
    }

    /**
     * @param array<string, mixed> $op
     * @return array<string, mixed>
     */
    private static function prepareWriteBuffer(string $fullPath, bool $existed, array $op): array
    {
        if ($op['type'] === 'CREATE') {
            return ['ok' => true, 'content' => (string) $op['content']];
        }
        $raw = $existed ? (string) file_get_contents($fullPath) : '';
        $buffer = str_replace(["\r\n", "\r"], "\n", $raw);
        if ($op['type'] !== 'PATCH') {
            return ['ok' => true, 'content' => $buffer];
        }
        if (!$existed && $buffer === '') {
            return ['ok' => false, 'message' => 'Target file does not exist for PATCH.'];
        }
        $res = PatcherHunk::applyAll($buffer, (array) $op['hunks']);
        if (!$res['ok']) {
            return ['ok' => false, 'message' => $res['message'], 'stageable' => true, 'failed_hunk' => $res['failed_hunk']];
        }
        return ['ok' => true, 'content' => $res['content']];
    }

    private static function commitAtomicBuffer(string $fullPath, string $buffer, ?string $phpCli): ?string
    {
        $dir = dirname($fullPath);
        if (!is_dir($dir) && !mkdir($dir, 0775, true) && !is_dir($dir)) {
            return 'Failed to create target directory.';
        }
        $tmpFile = $dir . '/.__tmp_' . uniqid('', true);
        if (file_put_contents($tmpFile, $buffer) === false || !rename($tmpFile, $fullPath)) {
            @unlink($tmpFile);
            return 'Atomic disk write failed.';
        }
        return PatcherFsUtil::lintPhpFile($phpCli, $fullPath);
    }

    private static function flushPhpCache(string $absPath): void
    {
        clearstatcache(true, $absPath);
        if (str_ends_with(strtolower($absPath), '.php') && function_exists('opcache_invalidate')) {
            @opcache_invalidate($absPath, true);
        }
    }
}