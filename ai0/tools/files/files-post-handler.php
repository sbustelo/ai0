<?php
// PATH: ai0/tools/files/files-post-handler.php
declare(strict_types=1);

require_once __DIR__ . '/files-item-ops.php';

/**
 * Processes POST actions for ai0/tools/files/index.php.
 *
 * @param array<string, mixed> $ctx
 * @param array<string, mixed> $post
 * @param array<string, mixed> $dumperConfig
 * @param array<string, mixed> $prefixCfg
 * @return array{flash: ?string, flash_type: string, dump_output: ?string, compact: bool, active_tab: string, has_explicit_tab: bool}
 */
/**
 * @param array<string, mixed> $post
 * @param array<string, mixed> $prefixCfg
 * @param array<string, mixed> $res
 * @return array<string, mixed>|null
 */
function files_handle_maintenance_post(string $postAction, array $post, string $browseRoot, array $prefixCfg, array $res): ?array
{
    if ($postAction === 'purge_selected') {
        $items = isset($post['items']) && is_array($post['items']) ? $post['items'] : [];
        $deleted = PurgeManager::deleteSelected($browseRoot, $items, $prefixCfg);
        $res['flash'] = L('Purge completed: {0} item(s) permanently deleted.', 'Purga completada: {0} ítem(s) eliminado(s) permanentemente.', [$deleted]);
        $res['active_tab'] = 'purge';
        $res['has_explicit_tab'] = true;
        return $res;
    }
    if ($postAction === 'restore_batch') {
        $ts = (string) ($post['timestamp'] ?? '');
        $restored = RestoreManager::restoreBatch($browseRoot, $ts);
        $res['flash'] = L('Batch {0} restored ({1} files).', 'Lote {0} restaurado ({1} archivos).', [$ts, count($restored)]);
        $res['active_tab'] = 'restore';
        $res['has_explicit_tab'] = true;
        return $res;
    }
    if ($postAction === 'restore_single') {
        $restoredFile = RestoreManager::restoreSingle($browseRoot, (string) ($post['backup_rel'] ?? ''));
        $res['flash'] = $restoredFile !== null
            ? L('Restored: {0}', 'Restaurado: {0}', [$restoredFile])
            : L('Failed to restore selected backup file.', 'No se pudo restaurar el archivo de respaldo seleccionado.');
        $res['flash_type'] = $restoredFile !== null ? 'j0ui-alert-success' : 'j0ui-alert-danger';
        $res['active_tab'] = 'restore';
        $res['has_explicit_tab'] = true;
        return $res;
    }
    return null;
}

function files_handle_post(
    array $ctx,
    array $post,
    string $browseRoot,
    string $scanRoot,
    string $defaultRoot,
    array $dumperConfig,
    array $prefixCfg,
    string $activeTab,
    bool $hasExplicitTab
): array {
    $res = [
        'flash'            => null,
        'flash_type'       => 'j0ui-alert-success',
        'dump_output'      => null,
        'compact'          => false,
        'active_tab'       => $activeTab,
        'has_explicit_tab' => $hasExplicitTab,
    ];
    $postAction = (string) ($post['action'] ?? '');

    $maintRes = files_handle_maintenance_post($postAction, $post, $browseRoot, $prefixCfg, $res);
    if ($maintRes !== null) {
        return $maintRes;
    }
    if ($postAction === 'generate_dump') {
        return files_handle_generate_dump($ctx, $post, $browseRoot, $scanRoot, $defaultRoot, $dumperConfig, $res);
    }

    $itemRes = files_handle_item_post($postAction, $post, $scanRoot);
    if ($itemRes !== null) {
        $res['flash'] = $itemRes['flash'];
        $res['flash_type'] = $itemRes['flash_type'];
    }
    return $res;
}

/**
 * @param array<string, mixed> $ctx
 * @param array<string, mixed> $post
 * @param array<string, mixed> $dumperConfig
 * @param array<string, mixed> $res
 * @return array<string, mixed>
 */
function files_handle_generate_dump(
    array $ctx,
    array $post,
    string $browseRoot,
    string $scanRoot,
    string $defaultRoot,
    array $dumperConfig,
    array $res
): array {
    $selected = isset($post['selected_files']) && is_array($post['selected_files']) ? $post['selected_files'] : [];
    $compact = isset($post['compact']) && $post['compact'] === '1';
    $resolveSymlinks = isset($post['resolve_symlinks']) && $post['resolve_symlinks'] === '1';
    $dumperConfig['resolve_symlinks'] = $resolveSymlinks;
    $dumpOutput = DumperFormatter::buildDump($scanRoot, $selected, $dumperConfig['binary_extensions'], $compact, $dumperConfig);
    $res['dump_output'] = $dumpOutput;
    $res['compact'] = $compact;

    $byteLen = strlen($dumpOutput);
    $includedCount = substr_count($dumpOutput, '// PATH:');
    if ($byteLen === 0 || $includedCount === 0) {
        $tempDir = rtrim(str_replace(chr(92), '/', (string) ($ctx['temp_dir'] ?? ($defaultRoot . '/_j0-temp'))), '/');
        if (is_dir($tempDir) || @mkdir($tempDir, 0775, true)) {
            $logEntry = [
                'ts'             => date('c'),
                'browse_root'    => $browseRoot,
                'post_count'     => count($selected),
                'max_input_vars' => (string) ini_get('max_input_vars'),
                'included_files' => $includedCount,
                'bytes'          => $byteLen,
                'sample_paths'   => array_slice(array_map('strval', $selected), 0, 25),
            ];
            @file_put_contents($tempDir . '/dumper.log', json_encode($logEntry, JSON_UNESCAPED_SLASHES) . "\n", FILE_APPEND | LOCK_EX);
        }
    }
    return $res;
}