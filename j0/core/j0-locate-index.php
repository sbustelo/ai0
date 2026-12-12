<?php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

if (!function_exists('j0_locate_store')) {
    require_once __DIR__ . '/j0-locate-root.php';
}
if (!function_exists('j0_scan_files')) {
    require_once __DIR__ . '/j0-scan.php';
}
if (!function_exists('j0_strip_order_prefix')) {
    require_once __DIR__ . '/j0-parse-entry.php';
}
require_once __DIR__ . '/j0-locate-layers.php';

if (!function_exists('j0_locate_tier_cfg')) {
    /** @return array{default: string, candidates: array<int, string>} */
    function j0_locate_tier_cfg(string $root): array
    {
        static $cachedRoot = null;
        static $cachedCfg = null;
        if ($cachedCfg !== null && $cachedRoot === $root) {
            return $cachedCfg;
        }
        $cachedRoot = $root;
        $cachedCfg = j0_locate_read_tiers_json($root . '/j0.build.json');
        return $cachedCfg;
    }
}

if (!function_exists('j0_locate_parse_module')) {
    /** @return array{sem_id: string, tier: string, tags: array<int, string>} */
    function j0_locate_parse_module(string $dirName): array
    {
        $cfg = j0_locate_tier_cfg(j0_project_root());
        $machine = explode(' ', $dirName, 2)[0];
        $parts = explode('--', $machine, 2);
        $semId = strtolower(trim(j0_strip_order_prefix($parts[0])));
        $tags = isset($parts[1]) && $parts[1] !== ''
            ? array_values(array_filter(explode('-', strtolower($parts[1]))))
            : [];
        $tier = $cfg['default'];
        foreach ($cfg['candidates'] as $cand) {
            if (in_array($cand, $tags, true)) {
                $tier = $cand;
                break;
            }
        }
        return ['sem_id' => $semId, 'tier' => $tier, 'tags' => $tags];
    }
}

if (!function_exists('j0_locate_resolve_entry_meta')) {
    /**
     * @param array<string, mixed> $layer
     * @return array{sem_id: string, tier: string, internal: string}
     */
    function j0_locate_resolve_entry_meta(string $rel, array $layer): array
    {
        $segments = explode('/', $rel);
        if (empty($layer['modular']) || count($segments) < 2) {
            return ['sem_id' => strtolower(basename((string) $layer['dir'])), 'tier' => 'public', 'internal' => $rel];
        }
        $meta = j0_locate_parse_module((string) array_shift($segments));
        if (count($segments) >= 2 && strtolower($segments[0]) === 'src' && strtolower($segments[1]) === $meta['sem_id']) {
            $segments = array_slice($segments, 2);
        }
        return ['sem_id' => $meta['sem_id'], 'tier' => $meta['tier'], 'internal' => implode('/', $segments)];
    }
}

if (!function_exists('j0_locate_register_tpl_keys')) {
    /**
     * @param array{path: string, tier: string, sem_id: string} $rec
     * @param array<string, array{path: string, tier: string, sem_id: string}> $index
     */
    function j0_locate_register_tpl_keys(string $filename, string $semId, array $rec, array &$index): void
    {
        if (strtolower(pathinfo($filename, PATHINFO_EXTENSION)) !== 'html') {
            return;
        }
        $raw = @file_get_contents($rec['path']);
        if (is_string($raw) && preg_match('/data-j0-templateid=["\']([^"\']+)["\']/i', $raw, $m) === 1) {
            $tplId = strtolower(trim($m[1]));
        } else {
            $stem = explode('--', basename($filename, '.html'), 2)[0];
            $tplId = strtolower(j0_strip_order_prefix($stem));
        }
        if ($tplId === '') {
            return;
        }
        $index['tpl:' . $tplId] = $rec;
        if ($semId !== '') {
            $index['tpl:' . $semId . ':' . $tplId] = $rec;
        }
    }
}

if (!function_exists('j0_locate_index_file')) {
    /**
     * @param array<string, mixed> $layer
     * @param array<string, array{path: string, tier: string, sem_id: string}> $index
     */
    function j0_locate_index_file(string $absPath, string $rel, array $layer, array &$index): void
    {
        $filename = basename($absPath);
        $meta = j0_locate_resolve_entry_meta($rel, $layer);
        $semId = $meta['sem_id'];
        $internal = $meta['internal'];
        $rec = ['path' => $absPath, 'tier' => $meta['tier'], 'sem_id' => $semId];

        $index[$filename] = $rec;
        if ($semId !== '') {
            $index[$semId . ':' . $filename] = $rec;
        }
        if ($internal !== '' && $internal !== $filename) {
            $index[$internal] = $rec;
            if ($semId !== '') {
                $index[$semId . ':' . $internal] = $rec;
            }
        }
        j0_locate_register_tpl_keys($filename, $semId, $rec, $index);
    }
}

if (!function_exists('j0_locate_index')) {
    /** @return array<string, array{path: string, tier: string, sem_id: string}> */
    function j0_locate_index(): array
    {
        $store = &j0_locate_store();
        $layers = j0_locate_collect_layers(j0_project_root(), (array) $store['mounted_dirs']);
        $sig = sha1(json_encode($layers) ?: '');
        if (is_array($store['index']) && $store['index_hash'] === $sig) {
            return $store['index'];
        }
        $index = [];
        foreach ($layers as $layer) {
            $baseDir = (string) $layer['dir'];
            foreach (j0_scan_files($baseDir) as $absPath) {
                $rel = ltrim(substr($absPath, strlen($baseDir)), '/');
                if ($rel !== '') {
                    j0_locate_index_file($absPath, $rel, $layer, $index);
                }
            }
        }
        $store['index'] = $index;
        $store['index_hash'] = $sig;
        return $index;
    }
}

if (!function_exists('j0_locate_ring_search')) {
    function j0_locate_ring_search(string $targetName, int $maxDepth = 4): ?string
    {
        $skip = ['.git', 'node_modules', 'vendor', '_j0-temp'];
        $queue = [[j0_project_root(), 0]];
        while ($queue !== []) {
            [$dir, $depth] = array_shift($queue);
            $hit = j0_locate_ring_step_dir($dir, $depth, $maxDepth, $targetName, $skip, $queue);
            if ($hit !== null) {
                return $hit;
            }
        }
        return null;
    }
}