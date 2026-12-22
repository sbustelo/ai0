<?php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

final class PatcherDumpSession
{
    private const FILENAME = 'session-dumps.json';
    private const TTL_SECONDS = 7200; // 2 hours

    /** @return array<string, array{sha1: string, ts: int}> */
    public static function load(string $tempDir): array
    {
        $file = self::filePath($tempDir);
        if ($file === '' || !is_file($file) || !is_readable($file)) {
            return [];
        }
        $raw = json_decode((string) @file_get_contents($file), true);
        if (!is_array($raw)) {
            return [];
        }
        $now = time();
        $active = [];
        foreach ($raw as $spec => $entry) {
            $ts = is_array($entry) ? (int) ($entry['ts'] ?? 0) : 0;
            $sha1 = is_array($entry) ? (string) ($entry['sha1'] ?? '') : '';
            if ($ts > 0 && $sha1 !== '' && ($now - $ts) <= self::TTL_SECONDS) {
                $active[(string) $spec] = ['sha1' => $sha1, 'ts' => $ts];
            }
        }
        return $active;
    }

    /** @param array<string, array{sha1: string, ts: int}> $state */
    public static function save(string $tempDir, array $state): void
    {
        $file = self::filePath($tempDir);
        if ($file === '') {
            return;
        }
        $dir = dirname($file);
        if (!is_dir($dir) && !@mkdir($dir, 0775, true) && !is_dir($dir)) {
            return;
        }
        $tmp = $dir . '/.__sdumps_' . uniqid('', true);
        $json = json_encode($state, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES) . "\n";
        if (@file_put_contents($tmp, $json) === false || !@rename($tmp, $file)) {
            @unlink($tmp);
        }
    }

    /** @param array<int, string> $touchedFiles */
    public static function invalidatePaths(string $tempDir, array $touchedFiles): void
    {
        if ($touchedFiles === [] || trim($tempDir) === '') {
            return;
        }
        $state = self::load($tempDir);
        if ($state === []) {
            return;
        }
        $dirty = false;
        foreach ($touchedFiles as $rel) {
            foreach (array_keys($state) as $spec) {
                if ($spec === $rel || str_starts_with($spec, $rel . ':') || str_starts_with($spec, $rel . '#')) {
                    unset($state[$spec]);
                    $dirty = true;
                }
            }
        }
        if ($dirty) {
            self::save($tempDir, $state);
        }
    }

    private static function filePath(string $tempDir): string
    {
        $clean = rtrim(str_replace(chr(92), '/', trim($tempDir)), '/');
        return $clean !== '' ? ($clean . '/' . self::FILENAME) : '';
    }
}