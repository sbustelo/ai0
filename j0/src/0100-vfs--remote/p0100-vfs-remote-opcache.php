<?php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

final class J0VfsRemoteOpCache
{
    private ?string $file;
    private int $ttl;
    private int $maxEntries;
    /** @var array<string, array{ts: int, res: array}> */
    private array $mem = [];

    public function __construct(?string $file = null, int $ttlSeconds = 600, int $maxEntries = 500)
    {
        $this->file = ($file !== null && $file !== '') ? $file : null;
        $this->ttl = max(1, $ttlSeconds);
        $this->maxEntries = max(1, $maxEntries);
    }

    /**
     * @param array<string, array{ts: int, res: array}> $entries
     * @return array<string, array{ts: int, res: array}>
     */
    public static function purePrune(array $entries, int $now, int $ttl, int $maxEntries): array
    {
        // @j0:pure
        $out = [];
        foreach ($entries as $id => $row) {
            if (!is_array($row) || !isset($row['ts'], $row['res']) || !is_int($row['ts']) || !is_array($row['res'])) {
                continue;
            }
            if (($now - $row['ts']) <= $ttl) {
                $out[(string) $id] = $row;
            }
        }
        if (count($out) > $maxEntries) {
            $out = array_slice($out, -$maxEntries, null, true);
        }
        return $out;
    }

    public function get(string $opId): ?array
    {
        // @j0:io
        if ($opId === '') {
            return null;
        }
        $now = time();
        if ($this->file === null) {
            $this->mem = self::purePrune($this->mem, $now, $this->ttl, $this->maxEntries);
            return $this->mem[$opId]['res'] ?? null;
        }
        return $this->withLock(function () use ($opId, $now): ?array {
            $entries = self::purePrune($this->readFile(), $now, $this->ttl, $this->maxEntries);
            return $entries[$opId]['res'] ?? null;
        });
    }

    public function set(string $opId, array $result): void
    {
        // @j0:io
        if ($opId === '') {
            return;
        }
        $now = time();
        if ($this->file === null) {
            $this->mem[$opId] = ['ts' => $now, 'res' => $result];
            $this->mem = self::purePrune($this->mem, $now, $this->ttl, $this->maxEntries);
            return;
        }
        $this->withLock(function () use ($opId, $result, $now): void {
            $entries = self::purePrune($this->readFile(), $now, $this->ttl, $this->maxEntries);
            $entries[$opId] = ['ts' => $now, 'res' => $result];
            $entries = self::purePrune($entries, $now, $this->ttl, $this->maxEntries);
            $this->writeFileAtomic($entries);
        });
    }

    /** @return array<string, array{ts: int, res: array}> */
    private function readFile(): array
    {
        if ($this->file === null || !is_file($this->file)) {
            return [];
        }
        $raw = @file_get_contents($this->file);
        if (!is_string($raw) || $raw === '') {
            return [];
        }
        $decoded = json_decode($raw, true);
        return is_array($decoded) ? $decoded : [];
    }

    /** @param array<string, array{ts: int, res: array}> $entries */
    private function writeFileAtomic(array $entries): void
    {
        if ($this->file === null) {
            return;
        }
        $dir = dirname($this->file);
        if (!is_dir($dir) && !@mkdir($dir, 0775, true) && !is_dir($dir)) {
            return;
        }
        $tmp = @tempnam($dir, '.j0op-');
        $json = json_encode($entries, JSON_UNESCAPED_SLASHES);
        if (!is_string($tmp) || !is_string($json)) {
            return;
        }
        if (@file_put_contents($tmp, $json) === false || !@rename($tmp, $this->file)) {
            @unlink($tmp);
        }
    }

    private function withLock(callable $fn): mixed
    {
        $lockFile = $this->file . '.lock';
        $dir = dirname($lockFile);
        if (!is_dir($dir) && !@mkdir($dir, 0775, true) && !is_dir($dir)) {
            return $fn();
        }
        $fp = @fopen($lockFile, 'c');
        if (!is_resource($fp)) {
            return $fn();
        }
        try {
            @flock($fp, LOCK_EX);
            return $fn();
        } finally {
            @flock($fp, LOCK_UN);
            fclose($fp);
        }
    }
}