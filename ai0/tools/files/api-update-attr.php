<?php
// PATH: ai0/tools/files/api-update-attr.php
declare(strict_types=1);

require_once __DIR__ . '/api-update-icon.php';

function files_api_priv_to_nibble(string $priv, int $origBits, bool $isDir): int
{
    $execBit = $isDir ? 1 : ($origBits & 1);
    if ($priv === 'rw') {
        return 6 | $execBit;
    }
    return $priv === 'r' ? (4 | $execBit) : 0;
}

/**
 * @param array<string, mixed> $input
 * @return array<string, mixed>
 */
function files_api_update_permissions(array $input, string $targetAbs, bool $isDir): array
{
    $perms = @fileperms($targetAbs);
    $origMode = $perms !== false ? ($perms & 0777) : ($isDir ? 0755 : 0644);
    $o = files_api_priv_to_nibble((string) ($input['owner'] ?? 'rw'), ($origMode >> 6) & 7, $isDir);
    $g = files_api_priv_to_nibble((string) ($input['group'] ?? 'r'), ($origMode >> 3) & 7, $isDir);
    $e = files_api_priv_to_nibble((string) ($input['everyone'] ?? 'r'), $origMode & 7, $isDir);
    if (!@chmod($targetAbs, ($o << 6) | ($g << 3) | $e)) {
        return ['ok' => false, 'message' => L('Failed to update permissions.', 'Error al actualizar permisos.')];
    }
    return ['ok' => true, 'message' => L('Permissions updated.', 'Permisos actualizados.')];
}

/**
 * @param array<string, mixed> $ctx
 * @param array<string, mixed> $input
 * @param array<string, mixed> $iconsCfg
 * @return array<string, mixed>
 */
/**
 * @param array<string, mixed> $ctx
 * @param array<string, mixed> $iconsCfg
 */
function files_api_fallback_project_root(array &$ctx, array $iconsCfg, string $targetAbs, string $tempDirPath, string $defaultRoot): void
{
    if (function_exists('ai0_list_declared_roots')) {
        ai0_list_declared_roots($tempDirPath, $defaultRoot);
    }
    if ($targetAbs !== (string) ($ctx['project_root'] ?? '')) {
        return;
    }
    $parentMarker = ai0_find_root_marker(dirname($targetAbs), $iconsCfg);
    $fallbackRoot = ($parentMarker !== null && $parentMarker['dir'] !== '') ? $parentMarker['dir'] : $defaultRoot;
    $st = ai0_get_state($ctx);
    $st['project_root'] = $fallbackRoot;
    ai0_save_state($ctx, $st);
    $ctx['project_root'] = $fallbackRoot;
}

/**
 * @param array<string, mixed> $ctx
 * @param array<string, mixed> $input
 * @param array<string, mixed> $iconsCfg
 * @return array<string, mixed>
 */
function files_api_update_project_root(array &$ctx, array $input, array $iconsCfg, string $targetAbs, string $relPath, string $defaultRoot): array
{
    $enableRoot = !empty($input['value']);
    $tempDirPath = (string) ($ctx['temp_dir'] ?? '');
    $ok = ai0_write_root_marker($targetAbs, ['is_project_root' => $enableRoot], $tempDirPath);
    if ($ok && $enableRoot) {
        ai0_set_project_root($ctx, $targetAbs);
    } elseif ($ok) {
        files_api_fallback_project_root($ctx, $iconsCfg, $targetAbs, $tempDirPath, $defaultRoot);
    }
    $resolved = array_merge(['value' => '📁', 'url' => ''], function_exists('ai0_resolve_icon') ? ai0_resolve_icon($targetAbs, $ctx, 'dir') : []);
    $okMsg = $enableRoot ? L('Marked as Project Root.', 'Marcado como Project Root.') : L('Unmarked as Project Root.', 'Desmarcado como Project Root.');
    return [
        'ok'              => $ok,
        'is_project_root' => $enableRoot,
        'rel'             => $relPath,
        'abs_path'        => $targetAbs,
        'icon'            => (string) $resolved['value'],
        'icon_url'        => (string) $resolved['url'],
        'message'         => $ok ? $okMsg : L('Failed to update folder metadata.', 'Error al actualizar metadata de carpeta.'),
    ];
}

