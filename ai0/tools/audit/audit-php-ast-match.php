<?php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

require_once __DIR__ . '/audit-php-ast-tokens.php';

final class AuditPhpAstMatch
{
    private const DECL_STARTERS = [T_FUNCTION, T_CLASS, T_ABSTRACT, T_FINAL, T_READONLY, T_INTERFACE, T_TRAIT, T_ENUM];
    private const NON_CALL_PREV = [T_FUNCTION, T_NEW, T_OBJECT_OPERATOR, T_NULLSAFE_OBJECT_OPERATOR, T_DOUBLE_COLON];

    /** @param array<int, mixed> $tokens @return array{0: array<int, mixed>, 1: array<int, mixed>} */
    public static function splitIfConditionAndBody(array $tokens): array
    {
        $n = count($tokens);
        if ($n < 3 || $tokens[1] !== '(') {
            return [[], array_slice($tokens, 1)];
        }
        $depth = 1;
        $cond = [];
        for ($i = 2; $i < $n && $depth > 0; $i++) {
            $depth += ($tokens[$i] === '(') ? 1 : (($tokens[$i] === ')') ? -1 : 0);
            if ($depth > 0) {
                $cond[] = $tokens[$i];
            }
        }
        return [$cond, array_slice($tokens, $i)];
    }

    /** @param array<int, mixed> $tokens @param array<int, string> $allowedArgs */
    public static function hasNamedCallWithStringArg(array $tokens, string $fnName, array $allowedArgs): bool
    {
        if (self::isDeclStart($tokens)) {
            return false;
        }
        $n = count($tokens);
        for ($i = 0; $i + 2 < $n; $i++) {
            if (self::tokenName($tokens[$i]) !== $fnName || $tokens[$i + 1] !== '(') {
                continue;
            }
            $argTok = $tokens[$i + 2];
            if (self::isTok($argTok, T_CONSTANT_ENCAPSED_STRING)
                && in_array(trim($argTok[1], "'\""), $allowedArgs, true)
            ) {
                return true;
            }
        }
        return false;
    }

    /** @param array<int, mixed> $tokens @param array<int, string> $bootFns */
    public static function hasBootCall(array $tokens, array $bootFns): bool
    {
        if (self::isDeclStart($tokens)) {
            return false;
        }
        $n = count($tokens);
        for ($i = 0; $i + 1 < $n; $i++) {
            $name = self::tokenName($tokens[$i]);
            if ($name === null || $tokens[$i + 1] !== '(' || !in_array($name, $bootFns, true)) {
                continue;
            }
            $prev = $tokens[$i - 1] ?? null;
            if (!is_array($prev) || !in_array($prev[0], self::NON_CALL_PREV, true)) {
                return true;
            }
        }
        return false;
    }

    /** @param array<int, mixed> $tokens @param array<int, string> $names */
    public static function hasIdentifier(array $tokens, array $names): bool
    {
        foreach ($tokens as $tok) {
            if (in_array(self::tokenName($tok), $names, true)) {
                return true;
            }
        }
        return false;
    }

    /** @param array<int, mixed> $tokens @param array<int, int> $ids */
    public static function hasTokenId(array $tokens, array $ids): bool
    {
        foreach ($tokens as $tok) {
            if (is_array($tok) && in_array($tok[0], $ids, true)) {
                return true;
            }
        }
        return false;
    }

    /** @param array<int, mixed> $tokens */
    public static function resolveRequireTarget(array $tokens, string $absPath): ?string
    {
        $expr = self::stripRequireWrapper($tokens);
        $baseDir = dirname($absPath);
        if (count($expr) === 1 && self::isTok($expr[0], T_CONSTANT_ENCAPSED_STRING)) {
            $p = trim($expr[0][1], "'\"");
            return str_starts_with($p, '/') ? $p : ($baseDir . '/' . ltrim($p, '/'));
        }
        if (count($expr) === 3 && self::isTok($expr[0], T_DIR) && $expr[1] === '.') {
            return self::isTok($expr[2], T_CONSTANT_ENCAPSED_STRING)
                ? ($baseDir . trim($expr[2][1], "'\""))
                : null;
        }
        return self::resolveDirnameRequire($expr, $baseDir);
    }

    /** @param array<int, mixed> $tokens @return array<int, mixed> */
    private static function stripRequireWrapper(array $tokens): array
    {
        $expr = array_slice($tokens, 1);
        if ($expr !== [] && end($expr) === ';') {
            array_pop($expr);
        }
        if (count($expr) >= 2 && $expr[0] === '(' && end($expr) === ')') {
            return array_slice($expr, 1, -1);
        }
        return $expr;
    }

    /** @param array<int, mixed> $expr */
    private static function resolveDirnameRequire(array $expr, string $baseDir): ?string
    {
        if (count($expr) < 6 || self::tokenName($expr[0]) !== 'dirname' || $expr[1] !== '(') {
            return null;
        }
        if (!self::isTok($expr[2], T_DIR)) {
            return null;
        }
        $hasLevels = $expr[3] === ',' && self::isTok($expr[4], T_LNUMBER);
        $levels = $hasLevels ? max(1, (int) $expr[4][1]) : 1;
        $closeIdx = $hasLevels ? 5 : 3;
        $strTok = $expr[$closeIdx + 2] ?? null;
        if (($expr[$closeIdx] ?? null) !== ')' || ($expr[$closeIdx + 1] ?? null) !== '.') {
            return null;
        }
        return self::isTok($strTok, T_CONSTANT_ENCAPSED_STRING)
            ? (dirname($baseDir, $levels) . trim($strTok[1], "'\""))
            : null;
    }

    /** @param mixed $tok */
    private static function tokenName(mixed $tok): ?string
    {
        if (!is_array($tok) || ($tok[0] !== T_STRING && $tok[0] !== T_NAME_FULLY_QUALIFIED)) {
            return null;
        }
        return strtolower(ltrim($tok[1], chr(92)));
    }

    /** @param array<int, mixed> $tokens */
    private static function isDeclStart(array $tokens): bool
    {
        $first = AuditPhpAstTokens::skipLeadingAttributes($tokens);
        return is_array($first) && in_array($first[0], self::DECL_STARTERS, true);
    }

    /** @param mixed $tok */
    private static function isTok(mixed $tok, int $id): bool
    {
        return is_array($tok) && $tok[0] === $id;
    }
}