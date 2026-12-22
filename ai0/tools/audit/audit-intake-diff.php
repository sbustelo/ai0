<?php
// PATH: ai0/tools/audit/audit-intake-diff.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

final class AuditIntakeDiff
{
    /**
     * @return array<int, array{name: string, content: string}>
     */
    public static function parseTextPayload(string $code, string $defaultFilename): array
    {
        $norm = str_replace(["\r\n", "\r"], "\n", $code);
        if (preg_match('/^===\s*FILE:\s*.+?\s*===\s*$/m', $norm) !== 1) {
            return [['name' => $defaultFilename, 'content' => $norm]];
        }

        $parts = preg_split('/^===\s*FILE:\s*(.+?)\s*===\s*$/m', $norm, -1, PREG_SPLIT_DELIM_CAPTURE);
        if (!is_array($parts) || count($parts) < 3) {
            return [['name' => $defaultFilename, 'content' => $norm]];
        }

        $items = [];
        $total = count($parts);
        for ($i = 1; $i + 1 < $total; $i += 2) {
            $name = trim((string) $parts[$i]);
            $body = ltrim((string) $parts[$i + 1], "\n");
            if ($name !== '') {
                $items[] = ['name' => $name, 'content' => $body];
            }
        }
        return $items !== [] ? $items : [['name' => $defaultFilename, 'content' => $norm]];
    }

    /**
     * @param array<string, array{status: string, code_lines: int, issues: array<int, array<string, mixed>>}> $entries
     * @return array{turn: int, diff_block: string, next_state: string}
     */
    public static function computeTurnDiff(array $entries, string $prevStateJson): array
    {
        $prev = self::decodeState($prevStateJson);
        $turn = ((int) ($prev['turn'] ?? 0)) + 1;
        $prevFiles = is_array($prev['files'] ?? null) ? $prev['files'] : [];
        $nextFiles = $prevFiles;
        $lines = [];

        foreach ($entries as $name => $entry) {
            $curSigs = self::signatureCounts((array) ($entry['issues'] ?? []));
            $curLines = (int) ($entry['code_lines'] ?? 0);
            if (isset($prevFiles[$name]) && is_array($prevFiles[$name])) {
                $lines[] = self::formatFileDelta($name, $prevFiles[$name], $curLines, $curSigs);
            }
            $nextFiles[$name] = ['code_lines' => $curLines, 'sigs' => $curSigs];
        }

        $diffBlock = '';
        if ($lines !== []) {
            $diffBlock = "// ========== TURN {$turn} DIFF ==========\n" . implode("\n", $lines);
        }
        $encoded = json_encode(['turn' => $turn, 'files' => $nextFiles], JSON_UNESCAPED_SLASHES) ?: '';
        return ['turn' => $turn, 'diff_block' => $diffBlock, 'next_state' => $encoded];
    }

    /** @return array<string, mixed> */
    private static function decodeState(string $raw): array
    {
        $trimmed = trim($raw);
        if ($trimmed === '' || strlen($trimmed) > 131072) {
            return [];
        }
        $data = json_decode($trimmed, true);
        return is_array($data) ? $data : [];
    }

    /**
     * @param array<int, array<string, mixed>> $issues
     * @return array<string, int>
     */
    private static function signatureCounts(array $issues): array
    {
        $counts = [];
        foreach ($issues as $iss) {
            $sig = (string) ($iss['rule'] ?? '') . '|' . (string) ($iss['severity'] ?? 'warning') . '|' . (string) ($iss['message'] ?? '');
            $counts[$sig] = ($counts[$sig] ?? 0) + 1;
        }
        return $counts;
    }

    /**
     * @param array<string, mixed> $prevFile
     * @param array<string, int> $curSigs
     */
    private static function formatFileDelta(string $name, array $prevFile, int $curLines, array $curSigs): string
    {
        $prevSigs = is_array($prevFile['sigs'] ?? null) ? $prevFile['sigs'] : [];
        $prevLines = (int) ($prevFile['code_lines'] ?? 0);
        $resolved = 0;
        $persisting = 0;
        $newCount = 0;

        foreach ($prevSigs as $sig => $pCount) {
            $cCount = (int) ($curSigs[$sig] ?? 0);
            $persisting += min((int) $pCount, $cCount);
            if ((int) $pCount > $cCount) {
                $resolved += ((int) $pCount - $cCount);
            }
        }
        foreach ($curSigs as $sig => $cCount) {
            $pCount = (int) ($prevSigs[$sig] ?? 0);
            if ((int) $cCount > $pCount) {
                $newCount += ((int) $cCount - $pCount);
            }
        }

        $delta = $curLines - $prevLines;
        $deltaStr = $delta >= 0 ? ('+' . $delta) : (string) $delta;
        return "   Δ {$name}: -{$resolved} resolved | {$persisting} persisting | +{$newCount} new | lines: {$prevLines} -> {$curLines} ({$deltaStr}L)";
    }
}