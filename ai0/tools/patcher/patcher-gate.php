<?php
// PATH: ai0/tools/patcher/patcher-gate.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

require_once __DIR__ . '/patcher-proc.php';
require_once __DIR__ . '/patcher-fs-util.php';

final class PatcherGate
{
    public static function resolveNodeCli(): ?string
    {
        foreach (['/opt/homebrew/bin/node', '/usr/local/bin/node', '/usr/bin/node'] as $bin) {
            if (is_executable($bin)) {
                return $bin;
            }
        }
        return null;
    }

    public static function lintJsFile(string $fullPath): ?string
    {
        if (!str_ends_with(strtolower($fullPath), '.js') || !is_file($fullPath)) {
            return null;
        }
        $node = self::resolveNodeCli();
        if ($node === null) {
            return 'node --check SKIPPED: Node binary not found.';
        }
        $r = PatcherProc::run([$node, '--check', $fullPath], 15);
        return $r['rc'] === 0 ? null : 'JS syntax error: ' . trim($r['err'] . ' ' . $r['out']);
    }

    /**
     * @param array<int, string> $relPaths
     * @return array<int, array{path: string, reason: string}>
     */
    public static function lintTouched(string $projectRoot, array $relPaths): array
    {
        $errors = [];
        foreach (array_values(array_unique($relPaths)) as $rel) {
            $full = PatcherFsUtil::resolveSafePath($projectRoot, $rel);
            if ($full === null) {
                continue;
            }
            $err = self::lintJsFile($full);
            if ($err !== null) {
                $errors[] = ['path' => $rel, 'reason' => $err];
            }
        }
        return $errors;
    }
}