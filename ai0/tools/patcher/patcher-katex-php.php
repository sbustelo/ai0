<?php
// PATH: ai0/tools/patcher/patcher-katex-php.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

final class PatcherKatexPhp
{
    /** @return array<int, string> */
    public static function scanTokens(string $code, string $relPath, string $scope): array
    {
        $hasOpenTag = preg_match('/<\?(?:php|=|\s|\z)/i', $code) === 1;
        $source = $hasOpenTag ? $code : ("<?php\n" . $code);
        $tokens = @token_get_all($source);
        $allowedPrev = self::allowedPrevTokens();

        $st = [
            'offset'     => $hasOpenTag ? 0 : 1,
            'line'       => 1,
            'parenDepth' => 0,
            'prevSig'    => null,
            'glued'      => [],
            'stmts'      => [],
            'openBrace'  => [],
            'closeBrace' => [],
            'warnings'   => [],
        ];

        foreach ($tokens as $tok) {
            if (is_array($tok)) {
                self::inspectArrayToken($tok, $allowedPrev, $relPath, $scope, $st);
            } else {
                self::inspectCharToken((string) $tok, $st);
            }
        }
        self::appendCollapsedWarnings($relPath, $scope, $st);
        return $st['warnings'];
    }

    /** @return array<int, int|string> */
    private static function allowedPrevTokens(): array
    {
        $list = [
            chr(36), '&', '@', '(', '[', '{', '+', '-', '!', '~', '*', '/', '%', '"',
            T_OBJECT_OPERATOR, T_NULLSAFE_OBJECT_OPERATOR, T_DOUBLE_COLON, T_ELLIPSIS,
            T_CURLY_OPEN, T_DOLLAR_OPEN_CURLY_BRACES,
            T_INT_CAST, T_DOUBLE_CAST, T_STRING_CAST, T_ARRAY_CAST, T_OBJECT_CAST, T_BOOL_CAST, T_UNSET_CAST,
        ];
        if (defined('T_AMPERSAND_FOLLOWED_BY_VAR_OR_VARARG')) {
            $list[] = constant('T_AMPERSAND_FOLLOWED_BY_VAR_OR_VARARG');
        }
        if (defined('T_AMPERSAND_NOT_FOLLOWED_BY_VAR_OR_VARARG')) {
            $list[] = constant('T_AMPERSAND_NOT_FOLLOWED_BY_VAR_OR_VARARG');
        }
        return $list;
    }

    /**
     * @param array{0: int, 1: string, 2: int} $tok
     * @param array<int, int|string> $allowedPrev
     * @param array<string, mixed> $st
     */
    private static function inspectArrayToken(array $tok, array $allowedPrev, string $relPath, string $scope, array &$st): void
    {
        [$id, $tokText, $rawLine] = $tok;
        $line = $rawLine - (int) $st['offset'];
        $st['line'] = $line;
        if (in_array($id, [T_WHITESPACE, T_COMMENT, T_DOC_COMMENT, T_OPEN_TAG], true)) {
            $st['prevSig'] = null;
            return;
        }
        $isGlued = $id === T_VARIABLE
            && $st['prevSig'] !== null
            && !in_array($st['prevSig'], $allowedPrev, true)
            && $line >= 1
            && !isset($st['glued'][$line]);
        if ($isGlued) {
            $st['glued'][$line] = true;
            $st['warnings'][] = "WARNING [KaTeX formatting]: glued variable \"{$tokText}\" without leading space in {$relPath} ({$scope}, line {$line}).";
        }
        $st['prevSig'] = $id;
    }

    /** @param array<string, mixed> $st */
    private static function inspectCharToken(string $tok, array &$st): void
    {
        $line = (int) $st['line'];
        if ($tok === '(') {
            $st['parenDepth'] = ((int) $st['parenDepth']) + 1;
        } elseif ($tok === ')') {
            $st['parenDepth'] = max(0, ((int) $st['parenDepth']) - 1);
        } elseif ($tok === '{' && $line >= 1) {
            $st['openBrace'][$line] = true;
        } elseif ($tok === '}' && $line >= 1) {
            $st['closeBrace'][$line] = true;
        } elseif ($tok === ';' && (int) $st['parenDepth'] === 0 && $line >= 1) {
            $st['stmts'][$line] = ((int) ($st['stmts'][$line] ?? 0)) + 1;
        }
        $st['prevSig'] = $tok;
    }

    /** @param array<string, mixed> $st */
    private static function appendCollapsedWarnings(string $relPath, string $scope, array &$st): void
    {
        foreach ((array) $st['stmts'] as $lineNum => $count) {
            $hasUnclosedBrace = isset($st['openBrace'][$lineNum]) && !isset($st['closeBrace'][$lineNum]);
            if ((int) $count > 1 || $hasUnclosedBrace) {
                $st['warnings'][] = "WARNING [KaTeX formatting]: collapsed multi-statement line in {$relPath} ({$scope}, line {$lineNum}).";
            }
        }
    }
}