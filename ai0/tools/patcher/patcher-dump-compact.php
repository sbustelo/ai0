<?php
// PATH: ai0/tools/patcher/patcher-dump-compact.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

require_once __DIR__ . '/patcher-dump-sigs.php';
require_once __DIR__ . '/patcher-dump-session.php';

final class PatcherDumpCompact
{
    private const BINARY_EXTS = [
        'png', 'jpg', 'jpeg', 'gif', 'webp', 'ico', 'pdf', 'zip', 'gz', 'tar',
        'woff', 'woff2', 'ttf', 'otf', 'eot', 'mp3', 'mp4', 'mov', 'sqlite', 'db',
    ];

    /** @return array{path: string, range: array{0: int, 1: int}|null, sigs: bool, force: bool} */
    public static function parseTarget(string $raw): array
    {
        $clean = trim($raw);
        $force = str_contains($clean, '#force');
        $sigs = str_contains($clean, '#sigs');
        $clean = str_replace(['#force', '#sigs'], '', $clean);
        if (preg_match('/^(.+):(\d+)-(\d+)\z/', $clean, $m) === 1) {
            $start = max(1, (int) $m[2]);
            $end = max($start, (int) $m[3]);
            return ['path' => $m[1], 'range' => [$start, $end], 'sigs' => $sigs, 'force' => $force];
        }
        return ['path' => $clean, 'range' => null, 'sigs' => $sigs, 'force' => $force];
    }

    /** @param array<int|string, string> $dumpFiles */
    public static function formatFiles(string $projectRoot, array $dumpFiles, string $tempDir = ''): string
    {
        $rootClean = rtrim($projectRoot, '/');
        $session = $tempDir !== '' ? PatcherDumpSession::load($tempDir) : [];
        $dirty = false;
        $chunks = [];

        foreach ($dumpFiles as $spec => $rel) {
            $parsed = is_string($spec)
                ? self::parseTarget($spec)
                : ['path' => $rel, 'range' => null, 'sigs' => false, 'force' => false];
            $cleanRel = $rel !== '' ? $rel : $parsed['path'];
            $label = self::buildLabel($cleanRel, $parsed['range'], $parsed['sigs']);
            $body = self::readBody($rootClean . '/' . $cleanRel, $parsed['range'], $parsed['sigs']);
            $hash = sha1($body);

            if ($tempDir !== '' && !$parsed['force'] && isset($session[$label]) && $session[$label]['sha1'] === $hash) {
                $short = substr($hash, 0, 8);
                $chunks[] = "// DUMP (unchanged in session, sha1: {$short}): {$label}";
                continue;
            }
            if ($tempDir !== '') {
                $session[$label] = ['sha1' => $hash, 'ts' => time()];
                $dirty = true;
            }
            $chunks[] = "// FILE: {$label}\n" . $body;
        }

        if ($dirty && $tempDir !== '') {
            PatcherDumpSession::save($tempDir, $session);
        }
        return implode("\n\n", $chunks);
    }

    /** @param array{0: int, 1: int}|null $range */
    private static function buildLabel(string $cleanRel, ?array $range, bool $sigs): string
    {
        if ($sigs) {
            return $cleanRel . ' (sigs)';
        }
        return $range !== null ? ($cleanRel . ':' . $range[0] . '-' . $range[1]) : $cleanRel;
    }

    /** @param array{0: int, 1: int}|null $range */
    private static function readBody(string $abs, ?array $range, bool $sigs): string
    {
        if (is_link($abs)) {
            $target = (string) @readlink($abs);
            return '[symlink -> ' . ($target !== '' ? $target : 'unresolved') . ']';
        }
        $ext = strtolower(pathinfo($abs, PATHINFO_EXTENSION));
        if (in_array($ext, self::BINARY_EXTS, true)) {
            return '[binary file]';
        }
        $raw = (string) @file_get_contents($abs);
        if (str_contains($raw, "\0")) {
            return '[binary file]';
        }
        if ($sigs) {
            return PatcherDumpSigs::extract($abs, $raw);
        }
        if ($range === null) {
            return self::stripRedundantPathComment(rtrim($raw));
        }
        $lines = preg_split('/\r\n|\r|\n/', $raw) ?: [];
        $slice = array_slice($lines, $range[0] - 1, $range[1] - $range[0] + 1);
        return rtrim(implode("\n", $slice));
    }

    private static function stripRedundantPathComment(string $body): string
    {
        $lines = explode("\n", $body, 4);
        if (isset($lines[0]) && str_starts_with(trim($lines[0]), '// PATH:')) {
            array_shift($lines);
            return implode("\n", $lines);
        }
        if (isset($lines[0], $lines[1]) && trim($lines[0]) === '<?php' && str_starts_with(trim($lines[1]), '// PATH:')) {
            unset($lines[1]);
            return implode("\n", array_values($lines));
        }
        return $body;
    }
}