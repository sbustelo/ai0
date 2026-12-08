<?php
// PATH: ai0/tools/patcher/patcher-hunk-diag.php
declare(strict_types=1);

final class PatcherHunkDiag
{
    /**
     * @return array<int, array{line: int, offset: int, len: int, text: string}>
     */
    public static function indexLines(string $text, int $lineOffset = 0): array
    {
        $rawLines = explode("\n", $text);
        $indexed = [];
        $offset = 0;
        foreach ($rawLines as $idx => $line) {
            $len = strlen($line);
            $indexed[] = [
                'line'   => $lineOffset + $idx + 1,
                'offset' => $offset,
                'len'    => $len,
                'text'   => $line,
            ];
            $offset += $len + 1;
        }
        return $indexed;
    }

    /**
     * @param array<int, array{start: int, end: int, line: int}> $matches
     * @param array<int, array{line: int, offset: int, len: int, text: string}> $bufLines
     */
    public static function formatAmbiguousMatches(array $matches, array $bufLines): string
    {
        $lineMap = [];
        foreach ($bufLines as $entry) {
            $lineMap[$entry['line']] = trim($entry['text']);
        }
        $parts = [];
        foreach (array_slice($matches, 0, 5) as $idx => $m) {
            $ln = $m['line'];
            $prevText = $lineMap[$ln - 1] ?? '';
            $curText = $lineMap[$ln] ?? '';
            $snippet = strlen($curText) > 64 ? (substr($curText, 0, 61) . '...') : $curText;
            $ctxPrev = $prevText !== ''
                ? (' [after: ' . (strlen($prevText) > 36 ? (substr($prevText, 0, 33) . '...') : $prevText) . ']')
                : '';
            $parts[] = '#' . ($idx + 1) . ' L' . $ln . ': ' . $snippet . $ctxPrev;
        }
        return implode(' | ', $parts);
    }

    /**
     * @param array<int, array{line: int, offset: int, len: int, text: string}> $bufLines
     */
    public static function findClosestLineHint(array $bufLines, string $targetLine): string
    {
        $needle = trim($targetLine);
        if ($needle === '' || $bufLines === []) {
            return '';
        }

        $bestPct = 0.0;
        $bestIdx = -1;
        foreach ($bufLines as $idx => $entry) {
            $cand = trim($entry['text']);
            if ($cand === '') {
                continue;
            }
            $pct = 0.0;
            similar_text($needle, $cand, $pct);
            if ($pct > $bestPct) {
                $bestPct = $pct;
                $bestIdx = $idx;
            }
        }

        if ($bestIdx < 0 || $bestPct < 45.0) {
            return '';
        }

        $from = max(0, $bestIdx - 1);
        $to = min(count($bufLines) - 1, $bestIdx + 1);
        $ctxLines = [];
        for ($k = $from; $k <= $to; $k++) {
            $ctxLines[] = 'L' . $bufLines[$k]['line'] . ': ' . $bufLines[$k]['text'];
        }
        return ' Closest line ' . $bufLines[$bestIdx]['line'] . ":\n  " . implode("\n  ", $ctxLines);
    }
}