<?php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

final class PatcherDumpSigs
{
    public static function extract(string $absPath, string $raw): string
    {
        $norm = str_replace(["\r\n", "\r"], "\n", $raw);
        $lines = explode("\n", $norm);
        $total = count($lines);
        $ext = strtolower((string) pathinfo($absPath, PATHINFO_EXTENSION));

        $items = match ($ext) {
            'php' => self::scanPhp($norm, $lines),
            'js', 'mjs' => self::scanJs($lines),
            'css' => self::scanCss($lines),
            default => self::scanHeadings($lines),
        };

        $head = "// OUTLINE ({$total}L)";
        return $items === [] ? ($head . "\n(no top-level symbols detected)") : ($head . "\n" . implode("\n", $items));
    }

    /**
     * @param array<int, string> $lines
     * @return array<int, string>
     */
    private static function scanPhp(string $code, array $lines): array
    {
        $tokens = @token_get_all($code);
        $out = [];
        $cnt = count($tokens);
        for ($i = 0; $i < $cnt; $i++) {
            $t = $tokens[$i];
            if (!is_array($t) || !in_array($t[0], [T_CLASS, T_INTERFACE, T_TRAIT, T_ENUM, T_FUNCTION], true)) {
                continue;
            }
            if ($t[0] === T_CLASS && self::prevNonWsTokenId($tokens, $i) === T_NEW) {
                continue;
            }
            $name = self::nextIdentifier($tokens, $i);
            if ($name === '') {
                continue;
            }
            $startLine = (int) $t[2];
            $endLine = self::findBlockEndLine($lines, $startLine);
            $sig = trim((string) ($lines[$startLine - 1] ?? $name));
            $indent = $t[0] === T_FUNCTION && str_starts_with((string) ($lines[$startLine - 1] ?? ''), '    ') ? '  ' : '';
            $out[] = "{$indent}L{$startLine}-L{$endLine}: " . rtrim($sig, " \t{");
        }
        return $out;
    }

    /**
     * @param array<int, mixed> $tokens
     */
    private static function prevNonWsTokenId(array $tokens, int $idx): int
    {
        for ($j = $idx - 1; $j >= 0; $j--) {
            $p = $tokens[$j];
            if (is_array($p) && in_array($p[0], [T_WHITESPACE, T_COMMENT, T_DOC_COMMENT], true)) {
                continue;
            }
            return is_array($p) ? $p[0] : 0;
        }
        return 0;
    }

    /**
     * @param array<int, mixed> $tokens
     */
    private static function nextIdentifier(array $tokens, int $idx): string
    {
        $cnt = count($tokens);
        for ($j = $idx + 1; $j < $cnt; $j++) {
            $n = $tokens[$j];
            if (is_string($n) && ($n === '(' || $n === '{' || $n === ';')) {
                return '';
            }
            if (is_array($n) && $n[0] === T_STRING) {
                return $n[1];
            }
        }
        return '';
    }

    /**
     * @param array<int, string> $lines
     * @return array<int, string>
     */
    private static function scanJs(array $lines): array
    {
        $re = '/^\s*(?:(?:export\s+)?(?:async\s+)?function\s+([A-Za-z0-9_$]+)\s*\(|(?:const|let|var)\s+([A-Za-z0-9_$]+)\s*=\s*(?:async\s*)?(?:function\b|\([^)]*\)\s*=>)|([A-Za-z0-9_$]+)\s*\([^;]*\)\s*\{)/';
        $skip = ['if', 'for', 'while', 'switch', 'catch', 'return'];
        $out = [];
        foreach ($lines as $idx => $line) {
            if (preg_match($re, $line, $m) !== 1) {
                continue;
            }
            $name = ($m[1] ?? '') !== '' ? $m[1] : ((($m[2] ?? '') !== '') ? $m[2] : ($m[3] ?? ''));
            if ($name === '' || in_array($name, $skip, true)) {
                continue;
            }
            $start = $idx + 1;
            $end = self::findBlockEndLine($lines, $start);
            $out[] = "L{$start}-L{$end}: " . rtrim(trim($line), " \t{");
        }
        return $out;
    }

    /**
     * @param array<int, string> $lines
     * @return array<int, string>
     */
    private static function scanCss(array $lines): array
    {
        $out = [];
        foreach ($lines as $idx => $line) {
            $trim = trim($line);
            if ($trim === '' || str_starts_with($trim, '/*') || str_starts_with($trim, '*') || !str_ends_with($trim, '{')) {
                continue;
            }
            $start = $idx + 1;
            $end = self::findBlockEndLine($lines, $start);
            $out[] = "L{$start}-L{$end}: " . rtrim($trim, " \t{");
        }
        return $out;
    }

    /**
     * @param array<int, string> $lines
     * @return array<int, string>
     */
    private static function scanHeadings(array $lines): array
    {
        $out = [];
        foreach ($lines as $idx => $line) {
            if (preg_match('/^(#{1,3}\s+.+)$/', trim($line), $m) === 1) {
                $out[] = 'L' . ($idx + 1) . ': ' . $m[1];
            }
        }
        return $out;
    }

    /** @param array<int, string> $lines */
    private static function findBlockEndLine(array $lines, int $startLine): int
    {
        $depth = 0;
        $opened = false;
        $total = count($lines);
        for ($i = $startLine - 1; $i < $total; $i++) {
            $clean = (string) preg_replace('/(["\'])(?:\\\\.|(?!\1).)*\1|\/\/.*$/', '', $lines[$i]);
            $opens = substr_count($clean, '{');
            $closes = substr_count($clean, '}');
            if (!$opened && $opens === 0 && str_contains($clean, ';')) {
                return $i + 1;
            }
            if ($opens > 0) {
                $opened = true;
            }
            $depth += $opens - $closes;
            if ($opened && $depth <= 0) {
                return $i + 1;
            }
        }
        return $startLine;
    }
}