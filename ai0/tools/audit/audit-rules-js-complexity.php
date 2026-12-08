<?php
// PATH: ai0/tools/audit/audit-rules-js-complexity.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

final class AuditRulesJsComplexity
{
    private const CTRL_WORDS = ['if', 'for', 'while', 'switch', 'catch', 'else', 'function', 'return', 'typeof', 'new', 'delete', 'throw', 'await', 'async'];

    public static function check(string $content, callable $add): void
    {
        $clean = self::stripNoise($content);
        $pat = '/\bfunction\b(?:\s+([a-zA-Z0-9_\x24]+))?|\b(?:else\s+if|if|for|while|switch|catch|else)\b|=>\s*\{|\b([a-zA-Z_\x24][a-zA-Z0-9_\x24]*)\s*\([^;{}()]*\)\s*\{|&&|\|\||\?\?|\?\.|\?\s*:|\?|\(|\)|\{|\}|\n/';
        preg_match_all($pat, $clean, $matches, PREG_SET_ORDER);

        $line = 1;
        $pending = null;
        $stack = [];
        $prevTok = '';

        foreach ($matches as $m) {
            $tok = $m[0];
            if ($tok === "\n") {
                $line++;
                continue;
            }
            self::step($tok, $m[1] ?? '', $m[2] ?? '', $prevTok, $line, $pending, $stack, $add);
            $prevTok = $tok;
        }
    }

    /**
     * @param array<string, mixed>|null $pending
     * @param array<int, array<string, mixed>> $stack
     */
    private static function step(string $tok, string $fnName, string $methodName, string $prevTok, int $line, ?array &$pending, array &$stack, callable $add): void
    {
        if (str_starts_with($tok, 'function')) {
            $isIife = $stack === [] && $fnName === '' && ($prevTok === '(' || $prevTok === '');
            $pending = AuditRulesComplexity::makeFrame($fnName !== '' ? $fnName : 'fn', $line, 0, $isIife);
            return;
        }
        if ($methodName !== '' && !in_array($methodName, self::CTRL_WORDS, true)) {
            $stack[] = AuditRulesComplexity::makeFrame($methodName, $line, 1, false);
            return;
        }
        if (str_starts_with($tok, '=>')) {
            $isIife = $stack === [] && $prevTok === ')';
            $stack[] = AuditRulesComplexity::makeFrame('arrow', $line, 1, $isIife);
            return;
        }
        if ($tok === '(' || $tok === ')') {
            self::trackParens($tok, $stack);
            return;
        }
        if ($tok === '{') {
            self::openBrace($pending, $stack);
            return;
        }
        if ($tok === '}') {
            AuditRulesComplexity::closeBrace($stack, $add, $line);
            return;
        }
        if ($stack !== []) {
            self::applyTokenCost($tok, $stack[count($stack) - 1]);
        }
    }

    /** @param array<int, array<string, mixed>> $stack */
    private static function trackParens(string $tok, array &$stack): void
    {
        $top = count($stack) - 1;
        if ($top >= 0 && $stack[$top]['pendingCtrl'] !== '') {
            $stack[$top]['ctrlParen'] += ($tok === '(' ? 1 : -1);
        }
    }

    /**
     * @param array<string, mixed>|null $pending
     * @param array<int, array<string, mixed>> $stack
     */
    private static function openBrace(?array &$pending, array &$stack): void
    {
        if ($pending !== null) {
            $pending['brace'] = 1;
            $stack[] = $pending;
            $pending = null;
            return;
        }
        $top = count($stack) - 1;
        if ($top < 0) {
            return;
        }
        $stack[$top]['brace']++;
        $pCtrl = (string) $stack[$top]['pendingCtrl'];
        if ($pCtrl !== '' && (int) $stack[$top]['ctrlParen'] <= 0) {
            $stack[$top]['pendingCtrl'] = '';
            if ($pCtrl !== 'switch') {
                AuditRulesComplexity::pushCtrlBrace($stack[$top]);
            }
        }
    }

    /** @param array<string, mixed> $top */
    private static function applyTokenCost(string $tok, array &$top): void
    {
        if (!empty($top['isWrapper']) || $tok === '??' || $tok === '?.' || str_starts_with($tok, '?:')) {
            return;
        }
        $nest = count($top['ctrlBraces']);
        if (str_starts_with($tok, 'else')) {
            $top['cog'] += 1;
            $top['pendingCtrl'] = 'else';
            $top['ctrlParen'] = 0;
            $top['boolOp'] = '';
            return;
        }
        if (in_array($tok, ['if', 'for', 'while', 'switch', 'catch'], true)) {
            $top['cog'] += 1 + $nest;
            $top['pendingCtrl'] = $tok;
            $top['ctrlParen'] = 0;
            $top['boolOp'] = '';
            return;
        }
        if ($tok === '?') {
            $top['cog'] += 1 + $nest;
            $top['boolOp'] = '';
            return;
        }
        if ($tok === '&&' || $tok === '||') {
            if ($top['boolOp'] !== $tok) {
                $top['cog']++;
                $top['boolOp'] = $tok;
            }
            return;
        }
        $top['boolOp'] = '';
    }

    private static function stripNoise(string $code): string
    {
        $pat = '~/\*[\s\S]*?\*/|//[^\n]*|"(?:\\\\.|[^"\\\\\n])*"|\'(?:\\\\.|[^\'\\\\\n])*\'|`(?:\\\\.|[^`\\\\])*`~';
        return (string) preg_replace_callback($pat, static fn(array $m): string => (string) preg_replace('/[^\n]/', ' ', $m[0]), $code);
    }
}