<?php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

require_once __DIR__ . '/patcher-fs-util.php';
require_once __DIR__ . '/patcher-hunk.php';
require_once __DIR__ . '/patcher-staging.php';
require_once __DIR__ . '/patcher-staged-sim.php';

final class PatcherPreflight
{
    private const WRITE_OPS = ['CREATE', 'PATCH', 'MOVE', 'DISABLE', 'DISCARD', 'RESOLVE', 'RETRY_HUNK'];

    public static function isWriteOp(string $type): bool
    {
        return in_array($type, self::WRITE_OPS, true);
    }

    /** @param array<int, array<string, mixed>> $operations */
    public static function hasWriteOps(array $operations): bool
    {
        foreach ($operations as $op) {
            if (self::isWriteOp((string) ($op['type'] ?? ''))) {
                return true;
            }
        }
        return false;
    }

    /**
     * @param array<int, array<string, mixed>> $operations
     * @return array{planned: array<int, string>, errors: array<int, array{path: string, reason: string}>, staged: array<string, array<string, mixed>>}
     */
    public static function check(
        string $projectRoot,
        string $stagingDir,
        string $timestamp,
        ?string $phpCli,
        array $operations
    ): array {
        $vfs = [
            'root' => $projectRoot, 'staging' => $stagingDir, 'timestamp' => $timestamp, 'phpCli' => $phpCli,
            'planned' => [], 'errors' => [], 'staged' => [], 'buffers' => [], 'renames' => [], 'writeCount' => 0,
        ];
        foreach ($operations as $op) {
            if (self::isWriteOp((string) ($op['type'] ?? ''))) {
                $vfs['writeCount']++;
                self::stepWrite($op, $vfs);
            }
        }
        $staged = ($vfs['writeCount'] > 0 && $vfs['writeCount'] === count($vfs['staged'])) ? $vfs['staged'] : [];
        return ['planned' => $vfs['planned'], 'errors' => $vfs['errors'], 'staged' => $staged];
    }

    /**
     * @param array<string, mixed> $op
     * @param array<string, mixed> $vfs
     */
    public static function stepWrite(array $op, array &$vfs): void
    {
        $type = (string) ($op['type'] ?? '');
        $rel = (string) ($op['path'] ?? '');
        if ($type === 'RESOLVE' || $type === 'RETRY_HUNK') {
            $sim = PatcherStagedSim::simulate((string) $vfs['root'], (string) $vfs['staging'], $op, $vfs['phpCli']);
            $vfs['planned'] = array_merge($vfs['planned'], $sim['applied']);
            $vfs['errors'] = array_merge($vfs['errors'], $sim['errors']);
            $vfs['buffers'] = array_replace($vfs['buffers'], $sim['buffers']);
            return;
        }
        if ($type === 'MOVE' || $type === 'DISABLE' || $type === 'DISCARD') {
            self::simRename($type, $rel, (string) ($op['dest'] ?? ''), $vfs);
            return;
        }
        if ($type === 'CREATE' || $type === 'PATCH') {
            self::simWrite($type, $rel, $op, $vfs);
        }
    }

    /** @param array<string, mixed> $vfs */
    private static function simRename(string $type, string $relPath, string $dstRel, array &$vfs): void
    {
        $root = (string) $vfs['root'];
        $srcFull = PatcherFsUtil::resolveSafePath($root, $relPath);
        if ($srcFull === null) {
            $vfs['errors'][] = ['path' => $relPath, 'reason' => "Invalid or blocked path for {$type}."];
            return;
        }
        if (!self::virtualExists($srcFull, $vfs)) {
            $msg = $type === 'MOVE' ? 'Source path does not exist for MOVE.' : "Target does not exist for {$type}.";
            $vfs['errors'][] = ['path' => $relPath, 'reason' => $msg];
            return;
        }
        if ($type === 'MOVE') {
            $dstFull = PatcherFsUtil::resolveSafePath($root, $dstRel);
            if ($dstFull === null) {
                $vfs['errors'][] = ['path' => $relPath, 'reason' => 'Invalid or blocked path in MOVE.'];
                return;
            }
            if (self::virtualExists($dstFull, $vfs)) {
                $vfs['errors'][] = ['path' => $relPath, 'reason' => "Destination already exists: {$dstRel}"];
                return;
            }
            self::recordRename($srcFull, $dstFull, $vfs);
            $vfs['planned'][] = "DRY-RUN MOVE: {$relPath} -> {$dstRel}";
            return;
        }
        $pfx = $type === 'DISABLE' ? '_' : "_\u{1F5D1}";
        $dstFull = PatcherFsUtil::buildPrefixedPath($srcFull, $pfx, (string) ($vfs['timestamp'] ?? ''));
        self::recordRename($srcFull, $dstFull, $vfs);
        $vfs['planned'][] = "DRY-RUN {$type}: {$relPath}";
    }

