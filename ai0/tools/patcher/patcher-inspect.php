<?php
// PATH: ai0/tools/patcher/patcher-inspect.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

require_once __DIR__ . '/patcher-dump-compact.php';
require_once __DIR__ . '/patcher-fs-util.php';

final class PatcherInspect
{
    /**
     * Collects read-only DUMP files or TREE listings without touching disk.
     *
     * @param array<string, string> $dumpFiles
     * @param array<int, string> $treeOutputs
     * @return array{ok: bool, message: string}
     */
    /**
     * @param array<string, string> $dumpFiles
     * @param array<int, string> $treeOutputs
     * @param array<string, string|bool> $flags
     * @return array{ok: bool, message: string}
     */
    public static function collect(
        string $projectRoot,
        string $type,
        string $relPath,
        array &$dumpFiles,
        array &$treeOutputs,
        bool $optional = false,
        array $flags = []
    ): array {
        $parsed = $type === 'DUMP'
            ? PatcherDumpCompact::parseTarget($relPath)
            : ['path' => $relPath, 'range' => null, 'sigs' => false, 'force' => false];
        $sigs = !empty($flags['sigs']) || $parsed['sigs'];
        $force = !empty($flags['force']) || $parsed['force'];
        $trimmed = trim(str_replace(chr(92), '/', $parsed['path']));
        if ($trimmed === '' || $trimmed === '.' || $trimmed === './' || $trimmed === '/') {
            $clean = '';
            $fullPath = $projectRoot;
        } else {
            $clean = trim($trimmed, '/');
            $fullPath = PatcherFsUtil::resolveSafePath($projectRoot, $clean);
        }

        if ($fullPath === null || !file_exists($fullPath)) {
            if ($type === 'DUMP' && $optional) {
                return ['ok' => true, 'message' => "DUMP (skipped, not found): {$relPath}"];
            }
            return ['ok' => false, 'message' => "Target does not exist for {$type}: {$relPath}"];
        }

        if ($type === 'TREE') {
            return self::collectTree($fullPath, $clean, $treeOutputs);
        }

        if (is_file($fullPath)) {
            $baseSpec = $parsed['range'] !== null
                ? ($clean . ':' . $parsed['range'][0] . '-' . $parsed['range'][1])
                : $clean;
            $spec = $baseSpec . ($sigs ? '#sigs' : '') . ($force ? '#force' : '');
            $label = $baseSpec . ($sigs ? ' --sigs' : '');
            $dumpFiles[$spec] = $clean;
            return ['ok' => true, 'message' => "DUMP: {$label}"];
        }

        $countBefore = count($dumpFiles);
        self::collectDirFilesForDump($projectRoot, $fullPath, $dumpFiles);
        $added = count($dumpFiles) - $countBefore;
        $label = $clean === '' ? '.' : $clean;
        return ['ok' => true, 'message' => "DUMP DIR: {$label} ({$added} files)"];
    }

    /**
     * @param array<int, string> $treeOutputs
     * @return array{ok: bool, message: string}
     */
    private static function collectTree(string $fullPath, string $clean, array &$treeOutputs): array
    {
        $label = $clean === '' ? '.' : $clean;
        $lines = ["// TREE: {$label}"];
        if (is_file($fullPath)) {
            $lines[] = '└── ' . basename($fullPath);
        } else {
            $allowUnderscore = $clean !== '' && str_starts_with(basename($fullPath), '_');
            self::appendAsciiTree($fullPath, '', $lines, 0, $allowUnderscore);
        }
        $treeOutputs[] = implode("\n", $lines);
        return ['ok' => true, 'message' => "TREE: {$label}"];
    }

    /** @param array<string, string> $dumpFiles */
    private static function collectDirFilesForDump(string $projectRoot, string $dirAbs, array &$dumpFiles): void
    {
        $entries = @scandir($dirAbs);
        if (!is_array($entries)) {
            return;
        }
        natcasesort($entries);
        $baseLen = strlen($projectRoot) + 1;
        $skipDirs = ['.git', 'node_modules', 'vendor', '_j0-temp'];

        foreach ($entries as $entry) {
            if ($entry === '.' || $entry === '..' || str_starts_with($entry, "_\u{1F4E6}") || str_starts_with($entry, "_\u{1F5D1}")) {
                continue;
            }
            if (preg_match('/(?:^|--|-|\.)nodump(?:-|\.|\s|\z)/i', $entry) === 1) {
                continue;
            }
            if (function_exists('j0_has_disabled_tag') && j0_has_disabled_tag($entry)) {
                continue;
            }
            $full = $dirAbs . '/' . $entry;
            if (is_link($full)) {
                continue;
            }
            if (is_dir($full)) {
                if (!in_array($entry, $skipDirs, true)) {
                    self::collectDirFilesForDump($projectRoot, $full, $dumpFiles);
                }
            } elseif (is_file($full)) {
                $rel = substr(str_replace(chr(92), '/', $full), $baseLen);
                $dumpFiles[$rel] = $rel;
            }
        }
    }

    /** @param array<int, string> $lines */
    private static function appendAsciiTree(string $dirAbs, string $indent, array &$lines, int $depth = 0, bool $allowUnderscore = false): void
    {
        if ($depth > 32) {
            return;
        }
        $entries = @scandir($dirAbs);
        if (!is_array($entries)) {
            return;
        }
        $filtered = array_values(array_filter($entries, static fn(string $e): bool => !self::shouldSkipTreeEntry($e, $allowUnderscore)));
        natcasesort($filtered);
        $filtered = array_values($filtered);
        $total = count($filtered);

        foreach ($filtered as $idx => $entry) {
            $isLast = ($idx === $total - 1);
            $full = $dirAbs . '/' . $entry;
            $lines[] = $indent . ($isLast ? '└── ' : '├── ') . $entry;
            if (is_dir($full) && !is_link($full)) {
                self::appendAsciiTree($full, $indent . ($isLast ? '    ' : '│   '), $lines, $depth + 1, $allowUnderscore);
            }
        }
    }

    private static function shouldSkipTreeEntry(string $entry, bool $allowUnderscore): bool
    {
        if (str_starts_with($entry, '.') || $entry === '_j0-temp') {
            return true;
        }
        if (str_starts_with($entry, "_\u{1F4E6}") || str_starts_with($entry, "_\u{1F5D1}")) {
            return true;
        }
        if (!$allowUnderscore && str_starts_with($entry, '_')) {
            return true;
        }
        return in_array($entry, ['node_modules', 'vendor', 'dist'], true);
    }

    /**
     * @param array<string, string> $dumpFiles
     * @param array<int, string> $treeOutputs
     */
    public static function formatOutput(string $projectRoot, array $dumpFiles, array $treeOutputs, string $tempDir = ''): string
    {
        $chunks = [];
        if ($treeOutputs !== []) {
            $chunks[] = implode("\n\n", $treeOutputs);
        }
        if ($dumpFiles !== []) {
            $chunks[] = PatcherDumpCompact::formatFiles($projectRoot, $dumpFiles, $tempDir);
        }
        return implode("\n\n", $chunks);
    }
}