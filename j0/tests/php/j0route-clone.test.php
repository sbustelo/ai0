<?php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    define('J0_EXEC', true);
}

require_once __DIR__ . '/../../core/j0-locate-root.php';

function j0route_test_fail(string $msg): never
{
    fwrite(STDERR, "FAIL: " . $msg . "\n");
    exit(1);
}

function j0route_test_assert(bool $cond, string $msg): void
{
    if (!$cond) {
        j0route_test_fail($msg);
    }
}

function j0route_test_cleanup(string $dir): void
{
    if (!is_dir($dir)) {
        return;
    }
    foreach (['.j0route.php', 'dummy.txt'] as $name) {
        $file = $dir . '/' . $name;
        if (is_file($file)) {
            @unlink($file);
        }
    }
    @rmdir($dir);
}

$base = rtrim(sys_get_temp_dir(), '/') . '/j0route_clone_' . uniqid('', true);
$dirA = $base . '_A';
$dirB = $base . '_B';
mkdir($dirA, 0775, true);
mkdir($dirB, 0775, true);

try {
    $dummyA = $dirA . '/dummy.txt';
    file_put_contents($dummyA, 'ok');

    // 1. Warm cache in dirA with a secondary asset key.
    j0_locate_init($dirA);
    j0route_test_assert(
        j0_route_cache_write(['asset:stale' => $dummyA]),
        'cache write in dirA must succeed'
    );
    $routeA = $dirA . '/.j0route.php';
    $routeB = $dirB . '/.j0route.php';
    j0route_test_assert(is_file($routeA), 'dirA .j0route.php must exist');

    // 2. Clone .j0route.php into dirB while dirA stays intact on disk.
    copy($routeA, $routeB);
    if (function_exists('opcache_invalidate')) {
        @opcache_invalidate($routeB, true);
    }
    j0_locate_init($dirB);
    $readClone = j0_route_cache_read();
    j0route_test_assert($readClone === [], 'cloned cache with dirA origin must wipe all routes in dirB');

    // 3. Reject legacy cache missing __j0_origin__.
    file_put_contents($routeB, "<?php return ['asset:legacy' => " . var_export($dummyA, true) . "];\n");
    if (function_exists('opcache_invalidate')) {
        @opcache_invalidate($routeB, true);
    }
    j0_locate_init($dirB);
    $readLegacy = j0_route_cache_read();
    j0route_test_assert($readLegacy === [], 'cache without __j0_origin__ must wipe all routes');

    // 4. Fresh write in dirB must seal dirB origin and read back cleanly.
    j0route_test_assert(
        j0_route_cache_write(['asset:fresh' => $dirB . '/local.txt']),
        'fresh write in dirB must succeed'
    );
    j0_locate_init($dirB);
    $readFresh = j0_route_cache_read();
    j0route_test_assert(
        ($readFresh['__j0_origin__'] ?? null) === $dirB && ($readFresh['asset:fresh'] ?? null) === $dirB . '/local.txt',
        'fresh dirB cache must hit with matching origin'
    );
} finally {
    j0route_test_cleanup($dirA);
    j0route_test_cleanup($dirB);
}

echo "OK: j0route-clone.test.php passed\n";