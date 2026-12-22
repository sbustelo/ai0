<?php
declare(strict_types=1);

// Test runner for the first-byte SSR path. Reads {"raw": "<cookie value as sent by the browser>", "map": {...}|null}
// from stdin and prints what the server renders.
define('J0_EXEC', true);
require __DIR__ . '/../../src/0100-vfs/p0010-vfs-ssr.php';

$input = json_decode((string) stream_get_contents(STDIN), true);
if (!is_array($input) || !is_string($input['raw'] ?? null)) {
    fwrite(STDERR, "expected {\"raw\": string, \"map\": object|null}\n");
    exit(2);
}

// PHP url-decodes a cookie value once when it fills $_COOKIE. j0_vfs_read_ui_cookie() then decodes it again.
$_COOKIE['j0_ui'] = urldecode($input['raw']);
$map = is_array($input['map'] ?? null) ? $input['map'] : [];

echo json_encode([
    'state' => j0_vfs_read_ui_cookie($map),
    'attr' => j0_vfs_ui_attr('theme', 'fallback', $map),
]);