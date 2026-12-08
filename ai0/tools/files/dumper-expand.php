<?php
// PATH: ai0/tools/files/dumper-expand.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit;
}

require_once __DIR__ . '/dumper-classify.php';

final class DumperExpand
{
    /**
     * @param array<int, string> $selectedRelPaths
     * @param array<string, mixed> $config
     * @return array<int, string>
     */
    public static function expandSelectedPaths(string $projectRoot, array $selectedRelPaths, array $config): array
    {
        $bs = chr(92);
        $rootClean = rtrim(str_replace($bs, '/', $projectRoot), '/');
        $categories = is_array($config['categories'] ?? null) ? $config['categories'] : [];
        $prefixCfg = is_array($config['prefixes'] ?? null) ? $config['prefixes'] : [];
        $j0Pragmas = is_array($config['j0_pragmas'] ?? null) ? $config['j0_pragmas'] : [];
        $followLinks = !empty($config['resolve_symlinks']);

        $validFiles = [];
        foreach ($selectedRelPaths as $rel) {
            $clean = ltrim(str_replace($bs, '/', (string) $rel), '/');
            if ($clean === '' || str_contains($clean, '..')) {
                continue;
            }
            $abs = $rootClean . '/' . $clean;
            if (!$followLinks && is_link($abs)) {
                $validFiles[] = $clean;
            } elseif (is_file($abs)) {
                $validFiles[] = $clean;
            } elseif (is_dir($abs)) {
                $visited = [];
                $realStart = @realpath($abs);
                if ($realStart !== false) {
                    $visited[$realStart] = true;
                }
                self::collectIncludedFilesRecursive($abs, $rootClean, $categories, $prefixCfg, $j0Pragmas, $visited, $validFiles, $followLinks);
            }
        }

        $validFiles = array_values(array_unique($validFiles));
        sort($validFiles, SORT_NATURAL);
        return $validFiles;
    }

    /**
     * @param array<string, array<string, mixed>> $categories
     * @param array<string, mixed> $prefixCfg
     * @param array<string, mixed> $j0Pragmas
     * @param array<string, bool> $visitedReal
     * @param array<int, string> $outFiles
     */
    private static function toRelPath(string $fullPath, string $basePrefix): string
    {
        return str_starts_with($fullPath, $basePrefix) ? substr($fullPath, strlen($basePrefix)) : ltrim($fullPath, '/');
    }

    /**
     * @param array<int, string> $items
     * @param array<string, array<string, mixed>> $categories
     * @param array<string, mixed> $prefixCfg
     * @param array<string, mixed> $j0Pragmas
     */
    private static function isItemExcluded(
        string $name,
        string $dir,
        bool $isDir,
        array $items,
        array $categories,
        array $prefixCfg,
        array $j0Pragmas
    ): bool {
        if ($name === '_j0-temp' || ($isDir && DumperClassify::isHeavyDir($name))) {
            return true;
        }
        $ownCat = DumperClassify::classifyItem($name, $dir, $items, $categories, $prefixCfg, $j0Pragmas);
        return $ownCat !== null && (bool) ($categories[$ownCat]['default_excluded'] ?? true);
    }

    /**
     * @param array<string, array<string, mixed>> $categories
     * @param array<string, mixed> $prefixCfg
     * @param array<string, mixed> $j0Pragmas
     * @param array<string, bool> $visitedReal
     * @param array<int, string> $outFiles
     */
    private static function collectIncludedFilesRecursive(
        string $dir,
        string $rootClean,
        array $categories,
        array $prefixCfg,
        array $j0Pragmas,
        array $visitedReal,
        array &$outFiles,
        bool $followLinks = false
    ): void {
        $raw = @scandir($dir);
        if (!is_array($raw)) {
            return;
        }
        $items = array_values(array_diff($raw, ['.', '..']));
        $basePrefix = $rootClean . '/';

        foreach ($items as $name) {
            $fullPath = $dir . '/' . $name;
            $isLink = is_link($fullPath);
            $isDir = ($followLinks || !$isLink) && is_dir($fullPath);
            if (self::isItemExcluded($name, $dir, $isDir, $items, $categories, $prefixCfg, $j0Pragmas)) {
                continue;
            }
            if ((!$followLinks && $isLink) || (!$isDir && is_file($fullPath))) {
                $outFiles[] = self::toRelPath($fullPath, $basePrefix);
                continue;
            }
            $realDir = $isDir ? @realpath($fullPath) : false;
            if ($realDir !== false && !isset($visitedReal[$realDir])) {
                $nextVisited = $visitedReal;
                $nextVisited[$realDir] = true;
                self::collectIncludedFilesRecursive($fullPath, $rootClean, $categories, $prefixCfg, $j0Pragmas, $nextVisited, $outFiles, $followLinks);
            }
        }
    }
}