<?php
// PATH: j0/core/j0-locate-mounts.php
declare(strict_types=1);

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

if (!function_exists('j0_auto_bind_core_mounts')) {
    function j0_auto_bind_core_mounts(): void
    {
        if (!defined('J0_DIR')) {
            return;
        }
        $bs = chr(92);
        $store = &j0_locate_store();
        $existingJ0 = $store['path_mounts']['j0']['logical'] ?? '';
        if ($existingJ0 !== '' && is_dir($existingJ0)) {
            return;
        }
        $j0Phys = rtrim(str_replace($bs, '/', (string) J0_DIR), '/');
        $j0Real = @realpath($j0Phys);
        $docRoot = isset($_SERVER['DOCUMENT_ROOT']) ? rtrim(str_replace($bs, '/', (string) $_SERVER['DOCUMENT_ROOT']), '/') : '';
        $bases = array_values(array_unique(array_filter([j0_project_root(), $docRoot])));

        foreach ($bases as $base) {
            foreach (['j0', '_j0', 'vendors/j0', 'vendor/j0'] as $cand) {
                $candAbs = $base . '/' . $cand;
                if (is_dir($candAbs)) {
                    $candReal = @realpath($candAbs);
                    if ($candReal !== false && $j0Real !== false && str_replace($bs, '/', $candReal) === str_replace($bs, '/', $j0Real)) {
                        j0_register_mount('j0', $j0Phys, $candAbs);
                        return;
                    }
                }
            }
        }
    }
}

if (!function_exists('j0_logical_path')) {
    function j0_logical_path(string $absPath): string
    {
        $bs = chr(92);
        $norm = rtrim(str_replace($bs, '/', $absPath), '/');
        if ($norm === '') {
            return $absPath === '/' ? '/' : '';
        }
        j0_auto_bind_core_mounts();
        $store = &j0_locate_store();
        foreach ($store['path_mounts'] as $mount) {
            $logDir = $mount['logical'];
            if (!is_dir($logDir)) {
                continue;
            }
            foreach ([$mount['physical'], $mount['declared']] as $physDir) {
                if ($physDir === '') {
                    continue;
                }
                if ($norm === $physDir) {
                    return $logDir;
                }
                if (str_starts_with($norm, $physDir . '/')) {
                    return $logDir . substr($norm, strlen($physDir));
                }
            }
        }
        return $norm;
    }
}

if (!function_exists('j0_path_to_web_url')) {
    function j0_path_to_web_url(string $absPath): ?string
    {
        $bs = chr(92);
        $docRoot = isset($_SERVER['DOCUMENT_ROOT']) ? rtrim(str_replace($bs, '/', (string) $_SERVER['DOCUMENT_ROOT']), '/') : '';
        if ($docRoot === '') {
            return null;
        }
        $normFile = j0_logical_path($absPath);
        if ($normFile === $docRoot) {
            $relUrl = '/';
        } elseif (str_starts_with($normFile, $docRoot . '/')) {
            $relUrl = substr($normFile, strlen($docRoot));
        } else {
            $realDoc = @realpath($docRoot);
            $realNorm = @realpath($normFile);
            if ($realDoc === false || $realNorm === false) {
                return null;
            }
            $rDoc = rtrim(str_replace($bs, '/', $realDoc), '/');
            $rNorm = rtrim(str_replace($bs, '/', $realNorm), '/');
            if ($rNorm === $rDoc) {
                $relUrl = '/';
            } elseif (str_starts_with($rNorm, $rDoc . '/')) {
                $relUrl = substr($rNorm, strlen($rDoc));
            } else {
                return null;
            }
        }
        if (defined('J0_BASE_URL') && is_string(J0_BASE_URL) && J0_BASE_URL !== '') {
            return rtrim(J0_BASE_URL, '/') . '/' . ltrim($relUrl, '/');
        }
        return '/' . ltrim($relUrl, '/');
    }
}