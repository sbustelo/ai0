<?php
// PATH: ai0/tools/audit/audit-rules-assets.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

require_once __DIR__ . '/audit-php-ast.php';
require_once __DIR__ . '/audit-rules-security.php';
require_once dirname(__DIR__) . '/patcher/patcher-runtime.php';
require_once dirname(__DIR__) . '/patcher/patcher-proc.php';

final class AuditRulesAssets
{
    /** @param array<int, string> $lines */
    public static function checkJs(
        array $lines,
        string $content,
        callable $add,
        string $profile = 'j0',
        ?bool $hasPrinciples = null
    ): void {
        $principles = $hasPrinciples ?? ($profile !== 'universal');
        if ($principles && !str_contains($content, "'use strict'") && !str_contains($content, '"use strict"')) {
            $add('js-iife', 'warning', 1, 'Missing strict mode / IIFE wrapper.');
        }
        if ($principles) {
            foreach ($lines as $idx => $raw) {
                $t = trim($raw);
                if (str_starts_with($t, '//') || str_starts_with($t, '*') || str_starts_with($t, '/*')) {
                    continue;
                }
                self::checkJsLine($t, $idx + 1, $profile === 'j0', $add);
            }
        }
        AuditRulesSecurity::check('', 'js', $lines, $add);
    }

    private static function checkJsLine(string $t, int $lineNo, bool $isJ0, callable $add): void
    {
        $htmlRe = '/[\'"]<\s*(div|span|button|input|textarea|ul|li|table)\b/i';
        if (str_contains($t, '.innerHTML') || preg_match($htmlRe, $t) === 1) {
            $msg = $isJ0
                ? 'HTML markup detected in JS (use 0140-templates).'
                : 'HTML markup detected in JS (keep templates out of JS logic).';
            $add('html-in-js', 'fix_needed', $lineNo, $msg);
        }
        if (str_contains($t, 'getElementById(')) {
            $add('dom-id-hook', 'fix_needed', $lineNo, 'getElementById() forbidden (use data-* hooks).');
        }
        if (preg_match('/\bbus\.(?:emit|on|once)\s*\(\s*(?![\'"])/', $t) === 1) {
            $add('dynamic-bus-event', 'fix_needed', $lineNo, 'Dynamic bus event name forbidden (use static string literal).');
        }
        if (preg_match('/\bMutationObserver\b/', $t) === 1) {
            $add('js-mutation-observer', 'fix_needed', $lineNo, 'Runtime MutationObserver forbidden (use delegated events or SSR).');
        }
    }

    public static function checkJsSyntax(string $absPath, callable $add): void
    {
        if (!is_file($absPath)) {
            return;
        }
        $cap = Ai0Runtime::probe('runtime.node');
        if (!$cap['enabled'] || $cap['status'] === 'missing') {
            $reason = $cap['reason'] !== '' ? $cap['reason'] : 'node binary not found.';
            $add('js-syntax-unavailable', 'warning', 1, 'JS syntax check skipped: ' . $reason);
            return;
        }
        if ($cap['status'] !== 'active') {
            $add('js-syntax', 'fix_needed', 1, 'runtime.node broken: ' . $cap['reason']);
            return;
        }
        $run = PatcherProc::run([$cap['path'], '--check', $absPath], 10);
        if ($run['rc'] !== 0) {
            $lines = preg_split('/\r?\n/', trim($run['err'] . ' ' . $run['out'])) ?: [];
            $msg = trim(implode(' ', array_slice($lines, 0, 2)));
            $add('js-syntax', 'fix_needed', 1, 'node --check failed: ' . ($msg !== '' ? $msg : 'syntax error'));
        }
    }

    /** @param array<int, string> $lines */
    public static function checkCss(
        string $relPath,
        array $lines,
        callable $add,
        string $profile = 'j0',
        ?bool $hasPrinciples = null
    ): void {
        $principles = $hasPrinciples ?? ($profile !== 'universal');
        if (!$principles) {
            return;
        }
        $isTokens = str_contains(strtolower(basename($relPath)), 'token');
        $colorRe = '/(#[0-9a-f]{3,8}\b|\brgba?\s*\(|\bhsla?\s*\(|\boklch\s*\()/i';
        foreach ($lines as $idx => $raw) {
            $t = trim($raw);
            if (str_starts_with($t, '/*') || str_starts_with($t, '*')) {
                continue;
            }
            if (str_contains($t, '!important')) {
                $add('css-important', 'fix_needed', $idx + 1, '!important is forbidden.');
            }
            if (!$isTokens && preg_match($colorRe, $t) === 1) {
                $add('css-hardcoded-color', 'fix_needed', $idx + 1, 'Hardcoded color literal outside tokens stylesheet.');
            }
        }
    }

    /**
     * @param array<int, string> $lines
     * @param array<string, mixed> $guardCfg
     */
    public static function checkMarkupAndPhp(
        string $relPath,
        string $ext,
        array $lines,
        string $content,
        callable $add,
        string $profile = 'j0',
        string $absPath = '',
        array $guardCfg = [],
        ?bool $hasPrinciples = null
    ): void {
        $principles = $hasPrinciples ?? ($profile !== 'universal');
        if ($principles && $ext === 'php') {
            AuditPhpAst::check($relPath, $content, $absPath, $guardCfg, $add);
        }
        if ($principles) {
            foreach ($lines as $idx => $raw) {
                if (preg_match('/\bstyle\s*=\s*"(?!\s*--)/i', $raw) === 1) {
                    $add('inline-style', 'fix_needed', $idx + 1, 'Inline style attribute forbidden (CSS custom properties only).');
                }
            }
        }
        AuditRulesSecurity::check($relPath, $ext, $lines, $add);
    }
}