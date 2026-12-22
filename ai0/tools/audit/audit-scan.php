<?php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

require_once __DIR__ . '/audit-rules-meta.php';

final class AuditScan
{
    /**
     * @param array<string, mixed> $auditCfg
     * @return array<int, string>
     */
    public static function collectPath(string $root, string $rel, array $auditCfg): array
    {
        $abs = $rel === '' ? $root : ($root . '/' . $rel);
        if (is_file($abs)) {
            return self::isAuditablePath($rel, $auditCfg) ? [$rel] : [];
        }
        if (!is_dir($abs)) {
            return [];
        }
        $files = [];
        $visited = [];
        $opts = [
            'root' => $root,
            'explicit' => $rel !== '',
            'allowCommented' => $rel !== '' && str_starts_with(basename($abs), '_'),
            'cfg' => $auditCfg,
        ];
        self::collectDir($abs, $files, $opts, $visited);
        return $files;
    }

    /** @param array<string, mixed> $auditCfg */
    public static function isAuditablePath(string $path, array $auditCfg): bool
    {
        $ext = AuditRulesMeta::extForPath($path);
        $exts = (array) ($auditCfg['scan']['auditable_extensions'] ?? ['php', 'js', 'css', 'html', 'json', 'env']);
        return in_array($ext, $exts, true);
    }

    /** @param array<int, string> $globs */
    public static function matchesExcludeGlobs(string $rel, array $globs): bool
    {
        foreach ($globs as $glob) {
            $g = trim((string) $glob);
            if ($g !== '' && fnmatch($g, $rel, FNM_PATHNAME)) {
                return true;
            }
        }
        return false;
    }

    public static function isSelfSymlink(string $entry, string $full): bool
    {
        if (!is_dir($full)) {
            return false;
        }
        if (function_exists('j0_parse_entry')) {
            return (j0_parse_entry($entry)['sem_id'] ?? '') === 'self';
        }
        return $entry === 'self';
    }

    /**
     * @param array<int, string> $out
     * @param array<string, mixed> $opts
     * @param array<string, bool> $visited
     */
    private static function collectDir(string $dirAbs, array &$out, array $opts, array &$visited): void
    {
        $real = @realpath($dirAbs);
        $visitKey = $real !== false ? str_replace(chr(92), '/', $real) : $dirAbs;
        $entries = isset($visited[$visitKey]) ? false : @scandir($dirAbs);
        if (!is_array($entries)) {
            return;
        }
        $visited[$visitKey] = true;
        natcasesort($entries);
        $baseLen = strlen((string) $opts['root']) + 1;
        $globs = (array) ($opts['cfg']['scan']['exclude_globs'] ?? []);

        foreach ($entries as $entry) {
            if (self::shouldSkipEntry((string) $entry, (bool) $opts['allowCommented'])) {
                continue;
            }
            $full = $dirAbs . '/' . $entry;
            if (is_link($full) && !self::isSelfSymlink((string) $entry, $full)) {
                continue;
            }
            $rel = substr(str_replace(chr(92), '/', $full), $baseLen);
            if (self::matchesExcludeGlobs($rel, $globs) || self::enterSubdir((string) $entry, $full, $opts, $out, $visited)) {
                continue;
            }
            if (is_file($full) && self::isAuditablePath($rel, $opts['cfg'])) {
                $out[] = $rel;
            }
        }
    }

    /**
     * @param array<string, mixed> $opts
     * @param array<int, string> $out
     * @param array<string, bool> $visited
     */
    private static function enterSubdir(string $entry, string $full, array $opts, array &$out, array &$visited): bool
    {
        if (!is_dir($full)) {
            return false;
        }
        if (in_array($entry, ['node_modules', 'vendor', 'dist'], true)) {
            return true;
        }
        if (empty($opts['explicit']) && preg_match('/(?:^|--|-|\.)nodump(?:-|\.|\s|\z)/i', $entry) === 1) {
            return true;
        }
        $next = $opts;
        $next['explicit'] = false;
        self::collectDir($full, $out, $next, $visited);
        return true;
    }

    private static function shouldSkipEntry(string $entry, bool $allowCommented): bool
    {
        if (str_starts_with($entry, '.') || $entry === '_j0-temp') {
            return true;
        }
        if (str_starts_with($entry, "_\u{1F4E6}") || str_starts_with($entry, "_\u{1F5D1}")) {
            return true;
        }
        if (!$allowCommented && function_exists('j0_has_disabled_tag') && j0_has_disabled_tag($entry)) {
            return true;
        }
        return !$allowCommented && str_starts_with($entry, '_');
    }
}