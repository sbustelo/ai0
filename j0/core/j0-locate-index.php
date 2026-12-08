<?php
// PATH: j0/core/j0-locate-index.php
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

if (!function_exists('j0_locate_tier_cfg')) {
    /** @return array{default: string, candidates: array<int, string>} */
    function j0_locate_tier_cfg(string $root): array
    {
        static $cachedRoot = null;
        static $cachedCfg = null;
        if ($cachedCfg !== null && $cachedRoot === $root) {
            return $cachedCfg;
        }
        $default = 'public';
        $candidates = ['isprotected', 'pro', 'plus', 'registered'];
        $buildFile = $root . '/j0.build.json';
        if (is_file($buildFile)) {
            $decoded = json_decode((string) @file_get_contents($buildFile), true);
            if (is_array($decoded) && is_array($decoded['tiers'] ?? null)) {
                $default = (string) ($decoded['tiers']['default'] ?? 'public');
                $order = $decoded['tiers']['order'] ?? null;
                if (is_array($order) && $order !== []) {
                    $candidates = array_merge(['isprotected'], array_reverse(array_map('strval', $order)));
                }
            }
        }
        $cachedRoot = $root;
        $cachedCfg = ['default' => $default, 'candidates' => $candidates];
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
        $semId = strtolower(trim((string) preg_replace('/^\d+\s*-?\s*/', '', $parts[0])));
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

if (!function_exists('j0_locate_index_file')) {
    /** @param array<string, array{path: string, tier: string, sem_id: string}> $index */
    function j0_locate_index_file(string $absPath, string $rel, array $layer, array &$index): void
    {
        $segments = explode('/', $rel);
        $filename = basename($absPath);
        if (!empty($layer['modular']) && count($segments) >= 2) {
            $meta = j0_locate_parse_module((string) array_shift($segments));
            $semId = $meta['sem_id'];
            $tier = $meta['tier'];
            if (count($segments) >= 2 && strtolower($segments[0]) === 'src' && strtolower($segments[1]) === $semId) {
                array_shift($segments);
                array_shift($segments);
            }
            $internal = implode('/', $segments);
        } else {
            $semId = strtolower(basename((string) $layer['dir']));
            $tier = 'public';
            $internal = $rel;
        }
        $rec = ['path' => $absPath, 'tier' => $tier, 'sem_id' => $semId];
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
        if (strtolower(pathinfo($filename, PATHINFO_EXTENSION)) === 'html') {
            $tplId = strtolower(explode('--', (string) preg_replace('/^[a-z]?\d+-/i', '', basename($filename, '.html')), 2)[0]);
            if ($tplId !== '') {
                $index['tpl:' . $tplId] = $rec;
                if ($semId !== '') {
                    $index['tpl:' . $semId . ':' . $tplId] = $rec;
                }
            }
        }
    }
}

if (!function_exists('j0_locate_index')) {
    /** @return array<string, array{path: string, tier: string, sem_id: string}> */
    function j0_locate_index(): array
    {
        $store = &j0_locate_store();
        $root = j0_project_root();
        $j0Dir = defined('J0_DIR') ? rtrim(str_replace(chr(92), '/', (string) J0_DIR), '/') : str_replace(chr(92), '/', dirname(__DIR__));
        $layers = [];
        if (is_dir($j0Dir . '/src')) {
            $layers[] = ['dir' => $j0Dir . '/src', 'modular' => true];
        }
        if (is_dir($root . '/src')) {
            $layers[] = ['dir' => $root . '/src', 'modular' => true];
        }
        foreach ($store['mounted_dirs'] as $mDir) {
            $layers[] = ['dir' => $mDir, 'modular' => false];
        }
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
            $entries = @scandir($dir);
            if (!is_array($entries)) {
                continue;
            }
            sort($entries, SORT_NATURAL);
            foreach ($entries as $entry) {
                if ($entry === '' || str_starts_with($entry, '.') || str_starts_with($entry, '_') || in_array($entry, $skip, true)) {
                    continue;
                }
                $full = $dir . '/' . $entry;
                if (is_file($full) && $entry === $targetName) {
                    return $full;
                }
                if (is_dir($full) && $depth < $maxDepth) {
                    $queue[] = [$full, $depth + 1];
                }
            }
        }
        return null;
    }
}