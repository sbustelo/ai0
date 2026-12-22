<?php
defined('J0_EXEC') or exit;

final class J0VfsJsonFileStore
{
    private string $file;
    private string $nodePath;
    private int $maxBytes;

    public function __construct(string $file, ?string $name = null, int $maxBytes = 16777216)
    {
        $this->file = $file;
        $label = (is_string($name) && $name !== '') ? $name : basename($file);
        $this->nodePath = '/' . ltrim($label, '/');
        $this->maxBytes = $maxBytes > 0 ? $maxBytes : 16777216;
    }

    public function caps(): array
    {
        return [
            'sync' => true, 'binary' => false, 'rev' => true, 'changes' => false,
            'persistent' => true, 'ssr' => false, 'mtime' => true, 'caseSensitive' => true,
            'emptyDirs' => false, 'transactional' => false, 'watch' => false, 'move' => false,
            'maxValueBytes' => $this->maxBytes, 'maxTotalBytes' => $this->maxBytes,
        ];
    }

    private function currentBytes(): ?string
    {
        if (!is_file($this->file)) {
            return null;
        }
        $raw = file_get_contents($this->file);
        return $raw === false ? null : $raw;
    }

    private function makeStat(string $raw): array
    {
        return [
            'path' => $this->nodePath, 'kind' => 'file', 'size' => strlen($raw),
            'mime' => 'application/json', 'mtime' => (int) ((filemtime($this->file) ?: 0) * 1000),
            'rev' => sha1($raw), 'meta' => new stdClass(),
        ];
    }

    public function stat(string $path): ?array
    {
        if ($path !== $this->nodePath) {
            return null;
        }
        $raw = $this->currentBytes();
        return $raw === null ? null : $this->makeStat($raw);
    }

    public function read(string $path, string $as = 'text'): ?array
    {
        if ($path !== $this->nodePath) {
            return null;
        }
        $raw = $this->currentBytes();
        return $raw === null ? null : ['data' => $this->makeStat($raw), 'body' => $raw];
    }

    public function write(string $path, string $bytes, array $opts = []): array
    {
        if ($path !== $this->nodePath) {
            throw new J0VfsRemoteException('EINVAL', 'Unsupported JSON file path.', $path);
        }
        if (strlen($bytes) > $this->maxBytes) {
            throw new J0VfsRemoteException('EUNSUPPORTED', 'Payload exceeds maxBytes.', $path);
        }
        json_decode($bytes);
        if (json_last_error() !== JSON_ERROR_NONE) {
            throw new J0VfsRemoteException('EINVAL', 'Invalid JSON payload.', $path);
        }
        $raw = $this->currentBytes();
        $curRev = $raw !== null ? sha1($raw) : null;
        J0VfsRemotePath::assertIfRev($curRev, $opts, $path, fn(): array => $this->makeStat((string) $raw));
        $dir = dirname($this->file);
        if (!is_dir($dir) && !mkdir($dir, 0775, true) && !is_dir($dir)) {
            throw new J0VfsRemoteException('EIO', 'Failed to create parent directory.', $path);
        }
        $tmp = tempnam($dir, '.j0json-');
        if ($tmp === false || file_put_contents($tmp, $bytes) === false || !rename($tmp, $this->file)) {
            if (is_string($tmp) && file_exists($tmp)) {
                @unlink($tmp);
            }
            throw new J0VfsRemoteException('EIO', 'Atomic JSON write failed.', $path);
        }
        return $this->makeStat($bytes);
    }

    public function remove(string $path, array $opts = []): int
    {
        if ($path !== $this->nodePath) {
            return 0;
        }
        $raw = $this->currentBytes();
        J0VfsRemotePath::assertIfRev($raw !== null ? sha1($raw) : null, $opts, $path, fn(): array => $this->makeStat((string) $raw));
        if ($raw === null) {
            return 0;
        }
        if (!unlink($this->file)) {
            throw new J0VfsRemoteException('EIO', 'Failed to delete JSON file.', $path);
        }
        return 1;
    }

    public function list(string $dir, array $opts = []): array
    {
        $raw = $this->currentBytes();
        if ($raw === null || ($dir !== '/' && $dir !== '')) {
            return ['entries' => [], 'cursor' => null];
        }
        return ['entries' => [$this->makeStat($raw)], 'cursor' => null];
    }
}