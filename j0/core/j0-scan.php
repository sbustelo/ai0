<?php
// PATH: j0/core/j0-scan.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

if (!function_exists('j0_scan_accept_entry')) {
    /**
     * @param array<int, string> $ignorePrefixes
     * @param array<string, bool> $visitedReal
     */
    function j0_scan_accept_entry(SplFileInfo $current, array $ignorePrefixes, array &$visitedReal): bool
    {
        if (j0_scan_is_excluded_name($current->getFilename(), $ignorePrefixes)) {
            return false;
        }
        if ($current->isDir()) {
            $real = $current->getRealPath();
            if ($real === false || isset($visitedReal[$real])) {
                return false;
            }
            $visitedReal[$real] = true;
        }
        return true;
    }
}

if (!function_exists('j0_scan_is_excluded_name')) {
    /** @param array<int, string> $ignorePrefixes */
    function j0_scan_is_excluded_name(string $name, array $ignorePrefixes): bool
    {
        foreach ($ignorePrefixes as $prefix) {
            if ($prefix !== '' && str_starts_with($name, $prefix)) {
                return true;
            }
        }
        if (function_exists('j0_has_disabled_tag') && j0_has_disabled_tag($name)) {
            return true;
        }
        if (defined('J0_SIMULATE_CORE') && J0_SIMULATE_CORE === true) {
            return preg_match('/--(?:plus|pro|god)/i', $name) === 1;
        }
        return false;
    }
}

if (!function_exists('j0_scan_sort_tree')) {
    /** @param array<int, string> $files */
    function j0_scan_sort_tree(array &$files, int $prefixLen): void
    {
        usort($files, static function (string $a, string $b) use ($prefixLen): int {
            $segA = explode('/', substr($a, $prefixLen));
            $segB = explode('/', substr($b, $prefixLen));
            $limit = min(count($segA), count($segB));
            for ($i = 0; $i < $limit; $i++) {
                $cmp = strnatcasecmp($segA[$i], $segB[$i]);
                if ($cmp !== 0) {
                    return $cmp;
                }
            }
            return count($segA) <=> count($segB);
        });
    }
}

if (!function_exists('j0_scan_match_leaf')) {
    /**
     * @param array<int, string> $extFilter
     * @param array<string, bool> $excludedLookup
     */
    function j0_scan_match_leaf(SplFileInfo $file, array $extFilter, array $excludedLookup): ?string
    {
        if (!$file->isFile()) {
            return null;
        }
        if ($extFilter !== [] && !in_array(strtolower($file->getExtension()), $extFilter, true)) {
            return null;
        }
        $normPath = str_replace(chr(92), '/', $file->getPathname());
        if (isset($excludedLookup[$normPath])) {
            return null;
        }
        return $normPath;
    }
}

if (!function_exists('j0_scan_normalize_excludes')) {
    /**
     * @param array<int, string> $excludePaths
     * @return array<string, bool>
     */
    function j0_scan_normalize_excludes(array $excludePaths): array
    {
        $bs = chr(92);
        $lookup = [];
        foreach ($excludePaths as $ex) {
            $normEx = rtrim(str_replace($bs, '/', (string) $ex), '/');
            if ($normEx !== '') {
                $lookup[$normEx] = true;
            }
        }
        return $lookup;
    }
}

if (!function_exists('j0_scan_files')) {
    /**
     * @param array<int, string> $extensions
     * @param array<int, string> $ignorePrefixes
     * @param array<int, string> $excludePaths
     * @return array<int, string>
     */
    function j0_scan_files(
        string $dir,
        array $extensions = [],
        array $ignorePrefixes = ['_', '.'],
        array $excludePaths = [],
        string $sortMode = 'tree'
    ): array {
        if (!is_dir($dir)) {
            return [];
        }
        $normRoot = rtrim(str_replace(chr(92), '/', $dir), '/');
        $excludedLookup = j0_scan_normalize_excludes($excludePaths);
        $rootReal = realpath($normRoot);
        $visitedReal = $rootReal !== false ? [$rootReal => true] : [];
        $extFilter = array_map(static fn(string $e): string => strtolower(ltrim($e, '.')), $extensions);

        $dirIter = new RecursiveDirectoryIterator($normRoot, FilesystemIterator::SKIP_DOTS | FilesystemIterator::FOLLOW_SYMLINKS);
        $filterIter = new RecursiveCallbackFilterIterator(
            $dirIter,
            static fn(SplFileInfo $c): bool => j0_scan_accept_entry($c, $ignorePrefixes, $visitedReal)
        );

        $files = [];
        /** @var SplFileInfo $file */
        foreach (new RecursiveIteratorIterator($filterIter, RecursiveIteratorIterator::LEAVES_ONLY) as $file) {
            $hit = j0_scan_match_leaf($file, $extFilter, $excludedLookup);
            if ($hit !== null) {
                $files[] = $hit;
            }
        }

        if ($sortMode === 'flat') {
            sort($files, SORT_NATURAL);
        } else {
            j0_scan_sort_tree($files, strlen($normRoot) + 1);
        }
        return $files;
    }
}

require_once __DIR__ . '/j0-scan-sig.php';