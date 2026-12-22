<?php
// PATH: ai0/tools/patcher/patcher-run-seq.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

final class PatcherRunSeq
{
    public static function next(string $tempDir): int
    {
        $cleanTemp = rtrim(str_replace(chr(92), '/', trim($tempDir)), '/');
        if ($cleanTemp === '') {
            return 1;
        }
        if (!is_dir($cleanTemp)) {
            @mkdir($cleanTemp, 0775, true);
        }
        $seqFile = $cleanTemp . '/patcher-run-seq.txt';
        $cur = is_file($seqFile) ? (int) trim((string) @file_get_contents($seqFile)) : 0;
        $next = max(0, $cur) + 1;
        @file_put_contents($seqFile, (string) $next, LOCK_EX);
        return $next;
    }
}