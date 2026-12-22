<?php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

require_once __DIR__ . '/audit-config-merge.php';

final class AuditConfig
{
    /** @var array<string, array<string, mixed>> */
    private static array $cache = [];

    public static function resetCache(): void
    {
        self::$cache = [];
    }

    /** @return array<string, mixed> */
    public static function load(string $projectRoot = '', ?string $ai0Root = null): array
    {
        $ai0 = self::normPath($ai0Root ?? dirname(__DIR__, 2));
        $proj = $projectRoot !== '' ? self::normPath($projectRoot) : '';
        $key = $ai0 . '|' . $proj;
        if (isset(self::$cache[$key])) {
            return self::$cache[$key];
        }

        $cfg = self::defaults();
        $compatRules = [];
        foreach (self::configDirs($ai0, $proj) as $dir) {
            $auditData = self::readJson($dir . '/audit.json');
            if ($auditData !== null) {
                $cfg = AuditConfigMerge::mergeAudit($cfg, $auditData);
            }
            $compatData = self::readJson($dir . '/compat-universal.json');
            if (is_array($compatData) && is_array($compatData['rules'] ?? null)) {
                $compatRules = AuditConfigMerge::mergeById($compatRules, $compatData['rules'], 'code');
            }
        }
        $cfg['compat_rules'] = $compatRules;
        self::$cache[$key] = $cfg;
        return $cfg;
    }

    /**
     * @param array<string, mixed> $cfg
     * @param array<string, mixed>|null $tiersCfg
     */
    public static function hash(array $cfg, ?array $tiersCfg = null): string
    {
        $payload = AuditConfigMerge::canonicalize(['audit' => $cfg, 'tiers' => $tiersCfg]);
        return sha1((string) json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE));
    }

    /**
     * @param array<string, mixed> $cfg
     * @return array<int, string>
     */
    public static function activeLayers(array $cfg, string $profile): array
    {
        $profiles = is_array($cfg['profiles'] ?? null) ? $cfg['profiles'] : [];
        $entry = $profiles[$profile] ?? null;
        if (is_array($entry) && is_array($entry['layers'] ?? null)) {
            return array_values(array_map('strval', $entry['layers']));
        }
        if ($profile === 'universal') {
            return ['general'];
        }
        if ($profile === 'strict-ui') {
            return ['general', 'principles'];
        }
        return ['general', 'principles', 'project'];
    }

    /** @return array<int, string> */
    private static function configDirs(string $ai0, string $proj): array
    {
        $roots = self::expandChain($ai0);
        if ($proj !== '' && $proj !== $ai0) {
            foreach (self::expandChain($proj) as $pRoot) {
                if (!in_array($pRoot, $roots, true)) {
                    $roots[] = $pRoot;
                }
            }
        }
        $dirs = [];
        foreach ($roots as $r) {
            $dirs[] = $r . '/ai0config';
            $dirs[] = $r . '/_ai0config';
        }
        return $dirs;
    }

    /** @return array<int, string> */
    private static function expandChain(string $root): array
    {
        if (function_exists('j0_self_chain')) {
            $chain = j0_self_chain($root);
            if (is_array($chain) && $chain !== []) {
                return array_values(array_map([self::class, 'normPath'], $chain));
            }
        }
        return [$root];
    }

    /** @return array<string, mixed> */
    private static function defaults(): array
    {
        return [
            'default_profile' => 'j0',
            'profiles' => [
                'universal' => ['label' => 'Universal', 'layers' => ['general']],
                'strict-ui' => ['label' => 'Strict UI', 'layers' => ['general', 'principles']],
                'j0' => ['label' => 'j0 Ecosystem', 'layers' => ['general', 'principles', 'project']],
            ],
            'php_guard' => ['constants' => ['J0_EXEC'], 'boot_functions' => ['j0_boot', 'ai0_boot_j0']],
            'scan' => ['auditable_extensions' => ['php', 'js', 'css', 'html', 'json', 'env'], 'exclude_globs' => []],
            'css_root_selectors' => [':root', ':host', '[data-ipax'],
            'watched_prefixes' => [],
            'token_whitelists' => [],
            'scoped_patterns' => [],
            'path_boundaries' => [],
            'custom_rules' => [],
        ];
    }

    /** @return array<string, mixed>|null */
    private static function readJson(string $file): ?array
    {
        if (!is_file($file) || !is_readable($file)) {
            return null;
        }
        $decoded = json_decode((string) @file_get_contents($file), true);
        return is_array($decoded) ? $decoded : null;
    }

    private static function normPath(string $path): string
    {
        return rtrim(str_replace(chr(92), '/', $path), '/');
    }
}