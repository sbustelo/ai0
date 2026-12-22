<?php
// PATH: ai0/tools/patcher/patcher-dryrun.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

require_once __DIR__ . '/patcher-katex-guard.php';
require_once __DIR__ . '/patcher-preflight.php';
require_once __DIR__ . '/patcher-inspect.php';
require_once __DIR__ . '/patcher-search.php';
require_once __DIR__ . '/patcher-phonehome.php';
require_once __DIR__ . '/patcher-test-runner.php';
require_once dirname(__DIR__) . '/audit/audit-runner.php';
require_once dirname(__DIR__) . '/audit/audit-fn-diff.php';

final class PatcherDryRun
{
    /**
     * @param array<int, array<string, mixed>> $operations
     * @return array<string, mixed>
     */
    public static function run(
        string $projectRoot,
        string $stagingDir,
        string $tempDir,
        string $timestamp,
        ?string $phpCli,
        array $operations
    ): array {
        $st = [
            'root' => $projectRoot, 'staging' => $stagingDir, 'temp' => $tempDir, 'timestamp' => $timestamp,
            'phpCli' => $phpCli, 'ops' => $operations, 'planned' => [], 'warnings' => [], 'errors' => [],
            'dumps' => [], 'trees' => [], 'buffers' => [], 'renames' => [], 'staged' => [],
        ];
        foreach ($operations as $op) {
            $opWarn = PatcherKatexGuard::scanOperation($op);
            if ($opWarn !== []) {
                $st['warnings'] = array_merge($st['warnings'], $opWarn);
            }
            self::simulateOp($op, $st);
        }
        return [
            'dry_run'     => true,
            'timestamp'   => $timestamp,
            'applied'     => $st['planned'],
            'warnings'    => $st['warnings'],
            'errors'      => $st['errors'],
            'read_output' => PatcherInspect::formatOutput($projectRoot, $st['dumps'], $st['trees']),
        ];
    }

    /**
     * @param array<string, mixed> $op
     * @param array<string, mixed> $st
     */
    private static function simulateOp(array $op, array &$st): void
    {
        $type = (string) ($op['type'] ?? '');
        if (PatcherPreflight::isWriteOp($type)) {
            PatcherPreflight::stepWrite($op, $st);
            return;
        }
        if ($type === 'PHONEHOME') {
            PatcherPhonehome::applyDryRun($op, $st);
            return;
        }
        if (in_array($type, ['AUDIT', 'TEST', 'DUMP', 'TREE', 'GREP', 'MAP', 'FNBASE', 'FNDIFF'], true)) {
            self::simulateAuxOp($type, (string) ($op['path'] ?? ''), $op, $st);
        }
    }

    /**
     * @param array<string, mixed> $op
     * @param array<string, mixed> $st
     */
    private static function simulateAuxOp(string $type, string $relPath, array $op, array &$st): void
    {
        $root = (string) $st['root'];
        if ($type === 'AUDIT') {
            $aud = AuditRunner::run($root, (string) $st['temp'], $relPath);
            if ($aud['ok']) {
                $st['planned'][] = $aud['summary'];
                $st['trees'][] = $aud['report'];
            } else {
                $st['errors'][] = ['path' => $relPath, 'reason' => $aud['summary']];
            }
            return;
        }
        $optional = !empty($op['flags']['optional']);
        $res = match ($type) {
            'TEST'   => PatcherTestRunner::simulate($root, $relPath, $op, $st['trees']),
            'GREP'   => PatcherSearch::grep($root, $relPath, $st['trees']),
            'MAP'    => PatcherSearch::map((string) $st['temp'], $relPath, $st['trees']),
            'FNBASE' => AuditFnDiff::captureBase($root, $relPath, $st['trees']),
            'FNDIFF' => AuditFnDiff::compare($root, $relPath, $st['trees']),
            default  => PatcherInspect::collect($root, $type, $relPath, $st['dumps'], $st['trees'], $optional),
        };
        if ($res['ok']) {
            $st['planned'][] = $res['message'];
        } else {
            $st['errors'][] = ['path' => $relPath, 'reason' => $res['message']];
        }
    }
}