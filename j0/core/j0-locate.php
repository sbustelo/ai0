<?php
// PATH: j0/core/j0-locate.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

require_once __DIR__ . '/j0-scan.php';
require_once __DIR__ . '/j0-config.php';
require_once __DIR__ . '/j0-locate-root.php';
require_once __DIR__ . '/j0-locate-index.php';
require_once __DIR__ . '/j0-locate-mounts.php';

if (!function_exists('j0_locate_from_route_cache')) {
    /** @return array{path: string, tier: string, sem_id: string}|null */
    function j0_locate_from_route_cache(string $cacheKey): ?array
    {
        $routes = j0_route_cache_read();
        if (!isset($routes[$cacheKey])) {
            return null;
        }
        $cachedPath = $routes[$cacheKey];
        if (is_file($cachedPath)) {
            $meta = j0_locate_parse_module(basename(dirname($cachedPath)));
            return ['path' => $cachedPath, 'tier' => $meta['tier'], 'sem_id' => $meta['sem_id']];
        }
        unset($routes[$cacheKey]);
        j0_route_cache_write($routes);
        return null;
    }
}

if (!function_exists('j0_locate_from_index')) {
    /** @return array{path: string, tier: string, sem_id: string}|null */
    function j0_locate_from_index(string $clean, string $kind, bool $deep): ?array
    {
        $index = j0_locate_index();
        $candidates = $kind === 'tpl' ? ['tpl:' . $clean, $clean] : [$clean];
        foreach ($candidates as $cand) {
            if (isset($index[$cand]) && is_file($index[$cand]['path'])) {
                return $index[$cand];
            }
        }
        if ($deep) {
            $deepPath = j0_locate_ring_search(basename($clean));
            if ($deepPath !== null && is_file($deepPath)) {
                return ['path' => $deepPath, 'tier' => 'public', 'sem_id' => ''];
            }
        }
        return null;
    }
}

if (!function_exists('j0_locate')) {
    /**
     * Resolves a resource record using .j0route.php -> Union Mount -> optional deep ring search.
     *
     * @param array{deep?: bool, cache?: bool} $options
     * @return array{path: string, tier: string, sem_id: string}|null
     */
    function j0_locate(string $id, string $kind = 'any', array $options = []): ?array
    {
        $clean = ltrim(str_replace(chr(92), '/', trim($id)), '/');
        if ($clean === '' || str_contains($clean, '..')) {
            return null;
        }
        $cacheKey = $kind . ':' . $clean;
        $useCache = $options['cache'] ?? true;
        if ($useCache) {
            $cached = j0_locate_from_route_cache($cacheKey);
            if ($cached !== null) {
                return $cached;
            }
        }
        $hit = j0_locate_from_index($clean, $kind, !empty($options['deep']));
        if ($hit !== null && $useCache) {
            $routes = j0_route_cache_read();
            $routes[$cacheKey] = $hit['path'];
            j0_route_cache_write($routes);
        }
        return $hit;
    }
}

if (!function_exists('j0_path')) {
    /**
     * Resolves an absolute filesystem path for server-side resources (PHP, JSON, templates).
     *
     * @param array{deep?: bool, cache?: bool} $options
     */
    function j0_path(string $id, array $options = []): string
    {
        $hit = j0_locate($id, 'php', $options);
        return $hit !== null ? $hit['path'] : '';
    }
}

if (!function_exists('j0_src_from_manifest')) {
    function j0_src_from_manifest(string $clean, string $baseUrl): ?string
    {
        if (!defined('J0_MODE') || J0_MODE === 'dev' || !defined('J0_PROTECTED_PATH')) {
            return null;
        }
        static $prodAssets = null;
        if ($prodAssets === null) {
            $mapFile = rtrim((string) J0_PROTECTED_PATH, '/\\') . '/assets-map.json';
            $prodAssets = is_file($mapFile) ? (json_decode((string) file_get_contents($mapFile), true) ?: []) : [];
        }
        if (!isset($prodAssets[$clean])) {
            return null;
        }
        $entry = $prodAssets[$clean];
        if (!is_array($entry)) {
            return $baseUrl . ltrim((string) $entry, '/');
        }
        $tier = (string) ($entry['tier'] ?? 'public');
        return $tier !== 'public'
            ? ($baseUrl . 'api/serve.php?s=' . rawurlencode($clean))
            : ($baseUrl . ltrim((string) ($entry['url'] ?? ''), '/'));
    }
}

if (!function_exists('j0_src')) {
    /**
     * Source ("Where"): returns a public HTTP URL for web assets, or an absolute disk path for .php files.
     * Never returns file contents.
     *
     * @param array{deep?: bool, cache?: bool} $options
     */
    function j0_src(string $id, array $options = []): string
    {
        $clean = ltrim(str_replace(chr(92), '/', trim($id)), '/');
        if ($clean === '') {
            return '';
        }
        if (str_ends_with(strtolower($clean), '.php')) {
            return j0_path($clean, $options);
        }
        $baseUrl = defined('J0_BASE_URL') ? rtrim((string) J0_BASE_URL, '/') . '/' : '/';
        $mapped = j0_src_from_manifest($clean, $baseUrl);
        if ($mapped !== null) {
            return $mapped;
        }
        $hit = j0_locate($clean, 'asset', $options);
        if ($hit === null) {
            return $baseUrl . 'ERROR_ASSET_NOT_FOUND/' . $clean;
        }
        if ($hit['tier'] === 'public') {
            $webUrl = j0_path_to_web_url($hit['path']);
            if ($webUrl !== null) {
                return $webUrl;
            }
        }
        return $baseUrl . 'api/serve.php?s=' . rawurlencode($clean);
    }
}

if (!function_exists('S')) {
    /**
     * Shortcut for j0_src(): returns the source URL or server path for $id.
     *
     * @param array{deep?: bool, cache?: bool} $options
     */
    function S(string $id, array $options = []): string
    {
        return j0_src($id, $options);
    }
}

require_once __DIR__ . '/j0-locate-text.php';