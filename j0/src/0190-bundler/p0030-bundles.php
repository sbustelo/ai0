<?php
// PATH: j0/src/0190-bundler/p0030-bundles.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

require_once dirname(__DIR__, 2) . '/core/j0-scan.php';
require_once dirname(__DIR__, 2) . '/core/j0-prefix.php';
require_once dirname(__DIR__, 2) . '/core/j0-locate.php';
require_once __DIR__ . '/p0040-build.php';

if (!function_exists('j0_bundle_record')) {
    /**
     * @param array<int, string> $sources
     * @return array<string, mixed>
     */
    function j0_bundle_record(string $rootClean, string $bundleName, string $abs, string $extClean, array $sources, bool $missing, bool $empty): array
    {
        $meta = j0_locate_parse_module($bundleName);
        $outBase = $rootClean . '/' . $bundleName;
        return [
            'name'     => $bundleName,
            'sem_id'   => $meta['sem_id'],
            'tier'     => $meta['tier'],
            'tags'     => $meta['tags'],
            'is_admin' => in_array('isadmin', $meta['tags'], true),
            'path'     => $abs,
            'out_base' => $outBase,
            'raw_file' => $outBase . '.' . $extClean,
            'min_file' => $outBase . '.min.' . $extClean,
            'sources'  => $sources,
            'missing'  => $missing,
            'empty'    => $empty,
        ];
    }
}

if (!function_exists('j0_bundle_scan_dir_sources')) {
    /** @return array<int, string> */
    function j0_bundle_scan_dir_sources(string $abs, string $extClean, string $sortMode, bool $allowBleed = false): array
    {
        $sources = [];
        $minSuffix = '.min.' . $extClean;
        foreach (j0_scan_files($abs, [$extClean], ['_', '.'], [], $sortMode) as $srcFile) {
            if (str_ends_with(strtolower($srcFile), $minSuffix)) {
                continue;
            }
            if (!$allowBleed && j0_build_is_bleed_path($srcFile)) {
                continue;
            }
            $sources[] = $srcFile;
        }
        return $sources;
    }
}

if (!function_exists('j0_bundle_from_entry')) {
    /**
     * @param array<string, bool> $dirSet
     * @return array<string, mixed>|null
     */
    function j0_bundle_from_entry(string $rootClean, string $entry, string $extClean, string $sortMode, array $dirSet): ?array
    {
        $abs = $rootClean . '/' . $entry;
        $isBrokenLink = is_link($abs) && !file_exists($abs);
        if ($isBrokenLink || is_dir($abs)) {
            $allowBleed = j0_build_is_bleed_path($abs);
            $sources = $isBrokenLink ? [] : j0_bundle_scan_dir_sources($abs, $extClean, $sortMode, $allowBleed);
            return j0_bundle_record($rootClean, $entry, $abs, $extClean, $sources, $isBrokenLink, !$isBrokenLink && $sources === []);
        }
        if (!is_file($abs)) {
            return null;
        }
        $lower = strtolower($entry);
        if (!str_ends_with($lower, '.' . $extClean) || str_ends_with($lower, '.min.' . $extClean)) {
            return null;
        }
        $bundleName = substr($entry, 0, -(strlen($extClean) + 1));
        if ($bundleName === '' || isset($dirSet[$bundleName])) {
            return null;
        }
        return j0_bundle_record($rootClean, $bundleName, $abs, $extClean, [$abs], false, false);
    }
}

if (!function_exists('j0_discover_bundles')) {
    /**
     * @param array<string, mixed> $options
     * @return array<int, array<string, mixed>>
     */
    function j0_discover_bundles(string $rootDir, string $ext, array $options = []): array
    {
        $rootClean = rtrim(str_replace(chr(92), '/', $rootDir), '/');
        $entries = is_dir($rootClean) ? @scandir($rootClean) : false;
        if (!is_array($entries)) {
            return [];
        }
        sort($entries, SORT_NATURAL);
        $extClean = strtolower(ltrim($ext, '.'));
        $sortMode = (string) ($options['sort'] ?? 'tree');

        $active = [];
        $dirSet = [];
        foreach ($entries as $entry) {
            if ($entry === '.' || $entry === '..' || j0_classify_prefix($entry)['excluded_by_default']) {
                continue;
            }
            $active[] = $entry;
            if (is_dir($rootClean . '/' . $entry)) {
                $dirSet[$entry] = true;
            }
        }

        $bundles = [];
        foreach ($active as $entry) {
            $rec = j0_bundle_from_entry($rootClean, $entry, $extClean, $sortMode, $dirSet);
            if ($rec !== null) {
                $bundles[] = $rec;
            }
        }
        return $bundles;
    }
}

require_once __DIR__ . '/p0035-bundles-build.php';