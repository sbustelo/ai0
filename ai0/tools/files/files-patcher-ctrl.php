<?php
// PATH: ai0/tools/files/files-patcher-ctrl.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit;
}

require_once dirname(__DIR__) . '/patcher/patcher-parser.php';
require_once dirname(__DIR__) . '/patcher/patcher-engine.php';
require_once dirname(__DIR__) . '/patcher/patcher-history.php';
require_once dirname(__DIR__) . '/patcher/patcher-report.php';

/**
 * @param array<string, mixed> $parsed
 * @param array<string, mixed> $post
 * @param array<string, mixed> $ctx
 * @param array<string, mixed> $iconsCfg
 * @return array{errors: array<int, string>, mismatch: ?array<string, string>}
 */
function files_check_patcher_root(array $parsed, array $post, array &$ctx, string &$projectRoot, array $iconsCfg, string $mode): array
{
    $raw = isset($parsed['declared_root']) && is_string($parsed['declared_root']) ? $parsed['declared_root'] : '';
    $clean = $raw !== '' ? ai0_parse_input_path($raw, $projectRoot, $iconsCfg) : '';
    if ($clean === '' || $clean === $projectRoot) {
        return ['errors' => [], 'mismatch' => null];
    }
    if (!is_dir($clean) || str_contains($clean, '..')) {
        $msg = L('Declared ROOT path does not exist locally: {0}', 'La ruta ROOT declarada no existe localmente: {0}', [$raw]);
        return ['errors' => [$msg], 'mismatch' => null];
    }
    if (((string) ($post['confirm_root_switch'] ?? '')) === '1') {
        ai0_set_project_root($ctx, $clean);
        $projectRoot = $clean;
        $ctx['active_root'] = $projectRoot;
        return ['errors' => [], 'mismatch' => null];
    }
    return ['errors' => [], 'mismatch' => ['current' => $projectRoot, 'declared' => $clean, 'action' => $mode]];
}

/**
 * @param array<int, array<string, mixed>> $ops
 * @param array<string, mixed> $ctx
 * @return array{exec: array<string, mixed>, clear_commands: bool}
 */
function files_exec_patcher_ops(string $mode, string $commands, array $ops, bool $force, string $projectRoot, array $ctx): array
{
    $tempDir = (string) ($ctx['temp_dir'] ?? '');
    $hasMutations = preg_match('/(?:^|\n)\s*===\s*(?:CREATE|PATCH|MOVE|DISABLE|DISCARD|RESOLVE|RETRY_HUNK)\b/i', $commands) === 1;
    $hash = PatcherHistory::hashPayload($projectRoot, $commands);
    $prior = ($mode === 'apply' && $hasMutations && !$force) ? PatcherHistory::find($tempDir, $hash) : null;
    if ($prior !== null) {
        return [
            'clear_commands' => false,
            'exec'           => [
                'already_applied' => true,
                'timestamp'       => (string) ($prior['batch'] ?? ''),
                'applied_at'      => (string) ($prior['applied_at'] ?? ''),
                'applied'         => is_array($prior['summary'] ?? null) ? $prior['summary'] : [],
                'warnings'        => [],
                'errors'          => [],
                'read_output'     => '',
            ],
        ];
    }
    $engine = new PatcherEngine($projectRoot, null, $tempDir);
    $exec = $mode === 'dry_run' ? $engine->dryRun($ops) : $engine->execute($ops);
    $okApply = $mode === 'apply' && empty($exec['errors']);
    if ($okApply && $hasMutations) {
        PatcherHistory::record($tempDir, $hash, $projectRoot, (string) ($exec['timestamp'] ?? ''), (array) ($exec['applied'] ?? []));
        $buildPaths = ai0_ui_build_paths($ctx);
        $sigBase = dirname($buildPaths['out_base']) . '/.' . basename($buildPaths['out_base']);
        @unlink($sigBase . '.css.sig');
        @unlink($sigBase . '.js.sig');
    }
    return ['exec' => $exec, 'clear_commands' => $okApply];
}

