<?php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

require_once __DIR__ . '/patcher-test-util.php';

final class PatcherTestResolve
{
    /**
     * Resolves a target path (or touched list) into concrete test files, missing mirrors, and literal hints.
     *
     * @param array<int, string> $touched
     * @return array{files: array<int, string>, missing: array<int, string>, hints: array<int, string>, error: ?string}
     */
    public static function resolve(string $projectRoot, string $targetSpec, array $touched = []): array
    {
        $root = rtrim(str_replace(chr(92), '/', $projectRoot), '/');
        $rel = trim(str_replace(chr(92), '/', $targetSpec), '/');
        if ($rel === '.' || $rel === './') {
            $rel = '';
        }
        if (str_contains($rel, '..')) {
            return ['files' => [], 'missing' => [], 'hints' => [], 'error' => 'TEST: invalid target path.'];
        }
        if ($rel === '' && $touched !== []) {
            return self::resolveFromTouched($root, $touched);
        }
        if ($rel === '') {
            return ['files' => PatcherTestUtil::discoverAllSuites($root), 'missing' => [], 'hints' => [], 'error' => null];
        }
        $abs = $root . '/' . $rel;
        if (!file_exists($abs)) {
            return ['files' => [], 'missing' => [], 'hints' => [], 'error' => "TEST target not found: {$rel}"];
        }
        if (preg_match('#(?:^|/)_?tests(?:/|\z)#', $rel) === 1) {
            $list = is_file($abs) ? (PatcherTestUtil::isTestFile($rel) ? [$rel] : []) : PatcherTestUtil::collectTestFiles($root, $abs);
            return ['files' => $list, 'missing' => [], 'hints' => [], 'error' => null];
        }
        return self::resolveMirrorTarget($root, $rel);
    }

    /**
     * @param array<int, string> $touched
     * @return array{files: array<int, string>, missing: array<int, string>, hints: array<int, string>, error: ?string}
     */
    private static function resolveFromTouched(string $root, array $touched): array
    {
        if (self::matchesFullSuiteTrigger($root, $touched)) {
            return ['files' => PatcherTestUtil::discoverAllSuites($root), 'missing' => [], 'hints' => [], 'error' => null];
        }
        $files = [];
        $missing = [];
        $hints = [];
        foreach (array_values(array_unique($touched)) as $rel) {
            if (!file_exists($root . '/' . $rel)) {
                continue;
            }
            $sub = self::resolve($root, $rel, []);
            array_push($files, ...$sub['files']);
            array_push($missing, ...$sub['missing']);
            array_push($hints, ...$sub['hints']);
        }
        return [
            'files'   => PatcherTestUtil::uniqueSorted($files),
            'missing' => PatcherTestUtil::uniqueSorted($missing),
            'hints'   => PatcherTestUtil::uniqueSorted($hints),
            'error'   => null,
        ];
    }

    /** @return array{files: array<int, string>, missing: array<int, string>, hints: array<int, string>, error: ?string} */
    private static function resolveMirrorTarget(string $root, string $rel): array
    {
        if (self::matchesFullSuiteTrigger($root, [$rel])) {
            return ['files' => PatcherTestUtil::discoverAllSuites($root), 'missing' => [], 'hints' => [], 'error' => null];
        }
        if (preg_match('#^(?:(.+)/)?src/([^/]+)#', $rel, $m) === 1) {
            return self::resolveSrcModule($root, (string) $m[1], (string) $m[2]);
        }
        if (preg_match('#^(?:(.+)/)?core/([^/]+)#', $rel, $cm) === 1) {
            return self::resolveCoreFile($root, (string) $cm[1], (string) $cm[2], $rel);
        }
        if (!is_dir($root . '/' . $rel)) {
            return ['files' => [], 'missing' => [$rel], 'hints' => [], 'error' => null];
        }
        $direct = PatcherTestUtil::uniqueSorted(PatcherTestUtil::collectPackageTests($root, $rel));
        return ['files' => $direct, 'missing' => $direct === [] ? [$rel] : [], 'hints' => [], 'error' => null];
    }

