<?php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

require_once __DIR__ . '/patcher-proc.php';

final class Ai0Runtime
{
    /** @var array<string, bool> */
    private static array $enabled = ['runtime.node' => true, 'runtime.php' => true];

    /** @var array<string, array{enabled: bool, status: string, version: string, path: string, reason: string}> */
    private static array $cache = [];

    public static function setEnabled(string $cap, bool $flag): void
    {
        self::$enabled[$cap] = $flag;
        unset(self::$cache[$cap]);
    }

    public static function resetCache(): void
    {
        self::$cache = [];
    }

    /**
     * @return array{enabled: bool, status: string, version: string, path: string, reason: string}
     */
    public static function probe(string $cap): array
    {
        if (isset(self::$cache[$cap])) {
            return self::$cache[$cap];
        }
        $isOn = self::$enabled[$cap] ?? true;
        if (!$isOn) {
            return self::$cache[$cap] = [
                'enabled' => false,
                'status'  => 'unprobed',
                'version' => '',
                'path'    => '',
                'reason'  => $cap . ' disabled by configuration.',
            ];
        }
        $res = match ($cap) {
            'runtime.node' => self::probeBinary(self::nodeCandidates(), ['--version']),
            'runtime.php'  => self::probeBinary(self::phpCandidates(), ['-v']),
            default        => ['status' => 'missing', 'version' => '', 'path' => '', 'reason' => 'Unknown capability: ' . $cap],
        };
        return self::$cache[$cap] = array_merge(['enabled' => true], $res);
    }

    public static function activePath(string $cap): ?string
    {
        $info = self::probe($cap);
        return ($info['enabled'] && $info['status'] === 'active' && $info['path'] !== '') ? $info['path'] : null;
    }

    /**
     * @param array<int, string> $candidates
     * @param array<int, string> $versionArgs
     * @return array{status: string, version: string, path: string, reason: string}
     */
    private static function probeBinary(array $candidates, array $versionArgs): array
    {
        $foundBroken = null;
        foreach ($candidates as $bin) {
            if ($bin === '' || !is_file($bin) || !is_executable($bin)) {
                continue;
            }
            $run = PatcherProc::run(array_merge([$bin], $versionArgs), 5);
            if ($run['rc'] === 0) {
                $firstLine = trim((string) strtok(trim($run['out'] . "\n" . $run['err']), "\r\n"));
                return ['status' => 'active', 'version' => $firstLine, 'path' => $bin, 'reason' => ''];
            }
            $foundBroken ??= ['path' => $bin, 'reason' => trim($run['err'] . ' ' . $run['out']) ?: ('Exit code ' . $run['rc'])];
        }
        if ($foundBroken !== null) {
            return ['status' => 'broken', 'version' => '', 'path' => $foundBroken['path'], 'reason' => $foundBroken['reason']];
        }
        return ['status' => 'missing', 'version' => '', 'path' => '', 'reason' => 'Executable not found in candidate paths.'];
    }

    /** @return array<int, string> */
    private static function nodeCandidates(): array
    {
        $list = ['/opt/homebrew/bin/node', '/usr/local/bin/node', '/usr/bin/node'];
        $home = rtrim(str_replace(chr(92), '/', (string) (getenv('HOME') ?: '')), '/');
        if ($home === '') {
            return $list;
        }
        $patterns = [
            $home . '/.nvm/versions/node/*/bin/node',
            $home . '/Library/Application Support/fnm/node-versions/*/installation/bin/node',
        ];
        foreach ($patterns as $pat) {
            $matches = glob($pat) ?: [];
            rsort($matches, SORT_NATURAL);
            $list = array_merge($list, $matches);
        }
        return array_values(array_unique($list));
    }

    /** @return array<int, string> */
    private static function phpCandidates(): array
    {
        $fromConst = str_replace('/sbin/php-fpm', '/bin/php', PHP_BINARY);
        $raw = [$fromConst, '/opt/homebrew/bin/php', '/usr/local/bin/php', '/usr/bin/php'];
        $out = [];
        foreach ($raw as $bin) {
            if (is_string($bin) && $bin !== '' && !str_ends_with($bin, 'php-fpm')) {
                $out[] = $bin;
            }
        }
        return array_values(array_unique($out));
    }
}