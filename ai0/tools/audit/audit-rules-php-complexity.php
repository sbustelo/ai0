<?php
// PATH: ai0/tools/audit/audit-rules-php-complexity.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

final class AuditRulesPhpComplexity
{
    public static function check(string $content, callable $add): void
    {
        $rawTokens = @token_get_all($content);
        $sig = [];
        foreach ($rawTokens as $t) {
            if (!is_array($t) || !in_array($t[0], [T_WHITESPACE, T_COMMENT, T_DOC_COMMENT], true)) {
                $sig[] = $t;
            }
        }

        $pending = null;
        $stack = [];
        $count = count($sig);
        $curLine = 1;

        for ($i = 0; $i < $count; $i++) {
            $tok = $sig[$i];
            $prev = $i > 0 ? $sig[$i - 1] : null;
            $next = ($i + 1 < $count) ? $sig[$i + 1] : null;
            if (is_array($tok)) {
                $curLine = (int) $tok[2];
                self::stepArray($tok, $prev, $pending, $stack);
            } else {
                self::stepChar($tok, $prev, $next, $pending, $stack, $add, $curLine);
            }
        }
    }

    /**
     * @param array{0: int, 1: string, 2: int} $tok
     * @param array<string, mixed>|null $pending
     * @param array<int, array<string, mixed>> $stack
     */
    private static function stepArray(array $tok, mixed $prev, ?array &$pending, array &$stack): void
    {
        [$id, $text, $line] = $tok;
        if ($id === T_FUNCTION) {
            $isIife = $stack === [] && ($prev === '(' || (is_array($prev) && $prev[0] === T_STATIC));
            $pending = AuditRulesComplexity::makeFrame('closure', $line, 0, $isIife);
            return;
        }
        if ($pending !== null && !$pending['sawParen'] && $id === T_STRING) {
            $pending['name'] = $text;
            $pending['isWrapper'] = false;
            return;
        }
        if (in_array($id, [T_CURLY_OPEN, T_DOLLAR_OPEN_CURLY_BRACES], true) && $stack !== []) {
            $stack[count($stack) - 1]['brace']++;
            return;
        }
        if ($stack !== []) {
            self::applyTokenCost($id, $prev, $stack[count($stack) - 1]);
        }
    }

    /** @param array<string, mixed> $top */
    private static function applyTokenCost(int $id, mixed $prev, array &$top): void
    {
        if (!empty($top['isWrapper'])) {
            return;
        }
        $nest = count($top['ctrlBraces']);
        if (($id === T_IF && is_array($prev) && $prev[0] === T_ELSE) || in_array($id, [T_ELSEIF, T_ELSE], true)) {
            $top['cog'] += 1;
            $top['pendingCtrl'] = 'else';
            $top['boolOp'] = '';
            return;
        }
        if (in_array($id, [T_IF, T_FOR, T_FOREACH, T_WHILE, T_CATCH, T_SWITCH], true)) {
            $top['cog'] += 1 + $nest;
            $top['pendingCtrl'] = ($id === T_SWITCH) ? '' : 'ctrl';
            $top['boolOp'] = '';
            return;
        }
        if (in_array($id, [T_BOOLEAN_AND, T_BOOLEAN_OR, T_LOGICAL_AND, T_LOGICAL_OR], true)) {
            $kind = ($id === T_BOOLEAN_AND || $id === T_LOGICAL_AND) ? 'and' : 'or';
            if ($top['boolOp'] !== $kind) {
                $top['cog']++;
                $top['boolOp'] = $kind;
            }
            return;
        }
        if (!in_array($id, [T_COALESCE, T_OBJECT_OPERATOR, T_NULLSAFE_OBJECT_OPERATOR, T_DOUBLE_COLON], true)) {
            $top['boolOp'] = '';
        }
    }

    /**
     * @param array<string, mixed>|null $pending
     * @param array<int, array<string, mixed>> $stack
     */
    private static function stepChar(string $tok, mixed $prev, mixed $next, ?array &$pending, array &$stack, callable $add, int $curLine): void
    {
        if ($tok === '(' && $pending !== null) {
            $pending['sawParen'] = true;
            return;
        }
        if ($tok === ';' && $pending !== null) {
            $pending = null;
            return;
        }
        if ($tok === '{') {
            self::openBrace($pending, $stack);
            return;
        }
        if ($tok === '}') {
            AuditRulesComplexity::closeBrace($stack, $add, $curLine);
            return;
        }
        if ($tok === '?' && $stack !== [] && !self::isNullableOrElvis($prev, $next)) {
            $topIdx = count($stack) - 1;
            if (empty($stack[$topIdx]['isWrapper'])) {
                $stack[$topIdx]['cog'] += 1 + count($stack[$topIdx]['ctrlBraces']);
                $stack[$topIdx]['boolOp'] = '';
            }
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
        if ($stack[$top]['pendingCtrl'] !== '') {
            $stack[$top]['pendingCtrl'] = '';
            AuditRulesComplexity::pushCtrlBrace($stack[$top]);
        }
    }

    private static function isNullableOrElvis(mixed $prev, mixed $next): bool
    {
        if ($next === ':' || in_array($prev, ['(', ',', ':'], true)) {
            return true;
        }
        return is_array($prev) && in_array($prev[0], [T_PUBLIC, T_PROTECTED, T_PRIVATE, T_STATIC, T_READONLY, T_VAR], true);
    }
}