    /** @return array{files: array<int, string>, missing: array<int, string>, hints: array<int, string>, error: ?string} */
    private static function resolveSrcModule(string $root, string $pkgPrefix, string $mod): array
    {
        $baseMod = (string) preg_replace('/--.*\z/', '', $mod);
        $candidates = array_values(array_unique([$mod, $baseMod]));
        $files = [];
        foreach (PatcherTestUtil::ancestorPrefixes($pkgPrefix) as $anc) {
            array_push($files, ...self::collectModuleTests($root, $anc, $candidates));
        }
        $files = PatcherTestUtil::uniqueSorted($files);
        $modRel = ($pkgPrefix !== '' ? ($pkgPrefix . '/') : '') . 'src/' . $mod;
        if ($files === []) {
            return ['files' => [], 'missing' => [$modRel], 'hints' => [], 'error' => null];
        }
        return ['files' => $files, 'missing' => [], 'hints' => PatcherTestUtil::computeLiteralHints($root, $modRel, $files), 'error' => null];
    }

    /**
     * @param array<int, string> $candidates
     * @return array<int, string>
     */
    private static function collectModuleTests(string $root, string $anc, array $candidates): array
    {
        $pfx = $anc === '' ? '' : ($anc . '/');
        $out = [];
        foreach (['tests', '_tests'] as $td) {
            foreach ($candidates as $mc) {
                $dir = $root . '/' . $pfx . $td . '/' . $mc;
                if (is_dir($dir)) {
                    array_push($out, ...PatcherTestUtil::collectTestFiles($root, $dir));
                }
            }
        }
        return $out;
    }

    /** @return array{files: array<int, string>, missing: array<int, string>, hints: array<int, string>, error: ?string} */
    private static function resolveCoreFile(string $root, string $pkgPrefix, string $fileName, string $rel): array
    {
        $stem = strtolower((string) preg_replace('/^[a-z]?\d{3,4}-/', '', pathinfo($fileName, PATHINFO_FILENAME)));
        $files = [];
        foreach (PatcherTestUtil::ancestorPrefixes($pkgPrefix) as $anc) {
            $pfx = $anc === '' ? '' : ($anc . '/');
            foreach (['tests', '_tests'] as $td) {
                array_push($files, ...self::collectStemMatches($root, $root . '/' . $pfx . $td, $stem));
            }
        }
        $files = PatcherTestUtil::uniqueSorted($files);
        return ['files' => $files, 'missing' => $files === [] ? [$rel] : [], 'hints' => [], 'error' => null];
    }

    /** @return array<int, string> */
    private static function collectStemMatches(string $root, string $baseDir, string $stem): array
    {
        if (!is_dir($baseDir)) {
            return [];
        }
        $out = [];
        foreach (PatcherTestUtil::collectTestFiles($root, $baseDir) as $tf) {
            if (str_contains(strtolower(basename($tf)), $stem)) {
                $out[] = $tf;
            }
        }
        return $out;
    }

    /** @param array<int, string> $paths */
    private static function matchesFullSuiteTrigger(string $root, array $paths): bool
    {
        $cfgFile = $root . '/j0.build.json';
        $data = is_file($cfgFile) ? json_decode((string) @file_get_contents($cfgFile), true) : null;
        $triggers = is_array($data['tests']['full_suite_triggers'] ?? null) ? $data['tests']['full_suite_triggers'] : [];
        foreach ($triggers as $trig) {
            $pfx = trim(str_replace(chr(92), '/', (string) $trig), '/');
            if ($pfx !== '' && PatcherTestUtil::anyPathMatchesPrefix($paths, $pfx)) {
                return true;
            }
        }
        return false;
    }

    /** @return array<int, string> */
    public static function collectTestFiles(string $root, string $dirAbs): array
    {
        return PatcherTestUtil::collectTestFiles($root, $dirAbs);
    }

    public static function isTestFile(string $rel): bool
    {
        return PatcherTestUtil::isTestFile($rel);
    }

    /** @param array<int, string> $touched */
    public static function saveFailureSnapshot(string $root, string $tempDir, string $timestamp, array $touched, string $reportText): string
    {
        return PatcherTestUtil::saveFailureSnapshot($root, $tempDir, $timestamp, $touched, $reportText);
    }
}