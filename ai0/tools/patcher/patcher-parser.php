<?php
// PATH: ai0/tools/patcher/patcher-parser.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

require_once __DIR__ . '/patcher-console.php';
require_once __DIR__ . '/patcher-parser-blocks.php';

final class PatcherParser
{
    private const SINGLE_ARGS = ['DISABLE', 'DISCARD', 'DUMP', 'TREE', 'AUDIT', 'GREP', 'MAP'];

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
        if (self::consumeSpecialDirective($line, $lines, $i, $total, $st)) {
            return;
        }
        if (preg_match('/^===\s*(PATCH|CREATE|DISABLE|DISCARD|DUMP|TREE|AUDIT|GREP|MAP):\s*(.+?)\s*===\z/', $line, $m) === 1) {
            self::consumeNamedDirective($m[1], trim($m[2]), $lines, $i, $total, $st);
            return;
        }
        $st['errors'][] = 'Unexpected line outside _ai0 block (line ' . ($i + 1) . '): ' . $line;
        $i++;
    }

    /**
     * @param array<int, string> $lines
     * @param array<string, mixed> $st
     */
    private static function consumeSpecialDirective(string $line, array $lines, int &$i, int $total, array &$st): bool
    {
        if (preg_match('/^===\s*RESOLVE:\s*([A-Za-z0-9._-]+)\s*===\z/', $line, $rm) === 1) {
            $i++;
            $op = PatcherParserBlocks::parseResolve($lines, $i, $total, trim($rm[1]), $st['errors']);
            if ($op !== null) {
                $st['ops'][] = $op;
            }
            return true;
        }
        if (preg_match('/^===\s*RETRY_HUNK:\s*([A-Za-z0-9._-]+)\s+(.+?)\s+#(\d+)\s*===\z/', $line, $rh) === 1) {
            $i++;
            $op = PatcherParserBlocks::parseRetryHunk($lines, $i, $total, trim($rh[1]), trim($rh[2]), (int) $rh[3], $st['errors']);
            if ($op !== null) {
                $st['ops'][] = $op;
            }
            return true;
        }
        if (preg_match('/^===\s*MOVE:\s*(.+?)\s*->\s*(.+?)\s*===\z/', $line, $mm) === 1) {
            $st['ops'][] = ['type' => 'MOVE', 'path' => trim($mm[1]), 'dest' => trim($mm[2])];
            $i++;
            return true;
        }
        if (preg_match('/^===\s*(AUDIT|DUMP|TREE|MAP)\s*===\z/', $line, $m0) === 1) {
            $st['ops'][] = ['type' => $m0[1], 'path' => ''];
            $i++;
            return true;
        }
        return false;
    }

    /**
     * @param array<int, string> $lines
     * @param array<string, mixed> $st
     */
    private static function consumeNamedDirective(string $type, string $path, array $lines, int &$i, int $total, array &$st): void
    {
        if (in_array($type, self::SINGLE_ARGS, true)) {
            $st['ops'][] = ['type' => $type, 'path' => $path];
            $i++;
            return;
        }
        $i++;
        $body = self::readFencedBlock($type, $path, $lines, $i, $total, $st['warnings'], $st['errors']);
        if ($body === null) {
            return;
        }
        if ($type === 'CREATE') {
            $st['ops'][] = ['type' => 'CREATE', 'path' => $path, 'content' => implode("\n", $body)];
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
        array &$warnings,
        array &$errors
    ): ?array {
        $blockLines = [];
        $inFence = false;
        $fenceLen = 0;

        while ($i < $total) {
            $trimmed = trim($lines[$i]);
            if ($type === 'CREATE' && preg_match('/^(`{3,})/', $trimmed, $fm) === 1) {
                $ticks = strlen($fm[1]);
                if (!$inFence) {
                    $inFence = true;
                    $fenceLen = $ticks;
                } elseif ($ticks >= $fenceLen && $trimmed === str_repeat('`', $ticks)) {
                    $inFence = false;
                    $fenceLen = 0;
                }
            }
            if (!$inFence && ($trimmed === '=== END ===' || $trimmed === '<<< END ===')) {
                if ($trimmed === '<<< END ===') {
                    $warnings[] = "Block {$type} for '{$path}' closed with '<<< END ===' (expected '=== END ===').";
                }
                $i++;
                return $blockLines;
            }
            $blockLines[] = $lines[$i];
            $i++;
        }
        $errors[] = "Block {$type} for '{$path}' missing closing '=== END ==='.";
        return null;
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
