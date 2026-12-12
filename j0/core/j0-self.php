<?php
// PATH: j0/core/j0-self.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

if (!function_exists('j0_parse_entry')) {
    require_once __DIR__ . '/j0-parse-entry.php';
}

if (!function_exists('j0_self_dirs')) {
    /**
     * Lists immediate active subdirectories whose sem_id is 'self' in SORT_NATURAL order.
     *
     * @return array<int, string>
     */
    function j0_self_dirs(string $dir): array
    {
        $entries = @scandir($dir);
        if (!is_array($entries)) {
            return [];
        }
        sort($entries, SORT_NATURAL);
        $out = [];
        foreach ($entries as $entry) {
            if ($entry === '' || $entry[0] === '.' || $entry[0] === '_') {
                continue;
            }
            if (function_exists('j0_has_disabled_tag') && j0_has_disabled_tag($entry)) {
                continue;
            }
            $abs = $dir . '/' . $entry;
            if (!is_dir($abs)) {
                continue;
            }
            $meta = j0_parse_entry($entry);
            if (($meta['sem_id'] ?? '') === 'self') {
                $out[] = $abs;
            }
        }
        return $out;
    }
}

if (!function_exists('j0_self_chain')) {
    /**
     * Recursively resolves a directory and its nested self/0010-self base layers
     * ordered from lowest precedence (deepest base) to highest (rootDir).
     *
     * @param array<string, bool> $visited
     * @return array<int, string>
     */
    function j0_self_chain(string $rootDir, array &$visited = []): array
    {
        $clean = rtrim(str_replace(chr(92), '/', $rootDir), '/');
        if ($clean === '' || !is_dir($clean)) {
            return [];
        }
        $real = @realpath($clean);
        $key = $real !== false ? str_replace(chr(92), '/', $real) : $clean;
        if (isset($visited[$key])) {
            return [];
        }
        $visited[$key] = true;

        $chain = [];
        foreach (j0_self_dirs($clean) as $selfDir) {
            foreach (j0_self_chain($selfDir, $visited) as $nested) {
                $chain[] = $nested;
            }
        }
        $chain[] = $clean;
        return $chain;
    }
}

if (!function_exists('j0_self_src_dirs')) {
    /**
     * Resolves modular src/ directories across a self chain from lowest to highest precedence.
     *
     * @return array<int, string>
     */
    function j0_self_src_dirs(string $baseDir, bool $appendSrc = false): array
    {
        $out = [];
        $roots = $appendSrc ? j0_self_chain($baseDir) : [$baseDir];
        foreach ($roots as $root) {
            $target = $appendSrc ? ($root . '/src') : $root;
            foreach (j0_self_chain($target) as $srcDir) {
                if (is_dir($srcDir) && !in_array($srcDir, $out, true)) {
                    $out[] = $srcDir;
                }
            }
        }
        return $out;
    }
}