    /**
     * @param array<string, mixed> $op
     * @param array<string, mixed> $vfs
     */
    private static function simWrite(string $type, string $relPath, array $op, array &$vfs): void
    {
        $full = PatcherFsUtil::resolveSafePath((string) $vfs['root'], $relPath);
        if ($full === null) {
            $vfs['errors'][] = ['path' => $relPath, 'reason' => 'Invalid or blocked path.'];
            return;
        }
        $prior = self::virtualReadFile($full, $vfs);
        $existed = $prior !== null;
        if ($type === 'CREATE') {
            if (!$existed && self::virtualExists($full, $vfs)) {
                $vfs['errors'][] = ['path' => $relPath, 'reason' => 'Cannot CREATE file over existing directory.'];
                return;
            }
            $buffer = str_replace(["\r\n", "\r"], "\n", (string) ($op['content'] ?? ''));
        } else {
            if (!$existed) {
                $vfs['errors'][] = ['path' => $relPath, 'reason' => 'Target file does not exist for PATCH.'];
                return;
            }
            $patchRes = PatcherHunk::applyAll((string) $prior, (array) ($op['hunks'] ?? []));
            if (!$patchRes['ok']) {
                $vfs['errors'][] = ['path' => $relPath, 'reason' => $patchRes['message']];
                self::stageIfDiskIntact($full, $relPath, $op, (int) ($patchRes['failed_hunk'] ?? 1), $vfs);
                return;
            }
            $buffer = $patchRes['content'];
        }
        $phpCli = $vfs['phpCli'] ?? null;
        if (is_string($phpCli) && str_ends_with(strtolower($full), '.php')) {
            $lintErr = PatcherFsUtil::lintPhpContent($phpCli, $buffer);
            if ($lintErr !== null) {
                $vfs['errors'][] = ['path' => $relPath, 'reason' => $lintErr];
                return;
            }
        }
        $vfs['buffers'][$full] = $buffer;
        $tag = $existed ? 'DRY-RUN UPDATE' : 'DRY-RUN CREATE';
        $vfs['planned'][] = "{$tag}: {$relPath} (" . strlen($buffer) . ' bytes)';
    }

    /**
     * @param array<string, mixed> $op
     * @param array<string, mixed> $vfs
     */
    private static function stageIfDiskIntact(string $full, string $rel, array $op, int $failedHunk, array &$vfs): void
    {
        if (array_key_exists($full, $vfs['buffers']) || self::resolveDiskOrigin($full, $vfs['renames']) !== $full) {
            return;
        }
        $sha1 = is_file($full) ? PatcherStaging::hashFile($full) : null;
        if ($sha1 !== null) {
            $vfs['staged'][$rel] = ['sha1' => $sha1, 'hunks' => $op['hunks'], 'failed_hunk' => $failedHunk];
        }
    }

    /** @param array<string, mixed> $vfs */
    private static function recordRename(string $srcFull, string $dstFull, array &$vfs): void
    {
        $next = [];
        foreach ($vfs['buffers'] as $k => $buf) {
            if ($k === $srcFull || str_starts_with((string) $k, $srcFull . '/')) {
                $next[$dstFull . substr((string) $k, strlen($srcFull))] = $buf;
            } else {
                $next[$k] = $buf;
            }
        }
        $vfs['buffers'] = $next;
        $vfs['renames'][] = ['src' => $srcFull, 'dst' => $dstFull];
    }

    /** @param array<string, mixed> $vfs */
    private static function virtualExists(string $full, array $vfs): bool
    {
        if (array_key_exists($full, $vfs['buffers'])) {
            return true;
        }
        foreach (array_keys($vfs['buffers']) as $bufPath) {
            if (str_starts_with((string) $bufPath, $full . '/')) {
                return true;
            }
        }
        $origin = self::resolveDiskOrigin($full, (array) ($vfs['renames'] ?? []));
        return $origin !== null && file_exists($origin);
    }

    /** @param array<string, mixed> $vfs */
    private static function virtualReadFile(string $full, array $vfs): ?string
    {
        if (array_key_exists($full, $vfs['buffers'])) {
            return (string) $vfs['buffers'][$full];
        }
        $origin = self::resolveDiskOrigin($full, (array) ($vfs['renames'] ?? []));
        if ($origin === null || !is_file($origin)) {
            return null;
        }
        return str_replace(["\r\n", "\r"], "\n", (string) file_get_contents($origin));
    }

    /** @param array<int, array{src: string, dst: string}> $renames */
    private static function resolveDiskOrigin(string $full, array $renames): ?string
    {
        for ($i = count($renames) - 1; $i >= 0; $i--) {
            $src = $renames[$i]['src'];
            $dst = $renames[$i]['dst'];
            if ($full === $dst || str_starts_with($full, $dst . '/')) {
                $full = $src . substr($full, strlen($dst));
            } elseif ($full === $src || str_starts_with($full, $src . '/')) {
                return null;
            }
        }
        return $full;
    }
}