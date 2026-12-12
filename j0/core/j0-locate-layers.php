<?php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

if (!function_exists('j0_locate_expand_chain')) {
    /** @return array<int, string> */
    function j0_locate_expand_chain(string $dir): array
    {
        return function_exists('j0_self_chain') ? j0_self_chain($dir) : [$dir];
    }
}

if (!function_exists('j0_locate_append_src_root')) {
    /** @param array<int, array{dir: string, modular: bool}> $layers */
    function j0_locate_append_src_root(string $srcRoot, array &$layers): void
    {
        foreach (j0_locate_expand_chain($srcRoot) as $candidate) {
            if (is_dir($candidate)) {
                $layers[] = ['dir' => $candidate, 'modular' => true];
            }
        }
    }
}

if (!function_exists('j0_locate_collect_layers')) {
    /**
     * @param array<int, string> $mountedDirs
     * @return array<int, array{dir: string, modular: bool}>
     */
    function j0_locate_collect_layers(string $root, array $mountedDirs): array
    {
        $j0Dir = defined('J0_DIR')
            ? rtrim(str_replace(chr(92), '/', (string) J0_DIR), '/')
            : str_replace(chr(92), '/', dirname(__DIR__));
        $layers = [];
        foreach (j0_locate_expand_chain($j0Dir) as $j0Layer) {
            j0_locate_append_src_root($j0Layer . '/src', $layers);
        }
        $extra = function_exists('j0_src_layers') ? j0_src_layers() : [];
        foreach ($extra as $extraSrc) {
            j0_locate_append_src_root($extraSrc, $layers);
        }
        foreach (j0_locate_expand_chain($root) as $appLayer) {
            j0_locate_append_src_root($appLayer . '/src', $layers);
        }
        foreach ($mountedDirs as $mDir) {
            $layers[] = ['dir' => $mDir, 'modular' => false];
        }
        return $layers;
    }
}

if (!function_exists('j0_locate_ring_step_dir')) {
    /**
     * @param array<int, string> $skip
     * @param array<int, array{0: string, 1: int}> $queue
     */
    function j0_locate_ring_step_dir(string $dir, int $depth, int $maxDepth, string $target, array $skip, array &$queue): ?string
    {
        $entries = @scandir($dir);
        if (!is_array($entries)) {
            return null;
        }
        sort($entries, SORT_NATURAL);
        foreach ($entries as $entry) {
            if (j0_locate_ring_skip_entry($entry, $skip)) {
                continue;
            }
            $full = $dir . '/' . $entry;
            if ($entry === $target && is_file($full)) {
                return $full;
            }
            if ($depth < $maxDepth && is_dir($full)) {
                $queue[] = [$full, $depth + 1];
            }
        }
        return null;
    }
}

if (!function_exists('j0_locate_ring_skip_entry')) {
    /** @param array<int, string> $skip */
    function j0_locate_ring_skip_entry(string $entry, array $skip): bool
    {
        if ($entry === '' || $entry[0] === '.' || $entry[0] === '_') {
            return true;
        }
        return in_array($entry, $skip, true);
    }
}

if (!function_exists('j0_locate_read_tiers_json')) {
    /** @return array{default: string, candidates: array<int, string>} */
    function j0_locate_read_tiers_json(string $buildFile): array
    {
        $default = 'public';
        $candidates = ['isprotected', 'pro', 'plus', 'registered'];
        if (!is_file($buildFile)) {
            return ['default' => $default, 'candidates' => $candidates];
        }
        $decoded = json_decode((string) @file_get_contents($buildFile), true);
        $tiers = is_array($decoded) && is_array($decoded['tiers'] ?? null) ? $decoded['tiers'] : null;
        if ($tiers === null) {
            return ['default' => $default, 'candidates' => $candidates];
        }
        $default = (string) ($tiers['default'] ?? 'public');
        $order = is_array($tiers['order'] ?? null) ? $tiers['order'] : [];
        if ($order !== []) {
            $candidates = array_merge(['isprotected'], array_reverse(array_map('strval', $order)));
        }
        return ['default' => $default, 'candidates' => $candidates];
    }
}