<?php
// PATH: ai0/tools/files/dumper-search.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit;
}

require_once __DIR__ . '/dumper-classify.php';

final class DumperSearch
{
    /**
     * @param array<int, string> $selectedRelPaths
     * @param array<string, mixed> $config
     * @return array<int, string>
     */
    /** @return array{matches: array<int, string>, ancestors: array<int, string>} */
    public static function searchPaths(string $projectRoot, string $query, string $scopeRel = '', int $maxMatches = 250): array
    {
        $needle = mb_strtolower(trim($query));
        if ($needle === '') {
            return ['matches' => [], 'ancestors' => []];
        }
        $bs = chr(92);
        $rootClean = rtrim(str_replace($bs, '/', $projectRoot), '/');
        $cleanScope = trim(str_replace($bs, '/', $scopeRel), '/');
        if (str_contains($cleanScope, '..')) {
            return ['matches' => [], 'ancestors' => []];
        }
        $scanRoot = $cleanScope !== '' ? ($rootClean . '/' . $cleanScope) : $rootClean;
        if (!is_dir($scanRoot)) {
            return ['matches' => [], 'ancestors' => []];
        }

        $matches = [];
        $ancestorSet = [];
        $visitedReal = [];
        $realStart = @realpath($scanRoot);
        if ($realStart !== false) {
            $visitedReal[$realStart] = true;
        }
        self::collectSearchMatchesRecursive($scanRoot, $rootClean, $needle, $maxMatches, $visitedReal, $matches, $ancestorSet);
        sort($matches, SORT_NATURAL);
        $ancestors = array_keys($ancestorSet);
        sort($ancestors, SORT_NATURAL);
        return ['matches' => $matches, 'ancestors' => $ancestors];
    }

    /**
     * @param array<string, bool> $visitedReal
     * @param array<int, string> $matches
     * @param array<string, bool> $ancestorSet
     */
    private static function collectSearchMatchesRecursive(
        string $dir,
        string $rootClean,
        string $needle,
        int $maxMatches,
        array $visitedReal,
        array &$matches,
        array &$ancestorSet
    ): void {
        if (count($matches) >= $maxMatches) {
            return;
        }
        $raw = @scandir($dir);
        if (!is_array($raw)) {
            return;
        }
        $items = array_values(array_diff($raw, ['.', '..']));
        natcasesort($items);
        $basePrefix = $rootClean . '/';

        foreach ($items as $name) {
            if (count($matches) >= $maxMatches) {
                return;
            }
            if ($name === '_j0-temp') {
                continue;
            }
            $fullPath = $dir . '/' . $name;
            $relPath = str_starts_with($fullPath, $basePrefix) ? substr($fullPath, strlen($basePrefix)) : ltrim($fullPath, '/');
            if (mb_strpos(mb_strtolower($name . ' ' . $relPath), $needle) !== false) {
                $matches[] = $relPath;
                self::recordAncestors($relPath, $ancestorSet);
            }
            if (is_dir($fullPath) && !DumperClassify::isHeavyDir($name)) {
                $realDir = @realpath($fullPath);
                if ($realDir !== false && !isset($visitedReal[$realDir])) {
                    $nextVisited = $visitedReal;
                    $nextVisited[$realDir] = true;
                    self::collectSearchMatchesRecursive($fullPath, $rootClean, $needle, $maxMatches, $nextVisited, $matches, $ancestorSet);
                }
            }
        }
    }

    /** @param array<string, bool> $ancestorSet */
    private static function recordAncestors(string $relPath, array &$ancestorSet): void
    {
        $parts = explode('/', $relPath);
        array_pop($parts);
        $acc = '';
        foreach ($parts as $seg) {
            if ($seg !== '') {
                $acc = $acc === '' ? $seg : ($acc . '/' . $seg);
                $ancestorSet[$acc] = true;
            }
        }
    }
}