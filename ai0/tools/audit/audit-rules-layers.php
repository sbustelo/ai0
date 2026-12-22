<?php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

final class AuditRulesLayers
{
    public const GENERAL = 'general';
    public const PRINCIPLES = 'principles';
    public const PROJECT = 'project';

    private const GENERAL_RULES = [
        'cognitive-complexity' => true,
        'nesting-depth' => true,
        'line-ceiling' => true,
        'fn-length' => true,
        'code-compaction' => true,
        'ai-placeholder' => true,
        'empty-catch' => true,
        'dead-stub' => true,
        'debug-leftover' => true,
        'unused-ignore' => true,
        'js-syntax' => true,
        'js-syntax-unavailable' => true,
        'sec-secret-leak' => true,
        'sec-dangerous-sink' => true,
        'sec-unicode-bidi' => true,
        'compat-bleed' => true,
    ];

    private const PRINCIPLES_RULES = [
        'html-in-js' => true,
        'inline-style' => true,
        'css-hardcoded-color' => true,
        'css-important' => true,
        'css-specificity' => true,
        'css-selector-depth' => true,
        'css-rule-size' => true,
        'css-z-index' => true,
        'js-iife' => true,
        'dom-id-hook' => true,
        'dynamic-bus-event' => true,
        'js-mutation-observer' => true,
        'php-guard' => true,
    ];

    /** @return array<string, string> */
    public static function labels(): array
    {
        return [
            self::GENERAL => '1. General & AI-Slop Debt',
            self::PRINCIPLES => '2. Modularity & Separation Principles',
            self::PROJECT => '3. Project, Ecosystem & Migration Debt',
        ];
    }

    public static function layerForRule(string $rule, ?string $explicitLayer = null): string
    {
        if (in_array($explicitLayer, [self::GENERAL, self::PRINCIPLES, self::PROJECT], true)) {
            return (string) $explicitLayer;
        }
        if (isset(self::GENERAL_RULES[$rule])) {
            return self::GENERAL;
        }
        if (isset(self::PRINCIPLES_RULES[$rule])) {
            return self::PRINCIPLES;
        }
        return self::PROJECT;
    }

    /**
     * @param array<int, array<string, mixed>> $issues
     * @return array{general: int, principles: int, project: int}
     */
    public static function countByLayer(array $issues): array
    {
        $counts = [self::GENERAL => 0, self::PRINCIPLES => 0, self::PROJECT => 0];
        foreach ($issues as $iss) {
            $layer = self::layerForRule(
                (string) ($iss['rule'] ?? ''),
                is_string($iss['layer'] ?? null) ? $iss['layer'] : null
            );
            $counts[$layer]++;
        }
        return $counts;
    }

    /**
     * @param array<string, array<int, string>> $buckets
     * @param array<int, string> $notices
     * @return array<int, string>
     */
    public static function flattenBuckets(array $buckets, array $notices = []): array
    {
        $out = [];
        foreach (self::labels() as $layerId => $title) {
            $lines = $buckets[$layerId] ?? [];
            if ($lines === []) {
                continue;
            }
            if ($out !== []) {
                $out[] = '';
            }
            $out[] = "// --- {$title} ---";
            array_push($out, ...$lines);
        }
        if ($notices !== []) {
            if ($out !== []) {
                $out[] = '';
            }
            array_push($out, ...$notices);
        }
        return $out;
    }

    /** @param array<string, mixed> $tiersCfg */
    public static function checkTierBoundary(string $relPath, string $content, array $tiersCfg, callable $add): void
    {
        $order = is_array($tiersCfg['order'] ?? null) ? $tiersCfg['order'] : [];
        $acl = is_array($tiersCfg['acl'] ?? null) ? $tiersCfg['acl'] : [];
        $defaultTier = (string) ($tiersCfg['default'] ?? 'public');
        if ($order === []) {
            return;
        }
        $fileTier = $defaultTier;
        foreach ($order as $tier) {
            if (preg_match('/--' . preg_quote((string) $tier, '/') . '(?:-|\.|\z|\/)/i', $relPath) === 1) {
                $fileTier = (string) $tier;
            }
        }
        $allowed = array_merge([$fileTier], is_array($acl[$fileTier] ?? null) ? $acl[$fileTier] : []);
        foreach ($order as $tier) {
            $tStr = (string) $tier;
            if (!in_array($tStr, $allowed, true)
                && preg_match('/--' . preg_quote($tStr, '/') . '(?:-|\.|\b)/i', $content) === 1
            ) {
                $add('tier-boundary', 'fix_needed', 1, "Tier '{$fileTier}' references disallowed tier '--{$tStr}'.");
            }
        }
    }
}