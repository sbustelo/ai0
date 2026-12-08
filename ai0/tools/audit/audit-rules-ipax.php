<?php
// PATH: ai0/tools/audit/audit-rules-ipax.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

final class AuditRulesIpax
{
    /** @var array<string, bool>|null */
    private static ?array $whitelist = null;

    /** @return array<string, bool> */
    private static function allowedThisTokens(): array
    {
        if (self::$whitelist !== null) {
            return self::$whitelist;
        }
        $tokens = [
            '--ipax-this-paper', '--ipax-this-surface-sunken', '--ipax-this-surface-raised',
            '--ipax-this-surface-overlay', '--ipax-this-tint', '--ipax-this-accent-tint',
            '--ipax-this-active-bg', '--ipax-this-field-bg',
            '--ipax-this-ink', '--ipax-this-muted', '--ipax-this-accent', '--ipax-this-link',
            '--ipax-this-visited', '--ipax-this-active-ink', '--ipax-this-field-ink',
            '--ipax-this-field-muted',
            '--ipax-this-accent-fill', '--ipax-this-on-accent',
            '--ipax-this-control-border', '--ipax-this-hairline', '--ipax-this-scrim',
            '--ipax-this-control-height', '--ipax-this-space-1', '--ipax-this-space-2',
            '--ipax-this-space-3', '--ipax-this-space-4', '--ipax-this-radius-window',
            '--ipax-this-radius-control', '--ipax-this-radius-pill', '--ipax-this-border-width',
            '--ipax-this-weight', '--ipax-this-weight-strong', '--ipax-this-focus-width',
            '--ipax-this-transition',
        ];
        self::$whitelist = array_fill_keys($tokens, true);
        return self::$whitelist;
    }

    public static function checkLine(string $trimmedLine, int $lineNo, callable $add): void
    {
        if (!str_contains($trimmedLine, '--ipax-this-')) {
            return;
        }
        if (preg_match_all('/--ipax-this-[a-z0-9-]+/i', $trimmedLine, $matches) < 1) {
            return;
        }
        $allowed = self::allowedThisTokens();
        foreach (array_unique($matches[0]) as $tok) {
            $norm = strtolower($tok);
            if (!isset($allowed[$norm])) {
                $add('ipax-this-whitelist', 'fix_needed', $lineNo, "Unapproved token '{$tok}' outside closed 34-token --ipax-this-* whitelist.");
            }
        }
    }
}