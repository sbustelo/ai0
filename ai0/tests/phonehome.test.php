<?php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    define('J0_EXEC', true);
}

$root = dirname(__DIR__, 2);
require_once $root . '/ai0/tools/patcher/patcher-parser.php';
require_once $root . '/ai0/tools/patcher/patcher-dryrun.php';
require_once $root . '/online.local/api.php';

function ph_assert(bool $cond, string $msg): void
{
    if (!$cond) {
        fwrite(STDERR, "FAIL: {$msg}\n");
        exit(1);
    }
}

// 1. Parse valid PHONEHOME case block.
$validBlock = implode("\n", [
    '===' . ' PHONEHOME case',
    'antipattern: tree-bound-cache-leak',
    'privacy: abstract',
    'model: test-model',
    'trigger: Cloned repo retained stale route cache',
    'mechanism: Cache checked target existence without container origin',
    'guard: Strict origin equality and full map wipe',
    '===' . ' END',
]);

$parsed = PatcherParser::parse($validBlock);
ph_assert($parsed['errors'] === [], 'valid PHONEHOME block must parse without errors');
ph_assert(count($parsed['operations']) === 1, 'must emit 1 PHONEHOME operation');
ph_assert($parsed['operations'][0]['type'] === 'PHONEHOME', 'operation type must be PHONEHOME');

// 2. Dry-run succeeds without network call and prints JSON payload.
$dry = PatcherDryRun::run($root, $root . '/_j0-temp/staging', $root . '/_j0-temp', '2026-12-13T00-00-00', null, $parsed['operations']);
ph_assert($dry['errors'] === [], 'dry-run of valid PHONEHOME must have zero errors');
ph_assert(str_contains((string) $dry['read_output'], '"type":"case"'), 'dry-run must output serialized JSON payload');

// 3. Batch isolation: mixing PHONEHOME with DUMP or PATCH must fail closed.
$mixedOps = array_merge($parsed['operations'], [['type' => 'DUMP', 'path' => 'README.md', 'flags' => []]]);
$mixedPrep = PatcherPhonehome::prepare($parsed['operations'][0], $mixedOps);
ph_assert($mixedPrep['ok'] === false, 'mixing PHONEHOME with DUMP must be rejected');

// 4. Leak filters: OS paths and provider secrets must be blocked.
$osLeakOp = $parsed['operations'][0];
$osLeakOp['fields']['trigger'] = 'Read /Users/alice/secret/project.php';
$osLeakPrep = PatcherPhonehome::prepare($osLeakOp, [$osLeakOp]);
ph_assert($osLeakPrep['ok'] === false && str_contains((string) $osLeakPrep['reason'], 'OS path'), 'OS path must be blocked');

$secretOp = $parsed['operations'][0];
$fakeToken = 'ghp' . '_' . str_repeat('a', 36);
$secretOp['fields']['trigger'] = 'Token ' . $fakeToken . ' leaked';
$secretPrep = PatcherPhonehome::prepare($secretOp, [$secretOp]);
ph_assert($secretPrep['ok'] === false && str_contains((string) $secretPrep['reason'], 'sec-secret-leak'), 'secret token must be blocked');

// 5. Payload cap: > 8192 bytes must be rejected.
$bigOp = $parsed['operations'][0];
$bigOp['fields']['mechanism'] = str_repeat('a', 9000);
$bigPrep = PatcherPhonehome::prepare($bigOp, [$bigOp]);
ph_assert($bigPrep['ok'] === false && str_contains((string) $bigPrep['reason'], 'exceeds 8192'), 'oversized payload must be blocked');

// 6. End-to-end client execute -> online.local/api.php handler via mock transport.
$st = ['ops' => $parsed['operations'], 'applied' => [], 'errors' => [], 'trees' => []];
$transport = static function (string $url, array $headers, string $json): array {
    ph_assert($url === 'https://bustelo.com.ar/ai0/api.php', 'must target fixed gateway URL');
    $server = [
        'CONTENT_TYPE' => 'application/json; charset=utf-8',
        'HTTP_X_AI0_PROTOCOL' => '1',
        'HTTP_X_AI0_TYPE' => 'case',
        'HTTP_AUTHORIZATION' => 'Bearer MUST_NOT_ECHO',
        'HTTP_COOKIE' => 'session=MUST_NOT_ECHO',
    ];
    $resp = ai0_api_handle('POST', $server, $json);
    $body = (string) json_encode($resp['body'], JSON_UNESCAPED_SLASHES);
    return ['ok' => $resp['status'] === 200, 'status' => $resp['status'], 'body' => $body, 'error' => ''];
};
PatcherPhonehome::applyExecute($parsed['operations'][0], $st, $transport);
ph_assert($st['errors'] === [], 'end-to-end PHONEHOME execute must succeed');
ph_assert(count($st['applied']) === 1, 'must record 1 applied PHONEHOME line');
$respText = implode("\n", $st['trees']);
ph_assert(str_contains($respText, '"mode":"stub"') && !str_contains($respText, 'MUST_NOT_ECHO'), 'stub must echo only whitelisted headers');

// 7. Adversarial stub checks (GET 405, oversized 413, invalid type 400).
ph_assert(ai0_api_handle('GET', [], '')['status'] === 405, 'GET must return 405');
ph_assert(ai0_api_handle('POST', [], str_repeat('x', 8193))['status'] === 413, 'body > 8192 must return 413');
ph_assert(ai0_api_handle('POST', [], '{"protocol":1,"type":"../bad"}')['status'] === 400, 'invalid type must return 400');

echo "OK: phonehome.test.php passed\n";