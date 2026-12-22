<?php
declare(strict_types=1);

define('J0_EXEC', true);

require_once dirname(__DIR__, 2) . '/src/0100-vfs/p0010-vfs-ssr.php';
require_once dirname(__DIR__, 2) . '/src/0100-vfs--remote/p0100-vfs-remote.php';

$failures = [];

function j0_vfs_test_assert(bool $cond, string $label, array &$failures): void
{
    if (!$cond) {
        $failures[] = $label;
    }
}

// 1. SSR pure cookie parser
$parsed = j0_vfs_pure_parse_ui_cookie('t:d|l:es', [
    't' => ['key' => 'theme', 'values' => ['l' => 'light', 'd' => 'dark']],
    'l' => ['key' => 'lang'],
]);
j0_vfs_test_assert(($parsed['theme'] ?? '') === 'dark' && ($parsed['lang'] ?? '') === 'es', 'ssr_pure_parse_nominal', $failures);
j0_vfs_test_assert(j0_vfs_pure_parse_ui_cookie('invalid|:x') === [], 'ssr_pure_parse_invalid', $failures);

// 2. FsStore caps + deterministic MIME inference
$tmpRoot = sys_get_temp_dir() . '/j0-vfs-test-' . uniqid('', true);
mkdir($tmpRoot, 0775, true);
$store = new J0VfsFsStore($tmpRoot);
$caps = $store->caps();
j0_vfs_test_assert($caps['persistsMeta'] === false && $caps['persistsMime'] === false, 'fs_caps_honest', $failures);

$stJson = $store->write('/data.json', '{"a":1}');
$stBin = $store->write('/blob.bin', 'abc');
j0_vfs_test_assert($stJson['mime'] === 'application/json', 'fs_mime_json', $failures);
j0_vfs_test_assert($stBin['mime'] === 'application/octet-stream', 'fs_mime_fallback', $failures);

// 3. Persistent opId deduplication across dispatcher instances
$opFile = $tmpRoot . '-opcache.json';
$d1 = new J0VfsRemoteDispatcher(['files' => ['store' => $store, 'access' => 'rw']], $opFile);
$d2 = new J0VfsRemoteDispatcher(['files' => ['store' => $store, 'access' => 'rw']], $opFile);
$r1 = $d1->dispatch('write', ['channel' => 'files', 'path' => '/note.txt', 'opId' => 'op-100'], 'first');
$r2 = $d2->dispatch('write', ['channel' => 'files', 'path' => '/note.txt', 'opId' => 'op-100'], 'second-ignored');
j0_vfs_test_assert($r1['data']['rev'] === $r2['data']['rev'], 'opcache_dedupe_rev', $failures);
j0_vfs_test_assert(file_get_contents($tmpRoot . '/note.txt') === 'first', 'opcache_dedupe_disk', $failures);

// Cleanup
@unlink($tmpRoot . '/data.json');
@unlink($tmpRoot . '/blob.bin');
@unlink($tmpRoot . '/note.txt');
@rmdir($tmpRoot);
@unlink($opFile);
@unlink($opFile . '.lock');

if ($failures !== []) {
    fwrite(STDERR, "FAIL vfs-remote-contracts: " . implode(', ', $failures) . "\n");
    exit(1);
}

echo "PASS vfs-remote-contracts\n";