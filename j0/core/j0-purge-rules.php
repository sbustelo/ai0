<?php
// PATH: j0/core/j0-purge-rules.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

if (!function_exists('j0_classify_prefix')) {
    require_once __DIR__ . '/j0-prefix.php';
}

if (!function_exists('j0_is_temp_dirname')) {
    /**
     * Checks whether a single directory segment represents a regenerable temp/cache directory.
     */
    function j0_is_temp_dirname(string $segment): bool
    {
        $lower = strtolower(trim($segment));
        return in_array($lower, [
            '_j0-temp',
            '_temp',
            '.temp',
            'temp',
            '_tmp',
            '.tmp',
            'tmp',
            '_cache',
            '.cache',
            'cache',
        ], true);
    }
}

if (!function_exists('j0_is_temp_path')) {
    /**
     * Checks whether any directory segment in $path is a regenerable temp/cache directory.
     */
    function j0_is_temp_path(string $path): bool
    {
        $norm = trim(str_replace(chr(92), '/', $path), '/');
        if ($norm === '') {
            return false;
        }
        foreach (explode('/', $norm) as $seg) {
            if (j0_is_temp_dirname($seg)) {
                return true;
            }
        }
        return false;
    }
}

if (!function_exists('j0_os_junk_rule_matches')) {
    function j0_os_junk_rule_matches(string $lowerName, string $pat): bool
    {
        if ($pat === '') {
            return false;
        }
        if (str_ends_with($pat, '*')) {
            $prefix = strtolower(substr($pat, 0, -1));
            return $prefix !== '' && str_starts_with($lowerName, $prefix);
        }
        return $lowerName === strtolower($pat);
    }
}

if (!function_exists('j0_match_os_junk')) {
    /**
     * SSOT matcher for OS metadata junk files (.DS_Store, ._* AppleDouble, Thumbs.db, etc.).
     *
     * @param array<string, mixed> $prefixConfig
     */
    function j0_match_os_junk(string $name, array $prefixConfig = []): ?string
    {
        $rules = (isset($prefixConfig['os_junk']) && is_array($prefixConfig['os_junk']))
            ? $prefixConfig['os_junk']
            : (array) (j0_default_prefix_config()['os_junk'] ?? []);
        $lowerName = strtolower($name);
        foreach ($rules as $pattern => $label) {
            if (is_string($label) && $label !== '' && j0_os_junk_rule_matches($lowerName, (string) $pattern)) {
                return $label;
            }
        }
        return null;
    }
}

if (!function_exists('j0_classify_purge_item')) {
    /**
     * SSOT classifier for Space Reclamation (Purge).
     *
     * @param array<string, mixed> $prefixConfig
     * @return array{bucket: string, marker: string, preselected: bool}|null
     */
    function j0_classify_purge_item(string $name, array $prefixConfig = [], bool $insideTemp = false): ?array
    {
        if ($name === '' || j0_is_temp_dirname($name)) {
            return null;
        }

        if (str_starts_with($name, '_')) {
            $info = j0_classify_prefix($name, $prefixConfig);
            $state = $info['state'];
            if ($insideTemp && $state !== 'backup' && $state !== 'discard') {
                return null;
            }
            $bucket = in_array($state, ['discard', 'backup', 'disabled'], true) ? $state : 'disabled';
            return [
                'bucket'      => $bucket,
                'marker'      => $info['marker'],
                'preselected' => $info['purge_preselected'],
            ];
        }

        $junkLabel = j0_match_os_junk($name, $prefixConfig);
        if ($junkLabel !== null) {
            return [
                'bucket'      => 'os_junk',
                'marker'      => $junkLabel,
                'preselected' => true,
            ];
        }

        return null;
    }
}