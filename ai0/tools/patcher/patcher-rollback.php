<?php
// PATH: ai0/tools/patcher/patcher-rollback.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

require_once __DIR__ . '/patcher-tmp.php';
require_once __DIR__ . '/patcher-fs-util.php';

final class PatcherRollback
{
    private string $snapDir;
    /** @var array<string, array{kind: string, snap: string}> */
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
        if (is_file($absPath)) {
            $snap = $this->snapDir . '/' . sha1($absPath) . '.bak';
            @copy($absPath, $snap);
            $this->records[$absPath] = ['kind' => 'file', 'snap' => $snap];
            return;
        }
        if (is_dir($absPath) && !is_link($absPath)) {
            $snap = $this->snapDir . '/' . sha1($absPath) . '.dir';
            self::copyTree($absPath, $snap);
            $this->records[$absPath] = ['kind' => 'dir', 'snap' => $snap];
            return;
        }
        $this->records[$absPath] = ['kind' => 'none', 'snap' => ''];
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
    /** @param array{kind: string, snap: string} $rec */
    private static function restoreOne(string $absPath, array $rec): bool
    {
        if ($rec['kind'] === 'none') {
            return self::removePresent($absPath);
        }
        if ($rec['kind'] === 'dir') {
            if ($rec['snap'] === '' || !is_dir($rec['snap'])) {
                return false;
            }
            self::removePresent($absPath);
            self::copyTree($rec['snap'], $absPath);
            return true;
        }
        if ($rec['snap'] === '' || !is_file($rec['snap'])) {
            return false;
        }
        if (is_dir($absPath) && !is_link($absPath)) {
            PatcherTmp::rmTree($absPath);
        }
        $dir = dirname($absPath);
        if (!is_dir($dir)) {
            @mkdir($dir, 0775, true);
        }
        @copy($rec['snap'], $absPath);
        self::invalidate($absPath);
        return true;
    }

    private static function removePresent(string $absPath): bool
    {
        if (is_dir($absPath) && !is_link($absPath)) {
            PatcherTmp::rmTree($absPath);
            return true;
        }
        if (is_file($absPath) || is_link($absPath)) {
            @unlink($absPath);
            self::invalidate($absPath);
            return true;
        }
        return false;
    }

    private static function copyTree(string $src, string $dst): void
    {
        if (!is_dir($dst)) {
            @mkdir($dst, 0775, true);
        }
        $entries = @scandir($src);
        if (!is_array($entries)) {
            return;
        }
        foreach ($entries as $entry) {
            if ($entry === '.' || $entry === '..') {
                continue;
            }
            $s = $src . '/' . $entry;
            $d = $dst . '/' . $entry;
            if (is_dir($s) && !is_link($s)) {
                self::copyTree($s, $d);
            } elseif (is_file($s)) {
                @copy($s, $d);
            }
        }
    }

    /**
     * @param array<int, string> $relPaths
     * @return array<string, array{kind: string, content: string}>
     */
    public function exportPreImages(string $projectRoot, array $relPaths): array
    {
        $out = [];
        foreach (array_values(array_unique($relPaths)) as $rel) {
            $abs = $rel !== '' ? PatcherFsUtil::resolveSafePath($projectRoot, $rel) : null;
            if ($abs === null || !isset($this->records[$abs])) {
                continue;
            }
            $rec = $this->records[$abs];
            if ($rec['kind'] === 'none') {
                $out[$rel] = ['kind' => 'none', 'content' => ''];
            } elseif ($rec['kind'] === 'file' && $rec['snap'] !== '' && is_file($rec['snap'])) {
                $out[$rel] = ['kind' => 'file', 'content' => (string) @file_get_contents($rec['snap'])];
            }
        }
        return $out;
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