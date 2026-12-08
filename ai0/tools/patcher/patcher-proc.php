<?php
// PATH: ai0/tools/patcher/patcher-proc.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

final class PatcherProc
{
    /**
     * Runs an external command directly via argv array (no shell) with a hard timeout.
     *
     * @param array<int, string> $argv
     * @return array{rc: int, out: string, err: string, timed_out: bool}
     */
    public static function run(array $argv, int $timeoutSec = 15, ?string $cwd = null): array
    {
        $spec = [
            0 => ['pipe', 'r'],
            1 => ['pipe', 'w'],
            2 => ['pipe', 'w'],
        ];
        // @ai0-audit-ignore-next-line: sec-dangerous-sink (single centralized argv-only process runner)
        $proc = @proc_open($argv, $spec, $pipes, $cwd);
        if (!is_resource($proc)) {
            return ['rc' => -1, 'out' => '', 'err' => 'Failed to start process.', 'timed_out' => false];
        }
        fclose($pipes[0]);
        stream_set_blocking($pipes[1], false);
        stream_set_blocking($pipes[2], false);

        $wait = self::waitAndDrain($proc, $pipes[1], $pipes[2], max(1, $timeoutSec));
        fclose($pipes[1]);
        fclose($pipes[2]);
        $rc = proc_close($proc);
        return [
            'rc'        => $wait['timed_out'] ? 124 : (int) $rc,
            'out'       => $wait['out'],
            'err'       => $wait['timed_out'] ? trim($wait['err'] . ' Process timed out.') : $wait['err'],
            'timed_out' => $wait['timed_out'],
        ];
    }

    /**
     * @param resource $proc
     * @param resource $stdout
     * @param resource $stderr
     * @return array{out: string, err: string, timed_out: bool}
     */
    private static function waitAndDrain($proc, $stdout, $stderr, int $timeoutSec): array
    {
        $out = '';
        $err = '';
        $deadline = microtime(true) + $timeoutSec;
        $timedOut = false;

        while (true) {
            $out .= (string) stream_get_contents($stdout);
            $err .= (string) stream_get_contents($stderr);
            if (!proc_get_status($proc)['running']) {
                break;
            }
            if (microtime(true) >= $deadline) {
                $timedOut = true;
                @proc_terminate($proc, 15);
                usleep(200000);
                if (proc_get_status($proc)['running']) {
                    @proc_terminate($proc, 9);
                }
                break;
            }
            usleep(20000);
        }

        $out .= (string) stream_get_contents($stdout);
        $err .= (string) stream_get_contents($stderr);
        return ['out' => $out, 'err' => $err, 'timed_out' => $timedOut];
    }
}