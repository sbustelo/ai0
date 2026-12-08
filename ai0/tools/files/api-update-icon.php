<?php
// PATH: ai0/tools/files/api-update-icon.php
declare(strict_types=1);

/** @return array<string, mixed>|null */
function files_api_sanitize_icon_transform(mixed $rawTf, bool $hasIcon): ?array
{
    if (!$hasIcon || !is_array($rawTf)) {
        return null;
    }
    $preset = (string) ($rawTf['preset'] ?? 'direct');
    if (!in_array($preset, ['direct', 'tinted', 'mono'], true)) {
        $preset = 'direct';
    }
    return [
        'preset'          => $preset,
        'h'               => max(0.0, min(360.0, round((float) ($rawTf['h'] ?? 0), 1))),
        's'               => max(0.0, min(600.0, round((float) ($rawTf['s'] ?? 100), 1))),
        'b'               => max(0.0, min(300.0, round((float) ($rawTf['b'] ?? 100), 1))),
        'c'               => max(0.0, min(300.0, round((float) ($rawTf['c'] ?? 100), 1))),
        'shadow'          => !empty($rawTf['shadow']),
        'shadow_strength' => max(0.25, min(6.0, round(((float) ($rawTf['shadow_strength'] ?? 2)) * 4) / 4)),
    ];
}

/** @return array<string, float>|null */
function files_api_sanitize_icon_box(mixed $rawBox, bool $useFrame): ?array
{
    if (!$useFrame || !is_array($rawBox)) {
        return null;
    }
    return [
        'x'      => max(-32.0, min(32.0, round((float) ($rawBox['x'] ?? 0), 2))),
        'y'      => max(-32.0, min(32.0, round((float) ($rawBox['y'] ?? 0), 2))),
        'width'  => max(2.0, min(64.0, round((float) ($rawBox['width'] ?? 16), 2))),
        'height' => max(2.0, min(64.0, round((float) ($rawBox['height'] ?? 16), 2))),
    ];
}

/** @return array<string, mixed>|null */
function files_api_sanitize_icon_tint(mixed $rawTint, bool $useFrame): ?array
{
    if (!$useFrame || !is_array($rawTint)) {
        return null;
    }
    $c1Raw = trim((string) ($rawTint['color1'] ?? '#3b82f6'));
    $c2Raw = trim((string) ($rawTint['color2'] ?? '#8b5cf6'));
    return [
        'mode'    => ($rawTint['mode'] ?? '') === 'gradient' ? 'gradient' : 'solid',
        'color1'  => preg_match('/^#[0-9a-f]{3,8}$/i', $c1Raw) === 1 ? $c1Raw : '#3b82f6',
        'color2'  => preg_match('/^#[0-9a-f]{3,8}$/i', $c2Raw) === 1 ? $c2Raw : '#8b5cf6',
        'angle'   => max(0, min(360, (int) ($rawTint['angle'] ?? 135))),
        'opacity' => max(0, min(100, (int) ($rawTint['opacity'] ?? 100))),
    ];
}

/**
 * Handles op=update_attr field=root_icon for directories (icon, frame, transform, box, tint).
 *
 * @param array<string, mixed> $ctx
 * @param array<string, mixed> $input
 * @return array<string, mixed>
 */
function files_api_resolve_frame_name(mixed $rawFrame, string $nextIcon): string
{
    if ($nextIcon === '') {
        return '';
    }
    if (is_string($rawFrame)) {
        return preg_replace('/[^a-zA-Z0-9_-]/', '', trim($rawFrame)) ?: '';
    }
    return $rawFrame === true ? 'folder' : '';
}

function files_api_update_root_icon(array $ctx, array $input, string $targetAbs, string $relPath, string $browseRoot, string $defaultRoot): array
{
    $in = array_merge([
        'value' => '', 'custom_icon_frame' => false,
        'custom_icon_transform' => null, 'custom_icon_box' => null, 'custom_icon_tint' => null,
    ], $input);
    $nextIcon = trim((string) $in['value']);
    $frameName = files_api_resolve_frame_name($in['custom_icon_frame'], $nextIcon);
    $useFrame = $frameName !== '';
    $cleanTf = files_api_sanitize_icon_transform($in['custom_icon_transform'], $nextIcon !== '');
    $cleanBox = files_api_sanitize_icon_box($in['custom_icon_box'], $useFrame);
    $cleanTint = files_api_sanitize_icon_tint($in['custom_icon_tint'], $useFrame);

    $overrides = [
        'icon'                  => $nextIcon,
        'custom_icon_frame'     => $useFrame ? $frameName : false,
        'custom_icon_transform' => $cleanTf,
        'custom_icon_box'       => $cleanBox,
        'custom_icon_tint'      => $cleanTint,
    ];
    $ok = ai0_dir_meta_write($targetAbs, $overrides, (string) ($ctx['temp_dir'] ?? ''));
    $resolved = array_merge(
        ['value' => '📁', 'url' => ''],
        function_exists('ai0_resolve_icon') ? ai0_resolve_icon($targetAbs, $ctx, 'dir') : ['value' => $nextIcon ?: '📁']
    );
    $ai0Dir = (string) ($ctx['ai0_dir'] ?? dirname(__DIR__, 2));
    $okMsg = $nextIcon === '' ? L('Icon cleared.', 'Ícono eliminado.') : L('Icon saved.', 'Ícono guardado.');

    return [
        'ok'                    => $ok,
        'reload'                => false,
        'rel'                   => $relPath,
        'abs_path'              => $targetAbs,
        'icon'                  => (string) $resolved['value'],
        'icon_url'              => (string) $resolved['url'],
        'custom_icon_frame'     => $frameName,
        'custom_icon_transform' => $cleanTf,
        'custom_icon_box'       => $cleanBox,
        'custom_icon_tint'      => $cleanTint,
        'ssot'                  => DumperScanner::buildNodeDescriptor($targetAbs, $browseRoot, $defaultRoot, $ai0Dir),
        'message'               => $ok ? $okMsg : L('Failed to write folder metadata.', 'Error al escribir metadata de carpeta.'),
    ];
}