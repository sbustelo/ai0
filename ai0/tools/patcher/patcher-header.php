<?php
// PATH: ai0/tools/patcher/patcher-header.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

final class PatcherHeader
{
    /** @param array<string, mixed> $execResult */
    public static function build(array $execResult): string
    {
        $flags = is_array($execResult['flags'] ?? null) ? $execResult['flags'] : [];
        $lines = [];
        $runId = (int) ($execResult['run_id'] ?? 0);
        if ($runId > 0) {
            $clock = (string) ($execResult['run_clock'] ?? date('H:i:s'));
            $lines[] = sprintf('[Run #%04d · %s]', $runId, $clock);
        }
        if (!empty($execResult['rolled_back'])) {
            $n = count((array) ($execResult['rolled_back_files'] ?? []));
            $lines[] = "ROLLED BACK: batch reverted ({$n} file(s) restored).";
        }
        if (!empty($flags['tooling'])) {
            $lines[] = 'TOOLING ALERT: ' . implode(', ', (array) $flags['tooling']);
        }
        if (!empty($flags['churn'])) {
            $lines[] = 'CHURN-LOOP (>=3/5 batches): ' . implode(', ', (array) $flags['churn']);
        }
        return implode("\n", $lines);
    }
}