<?php
// PATH: ai0/tools/files/api-inspect-helpers.php
declare(strict_types=1);

function files_api_nibble_to_priv(int $bits): string
{
    $r = ($bits & 4) !== 0;
    $w = ($bits & 2) !== 0;
    if ($r && $w) {
        return 'rw';
    }
    return $r ? 'r' : 'none';
}

/** @param array<string, mixed> $dumperCfg */
function files_api_read_preview(string $targetAbs, bool $isDir, array $dumperCfg): ?string
{
    $binaryExts = is_array($dumperCfg['binary_extensions'] ?? null) ? $dumperCfg['binary_extensions'] : [];
    $ext = strtolower(pathinfo($targetAbs, PATHINFO_EXTENSION));
    if ($isDir || !is_readable($targetAbs) || in_array($ext, $binaryExts, true)) {
        return null;
    }
    $fh = @fopen($targetAbs, 'rb');
    if (!is_resource($fh)) {
        return null;
    }
    $chunk = (string) @fread($fh, 2048);
    @fclose($fh);
    return str_contains($chunk, "\0") ? null : $chunk;
}

/**
 * @param array<string, mixed> $act
 * @return array<string, mixed>
 */
function files_api_loc_str(mixed $val, string $fallback = ''): string
{
    if (is_array($val)) {
        return L($val);
    }
    return is_string($val) ? $val : $fallback;
}

/** @return array<int, array<string, mixed>>|null */
function files_api_format_submenu(mixed $rawSub, ?string $activeColor): ?array
{
    if (!is_array($rawSub)) {
        return null;
    }
    $out = [];
    foreach ($rawSub as $sub) {
        $subVal = (string) ($sub['value'] ?? '');
        $out[] = [
            'value'   => $subVal,
            'icon'    => (string) ($sub['icon'] ?? ''),
            'label'   => files_api_loc_str($sub['label'] ?? ''),
            'checked' => $activeColor !== null && $subVal === $activeColor,
        ];
    }
    return $out;
}

/**
 * @param array<string, mixed> $act
 * @return array<string, mixed>
 */
function files_api_format_single_action(array $act, string $currentColor): array
{
    if (($act['type'] ?? '') === 'separator') {
        return ['type' => 'separator', 'id' => $act['id']];
    }
    $a = array_merge(['icon_url' => '', 'prompt' => '', 'confirm' => '', 'submenu' => null], $act);
    return [
        'type'           => 'action',
        'id'             => $a['id'],
        'label'          => files_api_loc_str($a['label'] ?? $a['id'], (string) $a['id']),
        'icon'           => $a['icon'],
        'icon_url'       => (string) $a['icon_url'],
        'class'          => $a['class'],
        'danger'         => !empty($a['danger']),
        'prompt'         => files_api_loc_str($a['prompt']),
        'confirm'        => files_api_loc_str($a['confirm']),
        'uses_clipboard' => !empty($a['uses_clipboard']),
        'submenu'        => files_api_format_submenu($a['submenu'], $currentColor),
    ];
}

/**
 * @param array<string, mixed>|null $marker
 * @return array{marker_dir: string, marker_tag: string, marker_icon_url: string, rel_from_marker: string}
 */
function files_api_resolve_marker_meta(?array $marker, string $targetAbs, string $defaultRoot, string $ai0Dir): array
{
    if ($marker === null) {
        return ['marker_dir' => '', 'marker_tag' => '', 'marker_icon_url' => '', 'rel_from_marker' => ''];
    }
    $markerDir = (string) $marker['dir'];
    $rawIcon = (string) ($marker['data']['icon'] ?? '');
    $isAsset = preg_match('/\.(svg|png|webp|jpg|jpeg|gif)$/i', $rawIcon) === 1;
    $iconUrl = ($isAsset && $rawIcon !== '') ? (ai0_resolve_icon_url($rawIcon, $defaultRoot, $ai0Dir) ?? '') : '';
    $tag = $isAsset
        ? ((string) ($marker['data']['label'] ?? basename($markerDir) ?: 'root'))
        : ($rawIcon !== '' ? $rawIcon : '🏠');
    $rel = ($markerDir !== '' && str_starts_with($targetAbs . '/', $markerDir . '/'))
        ? ltrim(substr($targetAbs, strlen($markerDir)), '/')
        : '';
    return ['marker_dir' => $markerDir, 'marker_tag' => $tag, 'marker_icon_url' => $iconUrl, 'rel_from_marker' => $rel];
}