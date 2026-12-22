<?php
// PATH: ai0/tools/patcher/patcher-parser.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

require_once __DIR__ . '/patcher-cli.php';
require_once __DIR__ . '/patcher-console.php';
require_once __DIR__ . '/patcher-parser-blocks.php';
require_once __DIR__ . '/patcher-phonehome.php';

final class PatcherParser
{

    /**
     * @return array{operations: array<int, array<string, mixed>>, errors: array<int, string>, warnings: array<int, string>, declared_root: ?string}
     */
    public static function parse(string $rawInput): array
    {
        $withDollars = str_replace("\u{00A7}", chr(36), $rawInput);
        $normalized = PatcherConsole::normalize(str_replace(["\r\n", "\r"], "\n", $withDollars));
        $lines = explode("\n", $normalized);
        $total = count($lines);
        $i = self::skipPreamble($lines, $total);

        $st = ['ops' => [], 'errors' => [], 'warnings' => [], 'root' => null];
        while ($i < $total) {
            self::consumeLine($lines, $i, $total, $st);
        }

        return [
            'operations'    => $st['ops'],
            'errors'        => $st['errors'],
            'warnings'      => $st['warnings'],
            'declared_root' => $st['root'],
        ];
    }

    /** @param array<int, string> $lines */
    private static function skipPreamble(array $lines, int $total): int
    {
        $i = 0;
        while ($i < $total) {
            $probe = trim($lines[$i]);
            if (PatcherConsole::matchRootPragma($probe) !== null || PatcherConsole::isAi0Pragma($probe) || PatcherConsole::isOperationHeader($probe)) {
                break;
            }
            $i++;
        }
        return $i;
    }

    /**
     * @param array<int, string> $lines
     * @param array<string, mixed> $st
     */
    private static function consumeLine(array $lines, int &$i, int $total, array &$st): void
    {
        $line = trim($lines[$i]);
        if ($line === '' || preg_match('/^`{3,}\z/', $line) === 1 || PatcherConsole::isAi0Pragma($line)) {
            $i++;
            return;
        }
        $rootCand = PatcherConsole::matchRootPragma($line);
        if ($rootCand !== null) {
            $st['root'] = $rootCand;
            $i++;
            return;
        }
        $dir = PatcherCli::parseDirective($line);
        if ($dir === null) {
            $st['errors'][] = 'Unexpected line outside _ai0 block (line ' . ($i + 1) . '): ' . $line;
            $i++;
            return;
        }
        if ($dir['error'] !== null) {
            $st['errors'][] = 'Directive syntax error (line ' . ($i + 1) . '): ' . $dir['error'];
            $i++;
            return;
        }
        self::consumeDirective($dir, $lines, $i, $total, $st);
    }

    /**
     * @param array{verb: string, args: array<int, string>, flags: array<string, string|bool>, raw_rest: string, error: ?string} $dir
     * @param array<int, string> $lines
     * @param array<string, mixed> $st
     */
    private static function consumeDirective(array $dir, array $lines, int &$i, int $total, array &$st): void
    {
        $verb = $dir['verb'];
        $args = $dir['args'];
        $flags = $dir['flags'];

        if (in_array($verb, PatcherCli::SINGLE_VERBS, true)) {
            self::consumeSingleVerb($verb, $args, $flags, $i + 1, $st);
            $i++;
            return;
        }
        if (in_array($verb, PatcherCli::BLOCK_VERBS, true)) {
            self::consumeBlockVerb($verb, $args, $lines, $i, $total, $st);
            return;
        }
        $st['errors'][] = "Unknown directive verb '{$verb}' (line " . ($i + 1) . ').';
        $i++;
    }

