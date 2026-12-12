<?php
// PATH: j0/core/j0-use.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

if (!function_exists('j0_scan_files')) {
    require_once __DIR__ . '/j0-scan.php';
}
if (!function_exists('j0_strip_order_prefix')) {
    require_once __DIR__ . '/j0-parse-entry.php';
}

if (!function_exists('j0_root')) {
    /**
     * Returns the normalized root directory of the j0 framework.
     */
    function j0_root(): string
    {
        $raw = defined('J0_DIR') ? (string) J0_DIR : dirname(__DIR__);
        return rtrim(str_replace(chr(92), '/', $raw), '/');
    }
}

if (!function_exists('j0_list_visible_subdirs')) {
    /**
     * @param array<int, string> $reserved
     * @return array<string, string>
     */
    function j0_list_visible_subdirs(string $dir, array $reserved = []): array
    {
        $entries = @scandir($dir);
        if (!is_array($entries)) {
            return [];
        }
        sort($entries, SORT_NATURAL);
        $out = [];
        foreach ($entries as $entry) {
            if ($entry === '' || in_array($entry, $reserved, true) || j0_scan_is_excluded_name($entry, ['_', '.'])) {
                continue;
            }
            $abs = $dir . '/' . $entry;
            if (is_dir($abs)) {
                $out[$entry] = $abs;
            }
        }
        return $out;
    }
}

if (!function_exists('j0_src_layers')) {
    /**
     * Registry of extra modular src/ directories mounted above j0/src (Union Mount layers).
     *
     * @return array<int, string>
     */
    function j0_src_layers(?string $addDir = null): array
    {
        static $layers = [];
        if ($addDir !== null) {
            $clean = rtrim(str_replace(chr(92), '/', trim($addDir)), '/');
            if ($clean !== '' && is_dir($clean) && !in_array($clean, $layers, true)) {
                $layers[] = $clean;
            }
        }
        return $layers;
    }
}

if (!function_exists('j0_register_src_layer')) {
    function j0_register_src_layer(string $srcDir): void { j0_src_layers($srcDir); }
}

if (!function_exists('j0_register_src_domain')) {
    /** @param array<string, array<int, string>> $domains */
    function j0_register_src_domain(string $entry, string $abs, array &$domains): void
    {
        if (!in_array($abs, $domains[$entry] ?? [], true)) {
            $domains[$entry][] = $abs;
        }
        $base = explode('--', $entry, 2)[0];
        $sem = j0_strip_order_prefix($base);
        foreach ([$base, $sem] as $alias) {
            if ($alias !== '' && $alias !== $entry && !in_array($abs, $domains[$alias] ?? [], true)) {
                $domains[$alias][] = $abs;
            }
        }
    }
}

if (!function_exists('j0_collect_src_roots')) {
    /**
     * @param array<int, string> $extraLayers
     * @return array<int, string>
     */
    function j0_collect_src_roots(string $root, array $extraLayers): array
    {
        $chainFn = static fn(string $d): array => function_exists('j0_self_chain') ? j0_self_chain($d) : [$d];
        $srcRoots = [];
        foreach ($chainFn($root) as $j0Layer) {
            array_push($srcRoots, ...$chainFn($j0Layer . '/src'));
        }
        foreach ($extraLayers as $extra) {
            array_push($srcRoots, ...$chainFn($extra));
        }
        return array_values(array_filter($srcRoots, 'is_dir'));
    }
}

if (!function_exists('j0_discover_domains')) {
    /** @return array<string, array<int, string>> */
    function j0_discover_domains(): array
    {
        static $cachedRoot = null;
        static $cachedDomains = null;

        $root = j0_root();
        $extraLayers = j0_src_layers();
        $simFlag = (defined('J0_SIMULATE_CORE') && J0_SIMULATE_CORE === true) ? '1' : '0';
        $cacheKey = $root . '|' . $simFlag . '|' . implode('|', $extraLayers);
        if ($cachedDomains !== null && $cachedRoot === $cacheKey) {
            return $cachedDomains;
        }

        $domains = [];
        $allDirs = [];
        foreach (j0_list_visible_subdirs($root, ['src', 'quickstart', 'examples', 'docs', 'self']) as $entry => $abs) {
            if (!function_exists('j0_parse_entry') || (j0_parse_entry($entry)['sem_id'] ?? '') !== 'self') {
                $domains[$entry] = [$abs];
                $allDirs[] = $abs;
            }
        }
        foreach (j0_collect_src_roots($root, $extraLayers) as $srcDir) {
            foreach (j0_list_visible_subdirs($srcDir) as $entry => $abs) {
                j0_register_src_domain($entry, $abs, $domains);
                $allDirs[] = $abs;
            }
        }
        $domains['all'] = array_values(array_unique($allDirs));
        $cachedRoot = $cacheKey;
        $cachedDomains = $domains;
        return $domains;
    }
}

if (!function_exists('j0_include_domain_dir')) {
    /**
     * @param array<string, bool> $loadedFiles
     * @param array<int, string> $included
     */
    function j0_include_domain_dir(string $dir, array &$loadedFiles, array &$included): void
    {
        foreach (j0_scan_files($dir, ['php']) as $phpFile) {
            if (!isset($loadedFiles[$phpFile])) {
                $loadedFiles[$phpFile] = true;
                require_once $phpFile;
                $included[] = $phpFile;
            }
        }
    }
}

if (!function_exists('j0_use')) {
    /** @return array<int, string> */
    function j0_use(string ...$domains): array
    {
        static $loadedDomains = [];
        static $loadedFiles = [];

        $domainDirs = j0_discover_domains();
        $included = [];

        foreach ($domains as $domain) {
            $key = strtolower(trim($domain));
            if ($key === '' || !isset($domainDirs[$key]) || isset($loadedDomains[$key])) {
                continue;
            }
            $loadedDomains[$key] = true;
            foreach ($domainDirs[$key] as $dir) {
                j0_include_domain_dir($dir, $loadedFiles, $included);
            }
        }
        return $included;
    }
}

require_once __DIR__ . '/j0-use-assets.php';