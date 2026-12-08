<?php
// PATH: ai0/core/ai0-icons.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

/**
 * Single Source of Truth (SSOT) icon orchestrator for ai0.
 * Resolves .ai0root.json overrides, asset files (.svg/.png/.webp), inline SVGs, or emojis.
 *
 * @param array<string, mixed> $ctx
 * @return array{kind: string, value: string, url: string, html: string, text: string}
 */
/** @param array<string, mixed> $ctx */
function ai0_default_role_icon(string $role, array $ctx, string $ai0Dir): string
{
    $domains = is_array($ctx['domains'] ?? null) ? $ctx['domains'] : [];
    $cfg = ($domains !== [] && function_exists('j0_config_json')) ? j0_config_json('icons', $domains) : [];
    if (!is_array($cfg) || $cfg === []) {
        $path = $ai0Dir . '/ai0config/icons.json';
        $cfg = is_file($path) ? (json_decode((string) @file_get_contents($path), true) ?: []) : [];
    }
    if ($role === 'file') {
        return (string) ($cfg['report']['ok']['items']['inspect']['icon'] ?? '');
    }
    return (string) ($cfg['report']['root']['icon'] ?? '');
}

function ai0_wrap_icon_slot(string $innerHtml, string $role, bool $isProjectRoot): string
{
    if ($role === 'brand') {
        return $innerHtml;
    }
    $flag = $isProjectRoot ? 'true' : 'false';
    return '<span class="j0ui-icon-slot" data-j0-project-root="' . $flag . '">' . $innerHtml . '</span>';
}

/** @return array{raw: string, is_root: bool} */
function ai0_read_dir_icon_meta(string $cleanPath, string $role): array
{
    if ($role === 'brand') {
        return ['raw' => 'ai0-icn32.svg', 'is_root' => false];
    }
    if ($cleanPath === '' || !is_dir($cleanPath)) {
        return ['raw' => '', 'is_root' => false];
    }
    $decoded = ai0_dir_meta_read($cleanPath);
    if (!is_array($decoded)) {
        return ['raw' => '', 'is_root' => false];
    }
    $raw = isset($decoded['icon']) && is_string($decoded['icon']) ? trim($decoded['icon']) : '';
    return ['raw' => $raw, 'is_root' => !empty($decoded['is_project_root'])];
}

function ai0_resolve_icon(string $targetPath, array $ctx, string $role = 'dir', string $extraClass = ''): array
{
    $bs = chr(92);
    $cleanPath = rtrim(str_replace($bs, '/', $targetPath), '/');
    $projectRoot = rtrim(str_replace($bs, '/', (string) ($ctx['root'] ?? '')), '/');
    $ai0Dir = rtrim(str_replace($bs, '/', (string) ($ctx['ai0_dir'] ?? dirname(__DIR__))), '/');
    $dirIcon = ai0_read_dir_icon_meta($cleanPath, $role);
    $fallback = ai0_default_role_icon($role, $ctx, $ai0Dir);
    $dirFallback = ai0_default_role_icon('dir', $ctx, $ai0Dir);
    $rawValue = $dirIcon['raw'] !== '' ? $dirIcon['raw'] : $fallback;
    $isRoot = $dirIcon['is_root'];
    $cls = trim('j0ui-icon ' . $extraClass);
    $safeCls = htmlspecialchars($cls, ENT_QUOTES, 'UTF-8');

    if (str_starts_with(strtolower(ltrim($rawValue)), '<svg')) {
        $html = ai0_wrap_icon_slot('<span class="' . $safeCls . '" aria-hidden="true">' . $rawValue . '</span>', $role, $isRoot);
        return ['kind' => 'svg', 'value' => $rawValue, 'url' => '', 'html' => $html, 'text' => $dirFallback];
    }
    if (preg_match('/^[a-zA-Z0-9._\/-]+\.(svg|png|webp|jpg|jpeg|gif)\z/i', $rawValue) === 1) {
        $url = function_exists('ai0_resolve_icon_url') ? ai0_resolve_icon_url($rawValue, $projectRoot, $ai0Dir) : null;
        if (is_string($url) && $url !== '') {
            $safeUrl = htmlspecialchars($url, ENT_QUOTES, 'UTF-8');
            $img = '<img class="' . $safeCls . '" src="' . $safeUrl . '" alt="" aria-hidden="true">';
            return ['kind' => 'img', 'value' => $rawValue, 'url' => $url, 'html' => ai0_wrap_icon_slot($img, $role, $isRoot), 'text' => $dirFallback];
        }
        $rawValue = $fallback;
    }
    $eCls = htmlspecialchars(trim('j0ui-icon-emoji ' . $cls), ENT_QUOTES, 'UTF-8');
    $eSpan = '<span class="' . $eCls . '" aria-hidden="true">' . htmlspecialchars($rawValue, ENT_QUOTES, 'UTF-8') . '</span>';
    return ['kind' => 'emoji', 'value' => $rawValue, 'url' => '', 'html' => ai0_wrap_icon_slot($eSpan, $role, $isRoot), 'text' => $rawValue];
}