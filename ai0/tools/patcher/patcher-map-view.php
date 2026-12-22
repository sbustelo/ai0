<?php
// PATH: ai0/tools/patcher/patcher-map-view.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

final class PatcherMapView
{
    /**
     * @param array<string, mixed> $data
     * @return array<int, string>
     */
    public static function formatSummary(array $data): array
    {
        $brokenPhp = (array) ($data['broken_php_deps'] ?? []);
        $brokenTpl = (array) ($data['broken_templates'] ?? []);
        $dupPhp = (array) ($data['dup_php_symbols'] ?? []);
        $orphanEmits = (array) ($data['orphan_emits'] ?? []);
        $orphanOns = (array) ($data['orphan_ons'] ?? []);
        $zombieTpl = (array) ($data['zombie_templates'] ?? []);
        $zombieSvc = (array) ($data['zombie_services'] ?? []);

        $fixCount = count($brokenPhp) + count($brokenTpl) + count($dupPhp);
        $warnCount = count($orphanEmits) + count($orphanOns) + count($zombieTpl) + count($zombieSvc);
        $status = $fixCount > 0 ? 'FIX_NEEDED' : ($warnCount > 0 ? 'WARNING' : 'OK');

        $lines = [
            "STATUS: {$status} | broken_deps:{$fixCount} | zombies_and_orphans:{$warnCount} | files:" . (int) ($data['file_count'] ?? 0),
            'updated_at: ' . (string) ($data['updated_at'] ?? '?'),
            'graph: php_nodes_with_deps=' . count((array) ($data['depends_on'] ?? []))
                . ' | php_consumed_nodes=' . count((array) ($data['consumed_by'] ?? []))
                . ' | events=' . count((array) ($data['events'] ?? []))
                . ' | services=' . count((array) ($data['services'] ?? []))
                . ' | templates=' . count((array) ($data['templates'] ?? [])),
            self::formatBucketLine('BROKEN php_deps', $brokenPhp),
            self::formatBucketLine('BROKEN mountTemplate', $brokenTpl),
            self::formatBucketLine('BROKEN dup_php_symbols', $dupPhp),
            self::formatBucketLine('ZOMBIE orphan_emits (no listener)', $orphanEmits),
            self::formatBucketLine('ZOMBIE orphan_ons (no emitter)', $orphanOns),
            self::formatBucketLine('ZOMBIE unused_templates', $zombieTpl),
            self::formatBucketLine('ZOMBIE unused_services', $zombieSvc),
        ];
        return $lines;
    }

    /**
     * @param array<string, mixed> $data
     * @return array<int, string>
     */
    public static function formatQuery(array $data, string $q, int $limit): array
    {
        $cleanQ = ltrim($q, './');
        $lines = [];
        self::appendPhpGraphMatches($data, $cleanQ, $lines);
        self::appendEventMatches($data, $cleanQ, $lines);
        self::appendSectionMatches($data, $cleanQ, $lines);

        if ($lines === []) {
            return ["STATUS: NO_MATCHES for '{$q}' in _audit-map.json"];
        }
        return array_slice($lines, 0, $limit);
    }

    /** @param array<int, mixed> $items */
    private static function formatBucketLine(string $label, array $items): string
    {
        $cnt = count($items);
        if ($cnt === 0) {
            return "{$label} (0): none (OK)";
        }
        $shown = array_map('strval', array_slice($items, 0, 8));
        $tail = $cnt > 8 ? (' ... (+' . ($cnt - 8) . ' more)') : '';
        return "{$label} ({$cnt}): " . implode(', ', $shown) . $tail;
    }

    /**
     * @param array<string, mixed> $data
     * @param array<int, string> $lines
     */
    private static function appendPhpGraphMatches(array $data, string $q, array &$lines): void
    {
        $deps = (array) ($data['depends_on'] ?? []);
        $cons = (array) ($data['consumed_by'] ?? []);
        $allFiles = array_unique(array_merge(array_keys($deps), array_keys($cons)));
        sort($allFiles, SORT_NATURAL);

        foreach ($allFiles as $file) {
            $dList = array_map('strval', (array) ($deps[$file] ?? []));
            $cList = array_map('strval', (array) ($cons[$file] ?? []));
            if (stripos($file, $q) !== false) {
                $lines[] = "[depends_on] {$file} (" . count($dList) . '): ' . ($dList === [] ? 'none' : implode(', ', $dList));
                $lines[] = "[consumed_by] {$file} (" . count($cList) . '): ' . ($cList === [] ? 'none (entrypoint or unreferenced)' : implode(', ', $cList));
            }
        }
    }

    /**
     * @param array<string, mixed> $data
     * @param array<int, string> $lines
     */
    private static function appendEventMatches(array $data, string $q, array &$lines): void
    {
        foreach ((array) ($data['events'] ?? []) as $ev => $info) {
            $emits = array_map('strval', (array) ($info['emit'] ?? []));
            $ons = array_map('strval', (array) ($info['on'] ?? []));
            if (stripos((string) $ev, $q) !== false || self::anyMatch($emits, $q) || self::anyMatch($ons, $q)) {
                $warn = ($emits === [] || $ons === []) ? ' [ZOMBIE/ORPHAN]' : ' [OK]';
                $lines[] = "[event]{$warn} {$ev} | emit: " . ($emits === [] ? 'NONE' : implode(', ', $emits))
                    . ' | on: ' . ($ons === [] ? 'NONE' : implode(', ', $ons));
            }
        }
    }

    /**
     * @param array<string, mixed> $data
     * @param array<int, string> $lines
     */
    private static function appendSectionMatches(array $data, string $q, array &$lines): void
    {
        $sections = ['services', 'service_consumers', 'templates', 'template_mounts', 'php_deps', 'php_symbols', 'hooks', 'css_tokens'];
        foreach ($sections as $sec) {
            foreach ((array) ($data[$sec] ?? []) as $key => $files) {
                $list = array_map('strval', (array) $files);
                if (stripos((string) $key, $q) !== false || self::anyMatch($list, $q)) {
                    $lines[] = "[{$sec}] {$key} -> " . implode(', ', $list);
                }
            }
        }
    }

    /** @param array<int, string> $list */
    private static function anyMatch(array $list, string $q): bool
    {
        foreach ($list as $item) {
            if (stripos($item, $q) !== false) {
                return true;
            }
        }
        return false;
    }
}