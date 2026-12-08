<?php
// PATH: ai0/tools/audit/audit-runner.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

require_once __DIR__ . '/audit-cache.php';
require_once __DIR__ . '/audit-rules.php';
require_once __DIR__ . '/audit-format.php';
require_once __DIR__ . '/audit-map.php';

final class AuditRunner
{
    /**
     * @return array{ok: bool, summary: string, report: string}
     */
    public static function run(string $projectRoot, string $tempDir, string $targetSpec = ''): array
    {
        $full = false;
        $cleanSpec = trim($targetSpec);
        if (preg_match('/(?:^|\s)--full(?:\s|\z)/i', $cleanSpec) === 1) {
            $full = true;
            $cleanSpec = trim((string) preg_replace('/(?:^|\s)--full(?:\s|\z)/i', ' ', $cleanSpec));
        }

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

        $files = [];
        if (is_file($abs)) {
            $files[] = $rel;
        } else {
            $allowCommented = $rel !== '' && str_starts_with(basename($abs), '_');
            self::collectFiles($root, $abs, $files, $rel !== '', $allowCommented);
        }
        if ($rel === '') {
            AuditMap::buildAndSave($root, $tempDir, $files);
        }
        return self::auditFileList($root, $tempDir, $files, $full, $rel === '' ? '.' : $rel);
    }

    /**
     * @param array<int, string> $relPaths
     * @return array{ok: bool, summary: string, report: string}
     */
    public static function auditFiles(
        string $projectRoot,
        string $tempDir,
        array $relPaths,
        bool $forceFull = true,
        string $label = 'auto-post-patch'
    ): array {
        $root = rtrim(str_replace(chr(92), '/', $projectRoot), '/');
        $unique = array_values(array_unique(array_filter(
            $relPaths,
            static fn(string $p): bool => $p !== '' && self::isAuditableExt($p)
        )));
        if ($unique === []) {
            return ['ok' => true, 'summary' => '', 'report' => ''];
        }
        return self::auditFileList($root, $tempDir, $unique, $forceFull, $label);
    }

    /**
     * @param array<int, string> $files
     * @return array{ok: bool, summary: string, report: string}
     */
    private static function auditFileList(string $root, string $tempDir, array $files, bool $forceFull, string $label): array
    {
        $tiersCfg = self::loadTiersConfig($root);
        $cache = new AuditCache($tempDir, json_encode($tiersCfg) ?: '');
        $counts = ['ok' => 0, 'warning' => 0, 'fix_needed' => 0, 'waived' => 0, 'cached' => 0];
        $details = [];

        foreach ($files as $rel) {
            $abs = $root . '/' . $rel;
            if (!is_file($abs) || !is_readable($abs)) {
                continue;
            }
            $mtime = (int) (@filemtime($abs) ?: 0);
            $entry = $forceFull ? null : $cache->getValid($rel, $mtime);
            if ($entry !== null) {
                $counts['cached']++;
            } else {
                $entry = AuditRules::checkFile($rel, (string) @file_get_contents($abs), $tiersCfg, $abs);
                $cache->put($rel, $mtime, $entry);
            }
            $st = (string) ($entry['status'] ?? 'ok');
            $counts[$st] = ($counts[$st] ?? 0) + 1;
            AuditFormat::appendEntryDetails($rel, $entry, $details);
        }
        $cache->save();
        return AuditFormat::buildReport($label, count($files), $counts, $details);
    }

    /** @param array<int, string> $out */
    private static function collectFiles(
        string $root,
        string $dirAbs,
        array &$out,
        bool $explicitTarget = false,
        bool $allowCommented = false
    ): void {
        $entries = @scandir($dirAbs);
        if (!is_array($entries)) {
            return;
        }
        natcasesort($entries);
        $baseLen = strlen($root) + 1;

        foreach ($entries as $entry) {
            if (self::shouldSkipEntry($entry, $allowCommented)) {
                continue;
            }
            $full = $dirAbs . '/' . $entry;
            if (is_link($full)) {
                continue;
            }
            if (is_dir($full) && !self::shouldSkipDir($entry, $explicitTarget)) {
                self::collectFiles($root, $full, $out, false, $allowCommented);
            } elseif (is_file($full) && self::isAuditableExt($entry)) {
                $out[] = substr(str_replace(chr(92), '/', $full), $baseLen);
            }
        }
    }

    private static function shouldSkipEntry(string $entry, bool $allowCommented): bool
    {
        if (str_starts_with($entry, '.') || $entry === '_j0-temp') {
            return true;
        }
        if (str_starts_with($entry, "_\u{1F4E6}") || str_starts_with($entry, "_\u{1F5D1}")) {
            return true;
        }
        return !$allowCommented && str_starts_with($entry, '_');
    }

    private static function shouldSkipDir(string $entry, bool $explicitTarget): bool
    {
        if (in_array($entry, ['node_modules', 'vendor', 'dist'], true)) {
            return true;
        }
        if ($explicitTarget) {
            return false;
        }
        return $entry === 'examples' || preg_match('/(?:^|--|-|\.)nodump(?:-|\.|\s|\z)/i', $entry) === 1;
    }

    private static function isAuditableExt(string $path): bool
    {
        $ext = strtolower((string) pathinfo($path, PATHINFO_EXTENSION));
        return in_array($ext, ['php', 'js', 'css', 'html'], true);
    }

    /** @return array<string, mixed>|null */
    private static function loadTiersConfig(string $root): ?array
    {
        $file = $root . '/j0.build.json';
        if (!is_file($file) || !is_readable($file)) {
            return null;
        }
        $data = json_decode((string) @file_get_contents($file), true);
        if (!is_array($data) || !isset($data['tiers']) || !is_array($data['tiers'])) {
            return null;
        }
        $order = $data['tiers']['order'] ?? null;
        return (is_array($order) && $order !== []) ? $data['tiers'] : null;
    }
}