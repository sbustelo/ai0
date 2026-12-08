<?php
// PATH: ai0/tools/files/api-inspect.php
declare(strict_types=1);

require_once __DIR__ . '/api-inspect-helpers.php';

/**
 * Handles op=inspect for a single file or directory.
 *
 * @param array<string, mixed> $ctx
 * @param array<string, mixed> $dumperCfg
 * @param array<string, mixed> $iconsCfg
 * @param array<string, mixed> $targetInfo
 * @return array<string, mixed>
 */
/**
 * @param array<string, mixed> $ctx
 * @return array<string, mixed>
 */
function files_api_inspect_fs_meta(string $targetAbs, bool $isDir, array $ctx): array
{
    $perms = @fileperms($targetAbs);
    $mode = $perms !== false ? ($perms & 0777) : 0644;
    $sizeBytes = $isDir ? 0 : (int) @filesize($targetAbs);
    $entries = $isDir ? @scandir($targetAbs) : false;
    $itemIcon = function_exists('ai0_resolve_icon')
        ? ai0_resolve_icon($targetAbs, $ctx, $isDir ? 'dir' : 'file')
        : ['value' => '', 'url' => ''];
    $mData = $isDir ? ai0_dir_meta_read($targetAbs) : null;
    $color = (is_array($mData) && isset($mData['color'])) ? strtolower((string) $mData['color']) : '';
    $iconUrl = (string) ($itemIcon['url'] ?? '');
    return [
        'size'          => $sizeBytes,
        'direct_items'  => is_array($entries) ? count(array_diff($entries, ['.', '..'])) : 0,
        'current_color' => $color,
        'root_icon'     => (string) ($itemIcon['value'] ?? ''),
        'root_icon_url' => $iconUrl !== '' ? $iconUrl : null,
        'permissions'   => [
            'owner'    => files_api_nibble_to_priv(($mode >> 6) & 7),
            'group'    => files_api_nibble_to_priv(($mode >> 3) & 7),
            'everyone' => files_api_nibble_to_priv($mode & 7),
        ],
    ];
}

/**
 * @param array<string, mixed> $fs
 * @param array<string, mixed> $ssot
 * @return array<string, mixed>
 */
function files_api_build_inspect_base(
    string $targetAbs,
    string $relPath,
    string $baseName,
    bool $isDir,
    bool $isLink,
    bool $canEditNote,
    array $fs,
    array $ssot
): array {
    $mtime = (int) @filemtime($targetAbs);
    return [
        'ok'                    => true,
        'name'                  => $baseName,
        'rel'                   => $relPath,
        'abs_path'              => $targetAbs,
        'type'                  => $isDir ? 'dir' : 'file',
        'size'                  => $fs['size'],
        'mtime'                 => $mtime,
        'mtime_human'           => date('Y-m-d H:i', $mtime),
        'direct_items'          => $fs['direct_items'],
        'is_root_dir'           => $relPath === '',
        'is_project_root'       => !empty($ssot['is_project_root']),
        'is_symlink'            => $isLink,
        'has_custom_icon'       => ((string) $ssot['raw_custom_icon']) !== '',
        'custom_icon_frame'     => (string) $ssot['custom_icon_frame'],
        'custom_icon_transform' => $ssot['custom_icon_transform'],
        'custom_icon_box'       => $ssot['custom_icon_box'],
        'custom_icon_tint'      => $ssot['custom_icon_tint'],
        'note'                  => (string) $ssot['note'],
        'can_edit_note'         => $canEditNote,
        'root_icon'             => $fs['root_icon'],
        'root_icon_url'         => $fs['root_icon_url'],
        'ssot'                  => $ssot,
        'permissions'           => $fs['permissions'],
        'truncated'             => !$isDir && $fs['size'] > 2048,
    ];
}

function files_api_handle_inspect(
    array $ctx,
    array $dumperCfg,
    array $iconsCfg,
    array $targetInfo,
    string $browseRoot,
    string $defaultRoot,
    string $baseName,
    string $itemCat,
    string $itemCatLabel,
    bool $isLink,
    bool $clipValid
): array {
    $targetAbs = (string) $targetInfo['abs'];
    $relPath = (string) $targetInfo['rel'];
    $rawBaseName = (string) $targetInfo['name'];
    $isDir = ($targetInfo['type'] ?? '') === 'dir';
    $ai0Dir = (string) ($ctx['ai0_dir'] ?? dirname(__DIR__, 2));

    $fs = files_api_inspect_fs_meta($targetAbs, $isDir, $ctx);
    $actions = [];
    foreach (ai0_prune_action_separators(ai0_discover_actions($ctx, $targetInfo)) as $act) {
        $actions[] = files_api_format_single_action($act, (string) $fs['current_color']);
    }

    $markerMeta = files_api_resolve_marker_meta(ai0_find_root_marker($targetAbs, $iconsCfg), $targetAbs, $defaultRoot, $ai0Dir);
    $ssot = array_merge([
        'is_project_root' => false, 'raw_custom_icon' => '', 'custom_icon_frame' => '',
        'custom_icon_transform' => null, 'custom_icon_box' => null, 'custom_icon_tint' => null, 'note' => '',
    ], DumperScanner::buildNodeDescriptor($targetAbs, $browseRoot, $defaultRoot, $ai0Dir));
    $isSepMd = !$isDir && str_ends_with(strtolower($rawBaseName), '.md') && str_contains($rawBaseName, '---');
    $base = files_api_build_inspect_base($targetAbs, $relPath, $baseName, $isDir, $isLink, $isDir || $isSepMd, $fs, $ssot);

    return array_merge($base, [
        'display_path'    => ai0_format_display_path($targetAbs, $iconsCfg),
        'cat'             => $itemCat,
        'cat_label'       => $itemCatLabel,
        'preview'         => files_api_read_preview($targetAbs, $isDir, $dumperCfg),
        'clipboard_valid' => $clipValid,
        'actions'         => $actions,
    ], $markerMeta);
}