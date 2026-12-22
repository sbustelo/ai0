<?php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

final class AuditTestOrphans
{
    /**
     * Checks for orphan module-mirror folders (`[_]tests/<NNNN-mod>/`) and stale `full_suite_triggers` in `j0.build.json`.
     *
     * @return array<int, string>
     */
    public static function scan(string $projectRoot): array
    {
        $root = rtrim(str_replace(chr(92), '/', $projectRoot), '/');
        $warnings = [];
        self::checkStaleTriggers($root, $warnings);
        foreach (self::packageRoots($root) as $pkgRel) {
            self::checkPackageMirrors($root, $pkgRel, $warnings);
        }
        return $warnings;
    }

    /** @param array<int, string> $warnings */
    private static function checkStaleTriggers(string $root, array &$warnings): void
    {
        $cfg = $root . '/j0.build.json';
        if (!is_file($cfg)) {
            return;
        }
        $data = json_decode((string) @file_get_contents($cfg), true);
        $triggers = is_array($data['tests']['full_suite_triggers'] ?? null) ? $data['tests']['full_suite_triggers'] : [];
        foreach ($triggers as $trig) {
            $rel = trim(str_replace(chr(92), '/', (string) $trig), '/');
            if ($rel !== '' && !file_exists($root . '/' . $rel)) {
                $warnings[] = "Notice [orphan-test-trigger]: stale full_suite_triggers path '{$rel}' in j0.build.json.";
            }
        }
    }

    /** @return array<int, string> */
    private static function packageRoots(string $root): array
    {
        $pkgs = [''];
        foreach (@scandir($root) ?: [] as $entry) {
            if (str_starts_with((string) $entry, '.') || str_starts_with((string) $entry, '_')) {
                continue;
            }
            $sub = $root . '/' . $entry;
            if (is_dir($sub) && !is_link($sub) && (is_dir($sub . '/tests') || is_dir($sub . '/_tests'))) {
                $pkgs[] = (string) $entry;
            }
        }
        return $pkgs;
    }

    /** @param array<int, string> $warnings */
    private static function checkPackageMirrors(string $root, string $pkgRel, array &$warnings): void
    {
        $pfx = $pkgRel === '' ? '' : ($pkgRel . '/');
        $srcAbs = $root . '/' . $pfx . 'src';
        if (!is_dir($srcAbs)) {
            return;
        }
        $knownMods = [];
        foreach (@scandir($srcAbs) ?: [] as $m) {
            if (str_starts_with((string) $m, '.') || !is_dir($srcAbs . '/' . $m)) {
                continue;
            }
            $clean = ltrim((string) $m, '_');
            $knownMods[$clean] = true;
            $base = (string) preg_replace('/--.*\z/', '', $clean);
            $knownMods[$base] = true;
        }

        foreach (['tests', '_tests'] as $td) {
            $tAbs = $root . '/' . $pfx . $td;
            if (!is_dir($tAbs)) {
                continue;
            }
            foreach (@scandir($tAbs) ?: [] as $sub) {
                if (preg_match('/^\d{3,4}-[a-z0-9_-]+/i', (string) $sub) !== 1 || !is_dir($tAbs . '/' . $sub)) {
                    continue;
                }
                $baseSub = (string) preg_replace('/--.*\z/', '', (string) $sub);
                if (!isset($knownMods[$sub]) && !isset($knownMods[$baseSub])) {
                    $warnings[] = "Notice [orphan-test-mirror]: '{$pfx}{$td}/{$sub}' has no matching module in '{$pfx}src/'.";
                }
            }
        }
    }
}