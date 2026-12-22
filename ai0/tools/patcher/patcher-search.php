<?php
// PATH: ai0/tools/patcher/patcher-search.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

require_once __DIR__ . '/patcher-map-view.php';

final class PatcherSearch
{
    private const MAX_GREP_HITS = 120;
    private const TEXT_EXTS = ['php', 'js', 'css', 'html', 'json', 'md'];
    private const SKIP_DIRS = ['.git', 'node_modules', 'vendor', 'dist', '_j0-temp'];

    /** @param array<int, string> $outputs */
    public static function grep(string $projectRoot, string $pattern, array &$outputs): array
    {
        $needle = trim($pattern);
        if ($needle === '') {
            return ['ok' => false, 'message' => 'GREP: empty pattern.'];
        }
        $includeHistory = false;
        if (str_starts_with($needle, 'docs.local/9')) {
            $includeHistory = true;
            $parts = preg_split('/\s+/', $needle, 2) ?: [];
            $needle = isset($parts[1]) && trim($parts[1]) !== '' ? trim($parts[1]) : $needle;
        }
        $files = [];
        self::collectTextFiles($projectRoot, $projectRoot, $files, $includeHistory);
        $hits = [];
        $matchedFiles = 0;

        foreach ($files as $rel) {
            $fileHits = self::grepFile($projectRoot . '/' . $rel, $rel, $needle, self::MAX_GREP_HITS - count($hits));
            if ($fileHits !== []) {
                $matchedFiles++;
                $hits = array_merge($hits, $fileHits);
            }
            if (count($hits) >= self::MAX_GREP_HITS) {
                break;
            }
        }

        $hitCount = count($hits);
        $header = "// ========== GREP: {$needle} ({$hitCount} hits in {$matchedFiles} files) ==========";
        $outputs[] = $hits === [] ? ($header . "\n(no matches)") : ($header . "\n" . implode("\n", $hits));
        return ['ok' => true, 'message' => "GREP: {$needle} ({$hitCount} hits in {$matchedFiles} files)"];
    }

    /** @param array<int, string> $outputs */
    public static function map(string $tempDir, string $query, array &$outputs): array
    {
        $file = rtrim(str_replace(chr(92), '/', $tempDir), '/') . '/_audit-map.json';
        if (!is_file($file) || !is_readable($file)) {
            return ['ok' => false, 'message' => 'MAP: _audit-map.json not found. Run === AUDIT === first.'];
        }
        $data = json_decode((string) @file_get_contents($file), true);
        if (!is_array($data)) {
            return ['ok' => false, 'message' => 'MAP: invalid _audit-map.json.'];
        }

        $q = trim($query);
        $isRootSummary = ($q === '' || $q === '/' || $q === '.' || strtolower($q) === 'summary');
        $lines = $isRootSummary ? PatcherMapView::formatSummary($data) : PatcherMapView::formatQuery($data, $q, self::MAX_GREP_HITS);
        $label = $isRootSummary ? 'PROJECT DEPENDENCY & ZOMBIE HEALTH' : $q;
        $outputs[] = "// ========== MAP: {$label} ==========\n" . implode("\n", $lines);
        return ['ok' => true, 'message' => "MAP: {$label} (" . count($lines) . ' lines)'];
    }

    /** @return array<int, string> */
    private static function grepFile(string $abs, string $rel, string $needle, int $limit): array
    {
        $raw = @file_get_contents($abs);
        if (!is_string($raw) || stripos($raw, $needle) === false) {
            return [];
        }
        $out = [];
        foreach (explode("\n", str_replace(["\r\n", "\r"], "\n", $raw)) as $idx => $line) {
            if (stripos($line, $needle) !== false) {
                $out[] = $rel . ':' . ($idx + 1) . ': ' . mb_substr(trim($line), 0, 140);
                if (count($out) >= $limit) {
                    break;
                }
            }
        }
        return $out;
    }

    /** @param array<int, string> $out */
    private static function collectTextFiles(string $root, string $dirAbs, array &$out, bool $includeHistory = false): void
    {
        $entries = @scandir($dirAbs);
        if (!is_array($entries)) {
            return;
        }
        natcasesort($entries);
        $baseLen = strlen($root) + 1;
        foreach ($entries as $entry) {
            if (str_starts_with($entry, '.') || str_starts_with($entry, '_') || in_array($entry, self::SKIP_DIRS, true)) {
                continue;
            }
            $full = $dirAbs . '/' . $entry;
            if (is_link($full)) {
                continue;
            }
            $rel = substr(str_replace(chr(92), '/', $full), $baseLen);
            if (is_dir($full)) {
                if (!$includeHistory && str_starts_with($rel, 'docs.local/9')) {
                    continue;
                }
                self::collectTextFiles($root, $full, $out, $includeHistory);
            } elseif (is_file($full) && in_array(strtolower((string) pathinfo($entry, PATHINFO_EXTENSION)), self::TEXT_EXTS, true)) {
                $out[] = $rel;
            }
        }
    }

    /**
     * @param array<string, mixed> $data
     * @return array<int, string>
     */
}