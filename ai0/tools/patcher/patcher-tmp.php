<?php
// PATH: ai0/tools/patcher/patcher-tmp.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

final class PatcherTmp
{
    public static function cacheBase(): string
    {
        $home = rtrim(str_replace(chr(92), '/', (string) (getenv('HOME') ?: '')), '/');
        if (PHP_OS_FAMILY === 'Darwin' && $home !== '') {
            return $home . '/Library/Caches/j0';
        }
        if (PHP_OS_FAMILY === 'Windows') {
            $local = rtrim(str_replace(chr(92), '/', (string) (getenv('LOCALAPPDATA') ?: '')), '/');
            if ($local !== '') {
                return $local . '/j0/cache';
            }
        }
        $xdg = rtrim(str_replace(chr(92), '/', (string) (getenv('XDG_CACHE_HOME') ?: '')), '/');
        if ($xdg !== '') {
            return $xdg . '/j0';
        }
        if ($home !== '') {
            return $home . '/.cache/j0';
        }
        return rtrim(str_replace(chr(92), '/', sys_get_temp_dir()), '/') . '/j0-cache';
    }

    public static function path(string $sub = ''): string
    {
        $base = self::cacheBase();
        $clean = trim(str_replace(chr(92), '/', $sub), '/');
        $dir = $clean === '' ? $base : ($base . '/' . $clean);
        if (!is_dir($dir)) {
            @mkdir($dir, 0775, true);
        }
        return $dir;
    }

    public static function rmTree(string $dir): void
    {
        if (!is_dir($dir)) {
            return;
        }
        $iter = new RecursiveIteratorIterator(
            new RecursiveDirectoryIterator($dir, FilesystemIterator::SKIP_DOTS),
            RecursiveIteratorIterator::CHILD_FIRST
        );
        /** @var SplFileInfo $item */
        foreach ($iter as $item) {
            $p = $item->getPathname();
            if ($item->isDir() && !$item->isLink()) {
                @rmdir($p);
            } else {
                @unlink($p);
            }
        }
        @rmdir($dir);
    }
}