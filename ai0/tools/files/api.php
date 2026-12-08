<?php
// PATH: ai0/tools/files/api.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    define('J0_EXEC', true);
}

require_once dirname(__DIR__, 2) . '/core/ai0-context.php';
require_once __DIR__ . '/dumper-config.php';
require_once __DIR__ . '/dumper-scanner.php';
require_once __DIR__ . '/api-inspect.php';
require_once __DIR__ . '/api-batch.php';
require_once __DIR__ . '/api-update-attr.php';
require_once __DIR__ . '/api-icons.php';

$ctx = ai0_resolve_context(__DIR__);
header('Content-Type: application/json; charset=utf-8');

$send = static function (array $payload, int $status = 200): never {
    if ($status !== 200) {
        http_response_code($status);
    }
    echo json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    exit;
};

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    $send(['ok' => false, 'message' => 'POST required.'], 405);
}

$input = json_decode((string) file_get_contents('php://input'), true);
if (!is_array($input)) {
    $send(['ok' => false, 'message' => 'Invalid JSON payload.'], 400);
}

$bs = chr(92);
$defaultRoot = rtrim(str_replace($bs, '/', (string) ($ctx['root'] ?? __DIR__)), '/');
$iconsCfg = j0_config_json('icons', $ctx['domains']);
$reqRoot = ai0_parse_input_path((string) ($input['browse_root'] ?? ''), $defaultRoot, $iconsCfg);
$browseRoot = ($reqRoot !== '' && !str_contains($reqRoot, '..') && is_dir($reqRoot)) ? $reqRoot : $defaultRoot;

$relPath = ltrim(trim(str_replace($bs, '/', (string) ($input['rel_path'] ?? '')), " \t\n\r\0\x0B/"), '/');
if (str_contains($relPath, '..')) {
    $send(['ok' => false, 'message' => 'Invalid relative path.'], 400);
}

$targetAbs = $relPath === '' ? $browseRoot : (rtrim($browseRoot, '/') . '/' . $relPath);
if (!file_exists($targetAbs) && !is_link($targetAbs)) {
    if ($relPath !== '' && (file_exists($targetAbs . "\r") || is_link($targetAbs . "\r"))) {
        $targetAbs .= "\r";
        $relPath .= "\r";
    } else {
        $send(['ok' => false, 'message' => 'Target not found.'], 404);
    }
}

$isLink = is_link($targetAbs);
$isDir = !$isLink && is_dir($targetAbs);
$rawBaseName = basename($targetAbs) ?: '/';
$baseName = str_ends_with($rawBaseName, "\r") ? (rtrim($rawBaseName, "\r") . ' (Icon\\r)') : $rawBaseName;
$dumperCfg = dumper_load_config($ctx);
$itemCat = DumperScanner::classifyPath($targetAbs, $browseRoot, $dumperCfg);
$catDefs = is_array($dumperCfg['categories'] ?? null) ? $dumperCfg['categories'] : [];
$rawCatLbl = ($itemCat !== 'none' && isset($catDefs[$itemCat]['label'])) ? $catDefs[$itemCat]['label'] : '';
$itemCatLabel = is_array($rawCatLbl) ? L($rawCatLbl) : (string) $rawCatLbl;

$targetInfo = [
    'abs'  => $targetAbs,
    'rel'  => $relPath,
    'name' => $rawBaseName,
    'type' => $isDir ? 'dir' : 'file',
    'cat'  => $itemCat === 'none' ? '' : $itemCat,
];

$clipAbsRaw = trim(str_replace($bs, '/', (string) ($input['clipboard_abs'] ?? '')));
$clipValid = $clipAbsRaw !== '' && !str_contains($clipAbsRaw, '..') && (file_exists($clipAbsRaw) || is_link($clipAbsRaw));
$ctx['clipboard_abs'] = $clipValid ? $clipAbsRaw : '';
$op = (string) ($input['op'] ?? 'inspect');

if ($op === 'inspect') {
    $send(files_api_handle_inspect($ctx, $dumperCfg, $iconsCfg, $targetInfo, $browseRoot, $defaultRoot, $baseName, $itemCat, $itemCatLabel, $isLink, $clipValid));
}
if ($op === 'update_attr') {
    $send(files_api_handle_update_attr($ctx, $input, $targetInfo, $iconsCfg, $browseRoot, $defaultRoot));
}
if ($op === 'list_icons') {
    $send(files_api_handle_list_icons($ctx, $iconsCfg, $defaultRoot));
}
if ($op === 'upload_icon') {
    $send(files_api_handle_upload_icon($input, $defaultRoot));
}
if ($op === 'inspect_multi') {
    $send(files_api_handle_inspect_multi($ctx, $input, $browseRoot, $dumperCfg));
}
if ($op === 'list_dir') {
    if (!$isDir) {
        $send(['ok' => false, 'message' => 'Target is not a directory.'], 400);
    }
    $ai0Dir = (string) ($ctx['ai0_dir'] ?? dirname(__DIR__, 2));
    $send(['ok' => true, 'rel' => $relPath, 'items' => DumperScanner::scanLevel($browseRoot, $dumperCfg, $relPath, $defaultRoot, $ai0Dir)]);
}
if ($op === 'search') {
    $query = trim((string) ($input['query'] ?? ''));
    $res = DumperScanner::searchPaths($browseRoot, $query, $relPath, 250);
    $send(['ok' => true, 'query' => $query, 'matches' => $res['matches'], 'ancestors' => $res['ancestors']]);
}
if ($op === 'run_action') {
    $actionId = (string) ($input['action_id'] ?? '');
    $params = is_array($input['params'] ?? null) ? $input['params'] : [];
    if (isset($input['rel_paths']) && is_array($input['rel_paths']) && $input['rel_paths'] !== []) {
        $targets = files_api_resolve_batch_targets($input['rel_paths'], $browseRoot, $dumperCfg);
        $res = count($targets) === 1
            ? ai0_run_action($actionId, $ctx, $targets[0], $params)
            : ai0_run_action_batch($actionId, $ctx, $targets, $params);
        $send($res);
    }
    $send(ai0_run_action($actionId, $ctx, $targetInfo, $params));
}

$send(['ok' => false, 'message' => 'Unsupported operation.'], 400);