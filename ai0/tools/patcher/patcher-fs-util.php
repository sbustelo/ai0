<?php
// PATH: ai0/tools/patcher/patcher-fs-util.php
declare(strict_types=1);

require_once __DIR__ . '/patcher-proc.php';
require_once __DIR__ . '/patcher-tmp.php';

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
        if (!str_ends_with(strtolower($fullPath), '.php')) {
            return null;
        }
        if ($phpCli === null) {
            return 'php -l SKIPPED: PHP CLI binary not found.';
        }
        $r = PatcherProc::run([$phpCli, '-l', $fullPath], 15);
        return $r['rc'] === 0 ? null : 'PHP syntax error: ' . trim($r['out'] . ' ' . $r['err']);
    }

    public static function lintPhpContent(?string $phpCli, string $code): ?string
    {
        if ($phpCli === null) {
            return 'php -l SKIPPED: PHP CLI binary not found.';
        }
        $tmpFile = PatcherTmp::path('lint') . '/dryrun_' . uniqid('', true) . '.php';
        if (@file_put_contents($tmpFile, $code) === false) {
            return 'php -l FAILED: unable to write temp lint file.';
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