<?php
// PATH: ai0/tools/audit/audit-rules-complexity.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

require_once __DIR__ . '/audit-rules-php-complexity.php';
require_once __DIR__ . '/audit-rules-js-complexity.php';
require_once __DIR__ . '/audit-rules-css-complexity.php';

final class AuditRulesComplexity
{
    /** @param array<int, string> $rootSelectors */
    public static function check(
        string $relPath,
        string $ext,
        string $content,
        callable $add,
        string $profile = 'j0',
        array $rootSelectors = [':root', ':host', '[data-ipax'],
        ?bool $hasPrinciples = null
    ): void {
        if ($ext === 'php') {
            AuditRulesPhpComplexity::check($content, $add);
        } elseif ($ext === 'js') {
            AuditRulesJsComplexity::check($content, $add);
        } elseif ($ext === 'css') {
            AuditRulesCssComplexity::check($relPath, $content, $add, $profile, $rootSelectors, $hasPrinciples);
        }
    }

    /** @return array<string, mixed> */
    public static function makeFrame(string $name, int $line, int $brace, bool $isWrapper): array
    {
        return [
            'name' => $name, 'line' => $line, 'cog' => 0, 'brace' => $brace,
            'ctrlBraces' => [], 'maxDepth' => 0, 'sawParen' => false,
            'boolOp' => '', 'pendingCtrl' => '', 'ctrlParen' => 0, 'isWrapper' => $isWrapper,
        ];
    }

    /** @param array<string, mixed> $frame */
    public static function pushCtrlBrace(array &$frame): void
    {
        $frame['ctrlBraces'][] = $frame['brace'];
        $depth = count($frame['ctrlBraces']);
        if ($depth > $frame['maxDepth']) {
            $frame['maxDepth'] = $depth;
        }
    }

    /** @param array<int, array<string, mixed>> $stack */
    public static function closeBrace(array &$stack, callable $add, int $endLine = 0): void
    {
        $top = count($stack) - 1;
        if ($top < 0) {
            return;
        }
        $curBrace = $stack[$top]['brace'];
        $ctrl = $stack[$top]['ctrlBraces'];
        if ($ctrl !== [] && $ctrl[count($ctrl) - 1] === $curBrace) {
            array_pop($stack[$top]['ctrlBraces']);
        }
        $stack[$top]['brace']--;
        if ($stack[$top]['brace'] === 0) {
            self::emitFnMetrics(array_pop($stack), $add, $endLine);
        }
    }

    /** @param array<string, mixed> $frame */
    public static function emitFnMetrics(array $frame, callable $add, int $endLine = 0): void
    {
        if (!empty($frame['isWrapper'])) {
            return;
        }
        $name = (string) $frame['name'];
        $line = (int) $frame['line'];
        $cog = (int) $frame['cog'];
        $depth = (int) $frame['maxDepth'];
        $fnLines = ($endLine > 0 && $endLine >= $line) ? ($endLine - $line + 1) : 0;

        if ($cog > 25) {
            $add('cognitive-complexity', 'fix_needed', $line, "Function '{$name}' cognitive complexity ({$cog}) exceeds 25.");
        } elseif ($cog > 15) {
            $add('cognitive-complexity', 'warning', $line, "Function '{$name}' cognitive complexity ({$cog}) exceeds 15.");
        }

        if ($depth > 4) {
            $add('nesting-depth', 'fix_needed', $line, "Function '{$name}' nesting depth ({$depth}) exceeds 4.");
        } elseif ($depth > 3) {
            $add('nesting-depth', 'warning', $line, "Function '{$name}' nesting depth ({$depth}) exceeds 3.");
        }

        if ($fnLines > 50) {
            $add('fn-length', 'fix_needed', $line, "Function '{$name}' length ({$fnLines}L) exceeds 50.");
        } elseif ($fnLines > 40) {
            $add('fn-length', 'warning', $line, "Function '{$name}' length ({$fnLines}L) exceeds 40.");
        }
    }
}