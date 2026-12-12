<?php
// PATH: j0/core/j0-locate-text.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

if (!function_exists('j0_locate')) {
    require_once __DIR__ . '/j0-locate.php';
}
require_once __DIR__ . '/j0-locate-ssr.php';

if (!function_exists('j0_compile_ssr_html')) {
    function j0_compile_ssr_html(string $raw, string $ext): string
    {
        if ($ext === 'svg') {
            return trim((string) preg_replace('/^\s*<\?xml[^?]*\?>\s*/i', '', $raw));
        }
        $html = (string) preg_replace('/<j0-ifjs>[\s\S]*?<\/j0-ifjs>/i', '', $raw);
        $html = str_ireplace(['<j0-ifphp>', '</j0-ifphp>'], '', $html);
        $html = (string) preg_replace('/data-php-action=["\'](.*?)["\']/i', 'action="$1" method="POST"', $html);
        $html = (string) preg_replace('/\s+data-j0-meta=([\'"]).*?\1/s', '', $html);
        return j0_resolve_text_macros($html);
    }
}

if (!function_exists('j0_text')) {
    /**
     * Text / Template ("What"): reads and renders an HTML template, inline SVG, or JSON resource.
     *
     * @param array<string, mixed> $vars
     * @param array{deep?: bool, cache?: bool} $options
     */
    /** @param array<string, mixed> $vars */
    function j0_text_from_manifest(string $clean, array $vars): mixed
    {
        if (!defined('J0_MODE') || J0_MODE === 'dev' || !defined('J0_PROTECTED_PATH')) {
            return null;
        }
        static $manifest = null;
        if ($manifest === null) {
            $mFile = rtrim((string) J0_PROTECTED_PATH, '/\\') . '/_j0manifest.php';
            $manifest = is_file($mFile) ? (@include $mFile ?: []) : [];
        }
        if (!isset($manifest['tangible'][$clean])) {
            return null;
        }
        $compiled = $manifest['tangible'][$clean];
        return is_string($compiled) ? j0_interpolate_text($compiled, $vars) : $compiled;
    }

    /**
     * @param array<string, mixed> $vars
     * @param array{deep?: bool, cache?: bool} $options
     */
    function j0_text(string $id, array $vars = [], array $options = []): mixed
    {
        static $tplCache = [];
        $clean = ltrim(str_replace(chr(92), '/', trim($id)), '/');
        if ($clean === '') {
            return '';
        }
        $fromManifest = j0_text_from_manifest($clean, $vars);
        if ($fromManifest !== null) {
            return $fromManifest;
        }
        $hit = j0_locate($clean, 'tpl', $options);
        if ($hit === null) {
            return '';
        }

        $absPath = $hit['path'];
        $ext = strtolower(pathinfo($absPath, PATHINFO_EXTENSION));
        if ($ext === 'json') {
            $decoded = json_decode((string) file_get_contents($absPath), true);
            return is_array($decoded) ? $decoded : [];
        }

        if (!isset($tplCache[$absPath])) {
            $tplCache[$absPath] = j0_compile_ssr_html((string) file_get_contents($absPath), $ext);
        }

        $baseDir = rtrim(str_replace(chr(92), '/', dirname($absPath)), '/');
        return j0_render_ssr_template($tplCache[$absPath], $vars, $baseDir);
    }
}

if (!function_exists('j0_tpl')) {
    /**
     * @param array<string, mixed> $vars
     * @param array{deep?: bool, cache?: bool} $options
     */
    function j0_tpl(string $id, array $vars = [], array $options = []): mixed
    {
        return j0_text($id, $vars, $options);
    }
}

if (!function_exists('T')) {
    /**
     * @param array<string, mixed> $vars
     * @param array{deep?: bool, cache?: bool} $options
     */
    function T(string $id, array $vars = [], array $options = []): mixed
    {
        return j0_text($id, $vars, $options);
    }
}

if (!function_exists('j0_resolve_text_macros')) {
    function j0_resolve_text_macros(string $html): string
    {
        return (string) preg_replace_callback('/\{([a-zA-Z0-9_]+)\(([\s\S]*?)\)\}/', static function (array $m): string {
            $fn = $m[1];
            if (!in_array($fn, ['S', 'L', 'M'], true) || !function_exists($fn)) {
                return $m[0];
            }
            preg_match_all('/"(?:[^"\\\\]|\\\\.)*"|\'(?:[^\'\\\\]|\\\\.)*\'|-?\d+(?:\.\d+)?|true|false/', $m[2], $argMatches);
            $args = [];
            foreach ($argMatches[0] as $tok) {
                if ($tok === 'true') {
                    $args[] = true;
                } elseif ($tok === 'false') {
                    $args[] = false;
                } elseif (is_numeric($tok)) {
                    $args[] = str_contains($tok, '.') ? (float) $tok : (int) $tok;
                } else {
                    $args[] = str_replace(['\\"', "\\'"], ['"', "'"], substr($tok, 1, -1));
                }
            }
            return (string) call_user_func_array($fn, $args);
        }, $html);
    }
}

