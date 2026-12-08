<?php
// PATH: j0/core/j0-locate-root.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

if (!function_exists('j0_locate_store')) {
    /**
     * Central in-memory state for project root, mounted roots, and .j0route.php cache.
     *
     * @return array<string, mixed>
     */
    function &j0_locate_store(): array
    {
        static $store = [
            'project_root' => null,
            'doc_root'     => null,
            'route_file'   => null,
            'routes'       => null,
            'mounted_dirs' => [],
            'path_mounts'  => [],
            'index'        => null,
            'index_hash'   => '',
        ];
        return $store;
    }
}

if (!function_exists('j0_locate_init')) {
    function j0_locate_init(string $projectRoot, ?string $routeFile = null): void
    {
        $bs = chr(92);
        $store = &j0_locate_store();
        $cleanRoot = rtrim(str_replace($bs, '/', $projectRoot), '/');
        $store['project_root'] = $cleanRoot;
        $store['route_file'] = $routeFile !== null
            ? str_replace($bs, '/', $routeFile)
            : $cleanRoot . '/.j0route.php';
        $store['routes'] = null;
        $store['index'] = null;
    }
}

if (!function_exists('j0_has_project_marker')) {
    function j0_has_project_marker(string $dir): bool
    {
        foreach (['/.j0route.php', '/j0.build.json'] as $file) {
            if (is_file($dir . $file)) {
                return true;
            }
        }
        foreach (['/j0', '/_j0', '/src'] as $sub) {
            if (is_dir($dir . $sub)) {
                return true;
            }
        }
        return false;
    }
}

if (!function_exists('j0_walk_up_doc_root')) {
    function j0_walk_up_doc_root(string $docRoot, string $scriptName): string
    {
        $cursor = rtrim($docRoot . '/' . trim(dirname($scriptName), '/'), '/');
        if ($cursor === '' || !is_dir($cursor)) {
            $cursor = $docRoot;
        }
        for ($i = 0; $i <= 12; $i++) {
            $inVendor = in_array(basename($cursor), ['j0', '_j0'], true)
                && $cursor !== $docRoot
                && str_starts_with(dirname($cursor) . '/', $docRoot . '/');
            if (!$inVendor && j0_has_project_marker($cursor)) {
                return $cursor;
            }
            if ($cursor === $docRoot || dirname($cursor) === $cursor) {
                break;
            }
            $cursor = dirname($cursor);
        }
        return $docRoot;
    }
}

if (!function_exists('j0_walk_up_script_dir')) {
    function j0_walk_up_script_dir(string $startDir): string
    {
        $cursor = $startDir;
        for ($i = 0; $i <= 12; $i++) {
            if (j0_has_project_marker($cursor)) {
                return $cursor;
            }
            if (dirname($cursor) === $cursor) {
                break;
            }
            $cursor = dirname($cursor);
        }
        return $startDir;
    }
}

if (!function_exists('j0_project_root')) {
    function j0_project_root(): string
    {
        $store = &j0_locate_store();
        if (is_string($store['project_root']) && $store['project_root'] !== '') {
            return $store['project_root'];
        }

        $bs = chr(92);
        $docRoot = isset($_SERVER['DOCUMENT_ROOT']) ? rtrim(str_replace($bs, '/', (string) $_SERVER['DOCUMENT_ROOT']), '/') : '';
        $scriptName = isset($_SERVER['SCRIPT_NAME']) ? str_replace($bs, '/', (string) $_SERVER['SCRIPT_NAME']) : '';

        if (defined('J0_ROOT_PATH') && is_string(J0_ROOT_PATH) && J0_ROOT_PATH !== '') {
            $root = rtrim(str_replace($bs, '/', J0_ROOT_PATH), '/');
        } elseif ($docRoot !== '' && $scriptName !== '' && is_dir($docRoot)) {
            $root = j0_walk_up_doc_root($docRoot, $scriptName);
        } elseif (!empty($_SERVER['SCRIPT_FILENAME'])) {
            $root = j0_walk_up_script_dir(dirname(str_replace($bs, '/', (string) $_SERVER['SCRIPT_FILENAME'])));
        } else {
            $root = rtrim(str_replace($bs, '/', (string) getcwd()), '/');
        }

        j0_locate_init($root);
        return $root;
    }
}

if (!function_exists('j0_route_cache_read')) {
    /** @return array<string, string> */
    function j0_route_cache_read(): array
    {
        $store = &j0_locate_store();
        if (is_array($store['routes'])) {
            return $store['routes'];
        }
        j0_project_root();
        $routeFile = (string) $store['route_file'];
        $routeDir = rtrim(str_replace(chr(92), '/', dirname($routeFile)), '/');
        $routes = [];
        if (is_file($routeFile)) {
            $loaded = @include $routeFile;
            if (is_array($loaded) && (($loaded['__j0_origin__'] ?? '') === '' || ($loaded['__j0_origin__'] ?? '') === $routeDir)) {
                $routes = $loaded;
            }
        }
        $store['routes'] = $routes;
        return $routes;
    }
}

if (!function_exists('j0_route_cache_write')) {
    /** @param array<string, string> $routes */
    function j0_route_cache_write(array $routes): bool
    {
        $store = &j0_locate_store();
        j0_project_root();
        $routeFile = (string) $store['route_file'];
        $dir = dirname($routeFile);
        if (!is_dir($dir) || !is_writable($dir)) {
            $store['routes'] = $routes;
            return false;
        }
        $routes['__j0_origin__'] = rtrim(str_replace(chr(92), '/', $dir), '/');
        ksort($routes, SORT_NATURAL);
        $payload = "<?php\nif (!defined('J0_EXEC')) {\n    exit;\n}\nreturn " . var_export($routes, true) . ";\n";
        $tmp = $dir . '/.__j0route_' . uniqid('', true);
        $ok = @file_put_contents($tmp, $payload) !== false && @rename($tmp, $routeFile);
        if (!$ok) {
            @unlink($tmp);
        } elseif (function_exists('opcache_invalidate')) {
            @opcache_invalidate($routeFile, true);
        }
        $store['routes'] = $routes;
        return $ok;
    }
}