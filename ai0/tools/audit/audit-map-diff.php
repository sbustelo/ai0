<?php
// PATH: ai0/tools/audit/audit-map-diff.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

require_once __DIR__ . '/audit-map.php';
require_once __DIR__ . '/audit-format.php';

final class AuditMapDiff
{
    private const AUDITED_EXTS = ['php', 'js', 'css', 'html'];
    private const SKIP_DIRS = ['node_modules', 'vendor', 'dist', '_j0-temp'];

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

    public static function rebuild(string $projectRoot, string $tempDir): void
    {
        $root = rtrim(str_replace(chr(92), '/', $projectRoot), '/');
        $files = [];
        self::collectAuditableFiles($root, $root, $files);
        AuditMap::buildAndSave($root, $tempDir, $files);
    }

    /** @param array<string, mixed>|null $before */
    public static function checkRegressions(string $projectRoot, string $tempDir, ?array $before): string
    {
        self::rebuild($projectRoot, $tempDir);
        $after = self::snapshot($tempDir);

        if ($after === null) {
            return '';
        }
        if ($before === null) {
            return '// ========== MAP CHECK (post-patch): initialized _audit-map.json ==========';
        }

        $issues = array_merge(
            self::diffList($before, $after, 'broken_php_deps', 'New broken PHP dependency (require target missing)'),
            self::diffList($before, $after, 'broken_templates', 'New broken mountTemplate (HTML template missing)'),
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
        return "// ========== {$ico} REGRESSION DETECTED (PRE vs POST PATCH) ==========\n" . implode("\n", $issues);
    }

    /**
     * @param array<string, mixed> $before
     * @param array<string, mixed> $after
     * @return array<int, string>
     */
    private static function diffList(array $before, array $after, string $key, string $label): array
    {
        $prev = array_map('strval', (array) ($before[$key] ?? []));
        $curr = array_map('strval', (array) ($after[$key] ?? []));
        $added = array_values(array_diff($curr, $prev));
        $ico = AuditFormat::issueIcon('map-regression', 'fix_needed');
        $out = [];
        foreach ($added as $item) {
            $out[] = "{$ico} {$label}: {$item}";
        }
        return $out;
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
        $removed = array_values(array_diff($prev, $curr));
        $ico = AuditFormat::issueIcon('map-regression', 'fix_needed');
        $out = [];
        foreach ($removed as $item) {
            $out[] = "{$ico} {$label}: {$item}";
        }
        return $out;
    }

    /**
     * @param array<string, mixed> $before
     * @param array<string, mixed> $after
     * @return array<int, string>
     */


    /** @param array<int, string> $out */
    private static function collectAuditableFiles(string $root, string $dirAbs, array &$out): void
    {
        $entries = @scandir($dirAbs);
        if (!is_array($entries)) {
            return;
        }
        natcasesort($entries);
        $baseLen = strlen($root) + 1;
        foreach ($entries as $entry) {
            if (self::shouldSkip($entry)) {
                continue;
            }
            $full = $dirAbs . '/' . $entry;
            if (is_link($full)) {
                continue;
            }
            if (is_dir($full)) {
                self::collectAuditableFiles($root, $full, $out);
            } elseif (is_file($full) && in_array(strtolower((string) pathinfo($entry, PATHINFO_EXTENSION)), self::AUDITED_EXTS, true)) {
                $out[] = substr(str_replace(chr(92), '/', $full), $baseLen);
            }
        }
    }

    private static function shouldSkip(string $entry): bool
    {
        if (str_starts_with($entry, '.') || str_starts_with($entry, '_') || in_array($entry, self::SKIP_DIRS, true)) {
            return true;
        }
        return $entry === 'examples' || preg_match('/(?:^|--|-|\.)nodump(?:-|\.|\s|\z)/i', $entry) === 1;
    }
}