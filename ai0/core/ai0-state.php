<?php
// PATH: ai0/core/ai0-state.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

/**
 * @param array<string, mixed> $ctx
 * @return array<string, mixed>
 */
function ai0_get_state(array $ctx): array
{
    $stateFile = rtrim((string) $ctx['temp_dir'], '/') . '/ai0-state.json';
    $defaults = ['debug' => false];
    if (!is_file($stateFile)) {
        return $defaults;
    }
    $decoded = json_decode((string) file_get_contents($stateFile), true);
    if (!is_array($decoded)) {
        return $defaults;
    }
    return array_merge($defaults, $decoded);
}

/**
 * @param array<string, mixed> $ctx
 * @param array<string, mixed> $state
 */
function ai0_save_state(array $ctx, array $state): bool
{
    $tempDir = rtrim((string) $ctx['temp_dir'], '/');
    if (!is_dir($tempDir) && !mkdir($tempDir, 0775, true) && !is_dir($tempDir)) {
        return false;
    }
    $stateFile = $tempDir . '/ai0-state.json';
    $json = json_encode($state, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES);
    $tmp = $tempDir . '/.__state_' . uniqid('', true) . '.tmp';
    if (file_put_contents($tmp, (string) $json, LOCK_EX) === false) {
        @unlink($tmp);
        return false;
    }
    if (!rename($tmp, $stateFile)) {
        @unlink($tmp);
        return false;
    }
    return true;
}

/** @param array<string, mixed> $ctx */
function ai0_is_simulate_core(array $ctx): bool
{
    if (defined('J0_SIMULATE_CORE')) {
        return (bool) J0_SIMULATE_CORE;
    }
    $state = ai0_get_state($ctx);
    $sim = (bool) ($state['simulate_core'] ?? false);
    define('J0_SIMULATE_CORE', $sim);
    return $sim;
}

/**
 * Updates and persists the active Project Root in <temp_dir>/ai0-state.json and declared roots registry.
 *
 * @param array<string, mixed> $ctx
 */
function ai0_set_project_root(array &$ctx, string $newRoot): bool
{
    $bs = chr(92);
    $clean = rtrim(str_replace($bs, '/', trim($newRoot)), '/');
    if ($clean === '') {
        $clean = '/';
    }
    if (str_contains($clean, '..') || !is_dir($clean)) {
        return false;
    }
    $state = ai0_get_state($ctx);
    $state['project_root'] = $clean;
    $ok = ai0_save_state($ctx, $state);
    if ($ok) {
        $ctx['project_root'] = $clean;
        ai0_write_root_marker($clean, ['is_project_root' => true], (string) ($ctx['temp_dir'] ?? ''));
    }
    return $ok;
}

/**
 * Creates a full project ZIP snapshot prefixed with _📦 (mechanical backup/archive).
 *
 * @return array{ok: bool, file: string, message: string}
 */
/** @param array<int, string> $ignoreDirs */
function ai0_build_zip_archive(string $rootClean, string $zipPath, string $baseZip, array $ignoreDirs, string $boxPrefix): array
{
    $zip = new ZipArchive();
    if ($zip->open($zipPath, ZipArchive::CREATE | ZipArchive::OVERWRITE) !== true) {
        return ['ok' => false, 'file' => '', 'message' => 'Failed to initialize ZipArchive.'];
    }
    $iter = new RecursiveIteratorIterator(
        new RecursiveDirectoryIterator($rootClean, FilesystemIterator::SKIP_DOTS),
        RecursiveIteratorIterator::LEAVES_ONLY
    );
    $baseLen = strlen($rootClean) + 1;
    /** @var SplFileInfo $file */
    foreach ($iter as $file) {
        if (!$file->isFile()) {
            continue;
        }
        $abs = $file->getPathname();
        $rel = substr($abs, $baseLen);
        $base = basename($rel);
        $skipZip = str_ends_with(strtolower($base), '.zip') && str_starts_with($base, $boxPrefix);
        if (!in_array(explode('/', $rel)[0], $ignoreDirs, true) && !$skipZip) {
            $zip->addFile($abs, $rel);
        }
    }
    $zip->close();
    return ['ok' => true, 'file' => $baseZip, 'message' => "Snapshot created: {$baseZip}"];
}

function ai0_create_zip_snapshot(string $projectRoot): array
{
    $rootClean = rtrim($projectRoot, '/');
    $projectName = basename($rootClean) ?: 'project';
    $stamp = date('Y m d Hi');
    $boxPrefix = "_\u{1F4E6}";
    $baseZip = "{$boxPrefix}{$projectName} {$stamp}.zip";
    $zipPath = $rootClean . '/' . $baseZip;

    $counter = 1;
    while (file_exists($zipPath)) {
        $baseZip = "{$boxPrefix}{$projectName} {$stamp} {$counter}.zip";
        $zipPath = $rootClean . '/' . $baseZip;
        $counter++;
    }

    $ignoreDirs = ['.git', 'node_modules', 'vendor'];

    if (!class_exists('ZipArchive')) {
        return ['ok' => false, 'file' => '', 'message' => 'ZipArchive extension is not available.'];
    }
    return ai0_build_zip_archive($rootClean, $zipPath, $baseZip, $ignoreDirs, $boxPrefix);
}