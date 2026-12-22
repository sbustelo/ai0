<?php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

require_once __DIR__ . '/audit-rules-layers.php';

final class AuditRulesMeta
{
    public static function extForPath(string $relPath): string
    {
        $base = strtolower(basename(str_replace(chr(92), '/', $relPath)));
        if ($base === '.env' || str_starts_with($base, '.env.')) {
            return 'env';
        }
        return strtolower((string) pathinfo($base, PATHINFO_EXTENSION));
    }

    /** @return array<string, mixed> */
    public static function emptyResult(): array
    {
        return [
            'status' => 'ok',
            'code_lines' => 0,
            'waived' => 0,
            'layer_counts' => AuditRulesLayers::countByLayer([]),
            'issues' => [],
        ];
    }

    /** @param array<int, array<string, mixed>> $issues */
    public static function computeStatus(array $issues, int $waived): string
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
    public static function extractIgnores(array $lines, array &$fileIgnores, array &$lineIgnores): void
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

    /** @param array<string, mixed> $state */
    public static function reportUnusedIgnores(array &$state): void
    {
        foreach (array_keys($state['fileIgnores']) as $rule) {
            if (!isset($state['usedFile'][$rule])) {
                $state['issues'][] = [
                    'rule' => 'unused-ignore',
                    'layer' => AuditRulesLayers::GENERAL,
                    'severity' => 'warning',
                    'line' => 1,
                    'message' => "Unused file ignore directive for '{$rule}'.",
                ];
            }
        }
        foreach ($state['lineIgnores'] as $line => $rules) {
            foreach (array_keys($rules) as $rule) {
                if (!isset($state['usedLine'][$line][$rule])) {
                    $state['issues'][] = [
                        'rule' => 'unused-ignore',
                        'layer' => AuditRulesLayers::GENERAL,
                        'severity' => 'warning',
                        'line' => $line,
                        'message' => "Unused line ignore directive for '{$rule}'.",
                    ];
                }
            }
        }
    }

    /** @param array<int, string> $lines */
    public static function countCodeLines(array $lines, string $ext): int
    {
        $count = 0;
        $inBlock = false;
        foreach ($lines as $raw) {
            $t = trim($raw);
            if ($t === '' || str_starts_with($t, '//') || str_starts_with($t, '*')) {
                continue;
            }
            if ($ext === 'php' && str_starts_with($t, '#')) {
                continue;
            }
            if ($inBlock || str_starts_with($t, '/*')) {
                $inBlock = !str_contains($t, '*/');
                continue;
            }
            $count++;
        }
        return $count;
    }
}