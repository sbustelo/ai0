<?php
// PATH: j0/core/j0-use-assets.php
declare(strict_types=1);

if (!function_exists('j0_discover_domains')) {
    require_once __DIR__ . '/j0-use.php';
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

        if ($assetMap === null || $indexedRoot !== $root) {
            $map = [];
            foreach (j0_scan_files($root, [], ['_', '.']) as $absFile) {
                $base = basename($absFile);
                if (!isset($map[$base])) {
                    $map[$base] = $absFile;
                }
                $logical = preg_replace('/^[a-z]?\d+-/', '', $base);
                if (is_string($logical) && $logical !== '' && !isset($map[$logical])) {
                    $map[$logical] = $absFile;
                }
            }
            $indexedRoot = $root;
            $assetMap = $map;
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
        if (isset($domains[$cleanKey][0]) && is_dir($domains[$cleanKey][0])) {
            return $domains[$cleanKey][0];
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