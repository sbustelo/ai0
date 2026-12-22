<?php
// PATH: j0/src/0190-bundler/p0040-build.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

require_once dirname(__DIR__, 2) . '/core/j0-prefix.php';
require_once dirname(__DIR__, 2) . '/core/j0-scan.php';
require_once __DIR__ . '/p0010-concat.php';
require_once __DIR__ . '/p0020-minify.php';
require_once dirname(__DIR__) . '/0180-fs-io/p0020-save.php';

if (!function_exists('j0_build_is_bleed_path')) {
    function j0_build_is_bleed_path(string $path): bool
    {
        // @j0:pure
        return preg_match('/--bleed(?:-|\.|\/|\z)/i', str_replace(chr(92), '/', $path)) === 1;
    }
}

if (!function_exists('j0_build_append_dir_sources')) {
    /**
     * @param array<int, string> $excludePaths
     * @param array<int, string> $files
     */
    function j0_build_append_dir_sources(string $dir, string $ext, array $excludePaths, bool $allowBleed, array &$files): void
    {
        foreach (j0_scan_files($dir, [$ext], ['_', '.'], $excludePaths) as $scanned) {
            if ($allowBleed || !j0_build_is_bleed_path($scanned)) {
                $files[] = $scanned;
            }
        }
    }
}

if (!function_exists('j0_build_collect_sources')) {
    /**
     * @param array<string, mixed> $options
     * @param array<int, string> $excludePaths
     * @return array<int, string>
     */
    function j0_build_collect_sources(array $options, string $ext, array $excludePaths, string $bs, bool $allowBleed = false): array
    {
        $excludeLookup = array_flip($excludePaths);
        $sources = $options['sources'] ?? (isset($options['src_dir']) ? [$options['src_dir']] : []);
        $files = [];
        foreach ((array) $sources as $src) {
            $clean = rtrim(str_replace($bs, '/', (string) $src), '/');
            if (!$allowBleed && j0_build_is_bleed_path($clean)) {
                continue;
            }
            if (is_file($clean) && str_ends_with(strtolower($clean), '.' . $ext) && !isset($excludeLookup[$clean])) {
                $files[] = $clean;
            } elseif (is_dir($clean)) {
                j0_build_append_dir_sources($clean, $ext, $excludePaths, $allowBleed, $files);
            }
        }
        return array_values(array_unique($files));
    }
}

if (!function_exists('j0_build_bundle')) {
    /**
     * @param array<string, mixed> $options
     * @return array{ok: bool, files_count: int, bundle_file: string, min_file: string|null, reason: string}
     */
    function j0_build_bundle(array $options): array
    {
        $bs = chr(92);
        $outFile = str_replace($bs, '/', (string) $options['out_file']);
        $ext = strtolower(ltrim((string) $options['ext'], '.'));
        $doBackup = (bool) ($options['backup'] ?? !(function_exists('j0_is_temp_path') && j0_is_temp_path($outFile)));
        $header = ((string) ($options['header'] ?? '')) !== '' ? (string) $options['header'] : '/*! j0 compiled */';
        $info = pathinfo($outFile);
        $computedMinFile = ($info['dirname'] ?? '.') . '/' . ($info['filename'] ?? 'bundle') . '.min.' . $ext;

        $excludePaths = [$outFile, $computedMinFile];
        foreach ((array) ($options['exclude'] ?? []) as $ex) {
            $excludePaths[] = str_replace($bs, '/', (string) $ex);
        }

        $allowBleed = (bool) ($options['allow_bleed'] ?? j0_build_is_bleed_path($outFile));
        $files = j0_build_collect_sources($options, $ext, $excludePaths, $bs, $allowBleed);
        if ($files === []) {
            return ['ok' => false, 'files_count' => 0, 'bundle_file' => $outFile, 'min_file' => null, 'reason' => 'no_sources'];
        }

        $rawBundle = j0_concat_files($files, $ext === 'js' ? "\n;\n" : "\n", $header, (bool) ($options['markers'] ?? true));
        if (isset($options['transform']) && is_callable($options['transform'])) {
            $rawBundle = (string) ($options['transform'])($rawBundle, $ext);
        }
        $saveRaw = j0_smart_save($outFile, $rawBundle, $doBackup);

        $minFile = null;
        if ($options['minify'] ?? true) {
            $minFile = $computedMinFile;
            $minCode = $ext === 'css' ? j0_minify_css($rawBundle, $options) : j0_minify_js($rawBundle, $options);
            j0_smart_save($minFile, $minCode, $doBackup);
        }
        return ['ok' => true, 'files_count' => count($files), 'bundle_file' => $outFile, 'min_file' => $minFile, 'reason' => $saveRaw['reason']];
    }
}