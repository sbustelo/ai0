<?php
// PATH: ai0/tools/files/api-batch.php
declare(strict_types=1);

/**
 * Resolves a list of relative paths into validated target descriptors.
 *
 * @param array<int, mixed> $rawList
 * @param array<string, mixed> $dumperCfg
 * @return array<int, array<string, mixed>>
 */
function files_api_resolve_batch_targets(array $rawList, string $browseRoot, array $dumperCfg): array
{
    $bs = chr(92);
    $seen = [];
    $resolved = [];
    foreach ($rawList as $rawEntry) {
        if (!is_string($rawEntry)) {
            continue;
        }
        $rel = ltrim(trim(str_replace($bs, '/', $rawEntry), " \t\n\r\0\x0B/"), '/');
        if ($rel === '' || str_contains($rel, '..')) {
            continue;
        }
        $abs = rtrim($browseRoot, '/') . '/' . $rel;
        if (!file_exists($abs) && !is_link($abs)) {
            if (!file_exists($abs . "\r") && !is_link($abs . "\r")) {
                continue;
            }
            $abs .= "\r";
            $rel .= "\r";
        }
        if (isset($seen[$rel])) {
            continue;
        }
        $seen[$rel] = true;
        $entryIsDir = !is_link($abs) && is_dir($abs);
        $entryCat = DumperScanner::classifyPath($abs, $browseRoot, $dumperCfg);
        $resolved[] = [
            'abs'  => $abs,
            'rel'  => $rel,
            'name' => basename($abs) ?: '/',
            'type' => $entryIsDir ? 'dir' : 'file',
            'cat'  => $entryCat === 'none' ? '' : $entryCat,
        ];
    }
    return $resolved;
}

/** @param array<int, array<string, mixed>> $targets */
function files_api_shared_dir_color(array $targets): ?string
{
    $shared = null;
    foreach ($targets as $idx => $t) {
        if (($t['type'] ?? '') !== 'dir') {
            return null;
        }
        $md = ai0_dir_meta_read((string) $t['abs']);
        $cVal = (is_array($md) && isset($md['color'])) ? strtolower((string) $md['color']) : '';
        if ($idx === 0) {
            $shared = $cVal;
        } elseif ($shared !== $cVal) {
            return null;
        }
    }
    return $shared;
}

/**
 * @param array<string, mixed> $act
 * @return array<string, mixed>
 */
function files_api_format_multi_action(array $act, int $count, ?string $sharedColor): array
{
    if (($act['type'] ?? '') === 'separator') {
        return ['type' => 'separator', 'id' => $act['id']];
    }
    $a = array_merge(['icon_url' => '', 'confirm_multi' => null, 'confirm' => null, 'submenu' => null], $act);
    $rawConfirm = $a['confirm_multi'] ?? $a['confirm'];
    $confirmStr = '';
    if (is_array($rawConfirm)) {
        $enTpl = (string) ($rawConfirm['en'] ?? '');
        $confirmStr = L($enTpl, (string) ($rawConfirm['es'] ?? $enTpl), [$count]);
    } elseif (is_string($rawConfirm)) {
        $confirmStr = str_replace('{0}', (string) $count, $rawConfirm);
    }

    return [
        'type'     => 'action',
        'id'       => $a['id'],
        'label'    => files_api_loc_str($a['label'] ?? $a['id'], (string) $a['id']),
        'icon'     => $a['icon'],
        'icon_url' => (string) $a['icon_url'],
        'class'    => $a['class'],
        'danger'   => !empty($a['danger']),
        'prompt'   => '',
        'confirm'  => $confirmStr,
        'submenu'  => files_api_format_submenu($a['submenu'], $sharedColor),
    ];
}

/**
 * Handles op=inspect_multi for multi-selection context menus.
 *
 * @param array<string, mixed> $ctx
 * @param array<string, mixed> $input
 * @param array<string, mixed> $dumperCfg
 * @return array<string, mixed>
 */
function files_api_handle_inspect_multi(array $ctx, array $input, string $browseRoot, array $dumperCfg): array
{
    $rawPaths = is_array($input['rel_paths'] ?? null) ? $input['rel_paths'] : [];
    $targets = files_api_resolve_batch_targets($rawPaths, $browseRoot, $dumperCfg);
    if ($targets === []) {
        return ['ok' => false, 'message' => L('No valid items selected.', 'No hay elementos válidos seleccionados.')];
    }
    $count = count($targets);
    $sharedColor = files_api_shared_dir_color($targets);
    $actions = [];
    foreach (ai0_discover_multi_actions($ctx, $targets) as $act) {
        $actions[] = files_api_format_multi_action($act, $count, $sharedColor);
    }
    return [
        'ok'      => true,
        'count'   => $count,
        'header'  => L('{0} items selected', '{0} elementos seleccionados', [$count]),
        'actions' => $actions,
    ];
}