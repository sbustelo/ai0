<?php
// PATH: j0/src/0190-bundler/p0035-bundles-build.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

if (!function_exists('j0_discover_bundles')) {
    require_once __DIR__ . '/p0030-bundles.php';
}

if (!function_exists('j0_write_bundle_sig')) {
    /** @param array<string, mixed> $bundle */
    function j0_write_bundle_sig(array $bundle, string $extClean): void
    {
        $sigEntries = [];
        foreach ((array) ($bundle['sources'] ?? []) as $file) {
            $sigEntries[] = $file . '|' . (int) @filemtime($file) . '|' . (int) @filesize($file);
        }
        $inputsHash = sha1(implode("\n", $sigEntries));
        $minFile = (string) ($bundle['min_file'] ?? '');
        clearstatcache(true, $minFile);
        clearstatcache(true, (string) ($bundle['raw_file'] ?? ''));
        $builtStat = ($minFile !== '' && is_file($minFile))
            ? ((int) @filemtime($minFile) . ':' . (int) @filesize($minFile))
            : 'missing';
        $outBase = (string) $bundle['out_base'];
        $sigFile = dirname($outBase) . '/.' . basename($outBase) . '.' . $extClean . '.sig';
        @file_put_contents($sigFile, $inputsHash . '@' . $builtStat . "\n", LOCK_EX);
    }
}

if (!function_exists('j0_build_bundles')) {
    /**
     * Builds and minifies all active root-level bundles in $rootDir.
     *
     * @param array<string, mixed> $options
     * @return array{bundles: array<int, array<string, mixed>>, warnings: array<int, string>}
     */
    function j0_build_bundles(string $rootDir, string $ext, array $options = []): array
    {
        $extClean = strtolower(ltrim($ext, '.'));
        $discovered = j0_discover_bundles($rootDir, $extClean, $options);
        $warnings = [];
        $results = [];

        foreach ($discovered as $bundle) {
            if ($bundle['missing']) {
                $target = is_link($bundle['path']) ? (string) @readlink($bundle['path']) : $bundle['path'];
                $warnings[] = "Missing symlink target for '{$bundle['name']}' ({$target}), skipped.";
                continue;
            }
            if ($bundle['empty']) {
                continue;
            }

            $buildOpts = array_merge([
                'sources'  => $bundle['sources'],
                'out_file' => $bundle['raw_file'],
                'ext'      => $extClean,
                'minify'   => true,
                'backup'   => true,
                'exclude'  => [$bundle['raw_file'], $bundle['min_file']],
            ], $options);

            $res = j0_build_bundle($buildOpts);
            if (!empty($res['ok'])) {
                j0_write_bundle_sig($bundle, $extClean);
            }

            $results[] = [
                'bundle' => $bundle,
                'build'  => $res,
            ];
        }

        return [
            'bundles'  => $results,
            'warnings' => $warnings,
        ];
    }
}