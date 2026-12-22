<?php
// PATH: j0/src/0110-i18n/p0020-i18n-dict.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

if (!function_exists('j0_i18n_store')) {
    require_once __DIR__ . '/p0010-i18n.php';
}

if (!function_exists('j0_i18n_load_dict')) {
    /**
     * @return array<string, mixed>
     */
    function j0_i18n_load_dict(string $lang): array
    {
        $store = &j0_i18n_store();
        if (isset($store['dicts'][$lang])) {
            return $store['dicts'][$lang];
        }

        $merged = [];
        foreach ($store['unit_dirs'] as $dir) {
            $file = $dir . '/i18n/' . $lang . '.json';
            if (!is_file($file) || !is_readable($file)) {
                continue;
            }
            $decoded = json_decode((string) file_get_contents($file), true);
            if (is_array($decoded)) {
                $merged = array_replace($merged, $decoded);
            }
        }

        $store['dicts'][$lang] = $merged;
        return $merged;
    }
}

if (!function_exists('M')) {
    /**
     * Long/structured content translator backed by unit-colocated JSON dictionaries.
     *
     * @param array<int|string, mixed> $vars
     * @param array<string, mixed> $options
     */
    function M(string $id, string $source = '', array $vars = [], array $options = []): string
    {
        $store = &j0_i18n_store();
        $lang = isset($options['lang']) && is_string($options['lang']) ? strtolower($options['lang']) : j0_get_userlang();
        $primaryLang = $store['langs'][0] ?? 'en';
        $format = (string) ($options['format'] ?? 'text');

        if ($store['collect_enabled']) {
            $store['collector'][$id] = [
                'id'          => $id,
                'source'      => $source,
                'source_hash' => substr(sha1($source), 0, 12),
                'format'      => $format,
            ];
        }

        $dict = j0_i18n_load_dict($lang);
        $entry = $dict[$id] ?? null;
        if ($entry === null && $lang !== $primaryLang) {
            $primaryDict = j0_i18n_load_dict($primaryLang);
            $entry = $primaryDict[$id] ?? null;
        }

        if (is_string($entry)) {
            return j0_i18n_interpolate($entry, $vars);
        }
        if (is_array($entry)) {
            $raw = (string) ($entry['rendered'] ?? $entry['text'] ?? $entry['source'] ?? ($source !== '' ? $source : $id));
            return j0_i18n_interpolate($raw, $vars);
        }

        $fallback = $source !== '' ? $source : $id;
        if ($format === 'markdown' && is_callable($store['md_plugin'])) {
            $fallback = (string) ($store['md_plugin'])($fallback);
        }

        return j0_i18n_interpolate($fallback, $vars);
    }
}

if (!function_exists('M_dump')) {
    /**
     * @return string|array<string, array<string, string>>
     */
    function M_dump(bool $asJson = true): string|array
    {
        $store = &j0_i18n_store();
        if (!$asJson) {
            return $store['collector'];
        }
        return (string) json_encode($store['collector'], JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    }
}