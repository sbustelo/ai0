<?php
// PATH: ai0/tools/files/dumper-formatter.php
declare(strict_types=1);

final class DumperFormatter
{
    /**
     * Generates a single copy-ready context dump from selected relative paths.
     *
     * @param array<int, string> $selectedRelPaths
     * @param array<int, string> $binaryExts
     */
    public static function buildDump(string $projectRoot, array $selectedRelPaths, array $binaryExts, bool $compact = false, ?array $dumperConfig = null): string
    {
        $rootClean = rtrim($projectRoot, '/');
        $validFiles = self::resolveValidFiles($rootClean, $selectedRelPaths, $dumperConfig);

        $out = [
            '// ********************',
            '// PROJECT DUMP START',
            '// Project root: ' . ($rootClean !== '' ? $rootClean : '/'),
            '// Included files: ' . count($validFiles),
        ];
        if ($compact) {
            $out[] = '// Compact mode: active';
        }
        $out[] = '// ********************';
        $out[] = '';
        $out[] = '// ========== DIRECTORY TREE ==========';
        $out[] = '';
        $out[] = self::renderAsciiTree($validFiles);
        $out[] = '';
        $out[] = '// ========== FILE CONTENTS ==========';
        $out[] = '';

        $followLinks = !empty($dumperConfig['resolve_symlinks']);
        foreach ($validFiles as $rel) {
            $out[] = '// PATH: ./' . $rel;
            $out[] = '';
            $out[] = self::formatFileBody($rootClean . '/' . $rel, $binaryExts, $compact, $followLinks);
            $out[] = '';
            $out[] = '---';
            $out[] = '';
        }

        $out[] = '// ********************';
        $out[] = '// PROJECT DUMP END';
        $out[] = '// ********************';

        return implode("\n", $out) . "\n";
    }

    /**
     * @param array<int, string> $selectedRelPaths
     * @param array<string, mixed>|null $dumperConfig
     * @return array<int, string>
     */
    private static function resolveValidFiles(string $rootClean, array $selectedRelPaths, ?array $dumperConfig): array
    {
        if ($dumperConfig !== null && class_exists('DumperScanner') && method_exists('DumperScanner', 'expandSelectedPaths')) {
            return DumperScanner::expandSelectedPaths($rootClean, $selectedRelPaths, $dumperConfig);
        }
        $validFiles = [];
        $baseLen = strlen($rootClean) + 1;
        foreach ($selectedRelPaths as $rel) {
            $clean = ltrim(str_replace(chr(92), '/', $rel), '/');
            if ($clean === '' || str_contains($clean, '..')) {
                continue;
            }
            $abs = $rootClean . '/' . $clean;
            if (is_file($abs)) {
                $validFiles[] = $clean;
            } elseif (is_dir($abs)) {
                self::appendDirFiles($abs, $baseLen, $validFiles);
            }
        }
        $validFiles = array_values(array_unique($validFiles));
        sort($validFiles, SORT_NATURAL);
        return $validFiles;
    }

    /** @param array<int, string> $validFiles */
    private static function appendDirFiles(string $dirAbs, int $baseLen, array &$validFiles): void
    {
        $iter = new RecursiveIteratorIterator(
            new RecursiveDirectoryIterator($dirAbs, FilesystemIterator::SKIP_DOTS | FilesystemIterator::FOLLOW_SYMLINKS),
            RecursiveIteratorIterator::LEAVES_ONLY
        );
        /** @var SplFileInfo $f */
        foreach ($iter as $f) {
            if ($f->isFile()) {
                $validFiles[] = substr($f->getPathname(), $baseLen);
            }
        }
    }

    /** @param array<int, string> $binaryExts */
    private static function formatFileBody(string $abs, array $binaryExts, bool $compact, bool $followLinks = false): string
    {
        if (!$followLinks && is_link($abs)) {
            $target = (string) @readlink($abs);
            return '[symlink -> ' . ($target !== '' ? $target : 'unresolved') . ']';
        }
        $ext = strtolower(pathinfo($abs, PATHINFO_EXTENSION));
        if (in_array($ext, $binaryExts, true)) {
            return self::binarySummary($abs);
        }
        $raw = (string) file_get_contents($abs);
        if (str_contains($raw, "\0")) {
            return self::binarySummary($abs);
        }
        return $compact ? self::compactCode($raw) : rtrim($raw);
    }

    /**
     * @param array<int, string> $relPaths
     */
    private static function renderAsciiTree(array $relPaths): string
    {
        $tree = [];
        foreach ($relPaths as $path) {
            $parts = explode('/', $path);
            $cursor = &$tree;
            foreach ($parts as $part) {
                if (!isset($cursor[$part])) {
                    $cursor[$part] = [];
                }
                $cursor = &$cursor[$part];
            }
            unset($cursor);
        }

        return self::drawBranch($tree, '');
    }

    /**
     * @param array<string, mixed> $branch
     */
    private static function drawBranch(array $branch, string $prefix): string
    {
        $keys = array_keys($branch);
        $total = count($keys);
        $lines = [];

        foreach ($keys as $idx => $name) {
            $isLast = ($idx === $total - 1);
            $connector = $isLast ? '└── ' : '├── ';
            $lines[] = $prefix . $connector . $name;

            if ($branch[$name] !== []) {
                $nextPrefix = $prefix . ($isLast ? '    ' : '│   ');
                $lines[] = self::drawBranch($branch[$name], $nextPrefix);
            }
        }

        return implode("\n", $lines);
    }

    private static function binarySummary(string $absPath): string
    {
        $size = (int) @filesize($absPath);
        $sizeLabel = $size > 1048576
            ? round($size / 1048576, 1) . 'MB'
            : ($size > 1024 ? round($size / 1024) . 'KB' : $size . 'B');
        $mime = function_exists('mime_content_type') ? (string) @mime_content_type($absPath) : '';
        $prefix = ($mime !== '' && $mime !== 'application/octet-stream') ? $mime . ', ' : '';
        return "[binary file ({$prefix}{$sizeLabel})]";
    }

    private static function compactCode(string $code): string
    {
        $clean = preg_replace('/\n{3,}/', "\n\n", str_replace(["\r\n", "\r"], "\n", $code));
        return trim((string) $clean);
    }
}