<?php
// PATH: ai0/tools/patcher/patcher-fs-util.php
declare(strict_types=1);

final class PatcherFsUtil
{
    public static function resolveSafePath(string $projectRoot, string $relPath): ?string
    {
        $clean = ltrim(str_replace(chr(92), '/', $relPath), '/');
        if ($clean === '' || str_contains($clean, '..')) {
            return null;
        }
        $firstSegment = explode('/', $clean)[0];
        if (in_array($firstSegment, ['.git', 'node_modules', 'vendor'], true)) {
            return null;
        }
        return $projectRoot . '/' . $clean;
    }

    public static function buildPrefixedPath(string $fullPath, string $prefix, string $timestamp): string
    {
        $dir = dirname($fullPath);
        $base = basename($fullPath);
        $candidate = "{$dir}/{$prefix}{$base}";
        if (file_exists($candidate)) {
            $info = pathinfo($fullPath);
            $ext = isset($info['extension']) && $info['extension'] !== '' ? ('.' . $info['extension']) : '';
            return "{$dir}/{$prefix}{$info['filename']}_{$timestamp}{$ext}";
        }
        return $candidate;
    }

    public static function rollbackSingle(string $fullPath, ?string $backupPath, bool $existed): void
    {
        if ($existed && $backupPath !== null && is_file($backupPath)) {
            copy($backupPath, $fullPath);
            unlink($backupPath);
        } elseif (!$existed && is_file($fullPath)) {
            unlink($fullPath);
        }
    }

    public static function lintPhpFile(?string $phpCli, string $fullPath): ?string
    {
        if ($phpCli === null || !str_ends_with(strtolower($fullPath), '.php')) {
            return null;
        }
        $lintOut = [];
        $lintCode = 0;
        exec(escapeshellarg($phpCli) . ' -l ' . escapeshellarg($fullPath) . ' 2>&1', $lintOut, $lintCode);
        if ($lintCode !== 0) {
            return 'PHP syntax error: ' . implode(' ', $lintOut);
        }
        return null;
    }

    public static function lintPhpContent(?string $phpCli, string $code): ?string
    {
        if ($phpCli === null) {
            return null;
        }
        $tmpFile = rtrim(sys_get_temp_dir(), '/\\') . '/ai0_dryrun_' . uniqid('', true) . '.php';
        if (@file_put_contents($tmpFile, $code) === false) {
            return null;
        }
        $err = self::lintPhpFile($phpCli, $tmpFile);
        @unlink($tmpFile);
        return $err;
    }

    public static function resolvePhpCli(): ?string
    {
        $candidates = [
            str_replace('/sbin/php-fpm', '/bin/php', PHP_BINARY),
            '/opt/homebrew/bin/php',
            '/usr/local/bin/php',
            '/usr/bin/php',
        ];
        foreach ($candidates as $bin) {
            if (is_string($bin) && is_executable($bin) && !str_ends_with($bin, 'php-fpm')) {
                return $bin;
            }
        }
        return null;
    }
}