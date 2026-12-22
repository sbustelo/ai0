<?php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

require_once __DIR__ . '/audit-php-ast-tokens.php';
require_once __DIR__ . '/audit-php-ast-match.php';

final class AuditPhpAst
{
    public const GUARDED_MODULE = 'GUARDED_MODULE';
    public const ROOT_ENTRYPOINT = 'ROOT_ENTRYPOINT';
    public const TRANSITIVE_ENTRYPOINT = 'TRANSITIVE_ENTRYPOINT';
    public const PURE_DECLARATIONS = 'PURE_DECLARATIONS';
    public const UNGUARDED = 'UNGUARDED';

    private const MAX_DEPTH = 6;
    private const DECL_STARTERS = [T_FUNCTION, T_CLASS, T_ABSTRACT, T_FINAL, T_READONLY, T_INTERFACE, T_TRAIT, T_ENUM, T_CONST];

    /** @param array<string, mixed> $guardCfg */
    public static function check(string $relPath, string $content, string $absPath, array $guardCfg, callable $add): void
    {
        if (preg_match('#(?:^|/)_?tests/#i', str_replace(chr(92), '/', $relPath)) === 1) {
            return;
        }
        $kind = self::classify($content, $absPath, $guardCfg);
        if ($kind === self::UNGUARDED) {
            $add('php-guard', 'fix_needed', 1, 'PHP file executes top-level code without execution guard or verified entrypoint.');
        }
    }

    /**
     * @param array<string, mixed> $guardCfg
     * @param array<string, bool> $visited
     */
    public static function classify(
        string $content,
        string $absPath = '',
        array $guardCfg = [],
        int $depth = 0,
        array $visited = []
    ): string {
        $constants = array_values(array_map('strval', (array) ($guardCfg['constants'] ?? ['J0_EXEC'])));
        $bootFns = array_values(array_map('strtolower', array_map('strval', (array) ($guardCfg['boot_functions'] ?? ['j0_boot', 'ai0_boot_j0']))));
        $stmts = AuditPhpAstTokens::parseStatements(@token_get_all($content));
        if ($stmts === []) {
            return self::PURE_DECLARATIONS;
        }
        $first = $stmts[0];
        if ($first['kind'] === 'html') {
            return self::UNGUARDED;
        }
        if (self::isGuardStmt($first['tokens'], $constants)) {
            return self::GUARDED_MODULE;
        }
        if (self::isRootEntrypointStmt($first['tokens'], $constants, $bootFns)) {
            return self::ROOT_ENTRYPOINT;
        }
        if (self::isTransitiveEntrypoint($first['tokens'], $absPath, $guardCfg, $depth, $visited)) {
            return self::TRANSITIVE_ENTRYPOINT;
        }
        return self::allPureDeclarations($stmts) ? self::PURE_DECLARATIONS : self::UNGUARDED;
    }

    /**
     * @param array<int, mixed> $tokens
     * @return array<int, array{kind: string, tokens: array<int, mixed>}>
     */
    /** @param array<int, mixed> $tokens @param array<int, string> $constants */
    private static function isGuardStmt(array $tokens, array $constants): bool
    {
        if (self::startsWithToken($tokens, T_IF)) {
            [$cond, $body] = AuditPhpAstMatch::splitIfConditionAndBody($tokens);
            $checksGuard = AuditPhpAstMatch::hasNamedCallWithStringArg($cond, 'defined', $constants)
                || AuditPhpAstMatch::hasIdentifier($cond, ['php_sapi', 'php_sapi_name']);
            return $checksGuard && AuditPhpAstMatch::hasTokenId($body, [T_EXIT, T_RETURN]);
        }
        return AuditPhpAstMatch::hasNamedCallWithStringArg($tokens, 'defined', $constants)
            && AuditPhpAstMatch::hasTokenId($tokens, [T_BOOLEAN_OR, T_LOGICAL_OR])
            && AuditPhpAstMatch::hasTokenId($tokens, [T_EXIT]);
    }

    /**
     * @param array<int, mixed> $tokens
     * @param array<int, string> $constants
     * @param array<int, string> $bootFns
     */
    private static function isRootEntrypointStmt(array $tokens, array $constants, array $bootFns): bool
    {
        return AuditPhpAstMatch::hasNamedCallWithStringArg($tokens, 'define', $constants)
            || AuditPhpAstMatch::hasBootCall($tokens, $bootFns);
    }

    /**
     * @param array<int, mixed> $tokens
     * @param array<string, mixed> $guardCfg
     * @param array<string, bool> $visited
     */
    private static function isTransitiveEntrypoint(
        array $tokens,
        string $absPath,
        array $guardCfg,
        int $depth,
        array $visited
    ): bool {
        if ($absPath === '' || $depth >= self::MAX_DEPTH) {
            return false;
        }
        if (!self::startsWithToken($tokens, T_REQUIRE) && !self::startsWithToken($tokens, T_REQUIRE_ONCE)) {
            return false;
        }
        $target = AuditPhpAstMatch::resolveRequireTarget($tokens, $absPath);
        if ($target === null || !is_file($target) || !is_readable($target)) {
            return false;
        }
        $real = @realpath($target) ?: $target;
        if (isset($visited[$real])) {
            return false;
        }
        $visited[$real] = true;
        $child = self::classify((string) @file_get_contents($real), $real, $guardCfg, $depth + 1, $visited);
        return $child === self::ROOT_ENTRYPOINT || $child === self::TRANSITIVE_ENTRYPOINT;
    }

    /** @param array<int, array{kind: string, tokens: array<int, mixed>}> $stmts */
    private static function allPureDeclarations(array $stmts): bool
    {
        foreach ($stmts as $stmt) {
            if ($stmt['kind'] !== 'php' || !self::isPureDeclStmt($stmt['tokens'])) {
                return false;
            }
        }
        return true;
    }

    /** @param array<int, mixed> $tokens */
    private static function isPureDeclStmt(array $tokens): bool
    {
        $first = AuditPhpAstTokens::skipLeadingAttributes($tokens);
        if (is_array($first) && in_array($first[0], self::DECL_STARTERS, true)) {
            return true;
        }
        if (!self::startsWithToken($tokens, T_IF)) {
            return false;
        }
        [$cond, $body] = AuditPhpAstMatch::splitIfConditionAndBody($tokens);
        if (!AuditPhpAstMatch::hasIdentifier($cond, ['function_exists', 'class_exists', 'interface_exists', 'trait_exists'])) {
            return false;
        }
        $inner = ($body !== [] && $body[0] === '{' && end($body) === '}') ? array_slice($body, 1, -1) : $body;
        $innerStmts = AuditPhpAstTokens::parseStatements($inner);
        return $innerStmts !== [] && self::allPureDeclarations($innerStmts);
    }

    /** @param array<int, mixed> $tokens @return mixed */
    /** @param array<int, mixed> $tokens */
    private static function startsWithToken(array $tokens, int $id): bool
    {
        return isset($tokens[0]) && is_array($tokens[0]) && $tokens[0][0] === $id;
    }
}