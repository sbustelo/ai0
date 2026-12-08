<?php
// PATH: ai0/tools/files/dumper-tree.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit;
}

require_once __DIR__ . '/dumper-classify.php';
require_once __DIR__ . '/dumper-descriptor.php';

final class DumperTree
{
    /**
     * @param array<string, mixed> $config
     * @return array<string, mixed>
     */
    public static function scan(string $projectRoot, array $config, string $scopeRel = ''): array
    {
        $rootClean = rtrim($projectRoot, '/');
        $scanRoot = $scopeRel !== '' ? ($rootClean . '/' . trim($scopeRel, '/')) : $rootClean;
        $categories = is_array($config['categories'] ?? null) ? $config['categories'] : [];

        $counts = array_fill_keys(array_keys($categories), 0);
        $stats = ['total' => 0, 'included' => 0];
        $purgeTotals = ['discard' => 0, 'backup' => 0, 'disabled' => 0, 'os_junk' => 0];
        $visitedReal = [];
        $realScanRoot = @realpath($scanRoot);
        if ($realScanRoot !== false) {
            $visitedReal[$realScanRoot] = true;
        }
        $osHiddenSet = DumperDescriptor::collectOsHiddenPaths($scanRoot);
        $tree = self::buildBranch($scanRoot, $scanRoot, $config, null, false, $counts, $stats, $purgeTotals, $visitedReal, $osHiddenSet);

        return [
            'tree'           => $tree,
            'counts'         => $counts,
            'total_files'    => $stats['total'],
            'included_files' => $stats['included'],
            'purge_totals'   => $purgeTotals,
        ];
    }

    /**
     * @param array<string, mixed> $config
     * @param array<string, int> $counts
     * @param array{total: int, included: int} $stats
     * @param array<string, int> $purgeTotals
     * @return array<int, array<string, mixed>>
     */
    private static function buildBranch(
        string $dir,
        string $baseRoot,
        array $config,
        ?string $inheritedCat,
        bool $inheritedExcluded,
        array &$counts,
        array &$stats,
        array &$purgeTotals,
        array $visitedReal = [],
        array $osHiddenSet = []
    ): array {
        $raw = is_dir($dir) ? @scandir($dir) : false;
        if (!is_array($raw)) {
            return [];
        }
        $items = array_values(array_diff($raw, ['.', '..']));
        natcasesort($items);
        $items = array_values($items);

        $nodes = [];
        foreach ($items as $name) {
            if ($name !== '_j0-temp') {
                $nodes[] = self::buildBranchNode(
                    $dir, $name, $items, $baseRoot, $config,
                    $inheritedCat, $inheritedExcluded, $counts, $stats, $purgeTotals, $visitedReal, $osHiddenSet
                );
            }
        }
        return $nodes;
    }

    /**
     * @param array<int, string> $items
     * @param array<string, mixed> $config
     * @param array<string, int> $counts
     * @param array{total: int, included: int} $stats
     * @param array<string, int> $purgeTotals
     * @return array<string, mixed>
     */
    private static function buildBranchNode(
        string $dir,
        string $name,
        array $items,
        string $baseRoot,
        array $config,
        ?string $inheritedCat,
        bool $inheritedExcluded,
        array &$counts,
        array &$stats,
        array &$purgeTotals,
        array $visitedReal,
        array $osHiddenSet
    ): array {
        $categories = (array) ($config['categories'] ?? []);
        $prefixCfg = (array) ($config['prefixes'] ?? []);
        $j0Pragmas = (array) ($config['j0_pragmas'] ?? []);

        $fullPath = $dir . '/' . $name;
        $basePrefix = rtrim($baseRoot, '/') . '/';
        $relPath = str_starts_with($fullPath, $basePrefix) ? substr($fullPath, strlen($basePrefix)) : ltrim($fullPath, '/');
        $isDir = is_dir($fullPath);
        $ownCat = DumperClassify::classifyItem($name, $dir, $items, $categories, $prefixCfg, $j0Pragmas);
        $cat = $ownCat ?? $inheritedCat ?? 'none';
        $excluded = $inheritedExcluded || ($ownCat !== null && (bool) ($categories[$ownCat]['default_excluded'] ?? true));

        self::recordCounts($name, $ownCat, $inheritedExcluded, $prefixCfg, $counts, $purgeTotals);
        $heavy = $isDir && DumperClassify::isHeavyDir($name);
        $children = self::resolveChildren($fullPath, $isDir, $heavy, $baseRoot, $config, $cat, $excluded, $counts, $stats, $purgeTotals, $visitedReal, $osHiddenSet);

        return [
            'name' => $name, 'rel' => $relPath, 'is_dir' => $isDir, 'is_symlink' => is_link($fullPath),
            'os_hidden' => DumperDescriptor::isHiddenInSet($name, $fullPath, $osHiddenSet),
            'cat' => $cat, 'excluded' => $excluded, 'heavy' => $heavy, 'children' => $children,
        ];
    }

    /**
     * @param array<string, mixed> $prefixCfg
     * @param array<string, int> $counts
     * @param array<string, int> $purgeTotals
     */
    private static function recordCounts(string $name, ?string $ownCat, bool $inheritedExcluded, array $prefixCfg, array &$counts, array &$purgeTotals): void
    {
        if ($ownCat !== null && isset($counts[$ownCat])) {
            $counts[$ownCat]++;
        }
        if (!$inheritedExcluded && str_starts_with($name, '_') && function_exists('j0_classify_prefix')) {
            $pState = (string) (j0_classify_prefix($name, $prefixCfg)['state'] ?? 'disabled');
            if (isset($purgeTotals[$pState])) {
                $purgeTotals[$pState]++;
            }
        }
    }

    /**
     * @param array<string, mixed> $config
     * @param array<string, int> $counts
     * @param array{total: int, included: int} $stats
     * @param array<string, int> $purgeTotals
     * @return array<int, array<string, mixed>>
     */
    private static function resolveChildren(
        string $fullPath,
        bool $isDir,
        bool $heavy,
        string $baseRoot,
        array $config,
        string $cat,
        bool $excluded,
        array &$counts,
        array &$stats,
        array &$purgeTotals,
        array $visitedReal,
        array $osHiddenSet
    ): array {
        if (!$isDir) {
            $stats['total']++;
            $stats['included'] += $excluded ? 0 : 1;
            return [];
        }
        if ($heavy) {
            return [];
        }
        $realDir = @realpath($fullPath);
        if ($realDir === false || isset($visitedReal[$realDir])) {
            return [];
        }
        $nextVisited = $visitedReal;
        $nextVisited[$realDir] = true;
        return self::buildBranch($fullPath, $baseRoot, $config, $cat, $excluded, $counts, $stats, $purgeTotals, $nextVisited, $osHiddenSet);
    }
}