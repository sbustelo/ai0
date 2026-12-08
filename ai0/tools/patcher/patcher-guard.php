<?php
// PATH: ai0/tools/patcher/patcher-guard.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

final class PatcherGuard
{
    private const WRITE_TYPES = ['CREATE', 'PATCH', 'MOVE', 'DISABLE', 'DISCARD', 'RESOLVE', 'RETRY_HUNK'];
    private const WATCHED_PREFIXES = ['ai0/tools/audit/', 'ai0/tools/patcher/', 'ai0/tools/smoke/'];

    /**
     * Returns watched tooling/config paths touched by write operations (informational alert, non-blocking).
     *
     * @param array<int, array<string, mixed>> $operations
     * @return array<int, string>
     */
    public static function watchedHits(array $operations): array
    {
        $hits = [];
        foreach ($operations as $op) {
            $type = (string) ($op['type'] ?? '');
            if (!in_array($type, self::WRITE_TYPES, true)) {
                continue;
            }
            foreach ([(string) ($op['path'] ?? ''), (string) ($op['dest'] ?? '')] as $raw) {
                $rel = ltrim(str_replace(chr(92), '/', $raw), '/');
                if ($rel !== '' && self::isWatchedPath($rel)) {
                    $hits[$rel] = true;
                }
            }
        }
        return array_keys($hits);
    }

    private static function isWatchedPath(string $rel): bool
    {
        if (basename($rel) === '.gitignore') {
            return true;
        }
        foreach (self::WATCHED_PREFIXES as $prefix) {
            if (str_starts_with($rel, $prefix)) {
                return true;
            }
        }
        return false;
    }
}