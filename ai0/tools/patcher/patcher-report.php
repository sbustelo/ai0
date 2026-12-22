<?php
// PATH: ai0/tools/patcher/patcher-report.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

require_once __DIR__ . '/patcher-header.php';

/** @param array<string, mixed> $branch */
function patcher_report_icon(array $branch): string
{
    $val = $branch['icon'] ?? '';
    return is_string($val) ? $val : '';
}

/** @param array<string, mixed> $okItems */
function patcher_applied_line_icon(string $lineStr, array $okItems): string
{
    $map = [
        'created'   => ['CREATED:', 'DRY-RUN CREATE:'],
        'updated'   => ['UPDATED:', 'DRY-RUN UPDATE:'],
        'moved'     => ['MOVED:', 'DRY-RUN MOVE:'],
        'disabled'  => ['DISABLED:', 'DRY-RUN DISABLE:'],
        'discarded' => ['DISCARDED:', 'DRY-RUN DISCARD:'],
        'inspect'   => ['DUMP', 'TREE', 'AUDIT', 'GREP', 'MAP', 'TEST'],
    ];
    $itemKey = 'default';
    foreach ($map as $key => $prefixes) {
        foreach ($prefixes as $pfx) {
            if (str_starts_with($lineStr, $pfx)) {
                $itemKey = $key;
                break 2;
            }
        }
    }
    return patcher_report_icon((array) ($okItems[$itemKey] ?? []));
}

/**
 * @param array<string, mixed> $execResult
 * @param array<string, string> $ico
 */
function patcher_report_headline(array $execResult, array $ico): string
{
    $ts = (string) ($execResult['timestamp'] ?? '');
    if (!empty($execResult['already_applied'])) {
        $at = (string) ($execResult['applied_at'] ?? '');
        return trim("{$ico['warnTitle']} " . L('ALREADY APPLIED on {0} (blocked)', 'YA APLICADO el {0} (bloqueado)', [$at]));
    }
    if (!empty($execResult['errors'])) {
        return trim("{$ico['errTitle']} Errors _ai0 (Batch {$ts})");
    }
    if (!empty($execResult['warnings'])) {
        return trim("{$ico['warnTitle']} Warnings _ai0 (Batch {$ts})");
    }
    if (!empty($execResult['dry_run'])) {
        return trim("{$ico['dryTitle']} DRY-RUN _ai0 (Batch {$ts})");
    }
    return trim("{$ico['okTitle']} OK _ai0 (Batch {$ts})");
}

/**
 * @param array<string, mixed> $execResult
 * @param array<string, string> $ico
 * @param array<int, string> $lines
 */
function patcher_append_error_lines(array $execResult, array $ico, array &$lines): void
{
    if (empty($execResult['errors'])) {
        return;
    }
    $hasAnchorErr = false;
    foreach ((array) $execResult['errors'] as $e) {
        $reason = (string) ($e['reason'] ?? '');
        $lines[] = trim("{$ico['errItem']} {$e['path']}: {$reason}");
        if (preg_match('/\b(?:Hunk #\d+|START|END|OLD|anchor)\b/i', $reason) === 1) {
            $hasAnchorErr = true;
        }
    }
    if (!empty($execResult['staged_batch'])) {
        $batch = (string) $execResult['staged_batch'];
        $stagedList = is_array($execResult['staged_files'] ?? null) ? implode(', ', $execResult['staged_files']) : '';
        $lines[] = 'STAGED: ' . $batch . ($stagedList !== '' ? " ({$stagedList})" : '');
        $lines[] = "Recover without re-emitting intact hunks using === RESOLVE {$batch} or === RETRY_HUNK {$batch} <file> #<n>.";
    } elseif ($hasAnchorErr) {
        $lines[] = 'Regenerate only the failed blocks with exact =OLD / =NEW anchors.';
    }
}

/**
 * @param array<string, mixed> $execResult
 * @param array<string, string> $ico
 * @param array<string, mixed> $okItems
 * @param array<int, string> $lines
 */
