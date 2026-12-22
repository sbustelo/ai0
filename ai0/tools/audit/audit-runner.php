<?php
// PATH: ai0/tools/audit/audit-runner.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

require_once __DIR__ . '/audit-config.php';
require_once __DIR__ . '/audit-cache.php';
require_once __DIR__ . '/audit-rules.php';
require_once __DIR__ . '/audit-rules-layers.php';
require_once __DIR__ . '/audit-format.php';
require_once __DIR__ . '/audit-map.php';
require_once __DIR__ . '/audit-scan.php';
require_once __DIR__ . '/audit-test-orphans.php';

final class AuditRunner
{
    /**
     * @return array{ok: bool, summary: string, report: string}
     */
    public static function run(
        string $projectRoot,
        string $tempDir,
        string $targetSpec = '',
        ?string $profile = null
    ): array {
        $full = preg_match('/(?:^|\s)--full(?:\s|\z)/i', $targetSpec) === 1;
        $cleanSpec = trim((string) preg_replace('/(?:^|\s)--full(?:\s|\z)/i', ' ', $targetSpec));
        $root = rtrim(str_replace(chr(92), '/', $projectRoot), '/');
        $rel = trim(str_replace(chr(92), '/', $cleanSpec), '/');
        if ($rel === '.' || $rel === './') {
            $rel = '';
        }
        if (str_contains($rel, '..')) {
            return ['ok' => false, 'summary' => 'AUDIT: invalid path.', 'report' => ''];
        }
        $abs = $rel === '' ? $root : ($root . '/' . $rel);
        if (!file_exists($abs)) {
            return ['ok' => false, 'summary' => "AUDIT target not found: {$rel}", 'report' => ''];
        }
        $auditCfg = AuditConfig::load($root);
        $files = AuditScan::collectPath($root, $rel, $auditCfg);
        if ($rel === '') {
            AuditMap::buildAndSave($root, $tempDir, $files);
        }
        return self::auditFileList($root, $tempDir, $files, $full, $rel === '' ? '.' : $rel, $profile, $auditCfg);
    }

    /**
     * @param array<int, string> $relPaths
     * @return array{ok: bool, summary: string, report: string}
     */
    /**
     * @param array<int, string> $relPaths
     * @param array<string, array{kind: string, content: string}> $preImages
     * @return array{ok: bool, summary: string, report: string}
     */
    public static function auditFiles(
        string $projectRoot,
        string $tempDir,
        array $relPaths,
        bool $forceFull = true,
        string $label = 'auto-post-patch',
        ?string $profile = null,
        array $preImages = []
    ): array {
        $root = rtrim(str_replace(chr(92), '/', $projectRoot), '/');
        $auditCfg = AuditConfig::load($root);
        $unique = array_values(array_unique(array_filter(
            $relPaths,
            static fn(string $p): bool => $p !== '' && AuditScan::isAuditablePath($p, $auditCfg)
        )));
        if ($unique === []) {
            return ['ok' => true, 'summary' => '', 'report' => ''];
        }
        return self::auditFileList($root, $tempDir, $unique, $forceFull, $label, $profile, $auditCfg, $preImages);
    }

