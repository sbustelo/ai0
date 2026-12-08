<?php
// PATH: ai0/core/ai0-dir-meta.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

/**
 * Finds the hidden .<hashid>.metadata.json file inside a directory.
 */
function ai0_dir_meta_find_file(string $dir): ?string
{
    $bs = chr(92);
    $cleanDir = rtrim(str_replace($bs, '/', $dir), '/');
    if ($cleanDir === '' || !is_dir($cleanDir)) {
        return null;
    }
    $entries = @scandir($cleanDir);
    if (!is_array($entries)) {
        return null;
    }
    foreach ($entries as $entry) {
        if (preg_match('/^\.[0-9a-f]{8,16}\.metadata\.json\z/i', $entry) === 1) {
            $candidate = $cleanDir . '/' . $entry;
            if (is_file($candidate)) {
                return $candidate;
            }
        }
    }
    return null;
}

/**
 * Reads and decodes .<hashid>.metadata.json for a directory.
 *
 * @return array<string, mixed>|null
 */
function ai0_dir_meta_read(string $dir, ?string $knownFile = null): ?array
{
    $file = ($knownFile !== null && $knownFile !== '') ? $knownFile : ai0_dir_meta_find_file($dir);
    if ($file === null || !is_file($file) || !is_readable($file)) {
        return null;
    }
    $decoded = json_decode((string) @file_get_contents($file), true);
    return is_array($decoded) ? $decoded : null;
}

/**
 * Removes empty, false, null, or default keys so metadata stays minimal.
 *
 * @param array<string, mixed> $data
 * @return array<string, mixed>
 */
function ai0_dir_meta_prune(array $data): array
{
    $isRoot = !empty($data['is_project_root']);
    if (!$isRoot) {
        unset($data['is_project_root'], $data['label'], $data['server_mode'], $data['tld'], $data['base_url']);
    }

    $out = [];
    foreach ($data as $k => $v) {
        if ($v === null || $v === false || $v === '' || $v === []) {
            continue;
        }
        $out[$k] = $v;
    }
    return $out;
}

/**
 * Returns true if metadata contains at least one content key beyond identity fields.
 *
 * @param array<string, mixed> $data
 */
function ai0_dir_meta_has_content(array $data): bool
{
    static $identityKeys = ['id' => true, 'last_path' => true, 'last_inode' => true];
    foreach (array_keys($data) as $k) {
        if (!isset($identityKeys[$k])) {
            return true;
        }
    }
    return false;
}

/**
 * Writes or updates .<hashid>.metadata.json atomically with spartan keys and copy self-healing.
 *
 * @param array<string, mixed> $overrides
 */
/** @param array<string, mixed> $existing */
function ai0_dir_meta_resolve_id(array $existing, string $cleanDir, int $inodeInt): string
{
    $rawId = isset($existing['id']) && is_string($existing['id']) ? $existing['id'] : '';
    $id = preg_match('/^[0-9a-f]{8,16}\z/i', $rawId) === 1 ? strtolower($rawId) : '';
    $prevPath = isset($existing['last_path']) && is_string($existing['last_path']) ? $existing['last_path'] : '';
    $prevInode = isset($existing['last_inode']) && is_int($existing['last_inode']) ? $existing['last_inode'] : 0;
    $isCopied = $id !== '' && $prevPath !== '' && $prevInode > 0 && $inodeInt > 0
        && $prevPath !== $cleanDir && $prevInode !== $inodeInt;
    if ($id === '' || $isCopied) {
        return bin2hex(random_bytes(4));
    }
    return $id;
}

/** @param array<string, mixed> $payload */
function ai0_dir_meta_persist_file(string $cleanDir, string $id, array $payload, ?string $existingFile): bool
{
    $targetFile = $cleanDir . '/.' . $id . '.metadata.json';
    $json = json_encode($payload, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE) . "\n";
    $tmp = $cleanDir . '/.__ai0meta_' . uniqid('', true);
    if (@file_put_contents($tmp, $json) === false || !@rename($tmp, $targetFile)) {
        @unlink($tmp);
        return false;
    }
    if ($existingFile !== null && $existingFile !== $targetFile && is_file($existingFile)) {
        @unlink($existingFile);
    }
    return true;
}

/** @param array<string, mixed> $overrides */
function ai0_dir_meta_write(string $dir, array $overrides = [], string $tempDir = ''): bool
{
    $cleanDir = rtrim(str_replace(chr(92), '/', $dir), '/');
    if ($cleanDir === '' || !is_dir($cleanDir) || !is_writable($cleanDir)) {
        return false;
    }
    $existingFile = ai0_dir_meta_find_file($cleanDir);
    $existing = $existingFile !== null ? (ai0_dir_meta_read($cleanDir, $existingFile) ?? []) : [];
    $curInode = @fileinode($cleanDir);
    $inodeInt = is_int($curInode) ? $curInode : 0;
    $id = ai0_dir_meta_resolve_id($existing, $cleanDir, $inodeInt);

    $merged = array_merge($existing, $overrides);
    if (!empty($merged['is_project_root']) && empty($merged['server_mode']) && function_exists('ai0_autodetect_root_config')) {
        $auto = ai0_autodetect_root_config($cleanDir);
        unset($auto['icon']);
        $merged = array_merge($auto, $merged);
    }
    $pruned = ai0_dir_meta_prune($merged);
    if (!ai0_dir_meta_has_content($pruned)) {
        if ($existingFile !== null && is_file($existingFile)) {
            @unlink($existingFile);
        }
        return true;
    }
    $head = ['id' => $id, 'last_path' => $cleanDir, 'last_inode' => $inodeInt];
    $payload = array_merge($head, $pruned, $head);
    if (!ai0_dir_meta_persist_file($cleanDir, $id, $payload, $existingFile)) {
        return false;
    }
    $fallbackRoot = isset($GLOBALS['ai0_context']['root']) ? rtrim((string) $GLOBALS['ai0_context']['root'], '/') : '';
    $regTemp = $tempDir !== '' ? $tempDir : ($fallbackRoot !== '' ? ($fallbackRoot . '/_j0-temp') : '');
    if (!empty($payload['is_project_root']) && $regTemp !== '' && function_exists('ai0_register_declared_root')) {
        ai0_register_declared_root($cleanDir, $regTemp);
    }
    return true;
}