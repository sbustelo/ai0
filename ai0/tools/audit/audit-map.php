<?php
// PATH: ai0/tools/audit/audit-map.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

require_once __DIR__ . '/audit-config.php';
require_once __DIR__ . '/audit-map-scanners.php';
require_once __DIR__ . '/audit-map-graph.php';

final class AuditMap
{
    /** @param array<int, string> $files */
    public static function buildAndSave(string $root, string $tempDir, array $files): bool
    {
        $maps = [
            'events'            => [],
            'services'          => [],
            'service_consumers' => [],
            'templates'         => [],
            'template_mounts'   => [],
            'hooks'             => [],
            'php_deps'          => [],
            'php_symbols'       => [],
            'raw_php_reqs'      => [],
            'raw_j0_props'      => [],
            'css_tokens'        => [],
        ];
        self::scanAllFiles($root, $files, $maps);
        $phpGraph = AuditMapGraph::buildPhpGraph($root, $files, $maps['raw_php_reqs']);
        $dead = AuditMapGraph::computeDeadLinks($maps);
        $dupPhp = self::computeDuplicateSymbols($maps['php_symbols']);
        unset($maps['raw_php_reqs'], $maps['raw_j0_props']);
        $orphans = self::computeOrphans($maps['events']);

        foreach ($maps as &$bucket) {
            ksort($bucket, SORT_NATURAL);
        }
        unset($bucket);

        $payload = array_merge([
            'project_root'    => rtrim(str_replace(chr(92), '/', $root), '/'),
            'scan_hash'       => AuditConfig::hash(AuditConfig::load($root)),
            'updated_at'      => date('c'),
            'file_count'      => count($files),
            'orphan_emits'    => $orphans['emits'],
            'orphan_ons'      => $orphans['ons'],
            'dup_php_symbols' => $dupPhp,
            'dep_cycles'      => AuditMapGraph::findCycles((array) ($phpGraph['depends_on'] ?? [])),
        ], $phpGraph, $dead, $maps);

        return self::writeAtomic($tempDir, $payload);
    }

    /**
     * @param array<int, string> $files
     * @param array<string, mixed> $maps
     */
    private static function scanAllFiles(string $root, array $files, array &$maps): void
    {
        foreach ($files as $rel) {
            $abs = $root . '/' . $rel;
            if (!is_file($abs) || !is_readable($abs)) {
                continue;
            }
            $ext = strtolower((string) pathinfo($rel, PATHINFO_EXTENSION));
            $content = (string) @file_get_contents($abs);
            if ($ext === 'js') {
                AuditMapScanners::scanJs($rel, $content, $maps);
            } elseif ($ext === 'php' || $ext === 'html') {
                AuditMapScanners::scanMarkup($rel, $content, $ext === 'php', $maps);
            } elseif ($ext === 'css') {
                AuditMapScanners::scanCss($rel, $content, $maps['css_tokens']);
            }
        }
    }

    /**
     * @param array<string, array{emit: array<int, string>, on: array<int, string>}> $events
     * @return array{emits: array<int, string>, ons: array<int, string>}
     */
    private static function computeOrphans(array $events): array
    {
        $emits = [];
        $ons = [];
        foreach ($events as $ev => $info) {
            if ($info['emit'] !== [] && $info['on'] === []) {
                $emits[] = $ev;
            } elseif ($info['on'] !== [] && $info['emit'] === []) {
                $ons[] = $ev;
            }
        }
        sort($emits, SORT_NATURAL);
        sort($ons, SORT_NATURAL);
        return ['emits' => $emits, 'ons' => $ons];
    }

    /**
     * @param array<string, array<int, string>> $symbols
     * @return array<int, string>
     */
    private static function computeDuplicateSymbols(array $symbols): array
    {
        $dups = [];
        foreach ($symbols as $name => $files) {
            if (count($files) > 1) {
                $dups[] = $name . ' (' . implode(', ', $files) . ')';
            }
        }
        sort($dups, SORT_NATURAL);
        return $dups;
    }

    /** @param array<string, mixed> $payload */
    private static function writeAtomic(string $tempDir, array $payload): bool
    {
        $dir = rtrim(str_replace(chr(92), '/', $tempDir), '/');
        if (!is_dir($dir) && !@mkdir($dir, 0775, true) && !is_dir($dir)) {
            return false;
        }
        $target = $dir . '/_audit-map.json';
        $tmp = $dir . '/.__audit_map_' . uniqid('', true);
        $json = json_encode($payload, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE) . "\n";
        if (@file_put_contents($tmp, $json) === false || !@rename($tmp, $target)) {
            @unlink($tmp);
            return false;
        }
        return true;
    }
}