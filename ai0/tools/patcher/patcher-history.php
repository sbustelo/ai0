<?php
// PATH: ai0/tools/patcher/patcher-history.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

require_once __DIR__ . '/patcher-run-seq.php';

final class PatcherHistory
{
    private const TTL_SECONDS = 604800; // 7 days
    private const FILENAME = 'patcher-history.json';
    private const READ_TYPES = ['DUMP', 'TREE', 'GREP', 'MAP', 'AUDIT', 'FNBASE', 'FNDIFF', 'TEST'];

    public static function isReadOp(string $type): bool
    {
        return in_array(strtoupper($type), self::READ_TYPES, true);
    }

    /** @param array<int, array<string, mixed>> $writeOps */
    public static function hashMutations(string $projectRoot, array $writeOps): string
    {
        $cleanRoot = rtrim(str_replace(chr(92), '/', $projectRoot), '/');
        $canonical = json_encode($writeOps, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
        return sha1($cleanRoot . "\n---\n" . (string) $canonical);
    }

    public static function nextRunId(string $tempDir): int
    {
        return PatcherRunSeq::next($tempDir);
    }

    public static function hashPayload(string $projectRoot, string $rawCommands): string
    {
        $cleanRoot = rtrim(str_replace(chr(92), '/', $projectRoot), '/');
        $normCmd = trim(str_replace(["\r\n", "\r"], "\n", str_replace("\u{00A7}", chr(36), $rawCommands)));
        return sha1($cleanRoot . "\n---\n" . $normCmd);
    }

    /**
     * Looks up a non-expired history entry for the given payload hash.
     *
     * @return array<string, mixed>|null
     */
    public static function find(string $tempDir, string $hash): ?array
    {
        $data = self::loadPruned($tempDir);
        if (!isset($data[$hash]) || !is_array($data[$hash])) {
            return null;
        }
        return $data[$hash];
    }

    /**
     * @param array<int, string> $appliedLines
     * @param array<int, string> $touchedFiles
     */
    public static function record(
        string $tempDir,
        string $hash,
        string $projectRoot,
        string $batchTimestamp,
        array $appliedLines,
        array $touchedFiles = []
    ): bool {
        $summary = self::filterWriteSummary($appliedLines);
        if ($summary === []) {
            return false;
        }

        $data = self::loadPruned($tempDir);
        $data[$hash] = [
            'hash'         => $hash,
            'project_root' => rtrim(str_replace(chr(92), '/', $projectRoot), '/'),
            'batch'        => $batchTimestamp,
            'applied_at'   => date('Y-m-d H:i:s'),
            'created_at'   => time(),
            'summary'      => $summary,
            'files'        => array_values(array_unique($touchedFiles)),
        ];

        return self::save($tempDir, $data);
    }

    /**
     * @param array<int, string> $relPaths
     * @return array<int, string>
     */
    public static function recentChurn(string $tempDir, array $relPaths, int $window = 5, int $threshold = 3): array
    {
        if ($relPaths === []) {
            return [];
        }
        $entries = array_values(self::loadPruned($tempDir));
        usort($entries, static fn(array $a, array $b): int => ((int) ($b['created_at'] ?? 0)) <=> ((int) ($a['created_at'] ?? 0)));
        $counts = [];
        foreach (array_slice($entries, 0, $window) as $entry) {
            foreach ((array) ($entry['files'] ?? []) as $f) {
                $counts[(string) $f] = ($counts[(string) $f] ?? 0) + 1;
            }
        }
        $hits = [];
        foreach (array_values(array_unique($relPaths)) as $rel) {
            if ((($counts[$rel] ?? 0) + 1) >= $threshold) {
                $hits[] = $rel;
            }
        }
        return $hits;
    }

    /**
     * Filters out read-only inspection lines (DUMP / TREE) so history only stores write mutations.
     *
     * @param array<int, string> $appliedLines
     * @return array<int, string>
     */
    public static function filterWriteSummary(array $appliedLines): array
    {
        $out = [];
        foreach ($appliedLines as $line) {
            $str = (string) $line;
            $head = strtoupper(strtok($str, ': ') ?: '');
            if (self::isReadOp($head)) {
                continue;
            }
            $out[] = $str;
        }
        return $out;
    }

    /**
     * @return array<string, array<string, mixed>>
     */
    private static function loadPruned(string $tempDir): array
    {
        $file = self::historyPath($tempDir);
        if ($file === '' || !is_file($file) || !is_readable($file)) {
            return [];
        }

        $decoded = json_decode((string) @file_get_contents($file), true);
        if (!is_array($decoded)) {
            return [];
        }

        $now = time();
        $active = [];
        $pruned = false;
        foreach ($decoded as $key => $entry) {
            $valid = is_array($entry) && ((int) ($entry['created_at'] ?? 0)) > 0
                && ($now - (int) $entry['created_at']) <= self::TTL_SECONDS;
            if (!$valid) {
                $pruned = true;
                continue;
            }
            $active[(string) $key] = $entry;
        }

        if ($pruned) {
            self::save($tempDir, $active);
        }

        return $active;
    }

    /**
     * @param array<string, array<string, mixed>> $data
     */
    private static function save(string $tempDir, array $data): bool
    {
        $cleanTemp = rtrim(str_replace(chr(92), '/', trim($tempDir)), '/');
        if ($cleanTemp === '') {
            return false;
        }
        if (!is_dir($cleanTemp) && !@mkdir($cleanTemp, 0775, true) && !is_dir($cleanTemp)) {
            return false;
        }

        $target = $cleanTemp . '/' . self::FILENAME;
        $tmp = $cleanTemp . '/.__history_' . uniqid('', true);
        $json = json_encode($data, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE) . "\n";
        if (@file_put_contents($tmp, $json) === false || !@rename($tmp, $target)) {
            @unlink($tmp);
            return false;
        }
        return true;
    }

    private static function historyPath(string $tempDir): string
    {
        $cleanTemp = rtrim(str_replace(chr(92), '/', trim($tempDir)), '/');
        return $cleanTemp !== '' ? ($cleanTemp . '/' . self::FILENAME) : '';
    }
}