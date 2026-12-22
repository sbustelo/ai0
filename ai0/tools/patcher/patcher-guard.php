<?php
// PATH: ai0/tools/patcher/patcher-guard.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

require_once dirname(__DIR__) . '/audit/audit-config.php';

final class PatcherGuard
{
    private const WRITE_TYPES = ['CREATE', 'PATCH', 'MOVE', 'DISABLE', 'DISCARD', 'RESOLVE', 'RETRY_HUNK'];

    /**
     * Returns watched tooling/config paths touched by write operations (informational alert, non-blocking).
     *
     * @param array<int, array<string, mixed>> $operations
     * @return array<int, string>
     */
    public static function watchedHits(array $operations, string $projectRoot = ''): array
    {
        $cfg = AuditConfig::load($projectRoot);
        $prefixes = array_values(array_filter(array_map('strval', (array) ($cfg['watched_prefixes'] ?? []))));
        $hits = [];
        foreach ($operations as $op) {
            $type = (string) ($op['type'] ?? '');
            if (!in_array($type, self::WRITE_TYPES, true)) {
                continue;
            }
            foreach (self::operationPaths($op) as $raw) {
                $rel = ltrim(str_replace(chr(92), '/', $raw), '/');
                if ($rel !== '' && self::isWatchedPath($rel, $prefixes)) {
                    $hits[$rel] = true;
                }
            }
        }
        return array_keys($hits);
    }

    /**
     * @param array<string, mixed> $op
     * @return array<int, string>
     */
    private static function operationPaths(array $op): array
    {
        $paths = [(string) ($op['path'] ?? ''), (string) ($op['dest'] ?? '')];
        foreach ((array) ($op['entries'] ?? []) as $entry) {
            if (is_array($entry) && isset($entry['path'])) {
                $paths[] = (string) $entry['path'];
            }
        }
        return $paths;
    }

    /** @param array<int, string> $prefixes */
    private static function isWatchedPath(string $rel, array $prefixes): bool
    {
        if (basename($rel) === '.gitignore') {
            return true;
        }
        foreach ($prefixes as $prefix) {
            if ($prefix !== '' && str_starts_with($rel, $prefix)) {
                return true;
            }
        }
        return false;
    }
}