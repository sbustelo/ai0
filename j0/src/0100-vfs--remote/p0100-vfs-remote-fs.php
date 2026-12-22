<?php
defined('J0_EXEC') or exit;

final class J0VfsFsStore
{
    private string $root;
    private int $maxBytes;

    public function __construct(string $root, int $maxBytes = 16777216)
    {
        $real = realpath($root);
        if ($real === false || !is_dir($real)) {
            throw new RuntimeException('Invalid FsStore root.');
        }
        $this->root = rtrim($real, '/');
        $this->maxBytes = $maxBytes > 0 ? $maxBytes : 16777216;
    }

    public function caps(): array
    {
        return [
            'sync' => true, 'binary' => true, 'rev' => true, 'changes' => false,
            'persistent' => true, 'ssr' => false, 'mtime' => true, 'caseSensitive' => true,
            'emptyDirs' => true, 'transactional' => false, 'watch' => false, 'move' => false,
            'maxValueBytes' => $this->maxBytes, 'maxTotalBytes' => null,
            'persistsMeta' => false, 'persistsMime' => false,
        ];
    }

    private static function inferMime(string $path): string
    {
        // @j0:pure
        static $map = [
            'json' => 'application/json', 'txt' => 'text/plain', 'md' => 'text/markdown',
            'html' => 'text/html', 'css' => 'text/css', 'js' => 'application/javascript',
            'svg' => 'image/svg+xml', 'png' => 'image/png', 'jpg' => 'image/jpeg',
            'jpeg' => 'image/jpeg', 'webp' => 'image/webp', 'pdf' => 'application/pdf',
            'zip' => 'application/zip',
        ];
        $ext = strtolower((string) pathinfo($path, PATHINFO_EXTENSION));
        return $map[$ext] ?? 'application/octet-stream';
    }

    private function statFile(string $full, string $path): array
    {
        $raw = (string) file_get_contents($full);
        return [
            'path' => $path, 'kind' => 'file', 'size' => strlen($raw),
            'mime' => self::inferMime($path), 'mtime' => (int) ((filemtime($full) ?: 0) * 1000),
            'rev' => sha1($raw), 'meta' => new stdClass(),
        ];
    }

    public function stat(string $path): ?array
    {
        $full = J0VfsRemotePath::resolveInRoot($this->root, $path);
        if (is_file($full)) {
            return $this->statFile($full, $path);
        }
        return is_dir($full) ? ['path' => $path, 'kind' => 'dir', 'meta' => new stdClass()] : null;
    }

    public function read(string $path, string $as = 'text'): ?array
    {
        $full = J0VfsRemotePath::resolveInRoot($this->root, $path);
        if (!is_file($full)) {
            return null;
        }
        return ['data' => $this->statFile($full, $path), 'body' => (string) file_get_contents($full)];
    }

    private function atomicPut(string $full, string $bytes, string $path): void
    {
        $dir = dirname($full);
        if (!is_dir($dir) && !mkdir($dir, 0775, true) && !is_dir($dir)) {
            throw new J0VfsRemoteException('EIO', 'Failed to create parent directory.', $path);
        }
        $tmp = tempnam($dir, '.j0vfs-');
        if ($tmp === false || file_put_contents($tmp, $bytes) === false || !rename($tmp, $full)) {
            if (is_string($tmp) && file_exists($tmp)) {
                @unlink($tmp);
            }
            throw new J0VfsRemoteException('EIO', 'Atomic write failed.', $path);
        }
    }

    public function write(string $path, string $bytes, array $opts = []): array
    {
        if ($path === '/') {
            throw new J0VfsRemoteException('EISDIR', 'Cannot write to root.', $path);
        }
        if (strlen($bytes) > $this->maxBytes) {
            throw new J0VfsRemoteException('EUNSUPPORTED', 'Payload exceeds maxBytes.', $path);
        }
        $full = J0VfsRemotePath::resolveInRoot($this->root, $path);
        if (is_dir($full)) {
            throw new J0VfsRemoteException('EISDIR', 'Target is a directory.', $path);
        }
        $current = is_file($full) ? sha1((string) file_get_contents($full)) : null;
        J0VfsRemotePath::assertIfRev($current, $opts, $path, fn(): array => $this->statFile($full, $path));
        $this->atomicPut($full, $bytes, $path);
        return $this->statFile($full, $path);
    }

    public function remove(string $path, array $opts = []): int
    {
        if ($path === '/') {
            throw new J0VfsRemoteException('EINVAL', 'Cannot remove root.', $path);
        }
        $full = J0VfsRemotePath::resolveInRoot($this->root, $path);
        $exists = file_exists($full) || is_link($full);
        $isLeaf = $exists && (is_file($full) || is_link($full));
        $cur = $isLeaf ? sha1((string) file_get_contents($full)) : null;
        if (!$exists || $isLeaf) {
            J0VfsRemotePath::assertIfRev($cur, $opts, $path, fn(): array => $this->statFile($full, $path));
            if (!$exists) {
                return 0;
            }
            if (!unlink($full)) {
                throw new J0VfsRemoteException('EIO', 'Failed to remove file.', $path);
            }
            return 1;
        }
        if (empty($opts['recursive'])) {
            throw new J0VfsRemoteException('ENOTEMPTY', 'Directory is not empty.', $path);
        }
        return $this->removeTree($full, $path);
    }

    private function removeTree(string $dir, string $path): int
    {
        $count = 0;
        foreach (array_diff(scandir($dir) ?: [], ['.', '..']) as $name) {
            $child = $dir . '/' . $name;
            $childPath = $path . '/' . $name;
            if (is_dir($child) && !is_link($child)) {
                $count += $this->removeTree($child, $childPath);
            } elseif (unlink($child)) {
                $count += 1;
            } else {
                throw new J0VfsRemoteException('EIO', 'Failed to remove file.', $childPath);
            }
        }
        if (!rmdir($dir)) {
            throw new J0VfsRemoteException('EIO', 'Failed to remove directory.', $path);
        }
        return $count;
    }

    public function list(string $dir, array $opts = []): array
    {
        $full = J0VfsRemotePath::resolveInRoot($this->root, $dir);
        if (!is_dir($full)) {
            return ['entries' => [], 'cursor' => null];
        }
        $entries = [];
        $this->collectEntries($full, $dir === '/' ? '' : $dir, !empty($opts['recursive']), !empty($opts['hidden']), $entries);
        usort($entries, static fn(array $a, array $b): int => strcmp($a['path'], $b['path']));
        return ['entries' => $entries, 'cursor' => null];
    }

    private function collectEntries(string $fullDir, string $prefix, bool $recursive, bool $hidden, array &$out): void
    {
        foreach (array_diff(scandir($fullDir) ?: [], ['.', '..']) as $name) {
            $rel = $prefix . '/' . $name;
            if (!$hidden && ($rel === '/.j0' || str_starts_with($rel, '/.j0/'))) {
                continue;
            }
            $child = $fullDir . '/' . $name;
            if (is_dir($child) && !is_link($child)) {
                $recursive ? $this->collectEntries($child, $rel, true, $hidden, $out) : ($out[] = ['path' => $rel, 'kind' => 'dir', 'meta' => new stdClass()]);
            } elseif (is_file($child)) {
                $out[] = $this->statFile($child, $rel);
            }
        }
    }
}