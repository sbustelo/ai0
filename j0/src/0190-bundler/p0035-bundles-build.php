<?php
// PATH: j0/src/0190-bundler/p0035-bundles-build.php
declare(strict_types=1);

if (!function_exists('j0_discover_bundles')) {
    require_once __DIR__ . '/p0030-bundles.php';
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
                $sigEntries = [];
                foreach ($bundle['sources'] as $file) {
                    $mtime = (int) @filemtime($file);
                    $size = (int) @filesize($file);
                    $sigEntries[] = $file . '|' . $mtime . '|' . $size;
                }
                $sigFile = dirname($bundle['out_base']) . '/.' . basename($bundle['out_base']) . '.' . $extClean . '.sig';
                @file_put_contents($sigFile, sha1(implode("\n", $sigEntries)) . "\n", LOCK_EX);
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