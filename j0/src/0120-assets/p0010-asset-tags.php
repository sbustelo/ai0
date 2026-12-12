<?php
// PATH: j0/src/0120-assets/p0010-asset-tags.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

require_once dirname(__DIR__, 2) . '/core/j0-prefix.php';
require_once dirname(__DIR__, 2) . '/core/j0-scan.php';

if (!function_exists('j0_asset_deps')) {
    /**
     * Internal accumulator for scanned assets, used by j0_static_html for cache invalidation.
     *
     * @param array<int, string>|null $appendFiles
     * @return array<int, string>
     */
    function j0_asset_deps(?array $appendFiles = null): array
    {
        static $deps = [];
        foreach ((array) $appendFiles as $file) {
            $deps[$file] = true;
        }
        return array_keys($deps);
    }
}

if (!function_exists('j0_asset_format_tag')) {
    function j0_asset_format_tag(string $href, string $ext): string
    {
        $esc = htmlspecialchars($href, ENT_QUOTES, 'UTF-8');
        return $ext === 'css' ? "<link rel=\"stylesheet\" href=\"{$esc}\">" : "<script src=\"{$esc}\"></script>";
    }
}

if (!function_exists('j0_asset_collect_sources')) {
    /**
     * @param string|array<int, string> $sources
     * @param array<int, string> $excludePaths
     * @param array<string, mixed> $excludeLookup
     * @return array{files: array<int, string>, complete: bool}
     */
    function j0_asset_collect_sources(string|array $sources, string $ext, array $excludePaths, array $excludeLookup, string $bs): array
    {
        $files = [];
        $complete = true;
        foreach ((array) $sources as $src) {
            if (!is_string($src) || trim($src) === '') {
                $complete = false;
                continue;
            }
            $srcClean = rtrim(str_replace($bs, '/', $src), '/');
            if (is_file($srcClean) && str_ends_with(strtolower($srcClean), '.' . $ext)) {
                if (!isset($excludeLookup[$srcClean])) {
                    $files[] = $srcClean;
                }
            } elseif (is_dir($srcClean)) {
                $scanned = j0_scan_files($srcClean, [$ext], ['_', '.'], $excludePaths);
                if ($scanned === []) {
                    $complete = false;
                }
                $files = array_merge($files, $scanned);
            } else {
                $complete = false;
            }
        }
        return ['files' => array_values(array_unique($files)), 'complete' => $complete];
    }
}

if (!function_exists('j0_asset_maybe_build')) {
    /**
     * @param string|array<int, string> $sources
     * @param array<int, string> $files
     * @param array<int, string> $excludePaths
     * @param array<string, mixed> $buildOptions
     */
    function j0_asset_ensure_bundler(string $outParent): bool
    {
        $canWrite = is_dir($outParent) ? is_writable($outParent) : is_writable(dirname($outParent));
        if (!$canWrite) {
            return false;
        }
        if (!is_dir($outParent)) {
            @mkdir($outParent, 0775, true);
        }
        $bundlerFile = dirname(__DIR__) . '/0190-bundler/p0040-build.php';
        if (!function_exists('j0_build_bundle') && is_file($bundlerFile)) {
            require_once $bundlerFile;
        }
        return function_exists('j0_build_bundle');
    }

    /**
     * @param string|array<int, string> $sources
     * @param array<int, string> $files
     * @param array<int, string> $excludePaths
     * @param array<string, mixed> $buildOptions
     */
    function j0_asset_maybe_build(string|array $sources, array $files, string $rawOut, string $minOut, string $sigFile, string $ext, bool $debug, bool $complete, array $excludePaths, array $buildOptions): void
    {
        if (!$complete || $files === []) {
            return;
        }
        $entries = array_map(static fn(string $f): string => $f . '|' . (int) @filemtime($f) . '|' . (int) @filesize($f), $files);
        $inputsHash = sha1(implode("\n", $entries));
        $minStat = is_file($minOut) ? ((int) @filemtime($minOut) . ':' . (int) @filesize($minOut)) : 'missing';
        $cachedSig = is_file($sigFile) ? trim((string) @file_get_contents($sigFile)) : '';
        if (is_file($minOut) && (!$debug || is_file($rawOut)) && $cachedSig === $inputsHash . '@' . $minStat) {
            return;
        }
        $outParent = dirname($minOut);
        if (!j0_asset_ensure_bundler($outParent)) {
            return;
        }
        $defaultBackup = !(strtolower(basename($outParent)) === 'dist' || (function_exists('j0_is_temp_path') && j0_is_temp_path($rawOut)));
        $valid = array_values(array_filter((array) $sources, static fn($s): bool => is_string($s) && trim($s) !== ''));
        $res = j0_build_bundle(array_merge(['sources' => $valid, 'out_file' => $rawOut, 'ext' => $ext, 'minify' => true, 'backup' => $defaultBackup, 'exclude' => $excludePaths], $buildOptions));
        if (!empty($res['ok'])) {
            clearstatcache(true, $minOut);
            clearstatcache(true, $rawOut);
            $builtStat = is_file($minOut) ? ((int) @filemtime($minOut) . ':' . (int) @filesize($minOut)) : 'missing';
            @file_put_contents($sigFile, $inputsHash . '@' . $builtStat . "\n", LOCK_EX);
        }
    }
}

