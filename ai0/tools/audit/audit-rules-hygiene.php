<?php
// PATH: ai0/tools/audit/audit-rules-hygiene.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

final class AuditRulesHygiene
{
    /** @param array<int, string> $lines */
    public static function check(array $lines, string $ext, callable $add): void
    {
        self::checkCompaction($lines, $ext, $add);
        self::checkPlaceholders($lines, $add);
        if ($ext === 'php' || $ext === 'js') {
            self::checkDebugLeftovers($lines, $ext, $add);
            self::checkEmptyCatch($lines, $add);
            self::checkDeadStubs($lines, $add);
        }
    }

    /** @param array<int, string> $lines */
    private static function checkCompaction(array $lines, string $ext, callable $add): void
    {
        $longLines = 0;
        foreach ($lines as $idx => $raw) {
            $t = trim($raw);
            if ($t === '' || str_starts_with($t, '//') || str_starts_with($t, '*') || str_starts_with($t, '/*')) {
                continue;
            }
            if (strlen($raw) > 140) {
                $longLines++;
            }
            if (($ext === 'js' || $ext === 'php') && !str_starts_with($t, 'for')) {
                $noStr = (string) preg_replace('/(["\'])(?:\\\\.|(?!\1).)*\1/', '', $t);
                $noEnt = (string) preg_replace('/&(?:[a-zA-Z0-9]+|#[0-9]+|#x[0-9a-fA-F]+);?/', '', $noStr);
                if (preg_match('/;\s*[a-zA-Z_$]/', $noEnt) === 1) {
                    $add('code-compaction', 'fix_needed', $idx + 1, 'Multiple statements compacted on one line.');
                }
            }
        }
        if ($longLines > 4) {
            $add('code-compaction', 'warning', 1, "{$longLines} lines exceed 140 chars.");
        }
    }

    /** @param array<int, string> $lines */
    private static function checkPlaceholders(array $lines, callable $add): void
    {
        foreach ($lines as $idx => $raw) {
            $t = trim($raw);
            if (preg_match('#^(?://|/\*)\s*\.\.\.\s*(?:\*/)?\z#', $t) === 1) {
                $add('ai-placeholder', 'fix_needed', $idx + 1, 'Truncation placeholder comment detected.');
                continue;
            }
            // @ai0-audit-ignore-next-line: ai-placeholder (rule definition)
            if (preg_match('#(?://|/\*|\*)\s*\b(TODO|FIXME)\b#', $t) === 1) {
                $add('ai-placeholder', 'warning', $idx + 1, 'Unresolved placeholder marker detected.');
            }
        }
    }

    /** @param array<int, string> $lines */
    private static function checkDebugLeftovers(array $lines, string $ext, callable $add): void
    {
        $jsRe = '/\b(?:console\.' . 'log\s*\(|debug' . 'ger\s*;)/';
        $phpRe = '/\b(?:var_' . 'dump|print_' . 'r|error_' . 'log)\s*\(/i';
        $re = $ext === 'js' ? $jsRe : $phpRe;

        foreach ($lines as $idx => $raw) {
            $t = trim($raw);
            if ($t === '' || str_starts_with($t, '//') || str_starts_with($t, '*') || str_starts_with($t, '/*')) {
                continue;
            }
            if (preg_match($re, $t) === 1) {
                $add('debug-leftover', 'warning', $idx + 1, 'Debug statement left in production code.');
            }
        }
    }

    /** @param array<int, string> $lines */
    private static function checkEmptyCatch(array $lines, callable $add): void
    {
        $total = count($lines);
        for ($idx = 0; $idx < $total; $idx++) {
            $t = trim($lines[$idx]);
            if (preg_match('/\.catch\s*\(\s*(?:\(\s*\)\s*=>\s*\{\s*\}|function\s*\(\s*\)\s*\{\s*\})\s*\)/', $t) === 1) {
                $add('empty-catch', 'fix_needed', $idx + 1, 'Empty promise .catch() handler swallows rejection silently.');
            }
            if (preg_match('/\bcatch\s*(?:\([^)]*\))?\s*\{(.*)\z/', $t, $m) !== 1) {
                continue;
            }
            $rest = trim($m[1]);
            if ($rest === '}') {
                $add('empty-catch', 'fix_needed', $idx + 1, 'Empty catch block swallows errors silently.');
                continue;
            }
            if ($rest === '' && self::isEmptyBlockAhead($lines, $idx + 1, $total)) {
                $add('empty-catch', 'fix_needed', $idx + 1, 'Empty catch block swallows errors silently.');
            }
        }
    }

    /** @param array<int, string> $lines */
    private static function checkDeadStubs(array $lines, callable $add): void
    {
        $total = count($lines);
        for ($idx = 0; $idx < $total; $idx++) {
            $t = trim($lines[$idx]);
            if (preg_match('/\bfunction\s+[A-Za-z0-9_]+\s*\([^)]*\)(?:\s*:\s*[^\{]+)?\s*\{\s*\}\z/', $t) === 1) {
                $add('dead-stub', 'fix_needed', $idx + 1, 'Empty function stub detected.');
                continue;
            }
            if (preg_match('/\bfunction\s+[A-Za-z0-9_]+\s*\([^)]*\)(?:\s*:\s*[^\{]+)?\s*\{\z/', $t) === 1
                && self::isEmptyBlockAhead($lines, $idx + 1, $total)
            ) {
                $add('dead-stub', 'fix_needed', $idx + 1, 'Empty function stub detected.');
            }
        }
    }

    /** @param array<int, string> $lines */
    private static function isEmptyBlockAhead(array $lines, int $startIdx, int $total): bool
    {
        for ($j = $startIdx; $j < $total; $j++) {
            $t = trim($lines[$j]);
            if ($t === '' || str_starts_with($t, '//') || str_starts_with($t, '*') || str_starts_with($t, '/*')) {
                continue;
            }
            return $t === '}';
        }
        return false;
    }
}