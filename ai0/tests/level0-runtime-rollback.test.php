<?php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    define('J0_EXEC', true);
}

$root = dirname(__DIR__, 2);
require_once $root . '/ai0/tools/patcher/patcher-runtime.php';
require_once $root . '/ai0/tools/patcher/patcher-rollback.php';

function l0b_assert(bool $cond, string $msg): void
{
    if (!$cond) {
        fwrite(STDERR, "FAIL: {$msg}\n");
        exit(1);
    }
}

// 1. Ai0Runtime shape and toggle orthogonality.
$phpCap = Ai0Runtime::probe('runtime.php');
l0b_assert($phpCap['enabled'] === true && $phpCap['status'] === 'active', 'runtime.php must probe active');
l0b_assert($phpCap['path'] !== '' && $phpCap['version'] !== '', 'runtime.php must report path and version');

Ai0Runtime::setEnabled('runtime.node', false);
$nodeOff = Ai0Runtime::probe('runtime.node');
l0b_assert($nodeOff['enabled'] === false && $nodeOff['status'] === 'unprobed', 'disabled capability must be unprobed');
l0b_assert(Ai0Runtime::activePath('runtime.node') === null, 'disabled capability must return null activePath');
Ai0Runtime::setEnabled('runtime.node', true);

$nodeOn = Ai0Runtime::probe('runtime.node');
l0b_assert(in_array($nodeOn['status'], ['active', 'missing', 'broken'], true), 'enabled node status must be valid');

// 2. PatcherRollback atomic directory MOVE restoration.
$tmp = rtrim(sys_get_temp_dir(), '/') . '/ai0_rb_dir_' . uniqid('', true);
$srcDir = $tmp . '/mod-a';
$dstDir = $tmp . '/mod-b';
mkdir($srcDir . '/sub', 0775, true);
file_put_contents($srcDir . '/p0010-main.php', "<?php\n// main\n");
file_put_contents($srcDir . '/sub/j0010-app.js', "'use strict';\n");

$rb = new PatcherRollback('test-dir-move');
$rb->capture($srcDir);
$rb->capture($dstDir);

rename($srcDir, $dstDir);
l0b_assert(!is_dir($srcDir) && is_dir($dstDir), 'directory moved before rollback');

$restored = $rb->restoreAll();
l0b_assert(count($restored) === 2, 'both src and dst records must restore');
l0b_assert(is_file($srcDir . '/p0010-main.php') && is_file($srcDir . '/sub/j0010-app.js'), 'source tree must be restored');
l0b_assert(!file_exists($dstDir), 'moved destination directory must be removed on rollback');

PatcherTmp::rmTree($tmp);
echo "OK: level0-runtime-rollback.test.php passed\n";