/**
 * @param array<string, mixed> $ctx
 * @param array<string, mixed> $input
 * @return array<string, mixed>
 */
function files_api_update_note(array $ctx, array $input, string $targetAbs, string $relPath, string $rawBaseName, bool $isDir, string $browseRoot, string $defaultRoot): array
{
    $nextNote = trim((string) ($input['value'] ?? ''));
    $isSepMd = !$isDir && str_ends_with(strtolower($rawBaseName), '.md') && str_contains($rawBaseName, '---');
    if (!$isDir && !$isSepMd) {
        return ['ok' => false, 'message' => L('Notes apply to folders and separators only.', 'Las notas aplican solo a carpetas y separadores.')];
    }
    $ok = $isDir
        ? ai0_dir_meta_write($targetAbs, ['note' => $nextNote], (string) ($ctx['temp_dir'] ?? ''))
        : (@file_put_contents($targetAbs, $nextNote === '' ? '' : ($nextNote . "\n"), LOCK_EX) !== false);
    $ai0Dir = (string) ($ctx['ai0_dir'] ?? dirname(__DIR__, 2));
    return [
        'ok'      => $ok,
        'rel'     => $relPath,
        'note'    => $nextNote,
        'ssot'    => DumperScanner::buildNodeDescriptor($targetAbs, $browseRoot, $defaultRoot, $ai0Dir),
        'message' => $ok
            ? ($nextNote === '' ? L('Note cleared.', 'Nota eliminada.') : L('Note saved.', 'Nota guardada.'))
            : L('Failed to save note.', 'Error al guardar la nota.'),
    ];
}

/**
 * @param array<string, mixed> $ctx
 * @param array<string, mixed> $input
 * @return array<string, mixed>
 */
function files_api_update_icon_frame(array $ctx, array $input, string $targetAbs, string $relPath): array
{
    $enableFrame = !empty($input['value']);
    $ok = ai0_dir_meta_write($targetAbs, ['custom_icon_frame' => $enableFrame], (string) ($ctx['temp_dir'] ?? ''));
    $okMsg = $enableFrame ? L('Folder frame enabled.', 'Marco de carpeta activado.') : L('Folder frame disabled.', 'Marco de carpeta desactivado.');
    return [
        'ok'                => $ok,
        'custom_icon_frame' => $enableFrame,
        'rel'               => $relPath,
        'message'           => $ok ? $okMsg : L('Failed to update folder metadata.', 'Error al actualizar metadata de carpeta.'),
    ];
}

/**
 * Handles op=update_attr (name, permissions, root_icon, is_project_root, custom_icon_frame, note).
 *
 * @param array<string, mixed> $ctx
 * @param array<string, mixed> $input
 * @param array<string, mixed> $targetInfo
 * @param array<string, mixed> $iconsCfg
 * @return array<string, mixed>
 */
function files_api_handle_update_attr(array &$ctx, array $input, array $targetInfo, array $iconsCfg, string $browseRoot, string $defaultRoot): array
{
    $field = (string) ($input['field'] ?? '');
    $targetAbs = (string) $targetInfo['abs'];
    $relPath = (string) $targetInfo['rel'];
    $rawBaseName = (string) $targetInfo['name'];
    $isDir = ($targetInfo['type'] ?? '') === 'dir';

    if ($field === 'name') {
        return ai0_run_action('rename', $ctx, $targetInfo, ['new_name' => (string) ($input['value'] ?? '')]);
    }
    if ($field === 'permissions') {
        return files_api_update_permissions($input, $targetAbs, $isDir);
    }
    if ($field === 'root_icon' && $isDir) {
        return files_api_update_root_icon($ctx, $input, $targetAbs, $relPath, $browseRoot, $defaultRoot);
    }
    if ($field === 'is_project_root' && $isDir) {
        return files_api_update_project_root($ctx, $input, $iconsCfg, $targetAbs, $relPath, $defaultRoot);
    }
    if ($field === 'custom_icon_frame' && $isDir) {
        return files_api_update_icon_frame($ctx, $input, $targetAbs, $relPath);
    }
    if ($field === 'note') {
        return files_api_update_note($ctx, $input, $targetAbs, $relPath, $rawBaseName, $isDir, $browseRoot, $defaultRoot);
    }
    return ['ok' => false, 'message' => 'Unknown attribute field.'];
}