<?php
// PATH: ai0/tools/patcher/patcher-console.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

final class PatcherConsole
{
    /**
     * Converts bare human console commands (AUDIT, TREE, DUMP) into === CMD === lines
     * ONLY when the input contains no === block markers and every non-empty line is a valid console command.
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
            if (preg_match('/^(AUDIT|TREE|DUMP|GREP|MAP)(?::|\s+)?(.*)\z/i', $t, $m) !== 1) {
                return $input;
            }
            $cmd = strtoupper($m[1]);
            $arg = trim((string) ($m[2] ?? ''));
            $out[] = $arg === '' ? "=== {$cmd} ===" : "=== {$cmd}: {$arg} ===";
            $hasCmd = true;
        }

        return $hasCmd ? implode("\n", $out) : $input;
    }

    public static function isAi0Pragma(string $line): bool
    {
        return preg_match('/^===\s*AI0\s*===\z/i', $line) === 1;
    }

    public static function matchRootPragma(string $line): ?string
    {
        if (preg_match('/^===\s*(?:AI0:\s*)?ROOT:\s*(.+?)\s*===\z/i', $line, $rm) === 1) {
            $val = trim($rm[1]);
            return $val !== '' ? $val : null;
        }
        return null;
    }

    public static function isOperationHeader(string $line): bool
    {
        if (preg_match('/^===\s*MOVE:\s*(.+?)\s*->\s*(.+?)\s*===\z/', $line) === 1) {
            return true;
        }
        if (preg_match('/^===\s*RESOLVE:\s*([A-Za-z0-9._-]+)\s*===\z/', $line) === 1) {
            return true;
        }
        if (preg_match('/^===\s*RETRY_HUNK:\s*([A-Za-z0-9._-]+)\s+(.+?)\s+#(\d+)\s*===\z/', $line) === 1) {
            return true;
        }
        if (preg_match('/^===\s*(AUDIT|DUMP|TREE|MAP)\s*===\z/', $line) === 1) {
            return true;
        }
        return preg_match('/^===\s*(PATCH|CREATE|DISABLE|DISCARD|DUMP|TREE|AUDIT|GREP|MAP):\s*(.+?)\s*===\z/', $line) === 1;
    }
}