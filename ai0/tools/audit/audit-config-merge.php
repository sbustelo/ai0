<?php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

final class AuditConfigMerge
{
    private const RULE_GROUPS = ['token_whitelists', 'scoped_patterns', 'path_boundaries', 'custom_rules'];
    private const UNION_KEYS = ['css_root_selectors', 'watched_prefixes'];

    /**
     * @param array<string, mixed> $base
     * @param array<string, mixed> $over
     * @return array<string, mixed>
     */
    public static function mergeAudit(array $base, array $over): array
    {
        if (is_string($over['default_profile'] ?? null) && $over['default_profile'] !== '') {
            $base['default_profile'] = $over['default_profile'];
        }
        if (is_array($over['profiles'] ?? null)) {
            $base['profiles'] = array_replace($base['profiles'], $over['profiles']);
        }
        if (is_array($over['php_guard'] ?? null)) {
            $base['php_guard'] = self::mergeUnionMap($base['php_guard'], $over['php_guard'], ['constants', 'boot_functions']);
        }
        if (is_array($over['scan'] ?? null)) {
            $base['scan'] = self::mergeScan($base['scan'], $over['scan']);
        }
        foreach (self::UNION_KEYS as $k) {
            if (is_array($over[$k] ?? null)) {
                $base[$k] = self::unionList($base[$k], $over[$k]);
            }
        }
        foreach (self::RULE_GROUPS as $g) {
            if (is_array($over[$g] ?? null)) {
                $base[$g] = self::mergeById($base[$g], $over[$g], 'id');
            }
        }
        return $base;
    }

    /**
     * @param array<int, array<string, mixed>> $base
     * @param array<int, mixed> $over
     * @return array<int, array<string, mixed>>
     */
    public static function mergeById(array $base, array $over, string $keyField): array
    {
        $indexed = [];
        $anon = [];
        foreach (array_merge($base, $over) as $item) {
            if (!is_array($item)) {
                continue;
            }
            $id = (string) ($item[$keyField] ?? ($item['id'] ?? ''));
            if ($id !== '') {
                $indexed[$id] = $item;
            } else {
                $anon[] = $item;
            }
        }
        return array_merge(array_values($indexed), $anon);
    }

    /** @param mixed $val @return mixed */
    public static function canonicalize(mixed $val): mixed
    {
        if (!is_array($val)) {
            return $val;
        }
        if (!array_is_list($val)) {
            ksort($val);
        }
        foreach ($val as $k => $v) {
            $val[$k] = self::canonicalize($v);
        }
        return $val;
    }

    /**
     * @param array<string, mixed> $base
     * @param array<string, mixed> $over
     * @return array<string, mixed>
     */
    private static function mergeScan(array $base, array $over): array
    {
        if (is_array($over['auditable_extensions'] ?? null) && $over['auditable_extensions'] !== []) {
            $exts = array_map('strtolower', array_map('strval', $over['auditable_extensions']));
            $base['auditable_extensions'] = array_values(array_unique($exts));
        }
        if (is_array($over['exclude_globs'] ?? null)) {
            $base['exclude_globs'] = self::unionList($base['exclude_globs'], $over['exclude_globs']);
        }
        return $base;
    }

    /**
     * @param array<string, mixed> $base
     * @param array<string, mixed> $over
     * @param array<int, string> $keys
     * @return array<string, mixed>
     */
    private static function mergeUnionMap(array $base, array $over, array $keys): array
    {
        foreach ($keys as $k) {
            if (is_array($over[$k] ?? null)) {
                $base[$k] = self::unionList((array) ($base[$k] ?? []), $over[$k]);
            }
        }
        return $base;
    }

    /**
     * @param array<int, mixed> $base
     * @param array<int, mixed> $over
     * @return array<int, string>
     */
    private static function unionList(array $base, array $over): array
    {
        $merged = array_merge(array_map('strval', $base), array_map('strval', $over));
        return array_values(array_unique(array_filter($merged, static fn(string $v): bool => $v !== '')));
    }
}