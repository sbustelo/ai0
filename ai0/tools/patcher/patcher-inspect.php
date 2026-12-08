<?php
// PATH: ai0/tools/patcher/patcher-inspect.php
declare(strict_types=1);

require_once dirname(__DIR__) . '/files/dumper-formatter.php';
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
    public static function collect(string $projectRoot, string $type, string $relPath, array &$dumpFiles, array &$treeOutputs): array
    {
        $trimmed = trim(str_replace(chr(92), '/', $relPath));
        if ($trimmed === '' || $trimmed === '.' || $trimmed === './' || $trimmed === '/') {
            $clean = '';
            $fullPath = $projectRoot;
        } else {
            $clean = trim($trimmed, '/');
            $fullPath = PatcherFsUtil::resolveSafePath($projectRoot, $clean);
        }

        if ($fullPath === null || !file_exists($fullPath)) {
            return ['ok' => false, 'message' => "Target does not exist for {$type}: {$relPath}"];
        }

        if ($type === 'TREE') {
            $label = $clean === '' ? '.' : $clean;
            $lines = ["// ========== DIRECTORY TREE ({$label}) =========="];
            if (is_file($fullPath)) {
                $lines[] = '└── ' . basename($fullPath);
            } else {
                $allowUnderscore = $clean !== '' && str_starts_with(basename($fullPath), '_');
                self::appendAsciiTree($fullPath, '', $lines, 0, $allowUnderscore);
            }
            $treeOutputs[] = implode("\n", $lines);
            return ['ok' => true, 'message' => "TREE: {$label}"];
        }

        if (is_file($fullPath)) {
            $dumpFiles[$clean] = $clean;
            return ['ok' => true, 'message' => "DUMP: {$clean}"];
        }

        $countBefore = count($dumpFiles);
        self::collectDirFilesForDump($projectRoot, $fullPath, $dumpFiles);
        $added = count($dumpFiles) - $countBefore;
        $label = $clean === '' ? '.' : $clean;
        return ['ok' => true, 'message' => "DUMP DIR: {$label} ({$added} files)"];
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
    public static function formatOutput(string $projectRoot, array $dumpFiles, array $treeOutputs): string
    {
        $chunks = [];
        if ($treeOutputs !== []) {
            $chunks[] = implode("\n\n", $treeOutputs);
        }
        if ($dumpFiles !== []) {
            $binaryExts = [
                'png', 'jpg', 'jpeg', 'gif', 'webp', 'ico', 'pdf', 'zip', 'gz', 'tar',
                'woff', 'woff2', 'ttf', 'otf', 'eot', 'mp3', 'mp4', 'mov', 'sqlite', 'db',
            ];
            $chunks[] = DumperFormatter::buildDump($projectRoot, array_values($dumpFiles), $binaryExts, false);
        }
        return implode("\n\n", $chunks);
    }
}