<?php
// PATH: ai0/tools/files/dumper-descriptor.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit;
}

require_once __DIR__ . '/dumper-classify.php';
require_once __DIR__ . '/dumper-hints.php';

final class DumperDescriptor
{
    /** @return array<string, mixed> */
    public static function buildNodeDescriptor(string $targetAbs, string $browseRoot, string $defaultRoot = '', string $ai0Dir = ''): array
    {
        $bs = chr(92);
        $normTarget = rtrim(str_replace($bs, '/', $targetAbs), '/') ?: '/';
        $rootClean = rtrim(str_replace($bs, '/', $browseRoot), '/');
        $iconRoot = $defaultRoot !== '' ? rtrim(str_replace($bs, '/', $defaultRoot), '/') : $rootClean;
        $ai0Base = $ai0Dir !== '' ? rtrim(str_replace($bs, '/', $ai0Dir), '/') : dirname(__DIR__, 2);

        $isLink = is_link($targetAbs);
        $isDir = !$isLink && is_dir($targetAbs);
        $rawName = basename($targetAbs) ?: '/';
        $childInspect = ($isDir && !DumperClassify::isHeavyDir($rawName))
            ? DumperHints::inspectDirChildrenSummary($targetAbs)
            : ['has' => '', 'meta_file' => null];
        $hints = DumperHints::extractSingleNodeHints($targetAbs, $rawName, $isDir, $childInspect['has'], $iconRoot, $ai0Base, $childInspect['meta_file']);

        $effectiveColor = (string) $hints['color'];
        if ($effectiveColor === '') {
            $startDir = $isDir ? $normTarget : rtrim(str_replace($bs, '/', dirname($targetAbs)), '/');
            $effectiveColor = self::resolveInheritedColor($startDir, $rootClean);
        }

        return array_merge([
            'name'            => $rawName,
            'is_dir'          => $isDir,
            'is_symlink'      => $isLink,
            'os_hidden'       => self::isPathOsHidden($targetAbs, $rawName, $normTarget, $rootClean),
            'effective_color' => $effectiveColor,
        ], $hints);
    }

    /** @return array<string, bool> */
    public static function collectOsHiddenPaths(string $scanRoot, int $maxDepth = 0): array
    {
        if (PHP_OS_FAMILY !== 'Darwin' || !is_dir($scanRoot) || !function_exists('exec')) {
            return [];
        }
        $bs = chr(92);
        $cleanRoot = rtrim(str_replace($bs, '/', $scanRoot), '/');
        if ($cleanRoot === '') {
            return [];
        }
        $cmd = $maxDepth > 0
            ? '/usr/bin/find ' . escapeshellarg($cleanRoot) . ' -maxdepth ' . $maxDepth . ' -flags +hidden -print 2>/dev/null'
            : '/usr/bin/find ' . escapeshellarg($cleanRoot) . ' \\( -name .git -o -name node_modules -o -name vendor \\) -prune -o -flags +hidden -print 2>/dev/null';
        $lines = [];
        $code = 0;
        @exec($cmd, $lines, $code);
        $map = [];
        foreach ($lines as $line) {
            $p = rtrim(str_replace($bs, '/', trim((string) $line)), '/');
            if ($p !== '' && $p !== $cleanRoot) {
                $map[$p] = true;
            }
        }
        return $map;
    }

    /** @param array<string, bool> $osHiddenSet */
    public static function isHiddenInSet(string $name, string $fullPath, array $osHiddenSet): bool
    {
        if ($name === "Icon\r") {
            return true;
        }
        $bs = chr(92);
        $normFull = str_replace($bs, '/', $fullPath);
        $realFull = @realpath($fullPath);
        $normReal = $realFull !== false ? str_replace($bs, '/', $realFull) : '';
        return isset($osHiddenSet[$normFull]) || ($normReal !== '' && isset($osHiddenSet[$normReal]));
    }

    private static function resolveInheritedColor(string $cursor, string $rootClean): string
    {
        if (!function_exists('ai0_dir_meta_read')) {
            return '';
        }
        $bs = chr(92);
        while ($cursor !== '' && (str_starts_with($cursor . '/', $rootClean . '/') || $cursor === $rootClean)) {
            $md = ai0_dir_meta_read($cursor);
            if (is_array($md) && !empty($md['color'])) {
                $cand = preg_replace('/[^a-z]/', '', strtolower((string) $md['color'])) ?: '';
                if ($cand !== '') {
                    return $cand;
                }
            }
            $parent = rtrim(str_replace($bs, '/', dirname($cursor)), '/');
            if ($cursor === $rootClean || $parent === $cursor) {
                break;
            }
            $cursor = $parent;
        }
        return '';
    }

    private static function isPathOsHidden(string $targetAbs, string $rawName, string $normTarget, string $rootClean): bool
    {
        if ($rawName === "Icon\r") {
            return true;
        }
        if ($normTarget === $rootClean) {
            return false;
        }
        $osSet = self::collectOsHiddenPaths(dirname($targetAbs), 1);
        return self::isHiddenInSet($rawName, $targetAbs, $osSet);
    }
}