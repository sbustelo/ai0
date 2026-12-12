<?php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

if (!function_exists('j0_lookup_tpl_var')) {
    /** @param array<string, mixed> $vars */
    function j0_lookup_tpl_var(array $vars, string $key, ?string $fallback): string
    {
        if (array_key_exists($key, $vars) && $vars[$key] !== null && is_scalar($vars[$key])) {
            return (string) $vars[$key];
        }
        return $fallback !== null ? $fallback : '';
    }
}

if (!function_exists('j0_interpolate_text')) {
    /** @param array<string, mixed> $vars */
    function j0_interpolate_text(string $tpl, array $vars): string
    {
        $rawReplaced = (string) preg_replace_callback(
            '/\{\{\{\s*([\w.-]+)(?:\|(.*?))?\s*\}\}\}/s',
            static fn(array $m): string => j0_lookup_tpl_var($vars, $m[1], $m[2] ?? null),
            $tpl
        );
        return (string) preg_replace_callback(
            '/\{\{\s*([\w.-]+)(?:\|(.*?))?\s*\}\}/s',
            static fn(array $m): string => htmlspecialchars(j0_lookup_tpl_var($vars, $m[1], $m[2] ?? null), ENT_QUOTES, 'UTF-8'),
            $rawReplaced
        );
    }
}

if (!function_exists('j0_resolve_ssr_asset_url')) {
    function j0_resolve_ssr_asset_url(string $ref, string $baseDir): string
    {
        if (function_exists('S')) {
            return (string) S($ref);
        }
        if (preg_match('/^(?:https?:|\/|data:)/i', $ref) === 1 || $baseDir === '') {
            return $ref;
        }
        $web = function_exists('j0_path_to_web_url') ? j0_path_to_web_url($baseDir . '/' . ltrim($ref, '/')) : null;
        return $web ?? ('./' . ltrim($ref, '/'));
    }
}

if (!function_exists('j0_render_ssr_template')) {
    /** @param array<string, mixed> $vars */
    function j0_render_ssr_template(string $tpl, array $vars, string $baseDir = ''): string
    {
        $withIf = (string) preg_replace_callback(
            '/<([a-zA-Z0-9:-]+)\b([^>]*?)\s+if=(["\'])\{?\{\{\s*([\w.-]+)(?:\|.*?)?\s*\}\}\}?\3([^>]*)>([\s\S]*?)<\/\1>/i',
            static fn(array $m): string => !empty($vars[$m[4]]) ? ('<' . $m[1] . $m[2] . $m[5] . '>' . $m[6] . '</' . $m[1] . '>') : '',
            $tpl
        );
        $withVoidIf = (string) preg_replace_callback(
            '/<([a-zA-Z0-9:-]+)\b([^>]*?)\s+if=(["\'])\{?\{\{\s*([\w.-]+)(?:\|.*?)?\s*\}\}\}?\3([^>]*)\/?>/i',
            static fn(array $m): string => !empty($vars[$m[4]]) ? ('<' . $m[1] . $m[2] . $m[5] . '>') : '',
            $withIf
        );
        $interpolated = j0_interpolate_text($withVoidIf, $vars);
        return (string) preg_replace_callback(
            '/<([a-zA-Z0-9:-]+)\b([^>]*?)\s+data-j0-s=(["\'])(.*?)\3([^>]*)>/i',
            static function (array $m) use ($baseDir): string {
                $attr = in_array(strtoupper($m[1]), ['A', 'LINK'], true) ? 'href' : 'src';
                $esc = htmlspecialchars(j0_resolve_ssr_asset_url($m[4], $baseDir), ENT_QUOTES, 'UTF-8');
                return '<' . $m[1] . $m[2] . ' ' . $attr . '="' . $esc . '"' . $m[5] . '>';
            },
            $interpolated
        );
    }
}