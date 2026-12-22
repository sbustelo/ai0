<?php
// PATH: ai0/tools/patcher/patcher-gate.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

require_once __DIR__ . '/patcher-proc.php';
require_once __DIR__ . '/patcher-fs-util.php';
require_once __DIR__ . '/patcher-runtime.php';
require_once dirname(__DIR__) . '/audit/audit-map-diff.php';

final class PatcherGate
{
    public static function resolveNodeCli(): ?string
    {
        return Ai0Runtime::activePath('runtime.node');
    }

    public static function lintJsFile(string $fullPath): ?string
    {
        if (!str_ends_with(strtolower($fullPath), '.js') || !is_file($fullPath)) {
            return null;
        }
        $cap = Ai0Runtime::probe('runtime.node');
        if (!$cap['enabled'] || $cap['status'] === 'missing') {
            return null;
        }
        if ($cap['status'] !== 'active') {
            return 'runtime.node broken (' . $cap['status'] . '): ' . $cap['reason'];
        }
        $r = PatcherProc::run([$cap['path'], '--check', $fullPath], 15);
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

    /**
     * @param array<string, mixed>|null $beforeMap
     * @param array<string, mixed> $st
     */
    public static function verifyPostWrite(string $projectRoot, string $tempDir, ?array $beforeMap, array &$st): void
    {
        $st['errors'] = array_merge($st['errors'], self::lintTouched($projectRoot, $st['touched']));
        if ($st['errors'] !== [] || $st['touched'] === []) {
            return;
        }
        AuditMapDiff::rebuild($projectRoot, $tempDir);
        foreach (AuditMapDiff::newBroken($beforeMap, AuditMapDiff::snapshot($tempDir)) as $brokenItem) {
            if (str_starts_with($brokenItem, 'broken_php_deps:')) {
                $st['errors'][] = ['path' => 'MAP', 'reason' => 'MAP gate blocked: ' . $brokenItem];
            } else {
                $st['warnings'][] = 'MAP regression: ' . $brokenItem;
            }
        }
    }
}