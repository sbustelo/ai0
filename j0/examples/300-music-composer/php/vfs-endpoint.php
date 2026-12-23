<?php
declare(strict_types=1);

// [2026-12-22 ai0-strategy] Jailed VFS remote HTTP entrypoint exposing songs:/ and training:/ via J0VfsFsStore.
define('J0_EXEC', true);
require_once __DIR__ . '/bootstrap.php';

if (!MC_HAS_J0 || !class_exists('J0VfsRemoteDispatcher')) {
    http_response_code(503);
    header('Content-Type: application/json; charset=utf-8');
    echo '{"ok":false,"error":{"code":"EUNSUPPORTED","message":"j0 VFS remote runtime unavailable."}}';
    exit;
}

function mc_ensure_vfs_dir(string $dir): string
{
    if (!is_dir($dir) && !mkdir($dir, 0775, true) && !is_dir($dir)) {
        throw new RuntimeException('Unable to initialize VFS directory.');
    }
    return $dir;
}

$songsDir = mc_ensure_vfs_dir(MC_APP_ROOT . '/data/songs');
$trainingDir = mc_ensure_vfs_dir(MC_APP_ROOT . '/data/training');

$dispatcher = new J0VfsRemoteDispatcher([
    'songs' => [
        'store'  => new J0VfsFsStore($songsDir),
        'access' => 'rw',
        'allow'  => ['/**'],
    ],
    'training' => [
        'store'  => new J0VfsFsStore($trainingDir),
        'access' => 'rw',
        'allow'  => ['/**'],
    ],
]);

$method = strtoupper((string) ($_SERVER['REQUEST_METHOD'] ?? 'GET'));
$contentType = (string) ($_SERVER['CONTENT_TYPE'] ?? '');
$rawInput = $method === 'GET' ? '' : (string) file_get_contents('php://input');
$reply = J0VfsRemoteHttp::handle($dispatcher, $method, $_GET, $contentType, $rawInput);

http_response_code((int) $reply['status']);
header('Content-Type: ' . $reply['contentType']);
echo $reply['body'];