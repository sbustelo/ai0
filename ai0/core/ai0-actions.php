<?php
// PATH: ai0/core/ai0-actions.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

require_once __DIR__ . '/ai0-actions-match.php';

/**
 * Returns vendor and user action directories in priority order (vendor -> project -> _project).
 *
 * @param array<string, mixed> $ctx
 * @return array<int, string>
 */
/** @param array<string, mixed> $ctx */
function ai0_resolve_action_icon_url(string $rawIcon, string $full, array $ctx): string
{
    if ($rawIcon === '' || preg_match('/^[a-zA-Z0-9._\/-]+\.(svg|png|webp|jpg|jpeg|gif)\z/i', $rawIcon) !== 1) {
        return '';
    }
    $localAsset = $full . '/' . basename($rawIcon);
    if (is_file($localAsset) && function_exists('j0_path_to_web_url')) {
        return (string) (j0_path_to_web_url($localAsset) ?? '');
    }
    if (function_exists('ai0_resolve_icon_url')) {
        return (string) (ai0_resolve_icon_url($rawIcon, (string) ($ctx['root'] ?? ''), (string) ($ctx['ai0_dir'] ?? '')) ?? '');
    }
    return '';
}

/**
 * @param array<int, mixed> $applies
 * @param array<string, mixed> $spec
 * @param array<string, mixed>|null $targetInfo
 * @param array<string, mixed> $ctx
 */
function ai0_action_matches_target(array $applies, array $spec, ?array $targetInfo, array $ctx, string $full): bool
{
    if ($targetInfo === null) {
        return true;
    }
    $itemType = (string) ($targetInfo['type'] ?? 'file');
    $itemCat = (string) ($targetInfo['cat'] ?? '');
    if (!ai0_action_matches_applies($applies, $itemType, $itemCat)) {
        return false;
    }
    if (isset($spec['match']) && is_callable($spec['match'])) {
        return (bool) ($spec['match'])($targetInfo, $ctx, $full);
    }
    return true;
}

/**
 * @param array<string, mixed> $parsed
 * @param array<string, mixed>|null $targetInfo
 * @param array<string, mixed> $ctx
 * @return array<string, mixed>|null
 */
function ai0_load_action_entry(string $full, array $parsed, ?array $targetInfo, array $ctx): ?array
{
    $actionFile = $full . '/action.php';
    if (!is_dir($full) || !is_file($actionFile)) {
        return null;
    }
    $metaFile = $full . '/metadata.json';
    $meta = is_file($metaFile) ? (json_decode((string) file_get_contents($metaFile), true) ?: []) : [];
    $spec = require $actionFile;
    if (!is_array($spec)) {
        return null;
    }
    $applies = isset($meta['applies_to']) && is_array($meta['applies_to']) ? $meta['applies_to'] : [];
    if (!ai0_action_matches_target($applies, $spec, $targetInfo, $ctx, $full)) {
        return null;
    }
    $id = (string) ($meta['id'] ?? $parsed['sem_id']);
    $rawIcon = (string) ($meta['icon'] ?? '');
    return [
        'type'              => 'action',
        'id'                => $id,
        'order'             => $parsed['order'] ?? 5000,
        'dir'               => $full,
        'label'             => $meta['label'] ?? $id,
        'icon'              => $rawIcon,
        'icon_url'          => ai0_resolve_action_icon_url($rawIcon, $full, $ctx),
        'class'             => (string) ($meta['class'] ?? ''),
        'danger'            => !empty($meta['danger']),
        'prompt'            => $meta['prompt'] ?? null,
        'confirm'           => $meta['confirm'] ?? null,
        'submenu'           => isset($meta['submenu']) && is_array($meta['submenu']) ? $meta['submenu'] : null,
        'uses_clipboard'    => !empty($meta['uses_clipboard']),
        'applies_to'        => $applies,
        'multi'             => !empty($meta['multi']),
        'prune_descendants' => !empty($meta['prune_descendants']),
        'confirm_multi'     => $meta['confirm_multi'] ?? null,
        'match'             => $spec['match'] ?? null,
        'run'               => $spec['run'] ?? null,
        'run_batch'         => $spec['run_batch'] ?? null,
    ];
}

/**
 * @param array<string, mixed>|null $targetInfo
 * @param array<string, mixed> $ctx
 * @param array<string, array<string, mixed>> $merged
 */
function ai0_scan_action_root(string $dir, ?array $targetInfo, array $ctx, array &$merged): void
{
    $entries = @scandir($dir);
    if (!is_array($entries)) {
        return;
    }
    sort($entries, SORT_NATURAL);
    foreach ($entries as $entry) {
        if ($entry === '.' || $entry === '..') {
            continue;
        }
        $parsed = j0_parse_entry($entry);
        if ($parsed['state'] !== 'active') {
            continue;
        }
        if ($parsed['is_separator']) {
            $merged[$entry] = ['type' => 'separator', 'id' => $entry, 'order' => $parsed['order'] ?? 5000, 'comment' => $parsed['comment']];
            continue;
        }
        $loaded = ai0_load_action_entry($dir . '/' . $entry, $parsed, $targetInfo, $ctx);
        if ($loaded !== null) {
            $merged[$entry] = $loaded;
        }
    }
}

/**
 * @param array<string, mixed> $ctx
 * @param array<string, mixed>|null $targetInfo
 * @return array<int, array<string, mixed>>
 */
function ai0_discover_actions(array $ctx, ?array $targetInfo = null): array
{
    $merged = [];
    foreach (ai0_action_roots($ctx) as $dir) {
        ai0_scan_action_root($dir, $targetInfo, $ctx, $merged);
    }
    uksort($merged, static fn(string $a, string $b): int => strnatcasecmp($a, $b));
    return array_values($merged);
}

/**
 * Executes a modular action by ID.
 *
 * @param array<string, mixed> $ctx
 * @param array<string, mixed> $targetInfo
 * @param array<string, mixed> $params
 * @return array<string, mixed>
 */
require_once __DIR__ . '/ai0-actions-batch.php';
require_once __DIR__ . '/ai0-fs-helpers.php';

function ai0_run_action(string $actionId, array $ctx, array $targetInfo, array $params = []): array
{
    foreach (ai0_discover_actions($ctx, $targetInfo) as $item) {
        if (($item['type'] ?? '') === 'action' && ($item['id'] ?? '') === $actionId) {
            if (isset($item['run']) && is_callable($item['run'])) {
                return ($item['run'])($targetInfo, $ctx, $params);
            }
        }
    }

    return ['ok' => false, 'message' => "Action not found or not applicable: {$actionId}"];
}