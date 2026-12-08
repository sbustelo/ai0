<?php
// PATH: ai0/tools/patcher/patcher-hunk.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

require_once __DIR__ . '/patcher-hunk-diag.php';

final class PatcherHunk
{
    /**
     * @return array{ok: bool, content: string, message: string}
     */
    public static function apply(
        string $buffer,
        string $start,
        string $end,
        string $replace,
        int $num,
        int $startMatch = 0,
        int $endMatch = 0
    ): array {
        if ($start === '') {
            return ['ok' => false, 'content' => $buffer, 'message' => "Hunk #{$num}: empty START anchor."];
        }

        $startSpan = self::resolveSpan($buffer, $start, "Hunk #{$num}: START", $startMatch, 0);
        if (!$startSpan['ok']) {
            return ['ok' => false, 'content' => $buffer, 'message' => $startSpan['message']];
        }

        $posStart = $startSpan['start'];
        $startEnd = $startSpan['end'];

        if ($end === '') {
            $newBuffer = substr($buffer, 0, $posStart) . $replace . substr($buffer, $startEnd);
            return ['ok' => true, 'content' => $newBuffer, 'message' => 'OK'];
        }

        $tail = substr($buffer, $startEnd);
        $lineOffset = substr_count(substr($buffer, 0, $startEnd), "\n");
        $endSpan = self::resolveSpan($tail, $end, "Hunk #{$num}: END", $endMatch, $lineOffset);
        if (!$endSpan['ok']) {
            return ['ok' => false, 'content' => $buffer, 'message' => $endSpan['message']];
        }

        $endAbsoluteEnd = $startEnd + $endSpan['end'];
        $newBuffer = substr($buffer, 0, $posStart) . $replace . substr($buffer, $endAbsoluteEnd);
        return ['ok' => true, 'content' => $newBuffer, 'message' => 'OK'];
    }

    /**
     * @param array<int, array<string, mixed>> $hunks
     * @return array{ok: bool, content: string, message: string, failed_hunk: int}
     */
    public static function applyAll(string $buffer, array $hunks): array
    {
        $orphansBefore = self::orphanDocs($buffer);
        foreach ($hunks as $idx => $hunk) {
            $res = self::apply(
                $buffer,
                (string) $hunk['start'],
                (string) $hunk['end'],
                (string) $hunk['replace'],
                $idx + 1,
                (int) ($hunk['start_match'] ?? 0),
                (int) ($hunk['end_match'] ?? 0)
            );
            if (!$res['ok']) {
                return ['ok' => false, 'content' => $buffer, 'message' => $res['message'], 'failed_hunk' => $idx + 1];
            }
            $buffer = $res['content'];
        }
        $out = ['ok' => true, 'content' => $buffer, 'message' => 'OK', 'failed_hunk' => 0];
        if (self::orphanDocs($buffer) > $orphansBefore) {
            $out['warn'] = 'Orphan docblock: REPLACE left two consecutive docblocks. Include the existing docblock in the START anchor.';
        }
        return $out;
    }

    private static function orphanDocs(string $s): int
    {
        return (int) preg_match_all('~\*/\s*/\*\*~', $s);
    }

    /**
     * @return array{ok: bool, start: int, end: int, message: string}
     */
    /** @return array{ok: bool, start: int, end: int, message: string} */
    private static function resolveSpan(
        string $haystack,
        string $needle,
        string $label,
        int $matchIndex = 0,
        int $lineOffset = 0
    ): array {
        $exact = self::findExactMatches($haystack, $needle, $lineOffset);
        if ($exact !== []) {
            $bufLines = count($exact) > 1 && $matchIndex <= 0 ? PatcherHunkDiag::indexLines($haystack, $lineOffset) : [];
            return self::pickMatchSpan($exact, $matchIndex, $label, '', $bufLines);
        }

        $needleLines = explode("\n", rtrim($needle, "\n"));
        $bufLines = PatcherHunkDiag::indexLines($haystack, $lineOffset);
        $trimmed = self::findTrimmedMatches($bufLines, $needleLines);
        if ($trimmed !== []) {
            return self::pickMatchSpan($trimmed, $matchIndex, $label, 'trimmed ', $bufLines);
        }

        $hint = PatcherHunkDiag::findClosestLineHint($bufLines, $needleLines[0] ?? '');
        return ['ok' => false, 'start' => 0, 'end' => 0, 'message' => "{$label} anchor not found.{$hint}"];
    }

    /** @return array<int, array{start: int, end: int, line: int}> */
    private static function findExactMatches(string $haystack, string $needle, int $lineOffset): array
    {
        $needleLen = strlen($needle);
        if ($needleLen === 0) {
            return [];
        }
        $matches = [];
        $cursor = 0;
        while (($pos = strpos($haystack, $needle, $cursor)) !== false) {
            $lineNum = $lineOffset + substr_count(substr($haystack, 0, $pos), "\n") + 1;
            $matches[] = ['start' => $pos, 'end' => $pos + $needleLen, 'line' => $lineNum];
            $cursor = $pos + 1;
        }
        return $matches;
    }

    /**
     * @param array<int, array{text: string, offset: int, len: int, line: int}> $bufLines
     * @param array<int, string> $needleLines
     * @return array<int, array{start: int, end: int, line: int}>
     */
    private static function findTrimmedMatches(array $bufLines, array $needleLines): array
    {
        $nCount = count($needleLines);
        $bCount = count($bufLines);
        $matches = [];
        for ($i = 0; $i <= $bCount - $nCount; $i++) {
            if (self::trimmedSliceMatches($bufLines, $needleLines, $i, $nCount)) {
                $first = $bufLines[$i];
                $last = $bufLines[$i + $nCount - 1];
                $matches[] = ['start' => $first['offset'], 'end' => $last['offset'] + $last['len'], 'line' => $first['line']];
            }
        }
        return $matches;
    }

    /**
     * @param array<int, array{text: string, offset: int, len: int, line: int}> $bufLines
     * @param array<int, string> $needleLines
     */
    private static function trimmedSliceMatches(array $bufLines, array $needleLines, int $offset, int $nCount): bool
    {
        for ($k = 0; $k < $nCount; $k++) {
            if (trim($bufLines[$offset + $k]['text']) !== trim($needleLines[$k])) {
                return false;
            }
        }
        return true;
    }

    /**
     * @param array<int, array{start: int, end: int, line: int}> $matches
     * @param array<int, array{text: string, offset: int, len: int, line: int}> $bufLines
     * @return array{ok: bool, start: int, end: int, message: string}
     */
    private static function pickMatchSpan(array $matches, int $matchIndex, string $label, string $kindPrefix, array $bufLines): array
    {
        $count = count($matches);
        if ($count === 1 && $matchIndex <= 1) {
            return ['ok' => true, 'start' => $matches[0]['start'], 'end' => $matches[0]['end'], 'message' => 'OK'];
        }
        if ($matchIndex > 0) {
            if ($matchIndex <= $count) {
                $chosen = $matches[$matchIndex - 1];
                return ['ok' => true, 'start' => $chosen['start'], 'end' => $chosen['end'], 'message' => 'OK'];
            }
            return ['ok' => false, 'start' => 0, 'end' => 0, 'message' => "{$label} {$kindPrefix}match #{$matchIndex} out of range (only {$count} matches)."];
        }
        $preview = PatcherHunkDiag::formatAmbiguousMatches($matches, $bufLines);
        return ['ok' => false, 'start' => 0, 'end' => 0, 'message' => "{$label} anchor ambiguous ({$count} {$kindPrefix}matches: {$preview})."];
    }
}