<?php
// PATH: j0/quickstart/j0-bootstrap-compact.php
declare(strict_types=1);

if (!function_exists('j0_cboot_save')) {
    /** @param array<string, mixed> $routes */
    function j0_cboot_save(string $origin, string $route, array $routes, string $hit): void
    {
        if (!is_writable($origin)) {
            return;
        }
        $routes['__j0_origin__'] = $origin;
        $routes['__j0_api__'] = $hit;
        ksort($routes, SORT_NATURAL);
        $payload = "<?php\nif (!defined('J0_EXEC')) {\n    exit;\n}\nreturn " . var_export($routes, true) . ";\n";
        $tmp = $origin . '/.__j0route_' . uniqid('', true);
        if (@file_put_contents($tmp, $payload) !== false && @rename($tmp, $route)) {
            if (function_exists('opcache_invalidate')) {
                @opcache_invalidate($route, true);
            }
            return;
        }
        @unlink($tmp);
    }
}

if (!function_exists('j0_cboot_find')) {
    /** @param array<int, mixed> $targets */
    function j0_cboot_find(string $origin, array $targets): string
    {
        $cursor = $origin;
        for ($i = 0; $i <= 12; $i++) {
            foreach ($targets as $rel) {
                $hit = $cursor . '/' . ltrim(str_replace(chr(92), '/', (string) $rel), '/');
                if (@is_file($hit)) {
                    return $hit;
                }
            }
            if (dirname($cursor) === $cursor) {
                break;
            }
            $cursor = dirname($cursor);
        }
        return '';
    }
}

if (!function_exists('j0_boot')) {
    /** @param array<string, mixed> $options */
    function j0_boot(string $dir = '', array $options = []): bool
    {
        if (!defined('J0_EXEC')) {
            define('J0_EXEC', true);
        }
        if (function_exists('j0_api')) {
            return true;
        }
        $targets = is_array($options['targets'] ?? null)
            ? $options['targets']
            : ['_j0/api.php', 'j0/api.php', 'vendors/j0/api.php', 'vendor/j0/api.php'];
        $base = $dir !== '' ? $dir : dirname(debug_backtrace(DEBUG_BACKTRACE_IGNORE_ARGS, 1)[0]['file'] ?? __FILE__);
        $origin = rtrim(str_replace(chr(92), '/', $base), '/');
        $route = $origin . '/.j0route.php';
        $routes = [];

        if (@is_file($route)) {
            $loaded = @include $route;
            if (is_array($loaded) && ($loaded['__j0_origin__'] ?? '') === $origin) {
                $api = $loaded['__j0_api__'] ?? '';
                if (is_string($api) && @is_file($api)) {
                    require_once $api;
                    return true;
                }
                unset($loaded['__j0_api__']);
                $routes = $loaded;
            }
        }

        $hit = j0_cboot_find($origin, $targets);
        if ($hit !== '') {
            j0_cboot_save($origin, $route, $routes, $hit);
            require_once $hit;
            return true;
        }

        if (($options['on_missing'] ?? 'strict') === 'strict') {
            http_response_code(500);
            exit('This application requires j0 (https://j0.bustelo.com.ar/). Link or place j0 in your project root.');
        }
        return false;
    }
}