<?php
// PATH: j0/core/j0-locate.php
declare(strict_types=1);

require_once __DIR__ . '/j0-scan.php';
require_once __DIR__ . '/j0-config.php';
require_once __DIR__ . '/j0-locate-root.php';
require_once __DIR__ . '/j0-locate-index.php';
require_once __DIR__ . '/j0-locate-mounts.php';

if (!function_exists('j0_locate')) {
    /**
     * Resolves a resource record using .j0route.php -> Union Mount -> optional deep ring search.
     *
     * @param array{deep?: bool, cache?: bool} $options
     * @return array{path: string, tier: string, sem_id: string}|null
     */
    function j0_locate(string $id, string $kind = 'any', array $options = []): ?array
    {
        $bs = chr(92);
        $clean = ltrim(str_replace($bs, '/', trim($id)), '/');
        if ($clean === '' || str_contains($clean, '..')) {
            return null;
        }

        $cacheKey = $kind . ':' . $clean;
        $routes = j0_route_cache_read();
        $useCache = $options['cache'] ?? true;

        if ($useCache && isset($routes[$cacheKey])) {
            $cachedPath = $routes[$cacheKey];
            if (is_file($cachedPath)) {
                $modDir = basename(dirname($cachedPath));
                $meta = j0_locate_parse_module($modDir);
                return ['path' => $cachedPath, 'tier' => $meta['tier'], 'sem_id' => $meta['sem_id']];
            }
            unset($routes[$cacheKey]);
            j0_route_cache_write($routes);
        }

        $index = j0_locate_index();
        $candidates = $kind === 'tpl' ? ['tpl:' . $clean, $clean] : [$clean];
        $hit = null;

        foreach ($candidates as $cand) {
            if (isset($index[$cand]) && is_file($index[$cand]['path'])) {
                $hit = $index[$cand];
                break;
            }
        }

        if ($hit === null && !empty($options['deep'])) {
            $deepPath = j0_locate_ring_search(basename($clean));
            if ($deepPath !== null && is_file($deepPath)) {
                $hit = ['path' => $deepPath, 'tier' => 'public', 'sem_id' => ''];
            }
        }

        if ($hit !== null && $useCache) {
            $routes[$cacheKey] = $hit['path'];
            j0_route_cache_write($routes);
        }

        return $hit;
    }
}

if (!function_exists('j0_path')) {
    /**
     * Resolves an absolute filesystem path for server-side resources (PHP, JSON, templates).
     */
    function j0_path(string $id, string $legacyFilename = '', array $options = []): string
    {
        $query = $legacyFilename !== '' ? ($id !== '' ? $id . ':' . $legacyFilename : $legacyFilename) : $id;
        $hit = j0_locate($query, 'php', $options);
        if ($hit !== null) {
            return $hit['path'];
        }
        if ($legacyFilename !== '') {
            $fallback = j0_locate($legacyFilename, 'php', $options);
            if ($fallback !== null) {
                return $fallback['path'];
            }
        }
        return '';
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
            return j0_path($clean, '', $options);
        }

        $baseUrl = defined('J0_BASE_URL') ? rtrim((string) J0_BASE_URL, '/') . '/' : '/';
        $isDev = !defined('J0_MODE') || J0_MODE === 'dev';

        if (!$isDev && defined('J0_PROTECTED_PATH')) {
            static $prodAssets = null;
            if ($prodAssets === null) {
                $mapFile = rtrim((string) J0_PROTECTED_PATH, '/\\') . '/assets-map.json';
                $prodAssets = is_file($mapFile) ? (json_decode((string) file_get_contents($mapFile), true) ?: []) : [];
            }
            if (isset($prodAssets[$clean])) {
                $entry = $prodAssets[$clean];
                if (is_array($entry)) {
                    $tier = (string) ($entry['tier'] ?? 'public');
                    if ($tier !== 'public') {
                        return $baseUrl . 'api/serve.php?s=' . rawurlencode($clean);
                    }
                    return $baseUrl . ltrim((string) ($entry['url'] ?? ''), '/');
                }
                return $baseUrl . ltrim((string) $entry, '/');
            }
        }

        $hit = j0_locate($clean, 'asset', $options);
        if ($hit === null) {
            return $baseUrl . 'ERROR_ASSET_NOT_FOUND/' . $clean;
        }

        if ($hit['tier'] !== 'public') {
            return $baseUrl . 'api/serve.php?s=' . rawurlencode($clean);
        }

        $webUrl = j0_path_to_web_url($hit['path']);
        if ($webUrl !== null) {
            return $webUrl;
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