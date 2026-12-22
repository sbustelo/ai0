<?php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

final class AuditPhpAstTokens
{
    private const IGNORED_TOKENS = [T_WHITESPACE, T_COMMENT, T_DOC_COMMENT, T_OPEN_TAG, T_CLOSE_TAG];
    private const HEADER_TOKENS = [T_DECLARE, T_NAMESPACE, T_USE];
    private const BLOCK_STARTERS = [
        T_IF, T_FUNCTION, T_CLASS, T_ABSTRACT, T_FINAL, T_READONLY,
        T_INTERFACE, T_TRAIT, T_ENUM, T_TRY, T_FOR, T_FOREACH, T_WHILE, T_SWITCH,
    ];

    /**
     * @param array<int, mixed> $tokens
     * @return array<int, array{kind: string, tokens: array<int, mixed>}>
     */
    public static function parseStatements(array $tokens): array
    {
        $stmts = [];
        $cur = [];
        $brace = 0;
        $paren = 0;
        foreach ($tokens as $tok) {
            if (self::isIgnoredToken($tok)) {
                continue;
            }
            if (self::isTopHtmlToken($tok, $brace)) {
                $stmts[] = ['kind' => 'html', 'tokens' => []];
                continue;
            }
            $cur[] = $tok;
            self::updateDepths($tok, $brace, $paren);
            if ($brace === 0 && $paren === 0 && self::endsStatement($tok, $cur)) {
                self::pushIfExecutable($stmts, $cur);
                $cur = [];
            }
        }
        if ($cur !== []) {
            self::pushIfExecutable($stmts, $cur);
        }
        return $stmts;
    }

    /** @param array<int, mixed> $tokens @return mixed */
    public static function skipLeadingAttributes(array $tokens): mixed
    {
        $i = 0;
        $n = count($tokens);
        while ($i < $n && is_array($tokens[$i]) && $tokens[$i][0] === T_ATTRIBUTE) {
            $depth = 1;
            $i++;
            while ($i < $n && $depth > 0) {
                $depth += ($tokens[$i] === '[') ? 1 : (($tokens[$i] === ']') ? -1 : 0);
                $i++;
            }
        }
        return $tokens[$i] ?? null;
    }

    /** @param mixed $tok */
    private static function isIgnoredToken(mixed $tok): bool
    {
        if (!is_array($tok)) {
            return false;
        }
        return in_array($tok[0], self::IGNORED_TOKENS, true)
            || ($tok[0] === T_INLINE_HTML && trim($tok[1]) === '');
    }

    /** @param mixed $tok */
    private static function isTopHtmlToken(mixed $tok, int $brace): bool
    {
        return $brace === 0 && is_array($tok) && $tok[0] === T_INLINE_HTML && trim($tok[1]) !== '';
    }

    /** @param mixed $tok */
    private static function updateDepths(mixed $tok, int &$brace, int &$paren): void
    {
        if ($tok === '(') {
            $paren++;
        } elseif ($tok === ')') {
            $paren = max(0, $paren - 1);
        } elseif ($tok === '}') {
            $brace = max(0, $brace - 1);
        } elseif (self::opensBrace($tok)) {
            $brace++;
        }
    }

    /** @param mixed $tok */
    private static function opensBrace(mixed $tok): bool
    {
        if ($tok === '{') {
            return true;
        }
        return is_array($tok) && ($tok[0] === T_CURLY_OPEN || $tok[0] === T_DOLLAR_OPEN_CURLY_BRACES);
    }

    /** @param mixed $tok @param array<int, mixed> $cur */
    private static function endsStatement(mixed $tok, array $cur): bool
    {
        if ($tok === ';') {
            return true;
        }
        if ($tok !== '}') {
            return false;
        }
        $first = self::skipLeadingAttributes($cur);
        return is_array($first) && in_array($first[0], self::BLOCK_STARTERS, true);
    }

    /**
     * @param array<int, array{kind: string, tokens: array<int, mixed>}> $stmts
     * @param array<int, mixed> $cur
     */
    private static function pushIfExecutable(array &$stmts, array $cur): void
    {
        $first = self::skipLeadingAttributes($cur);
        if (is_array($first) && in_array($first[0], self::HEADER_TOKENS, true)) {
            return;
        }
        $stmts[] = ['kind' => 'php', 'tokens' => $cur];
    }
}