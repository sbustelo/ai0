<?php
// PATH: ai0/tools/purge/purge-manager.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

final class PurgeManager
{
    private const PROTECTED_DIRS = ['.git', 'node_modules', 'vendor'];

    /**
     * @param array<string, mixed> $prefixCfg
     * @return array<string, array<int, array{rel: string, marker: string}>>
     */
    public static function scan(string $projectRoot, array $prefixCfg, string $scopeRel = ''): array
    {
        $rootClean = rtrim($projectRoot, '/');
        $scanBase = $scopeRel !== '' ? $rootClean . '/' . trim($scopeRel, '/') : $rootClean;
        $groups = ['discard' => [], 'backup' => [], 'disabled' => [], 'os_junk' => []];
        if (!is_dir($scanBase)) {
            return $groups;
        }

        $baseLen = strlen($rootClean) + 1;
        $bs = chr(92);
        /** @var SplFileInfo $item */
        foreach (self::createScanIterator($scanBase) as $item) {
            $abs = str_replace($bs, '/', $item->getPathname());
            $rel = substr($abs, $baseLen) . ($item->isDir() ? '/' : '');
            $parentRel = dirname(rtrim($rel, '/'));
            $insideTemp = $parentRel !== '.' && j0_is_temp_path($parentRel);
            $classified = j0_classify_purge_item($item->getFilename(), $prefixCfg, $insideTemp);
            if ($classified !== null) {
                $groups[$classified['bucket']][] = ['rel' => $rel, 'marker' => $classified['marker']];
            }
        }

        foreach ($groups as &$list) {
            usort($list, static fn(array $a, array $b): int => strnatcasecmp($a['rel'], $b['rel']));
        }
        unset($list);
        return $groups;
    }

    /**
     * @param array<int, string> $relPaths
     * @param array<string, mixed> $prefixCfg
     */
    public static function deleteSelected(string $projectRoot, array $relPaths, array $prefixCfg = []): int
    {
        $bs = chr(92);
        $rootClean = rtrim(str_replace($bs, '/', $projectRoot), '/');
        $deleted = 0;
        rsort($relPaths, SORT_NATURAL);

        foreach ($relPaths as $rel) {
            $clean = trim(str_replace($bs, '/', $rel), '/');
            if (!self::isSafePurgeTarget($rootClean, $clean, $prefixCfg)) {
                continue;
            }
            if (self::deleteTargetOnDisk($rootClean . '/' . $clean)) {
                $deleted++;
            }
        }
        return $deleted;
    }

    private static function createScanIterator(string $scanBase): RecursiveIteratorIterator
    {
        $ignoreDirs = self::PROTECTED_DIRS;
        $dirIter = new RecursiveDirectoryIterator($scanBase, FilesystemIterator::SKIP_DOTS);
        $filterIter = new RecursiveCallbackFilterIterator(
            $dirIter,
            static function (SplFileInfo $current) use ($ignoreDirs): bool {
                if ($current->isLink()) {
                    return false;
                }
                return !$current->isDir() || !in_array($current->getFilename(), $ignoreDirs, true);
            }
        );
        return new RecursiveIteratorIterator($filterIter, RecursiveIteratorIterator::SELF_FIRST);
    }

    /** @param array<string, mixed> $prefixCfg */
    private static function isSafePurgeTarget(string $rootClean, string $clean, array $prefixCfg): bool
    {
        if ($clean === '' || str_contains($clean, '..') || str_contains($clean, "\0")) {
            return false;
        }
        $segments = explode('/', $clean);
        $lastIdx = count($segments) - 1;
        $parentRel = $lastIdx > 0 ? implode('/', array_slice($segments, 0, $lastIdx)) : '';
        $insideTemp = $parentRel !== '' && j0_is_temp_path($parentRel);
        if (j0_classify_purge_item($segments[$lastIdx], $prefixCfg, $insideTemp) === null) {
            return false;
        }

        $accum = $rootClean;
        foreach ($segments as $idx => $seg) {
            if ($seg === '' || in_array($seg, self::PROTECTED_DIRS, true)) {
                return false;
            }
            $accum .= '/' . $seg;
            if ($idx < $lastIdx && is_link($accum)) {
                return false;
            }
        }
        return true;
    }

    private static function deleteTargetOnDisk(string $full): bool
    {
        if (is_link($full) || is_file($full)) {
            return @unlink($full);
        }
        if (is_dir($full)) {
            self::removeDirRecursive($full);
            return !is_dir($full);
        }
        return false;
    }

    private static function removeDirRecursive(string $dir): void
    {
        $it = new RecursiveIteratorIterator(
            new RecursiveDirectoryIterator($dir, FilesystemIterator::SKIP_DOTS),
            RecursiveIteratorIterator::CHILD_FIRST
        );
        /** @var SplFileInfo $item */
        foreach ($it as $item) {
            $path = $item->getPathname();
            if (is_link($path) || !$item->isDir()) {
                @unlink($path);
            } else {
                @rmdir($path);
            }
        }
        @rmdir($dir);
    }
}