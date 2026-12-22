<?php
// PATH: ai0/tools/files/files-patcher-exec.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit;
}

/**
 * @param array<int, array<string, mixed>> $ops
 * @return array{writes: array<int, array<string, mixed>>, reads: array<int, array<string, mixed>>}
 */
function files_partition_patcher_ops(array $ops): array
{
    $writes = [];
    $reads = [];
    foreach ($ops as $op) {
        if (PatcherHistory::isReadOp((string) ($op['type'] ?? ''))) {
            $reads[] = $op;
        } else {
            $writes[] = $op;
        }
    }
    return ['writes' => $writes, 'reads' => $reads];
}

/**
 * @param array<string, mixed> $prior
 * @param array<int, array<string, mixed>> $reads
 * @param array<string, mixed> $runMeta
 * @return array{exec: array<string, mixed>, clear_commands: bool}
 */
function files_exec_already_applied(PatcherEngine $engine, array $prior, array $reads, array $runMeta): array
{
    $readExec = $reads !== []
        ? $engine->execute($reads)
        : ['applied' => [], 'warnings' => [], 'errors' => [], 'read_output' => ''];
    $prevLines = is_array($prior['summary'] ?? null) ? $prior['summary'] : [];
    return [
        'clear_commands' => false,
        'exec'           => array_merge($runMeta, [
            'already_applied' => true,
            'timestamp'       => (string) ($prior['batch'] ?? ''),
            'applied_at'      => (string) ($prior['applied_at'] ?? ''),
            'applied'         => array_merge($prevLines, (array) ($readExec['applied'] ?? [])),
            'warnings'        => (array) ($readExec['warnings'] ?? []),
            'errors'          => (array) ($readExec['errors'] ?? []),
            'read_output'     => (string) ($readExec['read_output'] ?? ''),
        ]),
    ];
}

/**
 * @param array<int, array<string, mixed>> $ops
 * @param array<string, mixed> $ctx
 * @return array{exec: array<string, mixed>, clear_commands: bool}
 */
function files_exec_patcher_ops(string $mode, string $commands, array $ops, bool $force, string $projectRoot, array $ctx): array
{
    $tempDir = (string) ($ctx['temp_dir'] ?? '');
    $runMeta = ['run_id' => PatcherHistory::nextRunId($tempDir), 'run_clock' => date('H:i:s')];
    $parts = files_partition_patcher_ops($ops);
    $hasMutations = $parts['writes'] !== [];
    $hash = $hasMutations ? PatcherHistory::hashMutations($projectRoot, $parts['writes']) : '';
    $legacyHash = $hasMutations ? PatcherHistory::hashPayload($projectRoot, $commands) : '';
    $prior = ($mode === 'apply' && $hasMutations && !$force)
        ? (PatcherHistory::find($tempDir, $hash) ?? PatcherHistory::find($tempDir, $legacyHash))
        : null;

    $engine = new PatcherEngine($projectRoot, null, $tempDir);
    if ($prior !== null) {
        return files_exec_already_applied($engine, $prior, $parts['reads'], $runMeta);
    }

    $exec = array_merge($runMeta, $mode === 'dry_run' ? $engine->dryRun($ops) : $engine->execute($ops));
    $okApply = $mode === 'apply' && empty($exec['errors']);
    if ($okApply && $hasMutations) {
        PatcherHistory::record(
            $tempDir,
            $hash,
            $projectRoot,
            (string) ($exec['timestamp'] ?? ''),
            (array) ($exec['applied'] ?? []),
            (array) ($exec['touched_files'] ?? [])
        );
        $buildPaths = ai0_ui_build_paths($ctx);
        $sigBase = dirname($buildPaths['out_base']) . '/.' . basename($buildPaths['out_base']);
        @unlink($sigBase . '.css.sig');
        @unlink($sigBase . '.js.sig');
    }
    return ['exec' => $exec, 'clear_commands' => $okApply];
}