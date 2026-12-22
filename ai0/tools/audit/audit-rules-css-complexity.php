<?php
// PATH: ai0/tools/audit/audit-rules-css-complexity.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

final class AuditRulesCssComplexity
{
    /** @param array<int, string> $rootSelectors */
    public static function check(
        string $relPath,
        string $content,
        callable $add,
        string $profile = 'j0',
        array $rootSelectors = [':root', ':host', '[data-ipax'],
        ?bool $hasPrinciples = null
    ): void {
        if (!($hasPrinciples ?? ($profile !== 'universal'))) {
            return;
        }
        $ctx = [
            'isTokens' => str_contains(strtolower(basename($relPath)), 'token'),
            'isJ0' => $profile === 'j0',
            'roots' => $rootSelectors,
        ];
        preg_match_all('/[{}]|\n|[^{}\n]+/', self::stripComments($content), $matches);
        $line = 1;
        $hdrBuf = '';
        $hdrLine = 1;
        $stack = [];
        foreach ($matches[0] as $tok) {
            if ($tok === "\n") {
                $line++;
            } elseif ($tok === '{' || $tok === '}') {
                self::stepBrace($tok, $hdrBuf, $hdrLine, $stack, $ctx, $add);
            } else {
                self::stepText($tok, $line, $hdrBuf, $hdrLine, $stack);
            }
        }
    }

    /** @param array<int, array<string, mixed>> $stack @param array<string, mixed> $ctx */
    private static function stepBrace(
        string $tok,
        string &$hdrBuf,
        int $hdrLine,
        array &$stack,
        array $ctx,
        callable $add
    ): void {
        if ($tok === '{') {
            $hdr = trim($hdrBuf);
            $hdrBuf = '';
            $isAt = str_starts_with($hdr, '@');
            $stack[] = ['isAt' => $isAt, 'selector' => $hdr, 'line' => $hdrLine, 'body' => ''];
            if (!$isAt && $hdr !== '') {
                self::checkSelectors($hdr, $hdrLine, $add, true);
            }
            return;
        }
        $frame = array_pop($stack);
        if (is_array($frame) && !$frame['isAt']) {
            self::checkBody($frame, (bool) $ctx['isTokens'], $add, (bool) $ctx['isJ0'], (array) $ctx['roots']);
        }
    }

    /** @param array<int, array<string, mixed>> $stack */
    private static function stepText(string $tok, int $line, string &$hdrBuf, int &$hdrLine, array &$stack): void
    {
        $top = count($stack) - 1;
        if ($top >= 0 && !$stack[$top]['isAt']) {
            $stack[$top]['body'] .= $tok;
            return;
        }
        if ($hdrBuf === '' && trim($tok) !== '') {
            $hdrLine = $line;
        }
        $hdrBuf .= $tok;
    }

    private static function checkSelectors(string $rawList, int $line, callable $add, bool $strictUi = true): void
    {
        $sanitized = (string) preg_replace('/\[[^\]]*\]/', '[a]', $rawList);
        foreach (explode(',', $sanitized) as $part) {
            $sel = trim($part);
            if ($sel === '' || preg_match('/^(?:from|to|\d+%)\z/i', $sel) === 1) {
                continue;
            }
            if ($strictUi && preg_match('/#[a-zA-Z_-]/', $sel) === 1) {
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
    /** @param array<int, string> $rootSelectors */
    private static function checkBody(
        array $frame,
        bool $isTokens,
        callable $add,
        bool $isJ0 = true,
        array $rootSelectors = [':root', ':host', '[data-ipax']
    ): void {
        $sel = $frame['selector'];
        $line = $frame['line'];
        $isRoot = self::isRootSelector($sel, $rootSelectors);

        if (!$isTokens && !$isRoot) {
            $decls = array_filter(array_map('trim', explode(';', $frame['body'])), static fn(string $d): bool => str_contains($d, ':'));
            $count = count($decls);
            if ($count > 30) {
                $add('css-rule-size', 'fix_needed', $line, "CSS rule has {$count} declarations (ceiling: 30).");
            } elseif ($count > 20) {
                $add('css-rule-size', 'warning', $line, "CSS rule has {$count} declarations (warning > 20).");
            }
        }

        $zHint = $isJ0 ? '--ipax-z-* tokens' : 'z-index scale tokens';
        if (!$isTokens && preg_match_all('/\bz-index\s*:\s*(-?\d+)/i', $frame['body'], $zm) > 0) {
            foreach ($zm[1] as $valStr) {
                $val = abs((int) $valStr);
                if ($val >= 1000) {
                    $add('css-z-index', 'fix_needed', $line, "Magic z-index ({$valStr}) forbidden (use {$zHint}).");
                } elseif ($val >= 100) {
                    $add('css-z-index', 'warning', $line, "Literal z-index ({$valStr}) should use {$zHint}.");
                }
            }
        }
    }

    private static function stripComments(string $content): string
    {
        return (string) preg_replace_callback(
            '~/\*[\s\S]*?\*/~',
            static fn(array $m): string => (string) preg_replace('/[^\n]/', ' ', $m[0]),
            $content
        );
    }

    /** @param array<int, string> $rootSelectors */
    private static function isRootSelector(string $sel, array $rootSelectors): bool
    {
        foreach ($rootSelectors as $marker) {
            if ($marker !== '' && str_contains($sel, $marker)) {
                return true;
            }
        }
        return false;
    }
}