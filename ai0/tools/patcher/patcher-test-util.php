<?php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

final class PatcherTestUtil
{
    /**
     * @param array<int, string> $testFiles
     * @return array<int, string>
     */
    public static function computeLiteralHints(string $root, string $modRel, array $testFiles): array
    {
        $modAbs = $root . '/' . $modRel;
        if (!is_dir($modAbs)) {
            return [];
        }
        $literals = self::collectModuleLiterals($modAbs);
        if ($literals === []) {
            return [];
        }
        $corpus = '';
        foreach ($testFiles as $tf) {
            $corpus .= "\n" . (string) @file_get_contents($root . '/' . $tf);
        }
        $hints = [];
        foreach ($literals as $lit) {
            if (!str_contains($corpus, $lit)) {
                $hints[] = "Hint (not coverage): '{$lit}' in {$modRel} has 0 literal mentions in mirror tests.";
            }
        }
        return $hints;
    }

    /** @return array<int, string> */
    private static function collectModuleLiterals(string $modAbs): array
    {
        $literals = [];
        foreach (@scandir($modAbs) ?: [] as $e) {
            if (!str_ends_with((string) $e, '.js') || str_starts_with((string) $e, '_')) {
                continue;
            }
            $src = (string) @file_get_contents($modAbs . '/' . $e);
            if (preg_match_all('/\b(?:j0\.(?:provide|register)|bus\.emit)\s*\(\s*[\'"]([^\'"]+)[\'"]/', $src, $mm) > 0) {
                array_push($literals, ...$mm[1]);
            }
        }
        return array_values(array_unique($literals));
    }

    /** @return array<int, string> */
    public static function discoverAllSuites(string $root): array
    {
        $files = self::collectPackageTests($root, '');
        foreach (@scandir($root) ?: [] as $entry) {
            if (str_starts_with((string) $entry, '.') || str_starts_with((string) $entry, '_')) {
                continue;
            }
            $sub = $root . '/' . $entry;
            if (is_dir($sub) && !is_link($sub)) {
                array_push($files, ...self::collectPackageTests($root, (string) $entry));
            }
        }
        return self::uniqueSorted($files);
    }

    /** @return array<int, string> */
    public static function collectPackageTests(string $root, string $pkgRel): array
    {
        $pfx = $pkgRel === '' ? '' : ($pkgRel . '/');
        $out = [];
        foreach (['tests', '_tests'] as $td) {
            $dir = $root . '/' . $pfx . $td;
            if (is_dir($dir)) {
                array_push($out, ...self::collectTestFiles($root, $dir));
            }
        }
        return $out;
    }

    /** @return array<int, string> */
    public static function collectTestFiles(string $root, string $dirAbs): array
    {
        $out = [];
        $baseLen = strlen($root) + 1;
        $iter = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($dirAbs, FilesystemIterator::SKIP_DOTS));
        /** @var SplFileInfo $info */
        foreach ($iter as $info) {
            if (!$info->isFile()) {
                continue;
            }
            $rel = substr(str_replace(chr(92), '/', $info->getPathname()), $baseLen);
            if (self::isTestFile($rel)) {
                $out[] = $rel;
            }
        }
        return self::uniqueSorted($out);
    }

    public static function isTestFile(string $rel): bool
    {
        $low = strtolower(basename($rel));
        if (str_starts_with($low, '_') || str_starts_with($low, '.')) {
            return false;
        }
        return str_ends_with($low, '.test.php') || str_ends_with($low, '.test.mjs') || str_ends_with($low, '.test.js');
    }

    /** @param array<int, string> $touched */
    public static function saveFailureSnapshot(
        string $root,
        string $tempDir,
        string $timestamp,
        array $touched,
        string $reportText
    ): string {
        $safeTs = preg_replace('/[^a-zA-Z0-9_-]/', '_', $timestamp) ?: date('Ymd_His');
        $base = rtrim(str_replace(chr(92), '/', $tempDir), '/') . '/failed-tests/' . $safeTs;
        if (!is_dir($base)) {
            @mkdir($base, 0775, true);
        }
        @file_put_contents($base . '/report.txt', $reportText . "\n");
        foreach (array_values(array_unique($touched)) as $rel) {
            $abs = PatcherFsUtil::resolveSafePath($root, $rel);
            if ($abs === null || !is_file($abs)) {
                continue;
            }
            $dst = $base . '/files/' . ltrim(str_replace(chr(92), '/', $rel), '/');
            if (!is_dir(dirname($dst))) {
                @mkdir(dirname($dst), 0775, true);
            }
            @copy($abs, $dst);
        }
        return '_j0-temp/failed-tests/' . $safeTs;
    }

    /** @return array<int, string> */
    public static function ancestorPrefixes(string $pkgPrefix): array
    {
        $out = [];
        $cur = trim($pkgPrefix, '/');
        while ($cur !== '' && $cur !== '.') {
            $out[] = $cur;
            $parent = dirname($cur);
            $cur = ($parent === '.' || $parent === $cur) ? '' : $parent;
        }
        $out[] = '';
        return array_values(array_unique($out));
    }

    /** @param array<int, string> $paths */
    public static function anyPathMatchesPrefix(array $paths, string $pfx): bool
    {
        foreach ($paths as $p) {
            if ($p === $pfx || str_starts_with($p, $pfx . '/')) {
                return true;
            }
        }
        return false;
    }

    /**
     * @param array<int, string> $list
     * @return array<int, string>
     */
    public static function uniqueSorted(array $list): array
    {
        $u = array_values(array_unique($list));
        sort($u, SORT_NATURAL);
        return $u;
    }
}