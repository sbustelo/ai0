<?php
// PATH: ai0/tools/patcher/patcher-dryrun.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

require_once __DIR__ . '/patcher-katex-guard.php';
require_once __DIR__ . '/patcher-fs-util.php';
require_once __DIR__ . '/patcher-hunk.php';
require_once __DIR__ . '/patcher-inspect.php';
require_once __DIR__ . '/patcher-staged-sim.php';
require_once dirname(__DIR__) . '/audit/audit-runner.php';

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
            'root'     => $projectRoot,
            'staging'  => $stagingDir,
            'temp'     => $tempDir,
            'phpCli'   => $phpCli,
            'planned'  => [],
            'warnings' => [],
            'errors'   => [],
            'dumps'    => [],
            'trees'    => [],
            'buffers'  => [],
            'moves'    => [],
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
        $relPath = (string) ($op['path'] ?? '');
        if ($type === 'RESOLVE' || $type === 'RETRY_HUNK') {
            $sim = PatcherStagedSim::simulate((string) $st['root'], (string) $st['staging'], $op);
            $st['planned'] = array_merge($st['planned'], $sim['applied']);
            $st['errors'] = array_merge($st['errors'], $sim['errors']);
            return;
        }
        if ($type === 'MOVE') {
            self::simulateMove($relPath, (string) ($op['dest'] ?? ''), $st);
            return;
        }
        if (in_array($type, ['AUDIT', 'DUMP', 'TREE', 'DISABLE', 'DISCARD'], true)) {
            self::simulateAuxOp($type, $relPath, $st);
            return;
        }
        if ($type === 'CREATE' || $type === 'PATCH') {
            self::simulateWrite($type, $relPath, $op, $st);
        }
    }

    /** @param array<string, mixed> $st */
    private static function simulateMove(string $relPath, string $dstRel, array &$st): void
    {
        $srcFull = PatcherFsUtil::resolveSafePath((string) $st['root'], $relPath);
        $dstFull = PatcherFsUtil::resolveSafePath((string) $st['root'], $dstRel);
        if ($srcFull === null || $dstFull === null) {
            $st['errors'][] = ['path' => $relPath, 'reason' => 'Invalid or blocked path in MOVE.'];
            return;
        }
        if (!file_exists($srcFull) && !isset($st['buffers'][$srcFull])) {
            $st['errors'][] = ['path' => $relPath, 'reason' => 'Source path does not exist for MOVE.'];
            return;
        }
        if (file_exists($dstFull) && !isset($st['moves'][$dstFull])) {
            $st['errors'][] = ['path' => $relPath, 'reason' => "Destination already exists: {$dstRel}"];
            return;
        }
        $st['moves'][$dstFull] = $srcFull;
        if (isset($st['buffers'][$srcFull])) {
            $st['buffers'][$dstFull] = $st['buffers'][$srcFull];
        }
        $st['planned'][] = "DRY-RUN MOVE: {$relPath} -> {$dstRel}";
    }

    /** @param array<string, mixed> $st */
    private static function simulateAuxOp(string $type, string $relPath, array &$st): void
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
        if ($type === 'DUMP' || $type === 'TREE') {
            $res = PatcherInspect::collect($root, $type, $relPath, $st['dumps'], $st['trees']);
            if ($res['ok']) {
                $st['planned'][] = $res['message'];
            } else {
                $st['errors'][] = ['path' => $relPath, 'reason' => $res['message']];
            }
            return;
        }
        $full = PatcherFsUtil::resolveSafePath($root, $relPath);
        if ($full === null) {
            $st['errors'][] = ['path' => $relPath, 'reason' => "Invalid or blocked path for {$type}."];
        } elseif (!file_exists($full) && !isset($st['buffers'][$full])) {
            $st['errors'][] = ['path' => $relPath, 'reason' => "Target does not exist for {$type}."];
        } else {
            $st['planned'][] = "DRY-RUN {$type}: {$relPath}";
        }
    }

    /**
     * @param array<string, mixed> $op
     * @param array<string, mixed> $st
     */
    private static function simulateWrite(string $type, string $relPath, array $op, array &$st): void
    {
        $full = PatcherFsUtil::resolveSafePath((string) $st['root'], $relPath);
        if ($full === null) {
            $st['errors'][] = ['path' => $relPath, 'reason' => 'Invalid or blocked path.'];
            return;
        }
        $sourcePath = (string) ($st['moves'][$full] ?? $full);
        $hasVirtual = array_key_exists($full, $st['buffers']);
        $existed = $hasVirtual || is_file($sourcePath);

        if ($type === 'CREATE') {
            $buffer = str_replace(["\r\n", "\r"], "\n", (string) ($op['content'] ?? ''));
        } else {
            if (!$existed) {
                $st['errors'][] = ['path' => $relPath, 'reason' => 'Target file does not exist for PATCH.'];
                return;
            }
            $base = $hasVirtual ? (string) $st['buffers'][$full] : str_replace(["\r\n", "\r"], "\n", (string) file_get_contents($sourcePath));
            $patchRes = PatcherHunk::applyAll($base, (array) $op['hunks']);
            if (!$patchRes['ok']) {
                $st['errors'][] = ['path' => $relPath, 'reason' => $patchRes['message']];
                return;
            }
            $buffer = $patchRes['content'];
        }

        $phpCli = $st['phpCli'];
        if (is_string($phpCli) && str_ends_with(strtolower($full), '.php')) {
            $lintErr = PatcherFsUtil::lintPhpContent($phpCli, $buffer);
            if ($lintErr !== null) {
                $st['errors'][] = ['path' => $relPath, 'reason' => $lintErr];
                return;
            }
        }
        $st['buffers'][$full] = $buffer;
        $tag = $existed ? 'DRY-RUN UPDATE' : 'DRY-RUN CREATE';
        $st['planned'][] = "{$tag}: {$relPath} (" . strlen($buffer) . ' bytes)';
    }
}