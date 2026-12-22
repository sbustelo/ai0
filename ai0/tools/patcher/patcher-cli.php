<?php
// PATH: ai0/tools/patcher/patcher-cli.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

final class PatcherCli
{
    public const SINGLE_VERBS = [
        'DISABLE', 'DISCARD', 'DUMP', 'TREE', 'AUDIT', 'GREP', 'MAP', 'FNBASE', 'FNDIFF', 'MOVE', 'TEST',
    ];
    public const BLOCK_VERBS = ['CREATE', 'PATCH', 'RESOLVE', 'RETRY_HUNK', 'PHONEHOME'];

    /**
     * Parses a directive line starting with `=== VERB [args...] [--flags]`.
     *
     * @return array{verb: string, args: array<int, string>, flags: array<string, string|bool>, raw_rest: string, error: ?string}|null
     */
    public static function parseDirective(string $line): ?array
    {
        if (!str_starts_with($line, '===')) {
            return null;
        }
        $body = ltrim(substr($line, 3));
        if ($body === '') {
            return null;
        }
        $tok = self::tokenize($body);
        if ($tok['error'] !== null) {
            return ['verb' => '', 'args' => [], 'flags' => [], 'raw_rest' => '', 'error' => $tok['error']];
        }
        $tokens = $tok['tokens'];
        if ($tokens === []) {
            return null;
        }
        $verb = strtoupper(array_shift($tokens));
        $rest = ltrim(substr($body, strlen($verb)));
        $split = self::splitArgsAndFlags($tokens);

        return [
            'verb'     => $verb,
            'args'     => $split['args'],
            'flags'    => $split['flags'],
            'raw_rest' => $rest,
            'error'    => null,
        ];
    }

    /**
     * Tokenizes a CLI string supporting double-quoted segments and backslash escapes.
     *
     * @return array{tokens: array<int, string>, error: ?string}
     */
    public static function tokenize(string $input): array
    {
        $tokens = [];
        $buf = '';
        $inToken = false;
        $inQuote = false;
        $len = strlen($input);

        for ($i = 0; $i < $len; $i++) {
            $ch = $input[$i];
            if ($inQuote) {
                if ($ch === '\\' && $i + 1 < $len && ($input[$i + 1] === '"' || $input[$i + 1] === '\\')) {
                    $i++;
                    $buf .= $input[$i];
                } elseif ($ch === '"') {
                    $inQuote = false;
                } else {
                    $buf .= $ch;
                }
                continue;
            }
            if ($ch === '"') {
                $inQuote = true;
                $inToken = true;
                continue;
            }
            if ($ch === ' ' || $ch === "\t") {
                if ($inToken) {
                    $tokens[] = $buf;
                    $buf = '';
                    $inToken = false;
                }
                continue;
            }
            $buf .= $ch;
            $inToken = true;
        }

        if ($inQuote) {
            return ['tokens' => [], 'error' => 'Unterminated double quote in directive.'];
        }
        if ($inToken) {
            $tokens[] = $buf;
        }
        return ['tokens' => $tokens, 'error' => null];
    }

    /**
     * @param array<int, string> $tokens
     * @return array{args: array<int, string>, flags: array<string, string|bool>}
     */
    private static function splitArgsAndFlags(array $tokens): array
    {
        $args = [];
        $flags = [];
        foreach ($tokens as $t) {
            if (!str_starts_with($t, '--') || strlen($t) <= 2) {
                $args[] = $t;
                continue;
            }
            $flagBody = substr($t, 2);
            $eqPos = strpos($flagBody, '=');
            if ($eqPos === false) {
                $flags[strtolower($flagBody)] = true;
            } else {
                $flags[strtolower(substr($flagBody, 0, $eqPos))] = substr($flagBody, $eqPos + 1);
            }
        }
        return ['args' => $args, 'flags' => $flags];
    }
}