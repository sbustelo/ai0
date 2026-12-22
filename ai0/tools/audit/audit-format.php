<?php
// PATH: ai0/tools/audit/audit-format.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

require_once __DIR__ . '/audit-rules-layers.php';

final class AuditFormat
{
    /** @var array<string, mixed>|null */
    private static ?array $cfg = null;

    private static ?string $styleOverride = null;

    public static function setStyle(?string $style): void
    {
        $norm = $style !== null ? strtolower(trim($style)) : null;
        self::$styleOverride = in_array($norm, ['pro', 'cute'], true) ? $norm : null;
    }

    /** @param array<string, mixed> $cfg */
    private static function isProStyle(array $cfg): bool
    {
        $style = self::$styleOverride ?? strtolower((string) ($cfg['style'] ?? 'pro'));
        return $style !== 'cute';
    }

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
    /**
     * @param array<string, mixed> $entry
     * @param array<string, array<int, string>> $buckets
     */
    public static function appendLayeredEntry(
        string $rel,
        array $entry,
        array &$buckets,
        ?array $prevEntry = null
    ): void {
        $st = (string) ($entry['status'] ?? 'ok');
        if ($st !== 'fix_needed' && $st !== 'warning') {
            return;
        }
        $prevCounts = $prevEntry !== null ? self::issueSignatureCounts((array) ($prevEntry['issues'] ?? [])) : null;
        $grouped = [];
        $newByLayer = [];
        foreach ((array) ($entry['issues'] ?? []) as $iss) {
            $rule = (string) ($iss['rule'] ?? '');
            $sev = (string) ($iss['severity'] ?? 'warning');
            $layer = AuditRulesLayers::layerForRule($rule, is_string($iss['layer'] ?? null) ? $iss['layer'] : null);
            $msg = (string) ($iss['message'] ?? '');
            $newByLayer[$layer] = $newByLayer[$layer] ?? 0;
            $tag = self::deltaTag($prevCounts, $rule . '|' . $sev . '|' . $msg, $newByLayer[$layer]);
            $ico = self::issueIcon($rule, $sev);
            $line = (int) ($iss['line'] ?? 1);
            $grouped[$layer][] = "   {$ico} {$tag}L{$line} [{$rule}] {$msg}";
        }
        $badge = self::statusBadge($st);
        $linesCount = (int) ($entry['code_lines'] ?? 0);
        foreach ($grouped as $layer => $itemLines) {
            $delta = ($prevCounts !== null && $newByLayer[$layer] > 0) ? ", +{$newByLayer[$layer]} new" : '';
            $buckets[$layer][] = "{$badge} {$rel} [{$st}, {$linesCount}L{$delta}]:";
            array_push($buckets[$layer], ...$itemLines);
        }
    }

    /** @param array<string, int>|null $prevCounts */
    private static function deltaTag(?array &$prevCounts, string $sig, int &$newCount): string
    {
        if ($prevCounts === null) {
            return '';
        }
        if (($prevCounts[$sig] ?? 0) > 0) {
            $prevCounts[$sig]--;
            return '';
        }
        $newCount++;
        return '[NEW] ';
    }

    private static function statusBadge(string $st): string
    {
        $cfg = self::config();
        $badges = self::isProStyle($cfg) ? ($cfg['pro_dots'] ?? ['🟡', '🔴']) : ($cfg['file_status'] ?? ['😨', '🤬']);
        return (string) ($badges[$st === 'fix_needed' ? 1 : 0] ?? '😨');
    }

    /**
     * @param array<int, array<string, mixed>> $issues
     * @return array<string, int>
     */
    private static function issueSignatureCounts(array $issues): array
    {
        $counts = [];
        foreach ($issues as $iss) {
            $sev = (string) ($iss['severity'] ?? 'warning');
            $sig = (string) ($iss['rule'] ?? '') . '|' . $sev . '|' . (string) ($iss['message'] ?? '');
            $counts[$sig] = ($counts[$sig] ?? 0) + 1;
        }
        return $counts;
    }

    /**
     * @param array<string, int> $counts
     * @param array<int, string> $details
     * @param array<string, int>|null $layers
     * @return array{ok: bool, summary: string, report: string}
     */
    public static function buildReport(
        string $label,
        int $fileCount,
        array $counts,
        array $details,
        ?array $layers = null
    ): array {
        $summary = "AUDIT ({$label}): {$fileCount} files"
            . " | ok:{$counts['ok']} warn:{$counts['warning']}"
            . " fix:{$counts['fix_needed']} waived:{$counts['waived']} cached:{$counts['cached']}";
        if ($layers !== null) {
            $summary .= ' | layers g:' . (int) ($layers[AuditRulesLayers::GENERAL] ?? 0)
                . ' p:' . (int) ($layers[AuditRulesLayers::PRINCIPLES] ?? 0)
                . ' proj:' . (int) ($layers[AuditRulesLayers::PROJECT] ?? 0);
        }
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

        if (self::isProStyle($cfg)) {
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