function patcher_append_applied_lines(array $execResult, array $ico, array $okItems, array &$lines): void
{
    if (empty($execResult['applied'])) {
        return;
    }
    if (!empty($execResult['errors']) || !empty($execResult['warnings'])) {
        $lines[] = '';
        $lines[] = !empty($execResult['dry_run']) ? trim("{$ico['dryTitle']} Planned:") : trim("{$ico['okTitle']} OK:");
    }
    foreach ((array) $execResult['applied'] as $appliedLine) {
        $lineStr = (string) $appliedLine;
        $itemIco = patcher_applied_line_icon($lineStr, $okItems);
        $lines[] = trim("{$itemIco} {$lineStr}");
    }
}

/**
 * @param array<int, string> $parseErrors
 * @param array<string, mixed>|null $execResult
 * @param array<string, mixed> $iconsCfg
 */
/**
 * @param array<string, mixed> $iconsCfg
 * @return array{ico: array<string, string>, okItems: array<string, mixed>}
 */
function patcher_extract_report_icons(array $iconsCfg): array
{
    $rep = is_array($iconsCfg['report'] ?? null) ? $iconsCfg['report'] : [];
    return [
        'ico' => [
            'root'      => patcher_report_icon((array) ($rep['root'] ?? [])),
            'errTitle'  => patcher_report_icon((array) ($rep['error']['title'] ?? [])),
            'errItem'   => patcher_report_icon((array) ($rep['error']['item'] ?? [])),
            'warnTitle' => patcher_report_icon((array) ($rep['warning']['title'] ?? [])),
            'warnItem'  => patcher_report_icon((array) ($rep['warning']['item'] ?? [])),
            'dryTitle'  => patcher_report_icon((array) ($rep['dry_run']['title'] ?? [])),
            'okTitle'   => patcher_report_icon((array) ($rep['ok']['title'] ?? [])),
        ],
        'okItems' => is_array($rep['ok']['items'] ?? null) ? $rep['ok']['items'] : [],
    ];
}

/**
 * @param array<string, mixed> $execResult
 * @param array<string, string> $ico
 * @param array<int, string> $lines
 */
function patcher_append_warning_lines(array $execResult, array $ico, array &$lines): void
{
    if (empty($execResult['warnings'])) {
        return;
    }
    if (!empty($execResult['errors'])) {
        $lines[] = '';
        $lines[] = trim("{$ico['warnTitle']} Warnings:");
    }
    foreach ((array) $execResult['warnings'] as $warn) {
        $lines[] = trim("{$ico['warnItem']} {$warn}");
    }
}

/**
 * @param array<int, string> $parseErrors
 * @param array<string, mixed>|null $execResult
 * @param array<string, mixed> $iconsCfg
 */
function patcher_build_report_output(
    array $parseErrors,
    ?array $execResult,
    ?string $flash,
    string $projectRoot,
    array $iconsCfg
): string {
    $pack = patcher_extract_report_icons($iconsCfg);
    $ico = $pack['ico'];
    $outChunks = $flash !== null ? [$flash] : [];
    if ($parseErrors !== []) {
        $errLines = [trim("{$ico['errTitle']} PARSE ERRORS _ai0:")];
        foreach ($parseErrors as $err) {
            $errLines[] = trim("{$ico['errItem']} {$err}");
        }
        $outChunks[] = implode("\n", $errLines);
    }
    if ($execResult === null) {
        return implode("\n\n", $outChunks);
    }

    $banner = PatcherHeader::build($execResult);
    $lines = $banner !== '' ? [$banner] : [];
    $lines[] = patcher_report_headline($execResult, $ico);
    $shortRoot = basename(rtrim($projectRoot, '/')) ?: $projectRoot;
    $lines[] = trim("{$ico['root']} Root: {$shortRoot}");
    if (!empty($execResult['already_applied']) && !empty($execResult['timestamp'])) {
        $lines[] = 'Restore point: Batch ' . (string) $execResult['timestamp'];
    }
    $lines[] = '---';
    patcher_append_error_lines($execResult, $ico, $lines);
    patcher_append_warning_lines($execResult, $ico, $lines);
    patcher_append_applied_lines($execResult, $ico, $pack['okItems'], $lines);

    $outChunks[] = implode("\n", $lines);
    $readOut = trim((string) ($execResult['read_output'] ?? ''));
    if ($readOut !== '') {
        $outChunks[] = $readOut;
    }
    return implode("\n\n", $outChunks);
}