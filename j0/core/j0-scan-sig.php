<?php
// PATH: j0/core/j0-scan-sig.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

if (!function_exists('j0_scan_files')) {
    require_once __DIR__ . '/j0-scan.php';
}

if (!function_exists('j0_dir_max_mtime')) {
    /**
     * @param array<int, string> $extensions
     * @param array<int, string> $ignorePrefixes
     * @param array<int, string> $excludePaths
     */
    function j0_dir_max_mtime(
        string $dir,
        array $extensions = [],
        array $ignorePrefixes = ['_', '.'],
        array $excludePaths = []
    ): int {
        $max = 0;
        foreach (j0_scan_files($dir, $extensions, $ignorePrefixes, $excludePaths) as $file) {
            $mtime = (int) @filemtime($file);
            if ($mtime > $max) {
                $max = $mtime;
            }
        }
        return $max;
    }
}

if (!function_exists('j0_dir_signature')) {
    /**
     * Computes a deterministic content-tree fingerprint (path + mtime + size) so
     * added, modified, renamed, or deleted files always invalidate dependent caches.
     *
     * @param array<int, string> $extensions
     * @param array<int, string> $ignorePrefixes
     * @param array<int, string> $excludePaths
     */
    function j0_dir_signature(
        string $dir,
        array $extensions = [],
        array $ignorePrefixes = ['_', '.'],
        array $excludePaths = []
    ): string {
        $files = j0_scan_files($dir, $extensions, $ignorePrefixes, $excludePaths);
        if ($files === []) {
            return sha1('empty');
        }

        $entries = [];
        foreach ($files as $file) {
            $mtime = (int) @filemtime($file);
            $size = (int) @filesize($file);
            $entries[] = $file . '|' . $mtime . '|' . $size;
        }

        return sha1(implode("\n", $entries));
    }
}