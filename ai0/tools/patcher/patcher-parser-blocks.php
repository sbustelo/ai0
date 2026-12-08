<?php
// PATH: ai0/tools/patcher/patcher-parser-blocks.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

final class PatcherParserBlocks
{
    /**
     * @param array<int, string> $lines
     * @param array<int, string> $errors
     * @return array<string, mixed>|null
     */
    public static function parseResolve(array $lines, int &$i, int $total, string $batchId, array &$errors): ?array
    {
        $entries = [];
        $closed = false;
        while ($i < $total) {
            $trimmed = trim($lines[$i]);
            if ($trimmed === '=== END ===') {
                $closed = true;
                $i++;
                break;
            }
            if ($trimmed !== '') {
                self::parseResolveLine($trimmed, $i + 1, $entries, $errors);
            }
            $i++;
        }
        if (!$closed) {
            $errors[] = "Block RESOLVE for '{$batchId}' missing closing '=== END ==='.";
            return null;
        }
        return $entries === [] ? null : ['type' => 'RESOLVE', 'batch_id' => $batchId, 'path' => $batchId, 'entries' => $entries];
    }

    /**
     * @param array<int, array<string, mixed>> $entries
     * @param array<int, string> $errors
     */
    private static function parseResolveLine(string $trimmed, int $lineNum, array &$entries, array &$errors): void
    {
        if (preg_match('/^(.+?)\s+#(\d+)\s*->\s*(.+)\z/', $trimmed, $em) !== 1) {
            $errors[] = "Invalid RESOLVE line (line {$lineNum}): {$trimmed}";
            return;
        }
        $spec = trim($em[3]);
        $startM = preg_match('/start_match\s*=\s*(\d+)/i', $spec, $sm) === 1 ? (int) $sm[1] : 0;
        $endM = preg_match('/end_match\s*=\s*(\d+)/i', $spec, $enm) === 1 ? (int) $enm[1] : 0;
        if ($startM <= 0 && $endM <= 0) {
            $errors[] = "RESOLVE entry missing start_match/end_match: {$trimmed}";
            return;
        }
        $entries[] = ['path' => trim($em[1]), 'hunk' => (int) $em[2], 'start_match' => $startM, 'end_match' => $endM];
    }

    /**
     * @param array<int, string> $lines
     * @param array<int, string> $errors
     * @return array<string, mixed>|null
     */
    public static function parseRetryHunk(
        array $lines,
        int &$i,
        int $total,
        string $batchId,
        string $targetPath,
        int $hunkNum,
        array &$errors
    ): ?array {
        $blockLines = [];
        $closed = false;
        while ($i < $total) {
            if (trim($lines[$i]) === '=== END ===') {
                $closed = true;
                $i++;
                break;
            }
            $blockLines[] = $lines[$i];
            $i++;
        }
        if (!$closed) {
            $errors[] = "Block RETRY_HUNK for '{$targetPath} #{$hunkNum}' missing closing '=== END ==='.";
            return null;
        }
        $hunks = self::parseHunks($blockLines, $targetPath, $errors);
        if (count($hunks) !== 1) {
            $errors[] = "RETRY_HUNK for '{$targetPath} #{$hunkNum}' must contain exactly 1 hunk.";
            return null;
        }
        return ['type' => 'RETRY_HUNK', 'batch_id' => $batchId, 'path' => $targetPath, 'hunk' => $hunkNum, 'hunk_def' => $hunks[0]];
    }

    /**
     * @param array<int, string> $lines
     * @param array<int, string> $errors
     * @return array<int, array{start: string, end: string, replace: string}>
     */
    public static function parseHunks(array $lines, string $path, array &$errors): array
    {
        $hunks = [];
        $state = 'IDLE';
        $buf = ['start' => [], 'end' => [], 'replace' => []];
        $total = count($lines);

        for ($idx = 0; $idx < $total; $idx++) {
            $nextTrim = ($idx + 1 < $total) ? trim($lines[$idx + 1]) : '';
            self::stepHunkLine($lines[$idx], $nextTrim, $path, $state, $buf, $hunks, $errors);
        }
        if ($state === 'REPLACE') {
            $hunks[] = self::flushHunk($buf);
        } elseif ($state !== 'IDLE') {
            $errors[] = "Incomplete hunk in PATCH for '{$path}' (final state: {$state}).";
        }
        return $hunks;
    }

    /**
     * @param array{start: array<int, string>, end: array<int, string>, replace: array<int, string>} $buf
     * @param array<int, array{start: string, end: string, replace: string}> $hunks
     * @param array<int, string> $errors
     */
    private static function stepHunkLine(
        string $line,
        string $nextTrim,
        string $path,
        string &$state,
        array &$buf,
        array &$hunks,
        array &$errors
    ): void {
        $trimmed = trim($line);
        if ($trimmed === '<<< START') {
            if ($state === 'REPLACE') {
                $hunks[] = self::flushHunk($buf);
            } elseif ($state !== 'IDLE') {
                $errors[] = "Incomplete hunk before new START in '{$path}' (state: {$state}).";
            }
            $buf = ['start' => [], 'end' => [], 'replace' => []];
            $state = 'START';
            return;
        }
        if ($trimmed === '<<< END') {
            if ($state === 'REPLACE' && ($nextTrim === '' || $nextTrim === '<<< START')) {
                return;
            }
            if ($state !== 'START') {
                $errors[] = "Unexpected <<< END in '{$path}' outside START state.";
            }
            $state = 'END';
            return;
        }
        if ($trimmed === '<<< REPLACE') {
            if ($state !== 'START' && $state !== 'END') {
                $errors[] = "Unexpected <<< REPLACE in '{$path}' (state: {$state}).";
            }
            $state = 'REPLACE';
            return;
        }
        $key = strtolower($state);
        if (isset($buf[$key])) {
            $buf[$key][] = $line;
        }
    }

    /**
     * @param array{start: array<int, string>, end: array<int, string>, replace: array<int, string>} $buf
     * @return array{start: string, end: string, replace: string}
     */
    private static function flushHunk(array $buf): array
    {
        return [
            'start'   => implode("\n", $buf['start']),
            'end'     => implode("\n", $buf['end']),
            'replace' => implode("\n", $buf['replace']),
        ];
    }
}