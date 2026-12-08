<?php
// PATH: ai0/tools/patcher/patcher-rollback.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

require_once __DIR__ . '/patcher-tmp.php';

final class PatcherRollback
{
    private string $snapDir;
    /** @var array<string, array{existed: bool, snap: string}> */
    private array $records = [];

    public function __construct(string $batchId)
    {
        $safe = preg_replace('/[^a-zA-Z0-9_-]/', '_', $batchId) ?: 'batch';
        $this->snapDir = PatcherTmp::path('rollback/' . $safe . '_' . uniqid('', true));
    }

    public function capture(string $absPath): void
    {
        if (isset($this->records[$absPath])) {
            return;
        }
        if (!is_file($absPath)) {
            $this->records[$absPath] = ['existed' => false, 'snap' => ''];
            return;
        }
        $snap = $this->snapDir . '/' . sha1($absPath) . '.bak';
        @copy($absPath, $snap);
        $this->records[$absPath] = ['existed' => true, 'snap' => $snap];
    }

    /** @return array<int, string> */
    public function restoreAll(): array
    {
        $restored = [];
        foreach (array_reverse($this->records, true) as $absPath => $rec) {
            if (self::restoreOne($absPath, $rec)) {
                $restored[] = $absPath;
            }
        }
        $this->cleanup();
        return $restored;
    }

    /** @param array{existed: bool, snap: string} $rec */
    private static function restoreOne(string $absPath, array $rec): bool
    {
        if (!$rec['existed']) {
            if (!is_file($absPath)) {
                return false;
            }
            @unlink($absPath);
            self::invalidate($absPath);
            return true;
        }
        if ($rec['snap'] === '' || !is_file($rec['snap'])) {
            return false;
        }
        $dir = dirname($absPath);
        if (!is_dir($dir)) {
            @mkdir($dir, 0775, true);
        }
        @copy($rec['snap'], $absPath);
        self::invalidate($absPath);
        return true;
    }

    public function cleanup(): void
    {
        PatcherTmp::rmTree($this->snapDir);
        $this->records = [];
    }

    private static function invalidate(string $absPath): void
    {
        clearstatcache(true, $absPath);
        if (str_ends_with(strtolower($absPath), '.php') && function_exists('opcache_invalidate')) {
            @opcache_invalidate($absPath, true);
        }
    }
}