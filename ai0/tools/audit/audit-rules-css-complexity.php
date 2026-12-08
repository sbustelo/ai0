<?php
// PATH: ai0/tools/audit/audit-rules-css-complexity.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

final class AuditRulesCssComplexity
{
    public static function check(string $relPath, string $content, callable $add): void
    {
        $isTokens = str_contains(strtolower(basename($relPath)), 'token');
        $clean = (string) preg_replace_callback(
            '~/\*[\s\S]*?\*/~',
            static fn(array $m): string => (string) preg_replace('/[^\n]/', ' ', $m[0]),
            $content
        );

        preg_match_all('/[{}]|\n|[^{}\n]+/', $clean, $matches);
        $line = 1;
        $hdrBuf = '';
        $hdrLine = 1;
        $stack = [];

        foreach ($matches[0] as $tok) {
            if ($tok === "\n") {
                $line++;
                continue;
            }
            if ($tok === '{') {
                $hdr = trim($hdrBuf);
                $hdrBuf = '';
                $isAt = str_starts_with($hdr, '@');
                $stack[] = ['isAt' => $isAt, 'selector' => $hdr, 'line' => $hdrLine, 'body' => ''];
                if (!$isAt && $hdr !== '') {
                    self::checkSelectors($hdr, $hdrLine, $add);
                }
                continue;
            }
            if ($tok === '}') {
                $frame = array_pop($stack);
                if (is_array($frame) && !$frame['isAt']) {
                    self::checkBody($frame, $isTokens, $add);
                }
                continue;
            }
            $top = count($stack) - 1;
            if ($top >= 0 && !$stack[$top]['isAt']) {
                $stack[$top]['body'] .= $tok;
                continue;
            }
            if ($hdrBuf === '' && trim($tok) !== '') {
                $hdrLine = $line;
            }
            $hdrBuf .= $tok;
        }
    }

    private static function checkSelectors(string $rawList, int $line, callable $add): void
    {
        $sanitized = (string) preg_replace('/\[[^\]]*\]/', '[a]', $rawList);
        foreach (explode(',', $sanitized) as $part) {
            $sel = trim($part);
            if ($sel === '' || preg_match('/^(?:from|to|\d+%)\z/i', $sel) === 1) {
                continue;
            }
            if (preg_match('/#[a-zA-Z_-]/', $sel) === 1) {
                $add('css-specificity', 'fix_needed', $line, "ID selector forbidden in CSS: '{$sel}'.");
            }
            $noPseudoEl = (string) preg_replace('/::[a-zA-Z0-9_-]+/', '', $sel);
            $bCount = (int) preg_match_all('/\.[a-zA-Z_-]|\[|:[a-zA-Z-]/', $noPseudoEl);
            if ($bCount > 4) {
                $add('css-specificity', 'fix_needed', $line, "Selector specificity (0,{$bCount},*) exceeds 4: '{$sel}'.");
            } elseif ($bCount === 4) {
                $add('css-specificity', 'warning', $line, "Selector specificity (0,4,*) reaches warning threshold: '{$sel}'.");
            }

            $flat = (string) preg_replace('/\([^)]*\)/', '', $noPseudoEl);
            $flat = trim((string) preg_replace('/\s*[>+~]\s*/', ' ', $flat));
            $depth = $flat === '' ? 0 : count((array) preg_split('/\s+/', $flat));
            if ($depth > 4) {
                $add('css-selector-depth', 'fix_needed', $line, "Selector compound depth ({$depth}) exceeds 4: '{$sel}'.");
            } elseif ($depth === 4) {
                $add('css-selector-depth', 'warning', $line, "Selector compound depth (4) exceeds 3: '{$sel}'.");
            }
        }
    }

    /** @param array{isAt: bool, selector: string, line: int, body: string} $frame */
    private static function checkBody(array $frame, bool $isTokens, callable $add): void
    {
        $sel = $frame['selector'];
        $line = $frame['line'];
        $isRoot = str_contains($sel, ':root') || str_contains($sel, 'data-ipax-theme');

        if (!$isTokens && !$isRoot) {
            $decls = array_filter(array_map('trim', explode(';', $frame['body'])), static fn(string $d): bool => str_contains($d, ':'));
            $count = count($decls);
            if ($count > 30) {
                $add('css-rule-size', 'fix_needed', $line, "CSS rule has {$count} declarations (ceiling: 30).");
            } elseif ($count > 20) {
                $add('css-rule-size', 'warning', $line, "CSS rule has {$count} declarations (warning > 20).");
            }
        }

        if (!$isTokens && preg_match_all('/\bz-index\s*:\s*(-?\d+)/i', $frame['body'], $zm) > 0) {
            foreach ($zm[1] as $valStr) {
                $val = abs((int) $valStr);
                if ($val >= 1000) {
                    $add('css-z-index', 'fix_needed', $line, "Magic z-index ({$valStr}) forbidden (use --ipax-z-* tokens).");
                } elseif ($val >= 100) {
                    $add('css-z-index', 'warning', $line, "Literal z-index ({$valStr}) should use --ipax-z-* tokens.");
                }
            }
        }
    }
}