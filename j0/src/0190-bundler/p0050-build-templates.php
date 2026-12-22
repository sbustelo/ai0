<?php
// PATH: j0/src/0190-bundler/p0050-build-templates.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

require_once dirname(__DIR__, 2) . '/core/j0-scan.php';
require_once dirname(__DIR__) . '/0140-templates/p0010-templates.php';
require_once dirname(__DIR__) . '/0180-fs-io/p0020-save.php';

if (!function_exists('j0_templates_collect_files')) {
    /**
     * @param array<string, mixed> $options
     * @return array<int, string>
     */
    function j0_templates_collect_files(array $options, string $outFile, string $bs): array
    {
        $excludePaths = [$outFile];
        foreach ((array) ($options['exclude'] ?? []) as $ex) {
            $excludePaths[] = str_replace($bs, '/', (string) $ex);
        }
        $sources = $options['sources'] ?? (isset($options['src_dir']) ? [$options['src_dir']] : []);
        $files = [];
        foreach ((array) $sources as $src) {
            $clean = rtrim(str_replace($bs, '/', (string) $src), '/');
            if (is_file($clean) && str_ends_with(strtolower($clean), '.html')) {
                $files[] = $clean;
            } elseif (is_dir($clean)) {
                $files = array_merge($files, j0_scan_files($clean, ['html'], ['_', '.'], $excludePaths));
            }
        }
        return array_values(array_unique($files));
    }
}

if (!function_exists('j0_build_templates')) {
    /**
     * @param array<string, mixed> $options
     * @return array{ok: bool, files_count: int, out_file: string, collisions: array<int, string>, reason: string}
     */
    function j0_build_templates(array $options): array
    {
        $bs = chr(92);
        $outFile = str_replace($bs, '/', (string) $options['out_file']);
        $doBackup = (bool) ($options['backup'] ?? !(function_exists('j0_is_temp_path') && j0_is_temp_path($outFile)));
        $files = j0_templates_collect_files($options, $outFile, $bs);
        if ($files === []) {
            return ['ok' => false, 'files_count' => 0, 'out_file' => $outFile, 'collisions' => [], 'reason' => 'no_sources'];
        }

        $seen = [];
        $collisions = [];
        $blocks = [];
        foreach ($files as $file) {
            $compiled = j0_compile_client_template($file);
            $id = $compiled['id'];
            if ($id === '') {
                continue;
            }
            if (isset($seen[$id])) {
                $collisions[] = "Duplicate template ID '{$id}': {$seen[$id]} vs {$file}";
                continue;
            }
            $seen[$id] = $file;
            $blocks[] = $compiled['html'];
        }
        if ($collisions !== []) {
            return ['ok' => false, 'files_count' => count($files), 'out_file' => $outFile, 'collisions' => $collisions, 'reason' => 'id_collision'];
        }
        $saveRes = j0_smart_save($outFile, implode("\n", $blocks) . "\n", $doBackup);
        return ['ok' => true, 'files_count' => count($blocks), 'out_file' => $outFile, 'collisions' => [], 'reason' => $saveRes['reason']];
    }
}