/**
 * @param array<string, mixed> $post
 * @param array<string, mixed> $ctx
 * @param array<string, mixed> $iconsCfg
 * @return array<string, mixed>|null
 */
function files_handle_patcher_post(string $action, array $post, array &$ctx, string &$projectRoot, array $iconsCfg): ?array
{
    $modeMap = ['patcher_apply' => 'apply', 'apply' => 'apply', 'patcher_dry_run' => 'dry_run', 'dry_run' => 'dry_run'];
    if ($action === 'patcher_rollback') {
        $ts = (string) ($post['timestamp'] ?? '');
        $restored = RestoreManager::restoreBatch($projectRoot, $ts);
        $flash = L('Batch {0} restored ({1} files).', 'Lote {0} restaurado ({1} archivos).', [$ts, count($restored)]);
        return files_build_patcher_vm('', [], null, $flash, $projectRoot, null, $ctx, $iconsCfg);
    }
    if (!isset($modeMap[$action])) {
        return null;
    }
    $mode = $modeMap[$action];
    $commands = (string) ($post['commands'] ?? $post['payload'] ?? '');
    $parsed = PatcherParser::parse($commands);
    $parseErrors = $parsed['errors'];
    $rootCheck = files_check_patcher_root($parsed, $post, $ctx, $projectRoot, $iconsCfg, $mode);
    $parseErrors = array_merge($parseErrors, $rootCheck['errors']);
    $mismatch = $rootCheck['mismatch'];
    $execResult = null;

    if ($mismatch === null && $parseErrors === []) {
        if ($parsed['operations'] === []) {
            $parseErrors[] = L('No valid ai0 commands detected.', 'No se detectaron comandos ai0 válidos.');
        } else {
            $force = ((string) ($post['force_reapply'] ?? '')) === '1';
            $run = files_exec_patcher_ops($mode, $commands, $parsed['operations'], $force, $projectRoot, $ctx);
            $execResult = $run['exec'];
            if ($run['clear_commands']) {
                $commands = '';
            }
        }
    }
    return files_build_patcher_vm($commands, $parseErrors, $execResult, null, $projectRoot, $mismatch, $ctx, $iconsCfg);
}

/**
 * @param array<int, string> $parseErrors
 * @param array<string, mixed>|null $execResult
 * @param array<string, string>|null $mismatch
 * @param array<string, mixed> $ctx
 * @param array<string, mixed> $iconsCfg
 * @return array<string, mixed>
 */
function files_build_patcher_vm(
    string $commands,
    array $parseErrors,
    ?array $execResult,
    ?string $flash,
    string $projectRoot,
    ?array $mismatch,
    array $ctx,
    array $iconsCfg
): array {
    $out = patcher_build_report_output($parseErrors, $execResult, $flash, $projectRoot, $iconsCfg);
    $hasErr = ($parseErrors !== []) || !empty($execResult['errors']);
    $already = ($execResult !== null) && !empty($execResult['already_applied']);
    $canRollback = ($execResult !== null) && empty($execResult['dry_run'])
        && !$already && !empty($execResult['applied']) && empty($execResult['read_output']);
    $badge = '';
    if ($execResult !== null || $parseErrors !== []) {
        $badge = $already ? 'ALREADY APPLIED' : (!empty($execResult['dry_run']) ? 'DRY-RUN' : ($hasErr ? 'ERROR' : 'OK'));
    }
    $pName = basename($projectRoot) ?: 'project';
    return [
        'commands'      => $commands,
        'output'        => $out,
        'badge'         => $badge,
        'hasErrors'     => $hasErr,
        'already'       => $already,
        'canRollback'   => $canRollback,
        'timestamp'     => (string) ($execResult['timestamp'] ?? ''),
        'rootMismatch'  => $mismatch,
        'whereHtml'     => function_exists('ai0_render_where_path') ? ai0_render_where_path($projectRoot, $ctx, $iconsCfg) : '',
        'downloadName'  => "_{$pName}-" . date('Y-m-d--H-i-s') . '.out.txt',
    ];
}