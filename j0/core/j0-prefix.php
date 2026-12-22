<?php
// PATH: j0/core/j0-prefix.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

if (!function_exists('j0_has_disabled_tag')) {
    /**
     * Checks whether a filename or directory carries the standard --disabled tag.
     */
    function j0_has_disabled_tag(string $name): bool
    {
        $machine = explode(' ', $name, 2)[0];
        $ext = pathinfo($machine, PATHINFO_EXTENSION);
        $stem = $ext !== '' ? substr($machine, 0, -(strlen($ext) + 1)) : $machine;
        $parts = explode('--', $stem, 2);
        if (!isset($parts[1]) || $parts[1] === '') {
            return false;
        }
        $tags = explode('-', strtolower($parts[1]));
        return in_array('disabled', $tags, true);
    }
}

if (!function_exists('j0_normalize_prefix_text')) {
    /**
     * Strips Unicode Variation Selector-16 (U+FE0F) so macOS APFS emoji filenames match consistently.
     */
    function j0_normalize_prefix_text(string $text): string
    {
        return str_replace("\u{FE0F}", '', $text);
    }
}

if (!function_exists('j0_prefix_rule')) {
    /** @return array{state: string, actor: string, excluded_by_default: bool, purge_preselected: bool, label: string} */
    function j0_prefix_rule(string $state, string $actor, bool $purge, string $label): array
    {
        return [
            'state'               => $state,
            'actor'               => $actor,
            'excluded_by_default' => true,
            'purge_preselected'   => $purge,
            'label'               => $label,
        ];
    }
}

if (!function_exists('j0_default_prefix_config')) {
    /** @return array<string, mixed> */
    function j0_default_prefix_config(): array
    {
        return [
            'system_markers' => [
                "_\u{1F5D1}" => j0_prefix_rule('discard', 'system', true, "Discarded (_\u{1F5D1})"),
                "_\u{1F4E6}" => j0_prefix_rule('backup', 'system', true, "Backups & Archives (_\u{1F4E6})"),
            ],
            'human_markers' => [
                '__' => j0_prefix_rule('discard', 'human', true, 'Quick-Discarded (__)'),
                '_'  => j0_prefix_rule('disabled', 'human', false, 'Disabled / Private (_)'),
            ],
            'os_junk' => [
                '.DS_Store'         => 'macOS',
                '._*'               => 'AppleDouble',
                '.AppleDouble'      => 'AppleDouble',
                '.LSOverride'       => 'macOS',
                'Thumbs.db'         => 'Windows',
                'ehthumbs.db'       => 'Windows',
                'ehthumbs_vista.db' => 'Windows',
                'Desktop.ini'       => 'Windows',
                '.directory'        => 'Linux',
            ],
        ];
    }
}

if (!function_exists('j0_match_prefix_group')) {
    /**
     * @param array<string, mixed> $markers
     * @return array{state: string, actor: string, excluded_by_default: bool, purge_preselected: bool, marker: string}|null
     */
    function j0_match_prefix_group(string $normName, array $markers): ?array
    {
        uksort($markers, static fn(string $a, string $b): int => strlen($b) <=> strlen($a));
        foreach ($markers as $rawMarker => $meta) {
            $normMarker = j0_normalize_prefix_text((string) $rawMarker);
            if ($normMarker !== '' && is_array($meta) && str_starts_with($normName, $normMarker)) {
                return [
                    'state'               => (string) ($meta['state'] ?? 'disabled'),
                    'actor'               => (string) ($meta['actor'] ?? 'human'),
                    'excluded_by_default' => (bool) ($meta['excluded_by_default'] ?? true),
                    'purge_preselected'   => (bool) ($meta['purge_preselected'] ?? false),
                    'marker'              => $normMarker,
                ];
            }
        }
        return null;
    }
}

if (!function_exists('j0_classify_prefix')) {
    /**
     * Classifies a file or directory basename according to the leading underscore semantic taxonomy.
     *
     * @param array<string, mixed> $prefixConfig
     * @return array{state: string, actor: string, excluded_by_default: bool, purge_preselected: bool, marker: string}
     */
    function j0_classify_prefix(string $name, array $prefixConfig = []): array
    {
        if (!str_starts_with($name, '_')) {
            return ['state' => 'active', 'actor' => 'none', 'excluded_by_default' => false, 'purge_preselected' => false, 'marker' => ''];
        }
        $cfg = $prefixConfig !== [] ? $prefixConfig : j0_default_prefix_config();
        $normName = j0_normalize_prefix_text($name);
        foreach ([$cfg['system_markers'] ?? null, $cfg['human_markers'] ?? null] as $markers) {
            $hit = is_array($markers) ? j0_match_prefix_group($normName, $markers) : null;
            if ($hit !== null) {
                return $hit;
            }
        }
        return [
            'state'               => 'disabled',
            'actor'               => 'human',
            'excluded_by_default' => true,
            'purge_preselected'   => false,
            'marker'              => '_',
        ];
    }
}

require_once __DIR__ . '/j0-parse-entry.php';
require_once __DIR__ . '/j0-purge-rules.php';
require_once __DIR__ . '/j0-self.php';