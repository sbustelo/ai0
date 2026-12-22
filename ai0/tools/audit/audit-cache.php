<?php
// PATH: ai0/tools/audit/audit-cache.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

final class AuditCache
{
    private string $filePath;
    private int $ttlSeconds;
    private string $engineHash;
    /** @var array<string, array<string, mixed>> */
    private array $entries = [];
    private bool $dirty = false;

    public function __construct(string $tempDir, string $extraSalt = '', int $ttlSeconds = 604800)
    {
        $cleanTemp = rtrim(str_replace(chr(92), '/', $tempDir), '/');
        $this->filePath = $cleanTemp . '/_audit-state.json';
        $this->ttlSeconds = $ttlSeconds;
        $this->engineHash = self::computeEngineHash($extraSalt);
        $this->load();
    }

    private static function computeEngineHash(string $extraSalt): string
    {
        $parts = [$extraSalt];
        $ruleFiles = glob(__DIR__ . '/*.php') ?: [];
        sort($ruleFiles, SORT_STRING);
        foreach ($ruleFiles as $rf) {
            $parts[] = basename($rf) . ':' . (string) (@filemtime($rf) ?: 0) . ':' . (string) (@filesize($rf) ?: 0);
        }
        return sha1(implode('|', $parts));
    }

    private function load(): void
    {
        if (!is_file($this->filePath) || !is_readable($this->filePath)) {
            return;
        }
        $decoded = json_decode((string) @file_get_contents($this->filePath), true);
        if (!is_array($decoded) || (string) ($decoded['engine_hash'] ?? '') !== $this->engineHash) {
            $this->dirty = true;
            return;
        }
        if (isset($decoded['files']) && is_array($decoded['files'])) {
            $this->entries = $decoded['files'];
        }
    }

    /**
     * Returns cached entry if mtime matches and TTL has not expired, otherwise null (not_reviewed).
     *
     * @return array<string, mixed>|null
     */
    public function getValid(string $relPath, int $mtime): ?array
    {
        if (!isset($this->entries[$relPath]) || !is_array($this->entries[$relPath])) {
            return null;
        }
        $entry = $this->entries[$relPath];
        if ((int) ($entry['mtime'] ?? 0) !== $mtime) {
            return null;
        }
        $auditedAt = (int) ($entry['audited_at'] ?? 0);
        if ($this->ttlSeconds > 0 && (time() - $auditedAt) > $this->ttlSeconds) {
            return null;
        }
        return $entry;
    }

    /**
     * @param array<string, mixed> $result
     */
    /** @return array<string, mixed>|null */
    public function getPrevious(string $relPath): ?array
    {
        return (isset($this->entries[$relPath]) && is_array($this->entries[$relPath]))
            ? $this->entries[$relPath]
            : null;
    }

    public function put(string $relPath, int $mtime, array $result): void
    {
        $this->entries[$relPath] = [
            'mtime'      => $mtime,
            'audited_at' => time(),
            'status'     => (string) ($result['status'] ?? 'ok'),
            'code_lines' => (int) ($result['code_lines'] ?? 0),
            'waived'     => (int) ($result['waived'] ?? 0),
            'issues'     => is_array($result['issues'] ?? null) ? $result['issues'] : [],
        ];
        $this->dirty = true;
    }

    public function save(): bool
    {
        if (!$this->dirty) {
            return true;
        }
        $dir = dirname($this->filePath);
        if (!is_dir($dir) && !@mkdir($dir, 0775, true) && !is_dir($dir)) {
            return false;
        }
        ksort($this->entries, SORT_NATURAL);
        $payload = [
            'engine_hash' => $this->engineHash,
            'updated_at'  => date('c'),
            'files'       => $this->entries,
        ];
        $json = json_encode($payload, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE) . "\n";
        $tmp = $dir . '/.__audit_tmp_' . uniqid('', true);
        if (@file_put_contents($tmp, $json) === false || !@rename($tmp, $this->filePath)) {
            @unlink($tmp);
            return false;
        }
        $this->dirty = false;
        return true;
    }
}