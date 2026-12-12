<?php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    define('J0_EXEC', true);
}

require_once __DIR__ . '/bootstrap.php';

/** @param array<string, mixed> $body */
function save_sequences_respond(int $code, array $body): never
{
    http_response_code($code);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($body, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE) . "\n";
    exit;
}

/** @return array<string, mixed>|null */
function save_sequences_validate(mixed $decoded): ?array
{
    if (!is_array($decoded)) {
        return null;
    }
    if (!is_array($decoded['global_config'] ?? null) || !is_array($decoded['sequences'] ?? null)) {
        return null;
    }
    if ($decoded['sequences'] === []) {
        return null;
    }
    return $decoded;
}

function save_sequences_write_atomic(string $targetFile, string $json): bool
{
    $dir = dirname($targetFile);
    if (!is_dir($dir) && !@mkdir($dir, 0775, true) && !is_dir($dir)) {
        return false;
    }
    $tmp = $dir . '/.__seq_' . uniqid('', true);
    if (@file_put_contents($tmp, $json) === false || !@rename($tmp, $targetFile)) {
        @unlink($tmp);
        return false;
    }
    return true;
}

if (strtoupper((string) ($_SERVER['REQUEST_METHOD'] ?? 'GET')) !== 'POST') {
    save_sequences_respond(405, ['ok' => false, 'error' => 'Method not allowed']);
}

$raw = (string) file_get_contents('php://input');
$payload = json_decode($raw, true);
if (!is_array($payload)) {
    save_sequences_respond(400, ['ok' => false, 'error' => 'Invalid JSON request body']);
}

$baseHash = is_string($payload['baseHash'] ?? null) ? $payload['baseHash'] : '';
$force = ($payload['force'] ?? false) === true;
$validData = save_sequences_validate($payload['data'] ?? null);
if ($validData === null) {
    save_sequences_respond(400, ['ok' => false, 'error' => 'Invalid sequences payload']);
}

$outFile = APP_ROOT . '/data/sequences.json';
$diskHash = is_file($outFile) ? (string) sha1_file($outFile) : '';
if (!$force && $diskHash !== '' && $baseHash !== $diskHash) {
    save_sequences_respond(409, [
        'ok' => false,
        'conflict' => true,
        'error' => 'Conflict: data/sequences.json changed on disk',
        'diskHash' => $diskHash,
    ]);
}

$json = json_encode($validData, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE) . "\n";
if (!save_sequences_write_atomic($outFile, $json)) {
    save_sequences_respond(500, ['ok' => false, 'error' => 'Failed to write data/sequences.json']);
}

$staticHtml = APP_ROOT . '/index.html';
if (is_file($staticHtml)) {
    @unlink($staticHtml);
}

save_sequences_respond(200, [
    'ok' => true,
    'bytes' => strlen($json),
    'hash' => sha1($json),
]);