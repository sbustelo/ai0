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
                if (preg_match('/;\s*[a-zA-Z_$]/', $noStr) === 1) {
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
}