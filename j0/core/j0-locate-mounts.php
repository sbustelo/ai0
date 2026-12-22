<?php
// PATH: j0/core/j0-locate-mounts.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

if (!function_exists('j0_locate_store')) {
    require_once __DIR__ . '/j0-locate-root.php';
}

if (!function_exists('j0_mount')) {
    /** @param string|array<int, string> $dirs */
    function j0_mount(string|array $dirs, ?string $projectRoot = null): void
    {
        if ($projectRoot !== null && $projectRoot !== '') {
            j0_locate_init($projectRoot);
        }
        $root = j0_project_root();
        $bs = chr(92);
        $store = &j0_locate_store();

        foreach ((array) $dirs as $dir) {
            $clean = rtrim(str_replace($bs, '/', trim((string) $dir)), '/');
            if ($clean === '') {
                continue;
            }
            $abs = (str_starts_with($clean, '/') || preg_match('/^[a-zA-Z]:\//', $clean) === 1)
                ? $clean
                : $root . '/' . ltrim($clean, '/');
            if (is_dir($abs) && !in_array($abs, $store['mounted_dirs'], true)) {
                $store['mounted_dirs'][] = $abs;
                $store['index'] = null;
            }
        }
    }
}

if (!function_exists('j0_register_mount')) {
    function j0_register_mount(string $name, string $physicalDir, string $logicalDir): void
    {
        $bs = chr(92);
        $physClean = rtrim(str_replace($bs, '/', $physicalDir), '/');
        $logClean = rtrim(str_replace($bs, '/', $logicalDir), '/');
        if ($name === '' || $physClean === '' || $logClean === '' || !is_dir($logClean)) {
            return;
        }
        $realPhys = @realpath($physClean);
        $physNorm = $realPhys !== false ? rtrim(str_replace($bs, '/', $realPhys), '/') : $physClean;

        $store = &j0_locate_store();
        $store['path_mounts'][$name] = [
            'physical' => $physNorm,
            'declared' => $physClean,
            'logical'  => $logClean,
        ];
    }
}

if (!function_exists('j0_find_matching_core_mount')) {
    function j0_find_matching_core_mount(string $base, string $j0RealNorm, string $bs): ?string
    {
        foreach (['j0', '_j0', 'vendors/j0', 'vendor/j0'] as $cand) {
            $candAbs = $base . '/' . $cand;
            $candReal = is_dir($candAbs) ? @realpath($candAbs) : false;
            if ($candReal !== false && str_replace($bs, '/', $candReal) === $j0RealNorm) {
                return $candAbs;
            }
        }
        return null;
    }
}

if (!function_exists('j0_auto_bind_core_mounts')) {
    function j0_auto_bind_core_mounts(): void
    {
        if (!defined('J0_DIR')) {
            return;
        }
        $store = &j0_locate_store();
        $existingJ0 = (string) ($store['path_mounts']['j0']['logical'] ?? '');
        if ($existingJ0 !== '' && is_dir($existingJ0)) {
            return;
        }
        $bs = chr(92);
        $j0Phys = rtrim(str_replace($bs, '/', (string) J0_DIR), '/');
        $j0Real = @realpath($j0Phys);
        if ($j0Real === false) {
            return;
        }
        $j0RealNorm = str_replace($bs, '/', $j0Real);
        $docRoot = isset($_SERVER['DOCUMENT_ROOT']) ? rtrim(str_replace($bs, '/', (string) $_SERVER['DOCUMENT_ROOT']), '/') : '';
        foreach (array_values(array_unique(array_filter([j0_project_root(), $docRoot]))) as $base) {
            $hit = j0_find_matching_core_mount($base, $j0RealNorm, $bs);
            if ($hit !== null) {
                j0_register_mount('j0', $j0Phys, $hit);
                return;
            }
        }
    }
}

if (!function_exists('j0_rewrite_mount_prefix')) {
    /** @param array{physical: string, declared: string, logical: string} $mount */
    function j0_rewrite_mount_prefix(string $norm, array $mount): ?string
    {
        $logDir = $mount['logical'];
        if (!is_dir($logDir)) {
            return null;
        }
        foreach ([$mount['physical'], $mount['declared']] as $physDir) {
            if ($physDir !== '' && ($norm === $physDir || str_starts_with($norm, $physDir . '/'))) {
                return $logDir . substr($norm, strlen($physDir));
            }
        }
        return null;
    }
}

if (!function_exists('j0_logical_path')) {
    function j0_logical_path(string $absPath): string
    {
        $norm = rtrim(str_replace(chr(92), '/', $absPath), '/');
        if ($norm === '') {
            return $absPath === '/' ? '/' : '';
        }
        j0_auto_bind_core_mounts();
        $store = &j0_locate_store();
        foreach ($store['path_mounts'] as $mount) {
            $mapped = j0_rewrite_mount_prefix($norm, $mount);
            if ($mapped !== null) {
                return $mapped;
            }
        }
        return $norm;
    }
}

require_once __DIR__ . '/j0-locate-web.php';