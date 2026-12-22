<?php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

require_once __DIR__ . '/audit-config.php';

final class AuditRulesCompat
{
    public static function hasBleedTag(string $relPath): bool
    {
        return preg_match('/--bleed(?:-|\.|\/|\z)/i', str_replace(chr(92), '/', $relPath)) === 1;
    }

    /** @param array<int, string> $lines */
    public static function check(
        string $relPath,
        string $ext,
        array $lines,
        callable $add,
        ?array $rules = null
    ): void {
        if (self::hasBleedTag($relPath)) {
            return;
        }
        $active = $rules ?? (array) (AuditConfig::load()['compat_rules'] ?? []);
        if ($active === []) {
            return;
        }
        foreach ($lines as $idx => $raw) {
            $t = trim($raw);
            if ($t === '' || str_starts_with($t, '//') || str_starts_with($t, '*') || str_starts_with($t, '/*')) {
                continue;
            }
            self::matchLine($ext, $t, $idx + 1, $active, $add);
        }
    }

    /** @param array<int, array<string, mixed>> $rules */
    private static function matchLine(string $ext, string $lineText, int $lineNo, array $rules, callable $add): void
    {
        foreach ($rules as $rule) {
            if (!is_array($rule) || !in_array($ext, (array) ($rule['ext'] ?? []), true)) {
                continue;
            }
            $pat = (string) ($rule['pattern'] ?? '');
            if ($pat !== '' && @preg_match('#' . $pat . '#i', $lineText) === 1) {
                $add(
                    (string) ($rule['id'] ?? 'compat-bleed'),
                    (string) ($rule['severity'] ?? 'warning'),
                    $lineNo,
                    (string) ($rule['reason'] ?? 'Compatibility restriction.')
                );
            }
        }
    }
}