<?php
// PATH: j0/src/0110-i18n/p0010-i18n.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

if (!function_exists('j0_i18n_pure_normalize_langs')) {
    /**
     * @param array<int, mixed> $langs
     * @return array<int, string>
     */
    function j0_i18n_pure_normalize_langs(array $langs): array
    {
        // @j0:pure
        $out = [];
        foreach ($langs as $lang) {
            $clean = strtolower(trim((string) $lang));
            if ($clean !== '') {
                $out[] = $clean;
            }
        }
        return $out;
    }
}

if (!function_exists('j0_i18n_pure_match_accept_lang')) {
    /** @param array<int, string> $supported */
    function j0_i18n_pure_match_accept_lang(string $header, array $supported): ?string
    {
        // @j0:pure
        if ($header === '') {
            return null;
        }
        foreach (explode(',', strtolower($header)) as $part) {
            $code = trim(explode(';', $part, 2)[0]);
            if (in_array($code, $supported, true)) {
                return $code;
            }
            $short = explode('-', $code, 2)[0];
            if (in_array($short, $supported, true)) {
                return $short;
            }
        }
        return null;
    }
}

if (!function_exists('j0_i18n_io_cookie_lang')) {
    /** @param array<int, string> $supported */
    function j0_i18n_io_cookie_lang(array $supported): ?string
    {
        // @j0:io
        if (!function_exists('j0_vfs_read_ui_cookie')) {
            return null;
        }
        $ui = j0_vfs_read_ui_cookie(['l' => ['key' => 'lang']]);
        $cookieLang = strtolower(trim((string) ($ui['lang'] ?? '')));
        return ($cookieLang !== '' && in_array($cookieLang, $supported, true)) ? $cookieLang : null;
    }
}

if (!function_exists('j0_i18n_store')) {
    /**
     * @return array<string, mixed>
     */
    function &j0_i18n_store(): array
    {
        static $store = [
            'langs'           => ['en'],
            'provider'        => null,
            'override'        => null,
            'unit_dirs'       => [],
            'dicts'           => [],
            'collector'       => [],
            'collect_enabled' => false,
            'md_plugin'       => null,
        ];
        return $store;
    }
}

if (!function_exists('j0_i18n_config')) {
    /**
     * Configures supported languages, optional language provider, unit JSON directories,
     * passive M_dump() collection, and optional Markdown renderer plugin.
     *
     * @param array<string, mixed> $options
     */
    function j0_i18n_add_unit_dirs(array &$store, array $dirs): void
    {
        // @j0:io
        foreach ($dirs as $dir) {
            $clean = rtrim(str_replace(chr(92), '/', (string) $dir), '/');
            if ($clean !== '' && !in_array($clean, $store['unit_dirs'], true)) {
                $store['unit_dirs'][] = $clean;
                $store['dicts'] = [];
            }
        }
    }

    function j0_i18n_config(array $options): void
    {
        // @j0:io
        $store = &j0_i18n_store();
        $langs = (isset($options['langs']) && is_array($options['langs'])) ? j0_i18n_pure_normalize_langs($options['langs']) : [];
        if ($langs !== []) {
            $store['langs'] = $langs;
        }
        if (array_key_exists('provider', $options)) {
            $store['provider'] = is_callable($options['provider']) ? $options['provider'] : null;
        }
        if (array_key_exists('override', $options)) {
            $ov = is_string($options['override']) ? strtolower(trim($options['override'])) : '';
            $store['override'] = $ov !== '' ? $ov : null;
        }
        if (isset($options['unit_dirs']) && is_array($options['unit_dirs'])) {
            j0_i18n_add_unit_dirs($store, $options['unit_dirs']);
        }
        if (array_key_exists('collect_enabled', $options)) {
            $store['collect_enabled'] = (bool) $options['collect_enabled'];
        }
        if (array_key_exists('md_plugin', $options)) {
            $store['md_plugin'] = is_callable($options['md_plugin']) ? $options['md_plugin'] : null;
        }
    }
}

if (!function_exists('j0_get_userlang')) {
    /**
     * Resolves active language: provider -> override -> j0_ui cookie -> Accept-Language -> primary lang.
     */
    function j0_get_userlang(): string
    {
        // @j0:io
        $store = &j0_i18n_store();
        $supported = $store['langs'];
        $primary = $supported[0] ?? 'en';

        if (is_callable($store['provider'])) {
            $cand = strtolower(trim((string) ($store['provider'])()));
            if ($cand !== '' && in_array($cand, $supported, true)) {
                return $cand;
            }
        }
        if (is_string($store['override']) && in_array($store['override'], $supported, true)) {
            return $store['override'];
        }
        $cookieLang = j0_i18n_io_cookie_lang($supported);
        if ($cookieLang !== null) {
            return $cookieLang;
        }
        $header = (string) ($_SERVER['HTTP_ACCEPT_LANGUAGE'] ?? '');
        return j0_i18n_pure_match_accept_lang($header, $supported) ?? $primary;
    }
}

if (!function_exists('j0_i18n_interpolate')) {
    /**
     * Isomorphic placeholder interpolation supporting {name} and {0}.
     * Unresolved placeholders remain literal.
     *
     * @param array<int|string, mixed> $vars
     */
    function j0_i18n_interpolate(string $text, array $vars = []): string
    {
        // @j0:pure
        if ($vars === [] || !str_contains($text, '{')) {
            return $text;
        }
        return (string) preg_replace_callback('/\{([a-zA-Z0-9_]+)\}/', static function (array $m) use ($vars): string {
            $key = $m[1];
            if (array_key_exists($key, $vars)) {
                return (string) $vars[$key];
            }
            if (ctype_digit($key) && array_key_exists((int) $key, $vars)) {
                return (string) $vars[(int) $key];
            }
            return $m[0];
        }, $text);
    }
}

if (!function_exists('L')) {
    /**
     * Short UI string translator supporting positional L('Save', 'Guardar') and associative L(['en' => 'Save']).
     *
     * @param string|array<string, string> $primary
     */
    function L(string|array $primary, mixed ...$args): string
    {
        $store = &j0_i18n_store();
        $supported = $store['langs'];
        $primaryLang = $supported[0] ?? 'en';

        if (is_array($primary)) {
            $vars = (isset($args[0]) && is_array($args[0])) ? $args[0] : [];
            $lang = (isset($args[1]) && is_string($args[1]) && $args[1] !== '') ? strtolower($args[1]) : j0_get_userlang();
            $text = $primary[$lang] ?? $primary[$primaryLang] ?? (string) (reset($primary) ?: '');
            return j0_i18n_interpolate((string) $text, $vars);
        }

        $vars = [];
        if ($args !== [] && is_array(end($args))) {
            $vars = (array) array_pop($args);
        }
        $values = array_merge([$primary], $args);
        $lang = j0_get_userlang();
        $idx = array_search($lang, $supported, true);
        $selected = ($idx !== false && isset($values[$idx]) && is_string($values[$idx])) ? $values[$idx] : $primary;

        return j0_i18n_interpolate($selected, $vars);
    }
}

require_once __DIR__ . '/p0020-i18n-dict.php';