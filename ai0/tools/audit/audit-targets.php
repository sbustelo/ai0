<?php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

require_once __DIR__ . '/audit-config.php';
require_once __DIR__ . '/audit-runner.php';
require_once __DIR__ . '/audit-intake.php';
require_once __DIR__ . '/audit-intake-diff.php';
require_once __DIR__ . '/audit-scan.php';

final class AuditTargets
{
    public const CHECKED = 'checked';
    public const SELECTED = 'selected';
    public const PATH = 'path';
    public const UPLOAD = 'upload';
    public const SNIPPET = 'snippet';

    /** @param array<string, mixed> $spec @return array<string, mixed> */
    public static function run(array $spec): array
    {
        $kind = strtolower(trim((string) ($spec['target'] ?? self::PATH)));
        if ($kind === self::UPLOAD || $kind === self::SNIPPET) {
            return self::runRam($kind, $spec);
        }
        return self::runDisk($kind, $spec);
    }

    /** @param array<string, mixed> $spec @return array<string, mixed> */
    private static function runDisk(string $kind, array $spec): array
    {
        $root = rtrim(str_replace(chr(92), '/', (string) ($spec['project_root'] ?? '')), '/');
        if ($root === '' || !is_dir($root)) {
            return ['ok' => false, 'target' => $kind, 'summary' => 'AUDIT: invalid project root.', 'report' => ''];
        }
        $temp = (string) ($spec['temp_dir'] ?? ($root . '/_j0-temp'));
        $profile = is_string($spec['profile'] ?? null) ? $spec['profile'] : null;
        $full = !empty($spec['full']);
        if ($kind === self::PATH || $kind === self::SELECTED) {
            $pathVal = trim((string) ($spec[$kind] ?? ($spec['path'] ?? '')));
            $targetSpec = $full ? trim($pathVal . ' --full') : $pathVal;
            return array_merge(['target' => $kind], AuditRunner::run($root, $temp, $targetSpec, $profile));
        }
        if ($kind === self::CHECKED) {
            $files = self::expandChecked($root, (array) ($spec['checked'] ?? []));
            if ($files === []) {
                return ['ok' => false, 'target' => $kind, 'summary' => 'AUDIT: no auditable files.', 'report' => ''];
            }
            $res = AuditRunner::auditFiles($root, $temp, $files, $full, 'checked', $profile);
            return array_merge(['target' => $kind], $res);
        }
        return ['ok' => false, 'target' => $kind, 'summary' => "AUDIT: unknown target '{$kind}'.", 'report' => ''];
    }

    /** @param array<string, mixed> $spec @return array<string, mixed> */
    private static function runRam(string $kind, array $spec): array
    {
        $profile = (string) ($spec['profile'] ?? 'universal');
        $style = (string) ($spec['style'] ?? 'pro');
        $prevState = (string) ($spec['prev_state'] ?? '');
        $overlay = is_array($spec['project_overlay'] ?? null) ? $spec['project_overlay'] : null;
        $items = $kind === self::UPLOAD ? (array) ($spec['items'] ?? []) : self::snippetItems($spec);
        if ($items === []) {
            return [
                'ok' => false, 'target' => $kind, 'summary' => 'AUDIT: empty RAM payload.',
                'report' => '', 'turn' => 0, 'next_state' => $prevState,
            ];
        }
        $run = AuditIntake::auditItemsWithDiff($items, $profile, $prevState, $style, $overlay);
        return array_merge(['ok' => true, 'target' => $kind], $run);
    }

    /** @param array<string, mixed> $spec @return array<int, array{name: string, content: string}> */
    private static function snippetItems(array $spec): array
    {
        $code = (string) ($spec['code'] ?? '');
        if (trim($code) === '') {
            return [];
        }
        return AuditIntakeDiff::parseTextPayload($code, (string) ($spec['filename'] ?? 'snippet.js'));
    }

    /** @param array<int, mixed> $rawPaths @return array<int, string> */
    private static function expandChecked(string $root, array $rawPaths): array
    {
        $cfg = AuditConfig::load($root);
        $out = [];
        foreach ($rawPaths as $raw) {
            $rel = trim(str_replace(chr(92), '/', (string) $raw), '/');
            if ($rel !== '' && !str_contains($rel, '..')) {
                array_push($out, ...AuditScan::collectPath($root, $rel, $cfg));
            }
        }
        return array_values(array_unique($out));
    }
}