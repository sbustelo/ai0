<?php
defined('J0_EXEC') or exit;

require_once __DIR__ . '/p0100-vfs-remote-path.php';
require_once __DIR__ . '/p0100-vfs-remote-fs.php';
require_once __DIR__ . '/p0100-vfs-remote-json.php';
require_once __DIR__ . '/p0100-vfs-remote-opcache.php';

final class J0VfsRemoteDispatcher
{
    /** @var array<string, array> */
    private array $channels;
    private J0VfsRemoteOpCache $opCache;

    public function __construct(array $channels, ?string $opCacheFile = null, int $opCacheTtl = 600, int $opCacheMax = 500)
    {
        $this->channels = $channels;
        $this->opCache = new J0VfsRemoteOpCache($opCacheFile, $opCacheTtl, $opCacheMax);
    }

    private function checkAcl(array $ch, string $path, bool $writeOp): void
    {
        if ($writeOp && ($ch['access'] ?? 'rw') === 'r') {
            throw new J0VfsRemoteException('EPERM', 'Channel is read-only.', $path);
        }
        $allow = $ch['allow'] ?? ['/**'];
        foreach ($allow as $rule) {
            if (is_string($rule) && J0VfsRemotePath::matchGlob($rule, $path)) {
                return;
            }
        }
        throw new J0VfsRemoteException('EPERM', 'Path not allowed by channel ACL.', $path);
    }

    public function dispatch(string $op, array $args, string $body = ''): array
    {
        $chName = (string) ($args['channel'] ?? '');
        if (!isset($this->channels[$chName])) {
            throw new J0VfsRemoteException('ENOMOUNT', 'Unknown channel: ' . $chName);
        }
        $ch = $this->channels[$chName];
        $store = $ch['store'];
        $path = J0VfsRemotePath::validate((string) ($args['path'] ?? '/'));
        $isWrite = in_array($op, ['write', 'remove'], true);
        $this->checkAcl($ch, $path, $isWrite);
        $opId = (string) ($args['opId'] ?? '');
        if ($opId !== '') {
            $cached = $this->opCache->get($opId);
            if ($cached !== null) {
                return $cached;
            }
        }
        $result = match ($op) {
            'stat' => ['data' => $store->stat($path)],
            'read' => $this->execRead($store, $path, (string) ($args['as'] ?? 'text')),
            'write' => ['data' => $store->write($path, $body, $args)],
            'remove' => ['data' => $store->remove($path, $args)],
            'list' => ['data' => $store->list($path, $args)],
            default => throw new J0VfsRemoteException('EINVAL', 'Unknown op: ' . $op, $path),
        };
        if ($opId !== '') {
            $this->opCache->set($opId, $result);
        }
        return $result;
    }

    private function execRead(object $store, string $path, string $as): array
    {
        $hit = $store->read($path, $as);
        if ($hit === null) {
            return ['data' => null];
        }
        return ['data' => $hit['data'], 'body' => $hit['body']];
    }

    public static function encodeFrame(array $header, string $body): string
    {
        $hdrJson = (string) json_encode($header, JSON_UNESCAPED_SLASHES);
        return pack('N', strlen($hdrJson)) . $hdrJson . $body;
    }
}

final class J0VfsRemoteHttp
{
    private static function parseRequest(string $method, array $query, string $contentType, string $rawInput): array
    {
        if ($method === 'GET') {
            $rawArgs = (string) ($query['a'] ?? '{}');
            $args = json_decode($rawArgs, true);
            if (!is_array($args)) {
                throw new J0VfsRemoteException('EPROTOCOL', 'Invalid GET args JSON.');
            }
            return [$args, ''];
        }
        $mime = trim(explode(';', $contentType)[0]);
        if ($mime === 'application/x-j0-frame') {
            if (strlen($rawInput) < 4) {
                throw new J0VfsRemoteException('EPROTOCOL', 'Truncated binary frame.');
            }
            $hdrLen = (int) unpack('Nlen', substr($rawInput, 0, 4))['len'];
            if (4 + $hdrLen > strlen($rawInput)) {
                throw new J0VfsRemoteException('EPROTOCOL', 'Invalid binary frame header length.');
            }
            $args = json_decode(substr($rawInput, 4, $hdrLen), true);
            if (!is_array($args)) {
                throw new J0VfsRemoteException('EPROTOCOL', 'Invalid binary frame JSON header.');
            }
            return [$args, substr($rawInput, 4 + $hdrLen)];
        }
        throw new J0VfsRemoteException('EPROTOCOL', 'Unsupported request content-type.');
    }

    private static function errorStatus(string $code, int $override): int
    {
        if ($override > 0) {
            return $override;
        }
        return match ($code) {
            'ECONFLICT' => 409,
            'EPERM' => 403,
            'ENOMOUNT' => 404,
            'EIO' => 500,
            default => 400,
        };
    }

    public static function handle(J0VfsRemoteDispatcher $dispatcher, string $method, array $query, string $contentType, string $rawInput, ?callable $authFn = null): array
    {
        try {
            $op = (string) ($query['op'] ?? '');
            [$args, $body] = self::parseRequest($method, $query, $contentType, $rawInput);
            if ($authFn !== null) {
                $args = $authFn($args);
            }
            $res = $dispatcher->dispatch($op, $args, $body);
            if (isset($res['body'])) {
                $frame = J0VfsRemoteDispatcher::encodeFrame(['ok' => true, 'data' => $res['data']], $res['body']);
                return ['status' => 200, 'contentType' => 'application/x-j0-frame', 'body' => $frame];
            }
            return ['status' => 200, 'contentType' => 'application/json', 'body' => (string) json_encode(['ok' => true, 'data' => $res['data']], JSON_UNESCAPED_SLASHES)];
        } catch (J0VfsRemoteException $e) {
            $err = ['code' => $e->vfsCode, 'message' => $e->getMessage()];
            if ($e->current !== null) {
                $err['current'] = $e->current;
            }
            return ['status' => self::errorStatus($e->vfsCode, $e->httpStatus), 'contentType' => 'application/json', 'body' => (string) json_encode(['ok' => false, 'error' => $err], JSON_UNESCAPED_SLASHES)];
        } catch (JsonException) {
            return ['status' => 400, 'contentType' => 'application/json', 'body' => '{"ok":false,"error":{"code":"EINVAL","message":"Invalid JSON payload."}}'];
        }
    }
}