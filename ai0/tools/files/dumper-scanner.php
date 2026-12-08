<?php
// PATH: ai0/tools/files/dumper-scanner.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit;
}

require_once __DIR__ . '/dumper-classify.php';
require_once __DIR__ . '/dumper-hints.php';
require_once __DIR__ . '/dumper-descriptor.php';
require_once __DIR__ . '/dumper-expand.php';
require_once __DIR__ . '/dumper-search.php';
require_once __DIR__ . '/dumper-tree.php';
require_once __DIR__ . '/dumper-level.php';

final class DumperScanner
{
    /** @param array<string, mixed> $config */
    public static function scan(string $projectRoot, array $config, string $scopeRel = ''): array
    {
        return DumperTree::scan($projectRoot, $config, $scopeRel);
    }

    /** @param array<string, mixed> $config */
    public static function classifyPath(string $targetAbs, string $baseRoot, array $config): string
    {
        return DumperClassify::classifyPath($targetAbs, $baseRoot, $config);
    }

    /** @param array<string, mixed> $config */
    public static function scanLevel(string $projectRoot, array $config, string $relDir = '', string $defaultRoot = '', string $ai0Dir = ''): array
    {
        return DumperLevel::scanLevel($projectRoot, $config, $relDir, $defaultRoot, $ai0Dir);
    }

    /**
     * @param array<int, string> $selectedRelPaths
     * @param array<string, mixed> $config
     * @return array<int, string>
     */
    public static function expandSelectedPaths(string $projectRoot, array $selectedRelPaths, array $config): array
    {
        return DumperExpand::expandSelectedPaths($projectRoot, $selectedRelPaths, $config);
    }

    /** @return array<string, mixed> */
    public static function buildNodeDescriptor(string $targetAbs, string $browseRoot, string $defaultRoot = '', string $ai0Dir = ''): array
    {
        return DumperDescriptor::buildNodeDescriptor($targetAbs, $browseRoot, $defaultRoot, $ai0Dir);
    }

    /** @return array{matches: array<int, string>, ancestors: array<int, string>} */
    public static function searchPaths(string $projectRoot, string $query, string $scopeRel = '', int $maxMatches = 250): array
    {
        return DumperSearch::searchPaths($projectRoot, $query, $scopeRel, $maxMatches);
    }
}