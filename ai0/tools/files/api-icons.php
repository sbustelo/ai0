<?php
// PATH: ai0/tools/files/api-icons.php
declare(strict_types=1);

/**
 * @param array<int, array<string, string>> $items
 * @param array<string, bool> $seenValues
 * @param array<string, string> $collectionsMap
 */
function files_api_scan_icon_dir(string $baseDir, string $subRel, array &$items, array &$seenValues, array &$collectionsMap): void
{
    $dir = $subRel === '' ? $baseDir : ($baseDir . '/' . $subRel);
    $entries = @scandir($dir);
    if (!is_array($entries)) {
        return;
    }
    sort($entries, SORT_NATURAL);
    foreach ($entries as $entry) {
        if ($entry === '.' || $entry === '..' || $entry[0] === '.' || ($subRel === '' && ($entry === 'frames' || str_starts_with($entry, 'frames--')))) {
            continue;
        }
        $rel = $subRel === '' ? $entry : ($subRel . '/' . $entry);
        $absFile = $dir . '/' . $entry;
        if (is_dir($absFile)) {
            files_api_scan_icon_dir($baseDir, $rel, $items, $seenValues, $collectionsMap);
            continue;
        }
        files_api_append_icon_file($entry, $rel, $absFile, $items, $seenValues, $collectionsMap);
    }
}

/**
 * @param array<int, array<string, string>> $items
 * @param array<string, bool> $seenValues
 * @param array<string, string> $collectionsMap
 */
function files_api_append_icon_file(string $entry, string $rel, string $absFile, array &$items, array &$seenValues, array &$collectionsMap): void
{
    $ext = strtolower(pathinfo($entry, PATHINFO_EXTENSION));
    if (!in_array($ext, ['svg', 'png', 'webp'], true) || isset($seenValues[$rel])) {
        return;
    }
    $seenValues[$rel] = true;
    $webUrl = function_exists('j0_path_to_web_url') ? j0_path_to_web_url($absFile) : null;
    $topFolder = str_contains($rel, '/') ? explode('/', $rel, 2)[0] : '';
    $colId = $topFolder !== '' ? ('dir:' . strtolower($topFolder)) : 'custom';
    if (!isset($collectionsMap[$colId])) {
        $collectionsMap[$colId] = $topFolder !== '' ? $topFolder : 'Custom';
    }
    $items[] = [
        'value'      => $rel,
        'label'      => pathinfo($entry, PATHINFO_FILENAME),
        'url'        => $webUrl ?? '',
        'collection' => $colId,
    ];
}

/**
 * Handles op=list_icons across built-in emojis and project/ai0 icon folders.
 *
 * @param array<string, mixed> $ctx
 * @param array<string, mixed> $iconsCfg
 * @return array<string, mixed>
 */
function files_api_handle_list_icons(array $ctx, array $iconsCfg, string $defaultRoot): array
{
    $items = [];
    $collectionsMap = ['most-used' => 'Most Used'];
    $emojiMap = is_array($iconsCfg['picker_emojis'] ?? null) ? $iconsCfg['picker_emojis'] : [];
    foreach ($emojiMap as $emoji => $label) {
        if (is_string($emoji) && trim($emoji) !== '') {
            $items[] = ['value' => $emoji, 'label' => is_string($label) ? $label : $emoji, 'collection' => 'most-used'];
        }
    }

    $ai0BaseDir = rtrim((string) ($ctx['ai0_dir'] ?? dirname(__DIR__, 2)), '/');
    $ai0ParentDir = rtrim(dirname($ai0BaseDir), '/');
    $iconDirs = array_values(array_unique(array_filter([
        $ai0BaseDir . '/ai0src/assets/icons',
        rtrim($defaultRoot, '/') . '/ai0src/assets/icons',
        rtrim($defaultRoot, '/') . '/_ai0src/assets/icons',
        $ai0ParentDir !== '' ? ($ai0ParentDir . '/ai0src/assets/icons') : '',
        $ai0ParentDir !== '' ? ($ai0ParentDir . '/_ai0src/assets/icons') : '',
    ])));

    $seenValues = [];
    foreach ($iconDirs as $iDir) {
        if (is_dir($iDir)) {
            files_api_scan_icon_dir($iDir, '', $items, $seenValues, $collectionsMap);
        }
    }

    $collections = [];
    foreach ($collectionsMap as $cId => $cLabel) {
        $collections[] = ['id' => $cId, 'label' => $cLabel];
    }
    return ['ok' => true, 'collections' => $collections, 'items' => $items];
}

/**
 * Handles op=upload_icon saving SVG/PNG/WEBP into _ai0src/assets/icons.
 *
 * @param array<string, mixed> $input
 * @return array<string, mixed>
 */
function files_api_handle_upload_icon(array $input, string $defaultRoot): array
{
    $rawName = basename(trim((string) ($input['filename'] ?? '')));
    $ext = strtolower(pathinfo($rawName, PATHINFO_EXTENSION));
    $dataUrl = (string) ($input['data_url'] ?? '');

    if (!in_array($ext, ['svg', 'png', 'webp'], true) || !str_contains($dataUrl, ',')) {
        return ['ok' => false, 'message' => 'Only SVG, PNG, or WEBP files are allowed.'];
    }
    $safeBase = preg_replace('/[^a-zA-Z0-9._-]/', '-', $rawName) ?: ('icon.' . $ext);
    $binary = base64_decode(explode(',', $dataUrl, 2)[1], true);
    if (!is_string($binary) || strlen($binary) === 0 || strlen($binary) > 262144) {
        return ['ok' => false, 'message' => 'Invalid or oversized icon (max 256 KB).'];
    }

    $destDir = rtrim($defaultRoot, '/') . '/_ai0src/assets/icons';
    if (!is_dir($destDir) && !@mkdir($destDir, 0775, true)) {
        return ['ok' => false, 'message' => 'Failed to create _ai0src/assets/icons directory.'];
    }
    $destFile = $destDir . '/' . $safeBase;
    if (@file_put_contents($destFile, $binary) === false) {
        return ['ok' => false, 'message' => 'Failed to save uploaded icon.'];
    }
    $webUrl = function_exists('j0_path_to_web_url') ? j0_path_to_web_url($destFile) : '';
    return [
        'ok'   => true,
        'item' => ['value' => $safeBase, 'label' => pathinfo($safeBase, PATHINFO_FILENAME), 'url' => $webUrl ?? '', 'collection' => 'custom'],
    ];
}