<?php
// PATH: ai0/tools/files/dumper-level.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit;
}

require_once __DIR__ . '/dumper-classify.php';
require_once __DIR__ . '/dumper-hints.php';
require_once __DIR__ . '/dumper-descriptor.php';

final class DumperLevel
{
    /**
     * @param array<string, mixed> $config
     * @return array<int, array<string, mixed>>
     */
    public static function scanLevel(string $projectRoot, array $config, string $relDir = '', string $defaultRoot = '', string $ai0Dir = ''): array
    {
        $bs = chr(92);
        $rootClean = rtrim(str_replace($bs, '/', $projectRoot), '/');
        $cleanRel = trim(str_replace($bs, '/', $relDir), '/');
        if (str_contains($cleanRel, '..')) {
            return [];
        }
        $dir = $cleanRel !== '' ? ($rootClean . '/' . $cleanRel) : $rootClean;
        $raw = is_dir($dir) ? @scandir($dir) : false;
        if (!is_array($raw)) {
            return [];
        }
        $items = array_values(array_diff($raw, ['.', '..']));
        natcasesort($items);
        $items = array_values($items);

        $inherited = DumperClassify::resolveInheritedState($dir, $rootClean, $config);
        $osHiddenSet = DumperDescriptor::collectOsHiddenPaths($dir, 1);
        $iconRoot = $defaultRoot !== '' ? rtrim(str_replace($bs, '/', $defaultRoot), '/') : $rootClean;
        $ai0Base = $ai0Dir !== '' ? rtrim(str_replace($bs, '/', $ai0Dir), '/') : dirname(__DIR__, 2);

        $nodes = [];
        foreach ($items as $name) {
            if ($name !== '_j0-temp') {
                $nodes[] = self::buildLevelNode($dir, $name, $items, $rootClean, $config, $inherited, $osHiddenSet, $iconRoot, $ai0Base);
            }
        }
        return $nodes;
    }

    /**
     * @param array<int, string> $items
     * @param array<string, mixed> $config
     * @param array{cat: ?string, excluded: bool} $inherited
     * @param array<string, bool> $osHiddenSet
     * @return array<string, mixed>
     */
    private static function buildLevelNode(
        string $dir,
        string $name,
        array $items,
        string $rootClean,
        array $config,
        array $inherited,
        array $osHiddenSet,
        string $iconRoot,
        string $ai0Base
    ): array {
        $categories = (array) ($config['categories'] ?? []);
        $fullPath = $dir . '/' . $name;
        $basePrefix = $rootClean . '/';
        $relPath = str_starts_with($fullPath, $basePrefix) ? substr($fullPath, strlen($basePrefix)) : ltrim($fullPath, '/');
        $isDir = is_dir($fullPath);
        $ownCat = DumperClassify::classifyItem($name, $dir, $items, $categories, (array) ($config['prefixes'] ?? []), (array) ($config['j0_pragmas'] ?? []));
        $excluded = $inherited['excluded'] || ($ownCat !== null && (bool) ($categories[$ownCat]['default_excluded'] ?? true));
        $heavy = $isDir && DumperClassify::isHeavyDir($name);
        $childInspect = ($isDir && !$heavy)
            ? DumperHints::inspectDirChildrenSummary($fullPath)
            : ['has_children' => false, 'has' => '', 'meta_file' => null];
        $hints = DumperHints::extractSingleNodeHints($fullPath, $name, $isDir, $childInspect['has'], $iconRoot, $ai0Base, $childInspect['meta_file']);

        return array_merge([
            'name' => $name, 'rel' => $relPath, 'is_dir' => $isDir, 'has_children' => $childInspect['has_children'],
            'is_symlink' => is_link($fullPath), 'os_hidden' => DumperDescriptor::isHiddenInSet($name, $fullPath, $osHiddenSet),
            'cat' => $ownCat ?? $inherited['cat'] ?? 'none', 'excluded' => $excluded, 'heavy' => $heavy, 'children' => [],
        ], $hints);
    }
}