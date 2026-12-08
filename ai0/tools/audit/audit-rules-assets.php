<?php
// PATH: ai0/tools/audit/audit-rules-assets.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

require_once __DIR__ . '/audit-rules-ipax.php';
require_once __DIR__ . '/audit-rules-security.php';

final class AuditRulesAssets
{
    /** @param array<int, string> $lines */
    public static function checkJs(array $lines, string $content, callable $add): void
    {
        if (!str_contains($content, "'use strict'") && !str_contains($content, '"use strict"')) {
            $add('js-iife', 'warning', 1, 'Missing strict mode / IIFE wrapper.');
        }
        foreach ($lines as $idx => $raw) {
            $t = trim($raw);
            if (str_starts_with($t, '//') || str_starts_with($t, '*') || str_starts_with($t, '/*')) {
                continue;
            }
            if (str_contains($t, '.innerHTML') || preg_match('/[\'"]<\s*(div|span|button|input|textarea|ul|li|table)\b/i', $t) === 1) {
                $add('html-in-js', 'fix_needed', $idx + 1, 'HTML markup detected in JS (use 0140-templates).');
            }
            if (str_contains($t, 'getElementById(')) {
                $add('dom-id-hook', 'fix_needed', $idx + 1, 'getElementById() forbidden (use data-* hooks).');
            }
            if (preg_match('/\bbus\.(?:emit|on|once)\s*\(\s*(?![\'"])/', $t) === 1) {
                $add('dynamic-bus-event', 'fix_needed', $idx + 1, 'Dynamic bus event name forbidden (use static string literal).');
            }
        }
        AuditRulesSecurity::check('', 'js', $lines, $add);
    }

    private static ?string $nodeBin = null;
    private static bool $nodeProbed = false;

    private static function resolveNodeBinary(): ?string
    {
        if (self::$nodeProbed) {
            return self::$nodeBin;
        }
        self::$nodeProbed = true;
        if (!function_exists('exec')) {
            return null;
        }
        $candidates = ['/opt/homebrew/bin/node', '/usr/local/bin/node', '/usr/bin/node'];
        $probe = @exec('command -v node 2>/dev/null');
        if (is_string($probe) && trim($probe) !== '') {
            array_unshift($candidates, trim($probe));
        }
        foreach (['/Users/*/.nvm/versions/node/*/bin/node', '/Users/*/Library/Application Support/fnm/node-versions/*/installation/bin/node'] as $pat) {
            $matches = glob($pat) ?: [];
            rsort($matches);
            $candidates = array_merge($candidates, $matches);
        }
        foreach ($candidates as $bin) {
            if (is_string($bin) && $bin !== '' && is_file($bin) && is_executable($bin)) {
                self::$nodeBin = $bin;
                return $bin;
            }
        }
        return null;
    }

    public static function checkJsSyntax(string $absPath, callable $add): void
    {
        if (!is_file($absPath)) {
            return;
        }
        $node = self::resolveNodeBinary();
        if ($node === null) {
            $add('js-syntax-unavailable', 'warning', 1, 'JS syntax check skipped: node binary not found in PHP runtime.');
            return;
        }
        $out = [];
        $code = 0;
        @exec(escapeshellarg($node) . ' --check ' . escapeshellarg($absPath) . ' 2>&1', $out, $code);
        if ($code !== 0) {
            $msg = trim(implode(' ', array_slice($out, 0, 2)));
            $add('js-syntax', 'fix_needed', 1, 'node --check failed: ' . ($msg !== '' ? $msg : 'syntax error'));
        }
    }

    /** @param array<int, string> $lines */
    public static function checkCss(string $relPath, array $lines, callable $add): void
    {
        $isTokens = str_contains(strtolower(basename($relPath)), 'token');
        foreach ($lines as $idx => $raw) {
            $t = trim($raw);
            if (str_starts_with($t, '/*') || str_starts_with($t, '*')) {
                continue;
            }
            if (str_contains($t, '!important')) {
                $add('css-important', 'fix_needed', $idx + 1, '!important is forbidden.');
            }
            if (!$isTokens && preg_match('/(#[0-9a-f]{3,8}\b|\brgba?\s*\(|\bhsla?\s*\(|\boklch\s*\()/i', $t) === 1) {
                $add('css-hardcoded-color', 'fix_needed', $idx + 1, 'Hardcoded color literal outside tokens stylesheet.');
            }
            AuditRulesIpax::checkLine($t, $idx + 1, $add);
        }
    }

    /** @param array<int, string> $lines */
    public static function checkMarkupAndPhp(string $relPath, string $ext, array $lines, string $content, callable $add): void
    {
        $lowerPath = strtolower($relPath);
        $isConfigPhp = $ext === 'php' && preg_match('/(?:^|\/)_?[a-z0-9_-]*config\//', $lowerPath) === 1;
        if ($isConfigPhp && !str_contains($content, 'J0_EXEC')) {
            $add('php-guard', 'fix_needed', 1, 'Config PHP file missing J0_EXEC execution guard.');
        }
        foreach ($lines as $idx => $raw) {
            if (preg_match('/\bstyle\s*=\s*"(?!\s*--)/i', $raw) === 1) {
                $add('inline-style', 'fix_needed', $idx + 1, 'Inline style attribute forbidden (CSS custom properties only).');
            }
        }
        AuditRulesSecurity::check($relPath, $ext, $lines, $add);
    }

    private static function isSkippableCommentLine(string $t, string $ext, bool &$inBlock): bool
    {
        if ($t === '') {
            return true;
        }
        if ($inBlock) {
            if (str_contains($t, '*/')) {
                $inBlock = false;
            }
            return true;
        }
        if (str_starts_with($t, '/*')) {
            $inBlock = !str_contains($t, '*/');
            return true;
        }
        return str_starts_with($t, '//')
            || str_starts_with($t, '*')
            || ($ext === 'php' && str_starts_with($t, '#'))
            || str_starts_with($t, '<!--');
    }

    /** @param array<int, string> $lines */
    public static function checkJ0DepLeak(array $lines, string $ext, callable $add): void
    {
        $inBlock = false;
        foreach ($lines as $idx => $raw) {
            if (self::isSkippableCommentLine(trim($raw), $ext, $inBlock)) {
                continue;
            }
            if (preg_match('/(?:\bai0\/|\bai0_[a-z0-9_]|\bai0src\b|\bAI0_[A-Z0-9_])/i', $raw) === 1) {
                $add('j0-dep-leak', 'fix_needed', $idx + 1, 'Coupling reference to ai0 detected inside j0/.');
            }
        }
    }
}