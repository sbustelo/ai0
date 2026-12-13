<?php
declare(strict_types=1);

define('J0_EXEC', true);
require __DIR__ . '/../../src/0100-vfs--remote/p0100-vfs-remote.php';

$in = json_decode((string) stream_get_contents(STDIN), true);
if (!is_array($in) || !is_string($in['root'] ?? null)) {
    fwrite(STDERR, "expected JSON payload with root\n");
    exit(2);
}

$root = $in['root'];
$jsonFile = $root . '/sequences.json';
$dispatcher = new J0VfsRemoteDispatcher([
    'files' => ['store' => new J0VfsFsStore($root), 'access' => 'rw', 'allow' => ['/allowed/**', '/single.txt']],
    'ro' => ['store' => new J0VfsFsStore($root), 'access' => 'r', 'allow' => ['/**']],
    'seq' => ['store' => new J0VfsJsonFileStore($jsonFile, 'sequences.json'), 'access' => 'rw', 'allow' => ['/sequences.json']],
]);

$auth = static function (array $args): array {
    if (($args['csrf'] ?? '') !== 'valid-csrf') {
        throw new J0VfsRemoteException('EPERM', 'Invalid CSRF token.', '', null, 401);
    }
    return $args;
};

$results = [];
foreach (($in['requests'] ?? []) as $req) {
    $rawBody = base64_decode((string) ($req['bodyBase64'] ?? ''), true);
    $res = J0VfsRemoteHttp::handle(
        $dispatcher,
        (string) ($req['method'] ?? 'GET'),
        is_array($req['query'] ?? null) ? $req['query'] : [],
        (string) ($req['contentType'] ?? ''),
        $rawBody === false ? '' : $rawBody,
        $auth
    );
    $res['bodyBase64'] = base64_encode($res['body']);
    unset($res['body']);
    $results[] = $res;
}

echo json_encode(['results' => $results], JSON_UNESCAPED_SLASHES);