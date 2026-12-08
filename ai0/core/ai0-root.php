<?php
// PATH: ai0/core/ai0-root.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

require_once __DIR__ . '/ai0-root-paths.php';

/**
 * Walks upward from $dir looking for .ai0root.json (or falls back to DOCUMENT_ROOT).
 *
 * @param array<string, mixed> $iconsCfg
 * @return array{dir: string, file: string|null, data: array<string, mixed>}|null
 */
function ai0_find_root_marker(string $dir, array $iconsCfg = []): ?array
{
    $bs = chr(92);
    $cursor = rtrim(str_replace($bs, '/', $dir), '/');
    if ($cursor === '') {
        $cursor = '/';
    }

    for ($i = 0; $i <= 12; $i++) {
        $candidate = ai0_dir_meta_find_file($cursor);
        if ($candidate !== null) {
            $decoded = ai0_dir_meta_read($cursor, $candidate);
            if (is_array($decoded) && !empty($decoded['is_project_root'])) {
                return [
                    'dir'  => $cursor,
                    'file' => $candidate,
                    'data' => $decoded,
                ];
            }
        }
        $parent = dirname($cursor);
        if ($parent === $cursor) {
            break;
        }
        $cursor = $parent;
    }

    return null;
}

/**
 * Resolves a filename icon (svg/png/webp) to its public web URL across ai0 and user icon folders.
 */
function ai0_register_declared_root(string $dir, string $tempDir): void
{
    $bs = chr(92);
    $cleanDir = rtrim(str_replace($bs, '/', $dir), '/');
    $cleanTemp = rtrim(str_replace($bs, '/', $tempDir), '/');
    if ($cleanDir === '' || $cleanTemp === '') {
        return;
    }
    if (!is_dir($cleanTemp) && !@mkdir($cleanTemp, 0775, true)) {
        return;
    }
    $regFile = $cleanTemp . '/ai0-roots.json';
    $list = is_file($regFile) ? (json_decode((string) file_get_contents($regFile), true) ?: []) : [];
    if (!is_array($list)) {
        $list = [];
    }
    if (!in_array($cleanDir, $list, true)) {
        $list[] = $cleanDir;
        sort($list, SORT_NATURAL);
        @file_put_contents($regFile, json_encode(array_values($list), JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES) . "\n", LOCK_EX);
    }
}

/**
 * Returns all existing declared project roots (those with .ai0root.json).
 *
 * @return array<int, array{path: string, label: string, icon: string}>
 */
/**
 * @param array<string, mixed>|null $data
 * @return array{path: string, label: string, icon: string}
 */
function ai0_format_root_entry(string $cleanDir, ?array $data): array
{
    $safeData = is_array($data) ? $data : [];
    $rawIcon = (string) ($safeData['icon'] ?? '');
    $isAsset = preg_match('/\.(svg|png|webp|jpg|jpeg|gif)$/i', $rawIcon) === 1;
    return [
        'path'  => $cleanDir,
        'label' => (string) ($safeData['label'] ?? basename($cleanDir) ?: $cleanDir),
        'icon'  => $isAsset ? '' : $rawIcon,
    ];
}

/** @return array<int, array{path: string, label: string, icon: string}> */
function ai0_list_declared_roots(string $tempDir, string $defaultRoot = ''): array
{
    $bs = chr(92);
    $regFile = rtrim(str_replace($bs, '/', $tempDir), '/') . '/ai0-roots.json';
    $raw = is_file($regFile) ? (json_decode((string) file_get_contents($regFile), true) ?: []) : [];
    $list = is_array($raw) ? $raw : [];
    if ($defaultRoot !== '' && is_dir($defaultRoot) && !in_array($defaultRoot, $list, true)) {
        $list[] = rtrim(str_replace($bs, '/', $defaultRoot), '/');
    }
    $cleanDefault = $defaultRoot !== '' ? rtrim(str_replace($bs, '/', $defaultRoot), '/') : '';
    $out = [];
    $validRegistry = [];
    $pruned = false;

    foreach (array_unique($list) as $dir) {
        if (!is_string($dir) || !is_dir($dir)) {
            $pruned = true;
            continue;
        }
        $cleanDir = rtrim(str_replace($bs, '/', $dir), '/');
        $data = ai0_dir_meta_read($cleanDir);
        $hasMarker = is_array($data) && !empty($data['is_project_root']);
        if (!$hasMarker && $cleanDir !== $cleanDefault) {
            $pruned = true;
            continue;
        }
        if ($hasMarker) {
            $validRegistry[] = $cleanDir;
        }
        $out[] = ai0_format_root_entry($cleanDir, $data);
    }

    if ($pruned && is_file($regFile) && is_writable($regFile)) {
        sort($validRegistry, SORT_NATURAL);
        @file_put_contents($regFile, json_encode(array_values(array_unique($validRegistry)), JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES) . "\n", LOCK_EX);
    }
    return $out;
}

/**
 * Formats an absolute path relative to the nearest .ai0root.json marker (e.g. 🏠/repo/app).
 *
 * @param array<string, mixed> $iconsCfg
 */
function ai0_autodetect_root_config(string $dir): array
{
    $host = strtolower((string) ($_SERVER['HTTP_HOST'] ?? ''));
    $isValet = str_ends_with($host, '.test') || str_contains($host, '.test:') || stripos($dir, 'valet') !== false;

    if ($isValet) {
        return [
            'icon'        => '🏠',
            'label'       => basename($dir) ?: 'Valet',
            'server_mode' => 'vhost',
            'tld'         => '.test',
            'base_url'    => '',
        ];
    }

    $scheme = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') ? 'https' : 'http';
    $baseUrl = $host !== '' ? ($scheme . '://' . $host) : 'http://localhost';

    return [
        'icon'        => '🏠',
        'label'       => basename($dir) ?: 'Local',
        'server_mode' => 'path',
        'tld'         => '',
        'base_url'    => $baseUrl,
    ];
}

/**
 * Writes or updates .ai0root.json atomically in $dir.
 *
 * @param array<string, mixed> $overrides
 */
function ai0_write_root_marker(string $dir, array $overrides = [], string $tempDir = ''): bool
{
    return ai0_dir_meta_write($dir, $overrides, $tempDir);
}