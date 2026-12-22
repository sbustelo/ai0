<?php
// PATH: ai0/tools/audit/audit-map-diff.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

require_once __DIR__ . '/audit-config.php';
require_once __DIR__ . '/audit-map.php';
require_once __DIR__ . '/audit-format.php';
require_once __DIR__ . '/audit-scan.php';

final class AuditMapDiff
{

    /** @return array<string, mixed>|null */
    public static function snapshot(string $tempDir): ?array
    {
        $file = rtrim(str_replace(chr(92), '/', $tempDir), '/') . '/_audit-map.json';
        if (!is_file($file) || !is_readable($file)) {
            return null;
        }
        $data = json_decode((string) @file_get_contents($file), true);
        return is_array($data) ? $data : null;
    }

    /**
     * @param array<string, mixed>|null $before
     * @param array<string, mixed>|null $after
     * @return array<int, string>
     */
    public static function newBroken(?array $before, ?array $after): array
    {
        if ($after === null) {
            return ['map: _audit-map.json unavailable'];
        }
        if (!self::isCompatibleBaseline($before, $after)) {
            return [];
        }
        $out = [];
        foreach (['broken_php_deps', 'broken_templates'] as $key) {
            $prev = array_map('strval', (array) ($before[$key] ?? []));
            $curr = array_map('strval', (array) ($after[$key] ?? []));
            foreach (array_diff($curr, $prev) as $item) {
                $out[] = $key . ': ' . $item;
            }
        }
        foreach (self::newDupSymbols($before, $after) as $dup) {
            $out[] = 'dup_php_symbols: ' . $dup;
        }
        $prevSvc = array_keys((array) ($before['services'] ?? []));
        $currSvc = array_keys((array) ($after['services'] ?? []));
        foreach (array_diff($prevSvc, $currSvc) as $removedSvc) {
            $out[] = 'removed_service: ' . $removedSvc;
        }
        return $out;
    }

    public static function rebuild(string $projectRoot, string $tempDir): void
    {
        $root = rtrim(str_replace(chr(92), '/', $projectRoot), '/');
        $files = AuditScan::collectPath($root, '', AuditConfig::load($root));
        AuditMap::buildAndSave($root, $tempDir, $files);
    }

    /** @param array<string, mixed>|null $before */
    public static function checkRegressions(string $projectRoot, string $tempDir, ?array $before): string
    {
        $normRoot = rtrim(str_replace(chr(92), '/', $projectRoot), '/');
        self::rebuild($projectRoot, $tempDir);
        $after = self::snapshot($tempDir);

        if ($after === null) {
            return '';
        }
        if (!self::isCompatibleBaseline($before, $after)) {
            return '// ========== MAP CHECK (post-patch): initialized _audit-map.json ==========';
        }

        $issues = array_merge(
            self::diffList($before, $after, 'broken_php_deps', 'New broken PHP dependency (require target missing)'),
            self::diffList($before, $after, 'broken_templates', 'New broken mountTemplate (HTML template missing)'),
            self::formatDiffItems(self::newDupSymbols($before, $after), 'New duplicate PHP function/class symbol'),
            self::diffList($before, $after, 'orphan_emits', 'New orphan event emit (no listener)'),
            self::diffList($before, $after, 'orphan_ons', 'New orphan event listener (no emitter)'),
            self::diffRemovedKeys($before, $after, 'services', 'Removed j0.register service')
        );

        if ($issues === []) {
            $bPhp = count((array) ($after['broken_php_deps'] ?? []));
            $bTpl = count((array) ($after['broken_templates'] ?? []));
            $zCnt = count((array) ($after['orphan_emits'] ?? [])) + count((array) ($after['orphan_ons'] ?? []));
            return '// ========== MAP CHECK (pre vs post patch): OK (0 regressions | broken_deps:'
                . ($bPhp + $bTpl) . " | existing_orphans:{$zCnt}) ==========";
        }
        $ico = AuditFormat::issueIcon('map-regression', 'fix_needed');
        $total = count($issues);
        $shown = array_slice($issues, 0, 8);
        if ($total > 8) {
            $shown[] = '... (+' . ($total - 8) . ' more; see _j0-temp/_audit-map.json)';
        }
        return "// ========== {$ico} REGRESSION DETECTED ({$total}) ==========\n" . implode("\n", $shown);
    }

    /**
     * @param array<string, mixed> $before
     * @param array<string, mixed> $after
     * @return array<int, string>
     */
    /**
     * @param array<string, mixed>|null $before
     * @param array<string, mixed> $after
     */
    private static function isCompatibleBaseline(?array $before, array $after): bool
    {
        if ($before === null || (string) ($before['project_root'] ?? '') !== (string) ($after['project_root'] ?? '')) {
            return false;
        }
        return (string) ($before['scan_hash'] ?? '') === (string) ($after['scan_hash'] ?? '');
    }

    /**
     * @param array<string, mixed> $before
     * @param array<string, mixed> $after
     * @return array<int, string>
     */
    private static function newDupSymbols(array $before, array $after): array
    {
        $prevMap = self::parseDupMap((array) ($before['dup_php_symbols'] ?? []));
        $out = [];
        foreach ((array) ($after['dup_php_symbols'] ?? []) as $raw) {
            [$sym, $files] = self::parseDupEntry((string) $raw);
            if ($sym === '') {
                continue;
            }
            $prevFiles = $prevMap[$sym] ?? [];
            if ($prevFiles === [] || array_diff($files, $prevFiles) !== []) {
                $out[] = (string) $raw;
            }
        }
        return $out;
    }

    /**
     * @param array<int, mixed> $entries
     * @return array<string, array<int, string>>
     */
    private static function parseDupMap(array $entries): array
    {
        $map = [];
        foreach ($entries as $raw) {
            [$sym, $files] = self::parseDupEntry((string) $raw);
            if ($sym !== '') {
                $map[$sym] = $files;
            }
        }
        return $map;
    }

    /** @return array{0: string, 1: array<int, string>} */
    private static function parseDupEntry(string $entry): array
    {
        if (preg_match('/^([A-Za-z0-9_\\\\]+)\s*\((.+)\)\z/', trim($entry), $m) !== 1) {
            return [trim($entry), []];
        }
        return [$m[1], array_values(array_filter(array_map('trim', explode(',', $m[2]))))];
    }

    private static function diffList(array $before, array $after, string $key, string $label): array
    {
        $prev = array_map('strval', (array) ($before[$key] ?? []));
        $curr = array_map('strval', (array) ($after[$key] ?? []));
        return self::formatDiffItems(array_values(array_diff($curr, $prev)), $label);
    }

    /**
     * @param array<string, mixed> $before
     * @param array<string, mixed> $after
     * @return array<int, string>
     */
    private static function diffRemovedKeys(array $before, array $after, string $key, string $label): array
    {
        $prev = array_keys((array) ($before[$key] ?? []));
        $curr = array_keys((array) ($after[$key] ?? []));
        return self::formatDiffItems(array_values(array_diff($prev, $curr)), $label);
    }

    /**
     * @param array<int, string> $items
     * @return array<int, string>
     */
    private static function formatDiffItems(array $items, string $label): array
    {
        $ico = AuditFormat::issueIcon('map-regression', 'fix_needed');
        return array_map(static fn (string $item): string => "{$ico} {$label}: {$item}", $items);
    }

    /**
     * @param array<int, string> $out
     * @param array<string, bool> $visited
     */
    public static function isSelfSymlink(string $entry, string $full): bool
    {
        return AuditScan::isSelfSymlink($entry, $full);
    }
}