if (!function_exists('j0_asset_debug_tags')) {
    /** @param array<int, string> $files */
    function j0_asset_debug_tags(array $files, string $ext, string $bs): ?string
    {
        if (!function_exists('j0_path_to_web_url') || !isset($_SERVER['DOCUMENT_ROOT']) || $_SERVER['DOCUMENT_ROOT'] === '') {
            return null;
        }
        $tags = [];
        foreach ($files as $absFile) {
            $normFile = function_exists('j0_logical_path') ? j0_logical_path($absFile) : str_replace($bs, '/', $absFile);
            $mappedUrl = j0_path_to_web_url($normFile);
            if ($mappedUrl === null) {
                return null;
            }
            $tags[] = j0_asset_format_tag($mappedUrl . '?v=' . (int) @filemtime($absFile), $ext);
        }
        return $tags !== [] ? implode("\n", $tags) : null;
    }
}

if (!function_exists('j0_asset_tags')) {
    /**
     * @param string|array<int, string> $sources
     * @param array<string, mixed> $buildOptions
     */
    function j0_asset_tags(string|array $sources, string $outBase, string $webBase, string $ext, bool $debug = false, array $buildOptions = []): string
    {
        $bs = chr(92);
        $extClean = strtolower(ltrim($ext, '.'));
        $outClean = str_replace($bs, '/', $outBase);
        $rawOut = "{$outClean}.{$extClean}";
        $minOut = "{$outClean}.min.{$extClean}";
        $sigFile = dirname($outClean) . '/.' . basename($outClean) . '.' . $extClean . '.sig';
        $webClean = rtrim(str_replace($bs, '/', $webBase), '/');
        $webPrefix = $webClean === '' ? '' : $webClean . '/';
        $excludePaths = [$rawOut, $minOut];

        $collected = j0_asset_collect_sources($sources, $extClean, $excludePaths, array_flip($excludePaths), $bs);
        $files = $collected['files'];
        $complete = $collected['complete'];
        j0_asset_deps($files);
        j0_asset_maybe_build($sources, $files, $rawOut, $minOut, $sigFile, $extClean, $debug, $complete, $excludePaths, $buildOptions);

        if ((!$debug || !$complete || $files === []) && is_file($minOut)) {
            return j0_asset_format_tag($webPrefix . basename($minOut) . '?v=' . (int) filemtime($minOut), $extClean);
        }
        $debugOut = j0_asset_debug_tags($files, $extClean, $bs);
        if ($debugOut !== null) {
            return $debugOut;
        }
        if (is_file($rawOut)) {
            return j0_asset_format_tag($webPrefix . basename($rawOut) . '?v=' . (int) filemtime($rawOut), $extClean);
        }
        return is_file($minOut)
            ? j0_asset_format_tag($webPrefix . basename($minOut) . '?v=' . (int) filemtime($minOut), $extClean)
            : '';
    }
}