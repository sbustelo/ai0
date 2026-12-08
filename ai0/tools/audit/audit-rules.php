<?php
// PATH: ai0/tools/audit/audit-rules.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

require_once __DIR__ . '/audit-rules-assets.php';
require_once __DIR__ . '/audit-rules-complexity.php';
require_once __DIR__ . '/audit-rules-hygiene.php';

final class AuditRules
{
    /**
     * @param array<string, mixed>|null $tiersCfg
     * @return array{status: string, code_lines: int, waived: int, issues: array<int, array<string, mixed>>}
     */
    public static function checkFile(string $relPath, string $content, ?array $tiersCfg = null, string $absPath = ''): array
    {
        $ext = strtolower((string) pathinfo($relPath, PATHINFO_EXTENSION));
        if (!in_array($ext, ['php', 'js', 'css', 'html'], true)) {
            return ['status' => 'ok', 'code_lines' => 0, 'waived' => 0, 'issues' => []];
        }
        $lines = explode("\n", str_replace(["\r\n", "\r"], "\n", $content));
        $fileIgnores = [];
        $lineIgnores = [];
        self::extractIgnores($lines, $fileIgnores, $lineIgnores);

        $issues = [];
        $waived = 0;
        $add = static function (string $rule, string $sev, int $line, string $msg) use (&$issues, &$waived, $fileIgnores, $lineIgnores): void {
            if (isset($fileIgnores[$rule]) || isset($lineIgnores[$line][$rule])) {
                $waived++;
                return;
            }
            $issues[] = ['rule' => $rule, 'severity' => $sev, 'line' => $line, 'message' => $msg];
        };

        $codeLines = self::countCodeLines($lines, $ext);
        self::runChecks($relPath, $ext, $lines, $content, $codeLines, $tiersCfg, $absPath, $add);
        return ['status' => self::computeStatus($issues, $waived), 'code_lines' => $codeLines, 'waived' => $waived, 'issues' => $issues];
    }

    /**
     * @param array<int, string> $lines
     * @param array<string, mixed>|null $tiersCfg
     */
    private static function runChecks(
        string $relPath,
        string $ext,
        array $lines,
        string $content,
        int $codeLines,
        ?array $tiersCfg,
        string $absPath,
        callable $add
    ): void {
        if (in_array($ext, ['js', 'php', 'css'], true)) {
            $exemptLines = preg_match('#(?:/|^)(?:i18n|fixtures|data)/|tokens\.css$#i', $relPath) === 1;
            if (!$exemptLines && $codeLines > 250) {
                $add('line-ceiling', 'fix_needed', 1, "Code lines ({$codeLines}) exceed 250 ceiling.");
            } elseif (!$exemptLines && $codeLines > 150) {
                $add('line-ceiling', 'warning', 1, "Code lines ({$codeLines}) exceed 150 warning threshold.");
            }
            AuditRulesHygiene::check($lines, $ext, $add);
        }
        if ($ext === 'js') {
            AuditRulesAssets::checkJs($lines, $content, $add);
            if ($absPath !== '') {
                AuditRulesAssets::checkJsSyntax($absPath, $add);
            }
        } elseif ($ext === 'css') {
            AuditRulesAssets::checkCss($relPath, $lines, $add);
        } elseif ($ext === 'php' || $ext === 'html') {
            AuditRulesAssets::checkMarkupAndPhp($relPath, $ext, $lines, $content, $add);
        }
        AuditRulesComplexity::check($relPath, $ext, $content, $add);
        if (str_starts_with($relPath, 'j0/')) {
            AuditRulesAssets::checkJ0DepLeak($lines, $ext, $add);
        }
        if (is_array($tiersCfg) && !empty($tiersCfg['order'])) {
            self::checkTierBoundary($relPath, $content, $tiersCfg, $add);
        }
    }

    /** @param array<int, array<string, mixed>> $issues */
    private static function computeStatus(array $issues, int $waived): string
    {
        $status = 'ok';
        foreach ($issues as $iss) {
            if ($iss['severity'] === 'fix_needed') {
                return 'fix_needed';
            }
            if ($iss['severity'] === 'warning') {
                $status = 'warning';
            }
        }
        return ($status === 'ok' && $waived > 0) ? 'waived' : $status;
    }

    /**
     * @param array<int, string> $lines
     * @param array<string, string> $fileIgnores
     * @param array<int, array<string, string>> $lineIgnores
     */
    private static function extractIgnores(array $lines, array &$fileIgnores, array &$lineIgnores): void
    {
        foreach ($lines as $idx => $line) {
            if (preg_match('/@ai0-audit-ignore:\s*([a-z0-9-]+)\s*\(([^)]+)\)/i', $line, $m) === 1) {
                $fileIgnores[strtolower($m[1])] = trim($m[2]);
            }
            if (preg_match('/@ai0-audit-ignore-next-line:\s*([a-z0-9-]+)\s*\(([^)]+)\)/i', $line, $m) === 1) {
                $lineIgnores[$idx + 2][strtolower($m[1])] = trim($m[2]);
            }
        }
    }

    /** @param array<int, string> $lines */
    private static function countCodeLines(array $lines, string $ext): int
    {
        $count = 0;
        $inBlock = false;
        foreach ($lines as $raw) {
            $t = trim($raw);
            if ($t === '') {
                continue;
            }
            if ($inBlock) {
                if (str_contains($t, '*/')) {
                    $inBlock = false;
                }
                continue;
            }
            if (str_starts_with($t, '/*')) {
                if (!str_contains($t, '*/')) {
                    $inBlock = true;
                }
                continue;
            }
            if (str_starts_with($t, '//') || ($ext === 'php' && str_starts_with($t, '#')) || str_starts_with($t, '*')) {
                continue;
            }
            $count++;
        }
        return $count;
    }



    /** @param array<string, mixed> $tiersCfg */
    private static function checkTierBoundary(string $relPath, string $content, array $tiersCfg, callable $add): void
    {
        $order = is_array($tiersCfg['order'] ?? null) ? $tiersCfg['order'] : [];
        $acl = is_array($tiersCfg['acl'] ?? null) ? $tiersCfg['acl'] : [];
        $defaultTier = (string) ($tiersCfg['default'] ?? 'public');
        if ($order === []) {
            return;
        }
        $fileTier = $defaultTier;
        foreach ($order as $tier) {
            if (preg_match('/--' . preg_quote((string) $tier, '/') . '(?:-|\.|\z|\/)/i', $relPath) === 1) {
                $fileTier = (string) $tier;
            }
        }
        $allowed = array_merge([$fileTier], is_array($acl[$fileTier] ?? null) ? $acl[$fileTier] : []);
        foreach ($order as $tier) {
            $tStr = (string) $tier;
            if (!in_array($tStr, $allowed, true) && preg_match('/--' . preg_quote($tStr, '/') . '(?:-|\.|\b)/i', $content) === 1) {
                $add('tier-boundary', 'fix_needed', 1, "Tier '{$fileTier}' references disallowed tier '--{$tStr}'.");
            }
        }
    }
}