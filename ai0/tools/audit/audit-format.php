<?php
// PATH: ai0/tools/audit/audit-format.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

final class AuditFormat
{
    /** @var array<string, mixed>|null */
    private static ?array $cfg = null;

    /** @return array<string, mixed> */
    private static function config(): array
    {
        if (self::$cfg !== null) {
            return self::$cfg;
        }
        $path = dirname(__DIR__, 2) . '/ai0config/icons.json';
        $raw = is_file($path) ? (string) @file_get_contents($path) : '';
        $data = $raw !== '' ? json_decode($raw, true) : null;
        self::$cfg = is_array($data['audit'] ?? null) ? $data['audit'] : [];
        return self::$cfg;
    }

    /**
     * @param array<string, mixed> $entry
     * @param array<int, string> $details
     */
    public static function appendEntryDetails(string $rel, array $entry, array &$details): void
    {
        $st = (string) ($entry['status'] ?? 'ok');
        if ($st !== 'fix_needed' && $st !== 'warning') {
            return;
        }
        $cfg = self::config();
        $idx = $st === 'fix_needed' ? 1 : 0;
        $isPro = ((string) ($cfg['style'] ?? 'cute')) === 'pro';
        $badges = $isPro ? ($cfg['pro_dots'] ?? ['🟡', '🔴']) : ($cfg['file_status'] ?? ['😨', '🤬']);
        $badge = (string) ($badges[$idx] ?? '😨');
        $linesCount = (int) ($entry['code_lines'] ?? 0);
        $details[] = "{$badge} {$rel} [{$st}, {$linesCount}L]:";
        foreach ((array) ($entry['issues'] ?? []) as $iss) {
            $rule = (string) ($iss['rule'] ?? '');
            $sev = (string) ($iss['severity'] ?? 'warning');
            $ico = self::issueIcon($rule, $sev);
            $line = (int) ($iss['line'] ?? 1);
            $msg = (string) ($iss['message'] ?? '');
            $details[] = "   {$ico} L{$line} [{$rule}] {$msg}";
        }
    }

    /**
     * @param array<string, int> $counts
     * @param array<int, string> $details
     * @return array{ok: bool, summary: string, report: string}
     */
    public static function buildReport(string $label, int $fileCount, array $counts, array $details): array
    {
        $summary = "AUDIT ({$label}): {$fileCount} files"
            . " | ok:{$counts['ok']} warn:{$counts['warning']}"
            . " fix:{$counts['fix_needed']} waived:{$counts['waived']} cached:{$counts['cached']}";
        $reportLines = ["// ========== AUDIT REPORT ({$label}) ==========", $summary];
        if ($details !== []) {
            $reportLines[] = '';
            array_push($reportLines, ...$details);
        }
        return ['ok' => true, 'summary' => $summary, 'report' => implode("\n", $reportLines)];
    }

    public static function issueIcon(string $rule, string $sev): string
    {
        $cfg = self::config();
        $idx = ($sev === 'fix_needed') ? 1 : 0;
        $rules = is_array($cfg['rules'] ?? null) ? $cfg['rules'] : [];
        $cats = is_array($cfg['categories'] ?? null) ? $cfg['categories'] : [];
        $catKey = (string) ($rules[$rule] ?? 'lint');
        $cat = is_array($cats[$catKey] ?? null) ? $cats[$catKey] : ['label' => 'LINT', 'icons' => ['🐝', '🐞']];

        if (((string) ($cfg['style'] ?? 'cute')) === 'pro') {
            $dots = is_array($cfg['pro_dots'] ?? null) ? $cfg['pro_dots'] : ['🟡', '🔴'];
            $dot = (string) ($dots[$idx] ?? '🟡');
            return $dot . ' ' . self::toSansBold((string) ($cat['label'] ?? 'LINT'));
        }
        $pair = is_array($cat['icons'] ?? null) ? $cat['icons'] : ['🐝', '🐞'];
        return (string) ($pair[$idx] ?? $pair[0] ?? '🐝');
    }

    private static function toSansBold(string $text): string
    {
        $out = '';
        $len = strlen($text);
        for ($i = 0; $i < $len; $i++) {
            $ord = ord($text[$i]);
            if ($ord >= 65 && $ord <= 90) {
                $out .= mb_chr(0x1D5D4 + ($ord - 65), 'UTF-8');
            } elseif ($ord >= 97 && $ord <= 122) {
                $out .= mb_chr(0x1D5EE + ($ord - 97), 'UTF-8');
            } elseif ($ord >= 48 && $ord <= 57) {
                $out .= mb_chr(0x1D7EC + ($ord - 48), 'UTF-8');
            } else {
                $out .= $text[$i];
            }
        }
        return $out;
    }
}