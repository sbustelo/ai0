<?php
// PATH: ai0/tools/files/files-scan-state.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

/** @return array<int, array{path: string, label: string}> */
function files_build_path_levels(string $browseRoot): array
{
    if ($browseRoot === '/') {
        return [['path' => '/', 'label' => '/']];
    }
    $levels = [];
    $accum = '';
    foreach (explode('/', trim($browseRoot, '/')) as $idx => $seg) {
        $accum .= '/' . $seg;
        $levels[] = ['path' => $accum, 'label' => str_repeat('  ', $idx) . $seg];
    }
    return $levels;
}

/** @return array<int, array{name: string, is_dir: bool}> */
function files_scan_shallow_items(string $browseRoot): array
{
    $rawEntries = @scandir($browseRoot);
    if (!is_array($rawEntries)) {
        return [];
    }
    $dirs = [];
    $files = [];
    $base = rtrim($browseRoot, '/');
    foreach ($rawEntries as $entry) {
        if ($entry === '.' || $entry === '..') {
            continue;
        }
        if (is_dir($base . '/' . $entry)) {
            $dirs[] = $entry;
        } else {
            $files[] = $entry;
        }
    }
    natcasesort($dirs);
    natcasesort($files);
    $items = [];
    foreach ($dirs as $d) {
        $items[] = ['name' => $d, 'is_dir' => true];
    }
    foreach ($files as $f) {
        $items[] = ['name' => $f, 'is_dir' => false];
    }
    return $items;
}

/**
 * @param array<string, mixed> $ctx
 * @param array<string, mixed> $dumperConfig
 * @return array<string, mixed>
 */
function files_scan_top_level(
    string $browseRoot,
    string $scopeRel,
    string $defaultRoot,
    array $ctx,
    array $dumperConfig
): array {
    $ai0Dir = (string) ($ctx['ai0_dir'] ?? dirname(__DIR__, 2));
    $topNodes = DumperScanner::scanLevel($browseRoot, $dumperConfig, $scopeRel, $defaultRoot, $ai0Dir);
    $total = 0;
    $included = 0;
    foreach ($topNodes as $tn) {
        if (empty($tn['is_dir'])) {
            $total++;
            if (empty($tn['excluded'])) {
                $included++;
            }
        }
    }
    return ['tree' => $topNodes, 'counts' => [], 'total_files' => $total, 'included_files' => $included];
}

/**
 * @param array<string, mixed> $ctx
 * @param array<string, mixed> $dumperConfig
 * @param array<string, mixed> $prefixCfg
 * @return array<string, mixed>
 */
function files_build_scan_state(
    string $browseRoot,
    string $scopeRel,
    string $defaultRoot,
    bool $isShallowMode,
    array $ctx,
    array $dumperConfig,
    array $prefixCfg
): array {
    if ($isShallowMode) {
        return [
            'path_levels'   => files_build_path_levels($browseRoot),
            'shallow_items' => files_scan_shallow_items($browseRoot),
            'scan'          => ['tree' => [], 'counts' => [], 'total_files' => 0, 'included_files' => 0],
            'purge_scan'    => ['discard' => [], 'backup' => [], 'disabled' => [], 'os_junk' => []],
            'restore_scan'  => ['batches' => [], 'total_files' => 0],
        ];
    }
    return [
        'path_levels'   => files_build_path_levels($browseRoot),
        'shallow_items' => [],
        'scan'          => files_scan_top_level($browseRoot, $scopeRel, $defaultRoot, $ctx, $dumperConfig),
        'purge_scan'    => PurgeManager::scan($browseRoot, $prefixCfg, $scopeRel),
        'restore_scan'  => RestoreManager::scan($browseRoot, $scopeRel),
    ];
}