    /**
     * @param array<int, string> $args
     * @param array<string, string|bool> $flags
     * @param array<string, mixed> $st
     */
    private static function consumeSingleVerb(string $verb, array $args, array $flags, int $lineNum, array &$st): void
    {
        if ($verb === 'MOVE') {
            if (count($args) < 2) {
                $st['errors'][] = "MOVE requires origin and destination (line {$lineNum}).";
                return;
            }
            $st['ops'][] = ['type' => 'MOVE', 'path' => $args[0], 'dest' => $args[1], 'flags' => $flags];
            return;
        }
        $path = $verb === 'GREP' ? implode(' ', $args) : (string) ($args[0] ?? '');
        if ($verb === 'AUDIT' && !empty($flags['full'])) {
            $path = trim($path . ' --full');
        }
        if ($verb === 'FNDIFF') {
            $parts = $path !== '' ? [$path] : [];
            if (isset($flags['allow']) && is_string($flags['allow'])) {
                $parts[] = 'allow=' . $flags['allow'];
            }
            if (!empty($flags['strict'])) {
                $parts[] = 'strict';
            }
            $path = implode(' ', $parts);
        }
        $st['ops'][] = ['type' => $verb, 'path' => $path, 'flags' => $flags];
    }

    /**
     * @param array<int, string> $args
     * @param array<int, string> $lines
     * @param array<string, mixed> $st
     */
    private static function consumeBlockVerb(string $verb, array $args, array $lines, int &$i, int $total, array &$st): void
    {
        $lineNum = $i + 1;
        if ($verb === 'RESOLVE') {
            $batchId = (string) ($args[0] ?? '');
            $i++;
            $op = PatcherParserBlocks::parseResolve($lines, $i, $total, $batchId, $st['errors']);
            if ($op !== null) {
                $st['ops'][] = $op;
            }
            return;
        }
        if ($verb === 'RETRY_HUNK') {
            $batchId = (string) ($args[0] ?? '');
            $target = (string) ($args[1] ?? '');
            $hunkNum = (int) ltrim((string) ($args[2] ?? '0'), '#');
            $i++;
            $op = PatcherParserBlocks::parseRetryHunk($lines, $i, $total, $batchId, $target, $hunkNum, $st['errors']);
            if ($op !== null) {
                $st['ops'][] = $op;
            }
            return;
        }
        $path = (string) ($args[0] ?? '');
        if ($path === '') {
            $st['errors'][] = "{$verb} requires a target path (line {$lineNum}).";
            $i++;
            return;
        }
        $i++;
        $body = self::readFencedBlock($verb, $path, $lines, $i, $total, $st['errors']);
        if ($body === null) {
            return;
        }
        if ($verb === 'CREATE') {
            $st['ops'][] = ['type' => 'CREATE', 'path' => $path, 'content' => implode("\n", $body)];
            return;
        }
        if ($verb === 'PHONEHOME') {
            $op = PatcherPhonehome::parseOp($path, $body, $st['errors']);
            if ($op !== null) {
                $st['ops'][] = $op;
            }
            return;
        }
        $hunks = PatcherParserBlocks::parseHunks($body, $path, $st['errors']);
        if ($hunks !== []) {
            $st['ops'][] = ['type' => 'PATCH', 'path' => $path, 'hunks' => $hunks];
        }
    }

    /**
     * @param array<int, string> $lines
     * @param array<int, string> $warnings
     * @param array<int, string> $errors
     * @return array<int, string>|null
     */
    private static function readFencedBlock(
        string $type,
        string $path,
        array $lines,
        int &$i,
        int $total,
        array &$errors
    ): ?array {
        $blockLines = [];
        $fenceLen = 0;
        while ($i < $total) {
            $trimmed = trim($lines[$i]);
            if ($type === 'CREATE') {
                $fenceLen = self::stepFenceState($trimmed, $fenceLen);
            }
            if ($fenceLen === 0 && $trimmed === '=== END') {
                $i++;
                return $blockLines;
            }
            $blockLines[] = $lines[$i];
            $i++;
        }
        $errors[] = "Block {$type} for '{$path}' missing closing '=== END'.";
        return null;
    }

    private static function stepFenceState(string $trimmed, int $fenceLen): int
    {
        if (preg_match('/^(`{3,})/', $trimmed, $fm) !== 1) {
            return $fenceLen;
        }
        $ticks = strlen($fm[1]);
        if ($fenceLen === 0) {
            return $ticks;
        }
        return ($ticks >= $fenceLen && $trimmed === str_repeat('`', $ticks)) ? 0 : $fenceLen;
    }

    /**
     * @param array<int, string> $lines
     * @param array<int, string> $errors
     * @return array<int, array{start: string, end: string, replace: string}>
     */


    /**
     * @param array{start: array<int, string>, end: array<int, string>, replace: array<int, string>} $buf
     * @return array{start: string, end: string, replace: string}
     */
}
