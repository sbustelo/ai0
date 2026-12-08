<?php
// PATH: j0/core/j0-locate-text.php
declare(strict_types=1);

if (!function_exists('j0_locate')) {
    require_once __DIR__ . '/j0-locate.php';
}

if (!function_exists('j0_text')) {
    /**
     * Text / Template ("What"): reads and renders an HTML template, inline SVG, or JSON resource.
     *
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

        $isDev = !defined('J0_MODE') || J0_MODE === 'dev';
        if (!$isDev && defined('J0_PROTECTED_PATH')) {
            static $manifest = null;
            if ($manifest === null) {
                $mFile = rtrim((string) J0_PROTECTED_PATH, '/\\') . '/_j0manifest.php';
                $manifest = is_file($mFile) ? (@include $mFile ?: []) : [];
            }
            if (isset($manifest['tangible'][$clean])) {
                $compiled = $manifest['tangible'][$clean];
                return is_string($compiled) ? j0_interpolate_text($compiled, $vars) : $compiled;
            }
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
            $raw = (string) file_get_contents($absPath);
            if ($ext === 'svg') {
                $raw = (string) preg_replace('/^\s*<\?xml[^?]*\?>\s*/i', '', $raw);
                $tplCache[$absPath] = trim($raw);
            } else {
                $html = (string) preg_replace('/<j0-ifjs>[\s\S]*?<\/j0-ifjs>/i', '', $raw);
                $html = str_ireplace(['<j0-ifphp>', '</j0-ifphp>'], '', $html);
                $html = (string) preg_replace('/data-php-action=["\'](.*?)["\']/i', 'action="$1" method="POST"', $html);
                $html = (string) preg_replace('/\s+data-j0-meta=([\'"]).*?\1/s', '', $html);
                $tplCache[$absPath] = j0_resolve_text_macros($html);
            }
        }

        return j0_interpolate_text($tplCache[$absPath], $vars);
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

if (!function_exists('j0_interpolate_text')) {
    /** @param array<string, mixed> $vars */
    function j0_interpolate_text(string $tpl, array $vars): string
    {
        $out = $tpl;
        foreach ($vars as $key => $val) {
            if (is_scalar($val) || $val === null) {
                $out = str_replace('{{{' . $key . '}}}', (string) $val, $out);
            }
        }
        foreach ($vars as $key => $val) {
            if (is_scalar($val) || $val === null) {
                $out = str_replace('{{' . $key . '}}', htmlspecialchars((string) $val, ENT_QUOTES, 'UTF-8'), $out);
            }
        }
        return (string) preg_replace('/\{\{\s*[a-zA-Z0-9_.-]+\s*\}\}/', '', $out);
    }
}