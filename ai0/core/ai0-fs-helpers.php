<?php
// PATH: ai0/core/ai0-fs-helpers.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

/**
 * Finds the first non-colliding filename in $dir (iterating name-2, name-3... preserving extension for files).
 */
function ai0_suggest_free_name(string $dir, string $name, bool $isDir = false): string
{
    $cleanDir = rtrim($dir, '/');
    if (!file_exists($cleanDir . '/' . $name) && !is_link($cleanDir . '/' . $name)) {
        return $name;
    }

    $stem = $name;
    $ext = '';
    if (!$isDir) {
        $dotPos = strrpos($name, '.');
        if ($dotPos !== false && $dotPos > 0) {
            $stem = substr($name, 0, $dotPos);
            $ext = substr($name, $dotPos);
        }
    }

    for ($n = 2; $n <= 9999; $n++) {
        $cand = $stem . '-' . $n . $ext;
        if (!file_exists($cleanDir . '/' . $cand) && !is_link($cleanDir . '/' . $cand)) {
            return $cand;
        }
    }

    return $stem . '-' . uniqid('', false) . $ext;
}

/**
 * Copies a file, symlink, or directory tree recursively.
 */
function ai0_copy_recursive(string $src, string $dst): bool
{
    if (is_link($src)) {
        $linkTarget = @readlink($src);
        return $linkTarget !== false && @symlink($linkTarget, $dst);
    }
    if (is_file($src)) {
        return @copy($src, $dst);
    }
    if (!is_dir($src)) {
        return false;
    }
    if (!is_dir($dst) && !@mkdir($dst, 0775, true) && !is_dir($dst)) {
        return false;
    }
    $entries = @scandir($src);
    if (!is_array($entries)) {
        return false;
    }
    foreach ($entries as $entry) {
        if ($entry === '.' || $entry === '..') {
            continue;
        }
        if (!ai0_copy_recursive($src . '/' . $entry, $dst . '/' . $entry)) {
            return false;
        }
    }
    return true;
}