    /**
     * @param array<int, string> $files
     * @param array<string, mixed> $auditCfg
     * @return array{ok: bool, summary: string, report: string}
     */
    private static function auditFileList(
        string $root,
        string $tempDir,
        array $files,
        bool $forceFull,
        string $label,
        ?string $profile,
        array $auditCfg,
        array $preImages = []
    ): array {
        $activeProfile = $profile ?? (string) ($auditCfg['default_profile'] ?? 'j0');
        $tiersCfg = self::loadTiersConfig($root);
        $cache = new AuditCache($tempDir, AuditConfig::hash($auditCfg, $tiersCfg) . '|' . $activeProfile);
        $counts = ['ok' => 0, 'warning' => 0, 'fix_needed' => 0, 'waived' => 0, 'cached' => 0];
        $layerCounts = [AuditRulesLayers::GENERAL => 0, AuditRulesLayers::PRINCIPLES => 0, AuditRulesLayers::PROJECT => 0];
        $buckets = [AuditRulesLayers::GENERAL => [], AuditRulesLayers::PRINCIPLES => [], AuditRulesLayers::PROJECT => []];
        $notices = self::collectNotices($root, $label, $tiersCfg);

        foreach ($files as $rel) {
            $abs = $root . '/' . $rel;
            if (!is_file($abs) || !is_readable($abs)) {
                continue;
            }
            $prevEntry = self::resolvePrevEntry($rel, $abs, $label, $preImages, $cache, $tiersCfg, $activeProfile, $auditCfg);
            $entry = self::evalFile($rel, $abs, $cache, $forceFull, $tiersCfg, $activeProfile, $auditCfg, $counts);
            foreach (AuditRulesLayers::countByLayer((array) ($entry['issues'] ?? [])) as $k => $n) {
                $layerCounts[$k] += $n;
            }
            AuditFormat::appendLayeredEntry($rel, $entry, $buckets, $prevEntry);
        }
        $cache->save();
        $details = AuditRulesLayers::flattenBuckets($buckets, $notices);
        return AuditFormat::buildReport($label, count($files), $counts, $details, $layerCounts);
    }

    /**
     * @param array<string, array{kind: string, content: string}> $preImages
     * @param array<string, mixed>|null $tiersCfg
     * @param array<string, mixed> $auditCfg
     * @return array<string, mixed>|null
     */
    private static function resolvePrevEntry(
        string $rel,
        string $abs,
        string $label,
        array $preImages,
        AuditCache $cache,
        ?array $tiersCfg,
        string $profile,
        array $auditCfg
    ): ?array {
        if ($label !== 'auto-post-patch') {
            return null;
        }
        if (!isset($preImages[$rel])) {
            return $cache->getPrevious($rel);
        }
        if (($preImages[$rel]['kind'] ?? '') === 'none') {
            return ['issues' => []];
        }
        $raw = (string) ($preImages[$rel]['content'] ?? '');
        return AuditRules::checkFile($rel, $raw, $tiersCfg, $abs, $profile, $auditCfg);
    }

    /**
     * @param array<string, mixed>|null $tiersCfg
     * @param array<string, mixed> $auditCfg
     * @param array<string, int> $counts
     * @return array<string, mixed>
     */
    private static function evalFile(
        string $rel,
        string $abs,
        AuditCache $cache,
        bool $forceFull,
        ?array $tiersCfg,
        string $activeProfile,
        array $auditCfg,
        array &$counts
    ): array {
        $mtime = (int) (@filemtime($abs) ?: 0);
        $entry = $forceFull ? null : $cache->getValid($rel, $mtime);
        if ($entry !== null) {
            $counts['cached']++;
        } else {
            $raw = (string) @file_get_contents($abs);
            $entry = AuditRules::checkFile($rel, $raw, $tiersCfg, $abs, $activeProfile, $auditCfg);
            $cache->put($rel, $mtime, $entry);
        }
        $st = (string) ($entry['status'] ?? 'ok');
        $counts[$st] = ($counts[$st] ?? 0) + 1;
        return $entry;
    }

    /** @param array<string, mixed>|null $tiersCfg @return array<int, string> */
    private static function collectNotices(string $root, string $label, ?array $tiersCfg): array
    {
        $notices = ($tiersCfg === null && !is_file($root . '/j0.build.json'))
            ? ['Notice: j0.build.json missing; tier-boundary enforcement skipped.']
            : [];
        if ($label === '.' || str_contains($label, 'tests')) {
            array_push($notices, ...AuditTestOrphans::scan($root));
        }
        return $notices;
    }

    /** @return array<string, mixed>|null */
    private static function loadTiersConfig(string $root): ?array
    {
        $file = $root . '/j0.build.json';
        $data = (is_file($file) && is_readable($file)) ? json_decode((string) @file_get_contents($file), true) : null;
        $tiers = (is_array($data) && is_array($data['tiers'] ?? null)) ? $data['tiers'] : null;
        return (is_array($tiers['order'] ?? null) && $tiers['order'] !== []) ? $tiers : null;
    }
}