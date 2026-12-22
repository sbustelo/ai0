<?php
// PATH: ai0/tools/audit/audit-fn-diff.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

require_once dirname(__DIR__) . '/patcher/patcher-tmp.php';
require_once dirname(__DIR__) . '/patcher/patcher-fs-util.php';

final class AuditFnDiff
{
    /**
     * @param array<int, string> $trees
     * @return array{ok: bool, message: string}
     */
    public static function captureBase(string $projectRoot, string $rawArg, array &$trees): array
    {
        $rel = trim($rawArg);
        $full = $rel !== '' ? PatcherFsUtil::resolveSafePath($projectRoot, $rel) : null;
        if ($full === null || !file_exists($full)) {
            return ['ok' => false, 'message' => "FNBASE: path not found '{$rel}'."];
        }
        $fns = self::scanFunctions($full);
        $snapFile = self::snapshotFile($projectRoot, $rel);
        $payload = json_encode(['target' => $rel, 'captured_at' => date('c'), 'fns' => $fns], JSON_PRETTY_PRINT);
        @file_put_contents($snapFile, (string) $payload, LOCK_EX);
        $cnt = count($fns);
        return ['ok' => true, 'message' => "FNBASE: {$rel} ({$cnt} functions)"];
    }

    /**
     * @param array<int, string> $trees
     * @return array{ok: bool, message: string}
     */
    public static function compare(string $projectRoot, string $rawArg, array &$trees): array
    {
        $parsed = self::parseDiffArgs($rawArg);
        $rel = $parsed['path'];
        $full = $rel !== '' ? PatcherFsUtil::resolveSafePath($projectRoot, $rel) : null;
        if ($full === null || !file_exists($full)) {
            return ['ok' => false, 'message' => "FNDIFF: path not found '{$rel}'."];
        }
        $snapFile = self::snapshotFile($projectRoot, $rel);
        if (!is_file($snapFile)) {
            return ['ok' => false, 'message' => "FNDIFF: missing FNBASE snapshot for '{$rel}'."];
        }
        $rawSnap = json_decode((string) @file_get_contents($snapFile), true);
        $base = is_array($rawSnap['fns'] ?? null) ? $rawSnap['fns'] : [];
        $curr = self::scanFunctions($full);
        return self::buildDiffReport($rel, $base, $curr, $parsed['allow'], $parsed['strict'], $trees);
    }

    /** @return array{path: string, allow: array<string, bool>, strict: bool} */
    private static function parseDiffArgs(string $rawArg): array
    {
        $tokens = preg_split('/\s+/', trim($rawArg)) ?: [];
        $path = (string) array_shift($tokens);
        $allow = [];
        $strict = false;
        foreach ($tokens as $tok) {
            if (strtolower($tok) === 'strict') {
                $strict = true;
            } elseif (str_starts_with($tok, 'allow=')) {
                foreach (array_filter(explode(',', substr($tok, 6))) as $fn) {
                    $allow[trim($fn)] = true;
                }
            }
        }
        return ['path' => $path, 'allow' => $allow, 'strict' => $strict];
    }

    /**
     * @param array<string, string> $base
     * @param array<string, string> $curr
     * @param array<string, bool> $allow
     * @param array<int, string> $trees
     * @return array{ok: bool, message: string}
     */
    private static function buildDiffReport(string $rel, array $base, array $curr, array $allow, bool $strict, array &$trees): array
    {
        $intact = 0;
        $lines = [];
        $unexpected = 0;
        foreach ($base as $name => $hash) {
            $status = self::classifyBaseFn($name, $hash, $curr);
            if ($status === 'INTACT') {
                $intact++;
                continue;
            }
            $lines[] = "  {$status}: {$name}";
            if (!isset($allow[$name])) {
                $unexpected++;
            }
        }
        foreach (array_diff_key($curr, $base) as $name => $_h) {
            $lines[] = "  NEW: {$name}";
        }
        if ($unexpected > 0) {
            $hdr = "// ========== FNDIFF: {$rel} (intact:{$intact} | delta:" . count($lines) . ") ==========";
            $trees[] = $hdr . "\n" . implode("\n", $lines);
        }
        return ['ok' => !($strict && $unexpected > 0), 'message' => "FNDIFF: {$rel} (intact:{$intact}, delta:" . count($lines) . ")"];
    }

    /** @param array<string, string> $curr */
    private static function classifyBaseFn(string $name, string $hash, array $curr): string
    {
        if (!isset($curr[$name])) {
            return 'REMOVED';
        }
        return $curr[$name] === $hash ? 'INTACT' : 'MODIFIED';
    }

    /** @return array<string, string> */
    private static function scanFunctions(string $target): array
    {
        $files = is_file($target) ? [$target] : j0_scan_files($target, ['js'], ['_', '.']);
        $out = [];
        foreach ($files as $f) {
            $code = (string) @file_get_contents($f);
            $re = '/(?:function\s+([A-Za-z0-9_$]+)\s*\(([^)]*)\)|([A-Za-z0-9_$]+)\s*[:=]\s*function\s*\(([^)]*)\))/';
            if (preg_match_all($re, $code, $m, PREG_SET_ORDER | PREG_OFFSET_CAPTURE) === 0) {
                continue;
            }
            foreach ($m as $hit) {
                $name = $hit[1][0] !== '' ? $hit[1][0] : $hit[3][0];
                $args = trim($hit[1][0] !== '' ? $hit[2][0] : $hit[4][0]);
                $body = self::extractBraceSlice($code, (int) $hit[0][1]);
                $norm = preg_replace('/\b[A-Za-z0-9_$]+\.([A-Za-z0-9_$]+)\b/', '$1', preg_replace('/\s+/', '', $args . $body) ?? '');
                $out[$name] = sha1((string) $norm);
            }
        }
        ksort($out);
        return $out;
    }

    private static function extractBraceSlice(string $code, int $offset): string
    {
        $open = strpos($code, '{', $offset);
        if ($open === false) {
            return '';
        }
        $depth = 0;
        $len = strlen($code);
        for ($i = $open; $i < $len; $i++) {
            $ch = $code[$i];
            $depth += ($ch === '{') ? 1 : (($ch === '}') ? -1 : 0);
            if ($depth === 0) {
                return substr($code, $open, $i - $open + 1);
            }
        }
        return '';
    }

    private static function snapshotFile(string $projectRoot, string $rel): string
    {
        $cleanRoot = rtrim(str_replace(chr(92), '/', $projectRoot), '/');
        return PatcherTmp::path('fndiff') . '/' . sha1($cleanRoot . ':' . trim($rel, '/')) . '.json';
    }
}