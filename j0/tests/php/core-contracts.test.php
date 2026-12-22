<?php
declare(strict_types=1);

define('J0_EXEC', true);

require_once dirname(__DIR__, 2) . '/api.php';

function j0_core_assert(bool $cond, string $msg): void
{
    if (!$cond) {
        fwrite(STDERR, "FAIL: {$msg}\n");
        exit(1);
    }
}

$tmp = rtrim(sys_get_temp_dir(), '/') . '/j0_core_test_' . uniqid('', true);
mkdir($tmp . '/a/b/c', 0775, true);
mkdir($tmp . '/src/0100-demo', 0775, true);

file_put_contents($tmp . '/j0.build.json', (string) json_encode([
    'tiers' => ['default' => 'public', 'order' => ['public', 'registered', 'plus']],
]));
file_put_contents($tmp . '/src/0100-demo/p0010-hello.php', "<?php\nif (!defined('J0_EXEC')) { exit; }\n");
file_put_contents($tmp . '/src/0100-demo/c0010-demo.css', "body { margin: 0; }\n");
file_put_contents($tmp . '/a/.DS_Store', '');

// 1. j0_closest lexical upward search and relative geometry.
$hit = j0_closest($tmp . '/a/b/c', ['j0.build.json'], 6);
j0_core_assert(is_array($hit) && $hit['root'] === str_replace(chr(92), '/', $tmp), 'j0_closest must locate root');
j0_core_assert($hit['up_rel'] === '../../../' && $hit['down_rel'] === 'a/b/c', 'j0_closest must compute up/down geometry');
j0_core_assert(j0_closest($tmp . '/a/b/c', ['nonexistent.flag'], 2) === null, 'j0_closest miss must return null');

// 2. Prefix taxonomy, APFS U+FE0F normalization, and OS junk purge classification.
$discardMeta = j0_classify_prefix("_\u{1F5D1}\u{FE0F}dead.php");
j0_core_assert($discardMeta['state'] === 'discard' && $discardMeta['purge_preselected'] === true, 'discard emoji must normalize');
$disabledMeta = j0_classify_prefix('_notes.md');
j0_core_assert($disabledMeta['state'] === 'disabled' && $disabledMeta['purge_preselected'] === false, 'single underscore must stay protected');
j0_core_assert(j0_match_os_junk('.DS_Store') === 'macOS', '.DS_Store must match macOS junk');
j0_core_assert(j0_match_os_junk('._icon') === 'AppleDouble', '._* wildcard must match AppleDouble junk');

// 3. Pure Cut j0_path(string $id, array $options = []), J0ApiFacade::path(), S(), and j0_path_to_web_url().
j0_locate_init($tmp);
$resolvedPhp = j0_api()->path('demo:p0010-hello.php', ['cache' => false]);
j0_core_assert(str_ends_with($resolvedPhp, '/src/0100-demo/p0010-hello.php'), 'facade path() must resolve modular PHP file');
j0_core_assert(j0_src('demo:p0010-hello.php', ['cache' => false]) === $resolvedPhp, 'j0_src(.php) must delegate to j0_path()');
j0_core_assert(str_contains(j0_src('missing-asset.css', ['cache' => false]), 'ERROR_ASSET_NOT_FOUND/missing-asset.css'), 'missing asset URL marker');
$_SERVER['DOCUMENT_ROOT'] = $tmp;
j0_core_assert(j0_path_to_web_url($tmp . '/src/0100-demo/c0010-demo.css') === '/src/0100-demo/c0010-demo.css', 'web URL mapping must resolve under DOCUMENT_ROOT');

// 4. Deterministic scan, exclude normalization, and tree signature invalidation.
$scanned = j0_scan_files($tmp . '/src', ['css'], ['_', '.'], [$tmp . '/src/0100-demo/c0010-demo.css']);
j0_core_assert($scanned === [], 'excludePaths must omit matching leaf');
$sig1 = j0_dir_signature($tmp . '/src');
file_put_contents($tmp . '/src/0100-demo/c0010-demo.css', "body { margin: 1px; }\n");
clearstatcache();
$sig2 = j0_dir_signature($tmp . '/src');
j0_core_assert($sig1 !== $sig2, 'j0_dir_signature must change when file size changes');

$iter = new RecursiveIteratorIterator(
    new RecursiveDirectoryIterator($tmp, FilesystemIterator::SKIP_DOTS),
    RecursiveIteratorIterator::CHILD_FIRST
);
foreach ($iter as $item) {
    $item->isDir() ? @rmdir($item->getPathname()) : @unlink($item->getPathname());
}
@rmdir($tmp);

echo "OK: core-contracts.test.php passed\n";