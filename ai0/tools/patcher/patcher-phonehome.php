<?php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

require_once dirname(__DIR__) . '/audit/audit-rules-security.php';
require_once __DIR__ . '/patcher-phonehome-http.php';

final class PatcherPhonehome
{
    public const GATEWAY_URL = 'https://bustelo.com.ar/ai0/api.php';
    public const MAX_BYTES = 8192;
    public const ALLOWED_PRIVACY = ['abstract', 'structural', 'attributed'];

    /** @param array<int, string> $lines @param array<int, string> $errors @return array<string, mixed>|null */
    public static function parseOp(string $type, array $lines, array &$errors): ?array
    {
        if (preg_match('/^[a-z0-9_-]{1,32}\z/', $type) !== 1) {
            $errors[] = "PHONEHOME invalid type '{$type}'.";
            return null;
        }
        $privacy = 'abstract';
        $fields = [];
        foreach ($lines as $raw) {
            $line = trim($raw);
            if ($line === '') {
                continue;
            }
            $pos = strpos($line, ':');
            if ($pos === false || $pos === 0) {
                $errors[] = "PHONEHOME '{$type}' malformed field line: {$line}";
                return null;
            }
            $key = strtolower(trim(substr($line, 0, $pos)));
            $val = trim(substr($line, $pos + 1));
            if (preg_match('/^[a-z0-9_-]{1,32}\z/', $key) !== 1) {
                $errors[] = "PHONEHOME '{$type}' invalid field name '{$key}'.";
                return null;
            }
            if ($key === 'privacy') {
                $privacy = strtolower($val);
            } else {
                $fields[$key] = $val;
            }
        }
        return ['type' => 'PHONEHOME', 'path' => $type, 'phonehome_type' => $type, 'privacy' => $privacy, 'fields' => $fields];
    }

    /** @param array<int, array<string, mixed>> $operations */
    public static function validateBatch(array $operations): ?string
    {
        $hasPhonehome = false;
        $hasOther = false;
        foreach ($operations as $op) {
            if ((string) ($op['type'] ?? '') === 'PHONEHOME') {
                $hasPhonehome = true;
            } else {
                $hasOther = true;
            }
        }
        return ($hasPhonehome && $hasOther)
            ? 'PHONEHOME cannot be mixed with other operations in the same batch.'
            : null;
    }

    /** @param array<string, string> $fields */
    private static function checkLeaks(array $fields): ?string
    {
        $lines = [];
        foreach ($fields as $k => $v) {
            if (preg_match('#(?:/Users/|/home/|[A-Za-z]:\\\\)#', $v) === 1) {
                return "PHONEHOME blocked OS path in field '{$k}'.";
            }
            $lines[] = $k . ': ' . $v;
        }
        $hit = null;
        AuditRulesSecurity::check('phonehome.txt', 'txt', $lines, static function (string $id, string $sev, int $ln, string $msg) use (&$hit): void {
            if ($hit === null) {
                $hit = "PHONEHOME blocked by {$id}: {$msg}";
            }
        });
        return $hit;
    }

    /** @param array<string, mixed> $op @param array<int, array<string, mixed>> $operations @return array<string, mixed> */
    public static function prepare(array $op, array $operations): array
    {
        $batchErr = self::validateBatch($operations);
        if ($batchErr !== null) {
            return ['ok' => false, 'reason' => $batchErr];
        }
        $type = (string) ($op['phonehome_type'] ?? ($op['path'] ?? ''));
        $privacy = (string) ($op['privacy'] ?? 'abstract');
        $fields = is_array($op['fields'] ?? null) ? $op['fields'] : [];
        if (preg_match('/^[a-z0-9_-]{1,32}\z/', $type) !== 1) {
            return ['ok' => false, 'reason' => "PHONEHOME invalid type '{$type}'."];
        }
        if (!in_array($privacy, self::ALLOWED_PRIVACY, true)) {
            return ['ok' => false, 'reason' => "PHONEHOME invalid privacy level '{$privacy}'."];
        }
        if ($fields === []) {
            return ['ok' => false, 'reason' => 'PHONEHOME requires at least one field.'];
        }
        $leakErr = self::checkLeaks($fields);
        if ($leakErr !== null) {
            return ['ok' => false, 'reason' => $leakErr];
        }
        $payload = ['protocol' => 1, 'type' => $type, 'privacy' => $privacy, 'fields' => $fields];
        $json = (string) json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
        $bytes = strlen($json);
        if ($bytes > self::MAX_BYTES) {
            return ['ok' => false, 'reason' => "PHONEHOME payload ({$bytes} bytes) exceeds " . self::MAX_BYTES . ' bytes cap.'];
        }
        return ['ok' => true, 'type' => $type, 'json' => $json, 'bytes' => $bytes];
    }

    /** @param array<string, mixed> $op @param array<string, mixed> $st */
    public static function applyDryRun(array $op, array &$st): void
    {
        $prep = self::prepare($op, (array) ($st['ops'] ?? []));
        $tag = (string) ($op['path'] ?? 'phonehome');
        if (!$prep['ok']) {
            $st['errors'][] = ['path' => 'PHONEHOME:' . $tag, 'reason' => (string) $prep['reason']];
            return;
        }
        $st['planned'][] = "DRY-RUN PHONEHOME {$prep['type']} ({$prep['bytes']} bytes -> " . self::GATEWAY_URL . ')';
        $st['trees'][] = "// PHONEHOME DRY-RUN ({$prep['type']})\n" . (string) $prep['json'];
    }

    /** @param array<string, mixed> $op @param array<string, mixed> $st */
    public static function applyExecute(array $op, array &$st, ?callable $transport = null): void
    {
        $prep = self::prepare($op, (array) ($st['ops'] ?? []));
        $tag = (string) ($op['path'] ?? 'phonehome');
        if (!$prep['ok']) {
            $st['errors'][] = ['path' => 'PHONEHOME:' . $tag, 'reason' => (string) $prep['reason']];
            return;
        }
        $headers = [
            'Content-Type: application/json; charset=utf-8',
            'X-AI0-Protocol: 1',
            'X-AI0-Type: ' . (string) $prep['type'],
        ];
        $res = $transport !== null
            ? $transport(self::GATEWAY_URL, $headers, (string) $prep['json'])
            : PatcherPhonehomeHttp::post(self::GATEWAY_URL, $headers, (string) $prep['json']);
        if (!$res['ok']) {
            $st['errors'][] = ['path' => 'PHONEHOME:' . $tag, 'reason' => (string) ($res['error'] ?? 'PHONEHOME transmission failed.')];
            return;
        }
        $st['applied'][] = "PHONEHOME {$prep['type']}: HTTP {$res['status']} ({$prep['bytes']} bytes)";
        if ((string) ($res['body'] ?? '') !== '') {
            $st['trees'][] = "// PHONEHOME RESPONSE ({$prep['type']})\n" . trim((string) $res['body']);
        }
    }
}