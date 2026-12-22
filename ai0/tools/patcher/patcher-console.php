<?php
// PATH: ai0/tools/patcher/patcher-console.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

require_once __DIR__ . '/patcher-cli.php';

final class PatcherConsole
{
    /**
     * Converts bare human console commands into `=== VERB ...` lines
     * ONLY when the input contains no `===` markers and every non-empty line is a valid single-line command.
     */
    public static function normalize(string $input): string
    {
        if (str_contains($input, '===')) {
            return $input;
        }
        $lines = explode("\n", str_replace(["\r\n", "\r"], "\n", $input));
        $out = [];
        $hasCmd = false;

        foreach ($lines as $raw) {
            $t = trim($raw);
            if ($t === '') {
                continue;
            }
            $probe = PatcherCli::parseDirective('=== ' . $t);
            if ($probe === null || $probe['error'] !== null || !in_array($probe['verb'], PatcherCli::SINGLE_VERBS, true)) {
                return $input;
            }
            $out[] = '=== ' . $t;
            $hasCmd = true;
        }

        return $hasCmd ? implode("\n", $out) : $input;
    }

    public static function isAi0Pragma(string $line): bool
    {
        $d = PatcherCli::parseDirective($line);
        return $d !== null && $d['error'] === null && $d['verb'] === 'AI0';
    }

    public static function matchRootPragma(string $line): ?string
    {
        $d = PatcherCli::parseDirective($line);
        if ($d === null || $d['error'] !== null || $d['verb'] !== 'ROOT') {
            return null;
        }
        $val = count($d['args']) === 1 ? $d['args'][0] : trim($d['raw_rest'], " \t\"");
        return $val !== '' ? $val : null;
    }

    public static function isOperationHeader(string $line): bool
    {
        $d = PatcherCli::parseDirective($line);
        if ($d === null || $d['error'] !== null) {
            return false;
        }
        return in_array($d['verb'], PatcherCli::SINGLE_VERBS, true)
            || in_array($d['verb'], PatcherCli::BLOCK_VERBS, true);
    }
}