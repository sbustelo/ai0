<?php
defined('J0_EXEC') or exit;

final class J0VfsRemoteException extends RuntimeException
{
    public string $vfsCode;
    public string $vfsPath;
    public mixed $current;
    public int $httpStatus;

    public function __construct(string $code, string $message, string $path = '', mixed $current = null, int $httpStatus = 0)
    {
        parent::__construct($message);
        $this->vfsCode = $code;
        $this->vfsPath = $path;
        $this->current = $current;
        $this->httpStatus = $httpStatus;
    }
}

final class J0VfsRemotePath
{
    public static function validate(string $path): string
    {
        if ($path === '' || $path[0] !== '/' || strlen($path) > 1024) {
            throw new J0VfsRemoteException('EINVAL', 'Invalid path.', $path);
        }
        if (preg_match('/[\x00-\x1f\x7f\\\\]/', $path) === 1) {
            throw new J0VfsRemoteException('EINVAL', 'Forbidden character in path.', $path);
        }
        if ($path === '/') {
            return '/';
        }
        $trimmed = rtrim($path, '/');
        if ($trimmed === '') {
            return '/';
        }
        foreach (explode('/', substr($trimmed, 1)) as $seg) {
            if ($seg === '' || $seg === '.' || $seg === '..' || strlen($seg) > 255) {
                throw new J0VfsRemoteException('EINVAL', 'Invalid path segment.', $path);
            }
        }
        return $trimmed;
    }

    private static function compileGlob(string $pattern): string
    {
        if ($pattern === '/') {
            return '/\A\/\z/';
        }
        $segs = explode('/', substr($pattern, 1));
        $parts = [];
        foreach ($segs as $i => $seg) {
            if ($seg === '**' && $i > 0 && $segs[$i - 1] === '**') {
                continue;
            }
            if ($seg === '**') {
                $parts[] = $i === 0 ? '(?:\/.+)?' : '(?:\/[^\/]+)*';
            } elseif ($seg === '*') {
                $parts[] = '\/[^\/]+';
            } else {
                $parts[] = '\/' . preg_quote($seg, '/');
            }
        }
        return '/\A' . implode('', $parts) . '\z/';
    }

    public static function matchGlob(string $pattern, string $path): bool
    {
        if ($pattern === '/**') {
            return true;
        }
        return preg_match(self::compileGlob($pattern), $path) === 1;
    }

    public static function resolveInRoot(string $root, string $path): string
    {
        $trimmed = ltrim($path, '/');
        if ($trimmed === '') {
            return $root;
        }
        $parts = explode('/', $trimmed);
        $cursor = $root;
        $prefix = $root . '/';
        $last = count($parts) - 1;
        for ($i = 0; $i < $last; $i++) {
            $cursor .= '/' . $parts[$i];
            if (!file_exists($cursor) && !is_link($cursor)) {
                break;
            }
            $real = realpath($cursor);
            if ($real === false || ($real !== $root && !str_starts_with($real . '/', $prefix))) {
                throw new J0VfsRemoteException('EPERM', 'Path escapes store root.', $path);
            }
            if (!is_dir($real)) {
                throw new J0VfsRemoteException('ENOTDIR', 'Not a directory.', $path);
            }
        }
        $parent = $last > 0 ? $root . '/' . implode('/', array_slice($parts, 0, $last)) : $root;
        $parentReal = realpath($parent);
        $candidate = ($parentReal !== false ? $parentReal : $parent) . '/' . $parts[$last];
        if (is_link($candidate)) {
            $linkReal = realpath($candidate);
            if ($linkReal === false || ($linkReal !== $root && !str_starts_with($linkReal . '/', $prefix))) {
                throw new J0VfsRemoteException('EPERM', 'Symlink escapes store root.', $path);
            }
        }
        return $candidate;
    }

    public static function assertIfRev(?string $currentRev, array $opts, string $path, callable $statFn): void
    {
        if (!array_key_exists('ifRev', $opts)) {
            return;
        }
        $expected = $opts['ifRev'];
        if ($expected === null && $currentRev !== null) {
            throw new J0VfsRemoteException('ECONFLICT', 'Target already exists.', $path, $statFn());
        }
        if ($expected !== null && $currentRev !== (string) $expected) {
            throw new J0VfsRemoteException('ECONFLICT', 'Revision mismatch.', $path, $currentRev !== null ? $statFn() : null);
        }
    }
}