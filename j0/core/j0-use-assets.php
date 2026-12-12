<?php
// PATH: j0/core/j0-use-assets.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

if (!function_exists('j0_discover_domains')) {
    require_once __DIR__ . '/j0-use.php';
}
if (!function_exists('j0_strip_order_prefix')) {
    require_once __DIR__ . '/j0-parse-entry.php';
}

if (!function_exists('j0_build_asset_map')) {
    /**
     * @param array<int, string> $scanRoots
     * @return array<string, string>
     */
    function j0_build_asset_map(array $scanRoots): array
    {
        $map = [];
        foreach ($scanRoots as $scanDir) {
            foreach (j0_scan_files($scanDir, [], ['_', '.']) as $absFile) {
                $base = basename($absFile);
                $map[$base] ??= $absFile;
                $logical = j0_strip_order_prefix($base);
                if ($logical !== '' && $logical !== $base) {
                    $map[$logical] ??= $absFile;
                }
            }
        }
        return $map;
    }
}

if (!function_exists('j0_asset_path')) {
    /**
     * Resolves logical j0 client/server asset files dynamically without hardcoded maps.
     */
    function j0_asset_path(string $key): ?string
    {
        static $indexedRoot = null;
        static $assetMap = null;

        $root = j0_root();
        $cleanKey = ltrim(str_replace(chr(92), '/', trim($key)), '/');
        if ($cleanKey === '' || str_contains($cleanKey, '..')) {
            return null;
        }

        $direct = $root . '/' . $cleanKey;
        if (is_file($direct)) {
            return $direct;
        }

        $extraLayers = function_exists('j0_src_layers') ? j0_src_layers() : [];
        $simFlag = (defined('J0_SIMULATE_CORE') && J0_SIMULATE_CORE === true) ? '1' : '0';
        $cacheKey = $root . '|' . $simFlag . '|' . implode('|', $extraLayers);
        if ($assetMap === null || $indexedRoot !== $cacheKey) {
            $indexedRoot = $cacheKey;
            $assetMap = j0_build_asset_map(array_merge(array_reverse($extraLayers), [$root]));
        }

        return $assetMap[$cleanKey] ?? null;
    }
}

if (!function_exists('j0_asset_dir')) {
    /**
     * Resolves logical j0 module directories dynamically from the filesystem.
     */
    function j0_asset_dir(string $key): ?string
    {
        $cleanKey = trim(str_replace(chr(92), '/', $key), '/');
        if ($cleanKey === '' || str_contains($cleanKey, '..')) {
            return null;
        }

        $domains = j0_discover_domains();
        if (!empty($domains[$cleanKey])) {
            $pool = $domains[$cleanKey];
            if (!str_contains($cleanKey, '--')) {
                $baseOnly = array_values(array_filter(
                    $pool,
                    static fn(string $dir): bool => !str_contains(basename($dir), '--')
                ));
                if ($baseOnly !== []) {
                    $pool = $baseOnly;
                }
            }
            $top = end($pool);
            if (is_string($top) && is_dir($top)) {
                return $top;
            }
        }

        $root = j0_root();
        $candidates = [
            $root . '/' . $cleanKey,
            $root . '/src/' . $cleanKey,
            $root . '/src/' . preg_replace('/-/', '--', $cleanKey, 1),
        ];

        foreach ($candidates as $dir) {
            if (is_string($dir) && is_dir($dir)) {
                return $dir;
            }
        }

        return null;
    }
}