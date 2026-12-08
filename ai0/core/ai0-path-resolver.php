<?php
// PATH: ai0/core/ai0-path-resolver.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

/**
 * Postel's Principle contextual path resolver for the Omnibar.
 * Evaluates candidates from most probable to interpretive, falling back to search if none exist.
 *
 * @param array<string, mixed> $iconsCfg
 * @return array{matched: bool, kind: string, dir: string, file_rel: string, fallback_query: string}
 */
/** @param array<int, string> $candidates */
function ai0_postel_push_candidate(array &$candidates, string $path): void
{
    $norm = rtrim(preg_replace('#/+#', '/', $path) ?? $path, '/');
    if ($norm === '') {
        $norm = '/';
    }
    if (str_contains($norm, '..')) {
        $real = @realpath($norm);
        if ($real === false) {
            return;
        }
        $norm = rtrim(str_replace(chr(92), '/', $real), '/') ?: '/';
    }
    if (!in_array($norm, $candidates, true)) {
        $candidates[] = $norm;
    }
}

/** @param array<int, string> $candidates */
function ai0_postel_push_base_rel(array &$candidates, string $baseDir, string $trimmed, string $relNoLead): void
{
    if (str_starts_with($trimmed, './') || str_starts_with($trimmed, '../')) {
        ai0_postel_push_candidate($candidates, $baseDir . '/' . $trimmed);
    } elseif ($relNoLead !== '') {
        ai0_postel_push_candidate($candidates, $baseDir . '/' . $relNoLead);
    }
}

/** @param array<int, string> $candidates */
function ai0_postel_push_declared_roots(array &$candidates, string $relNoLead, string $tempDir, string $cleanProject): void
{
    foreach (ai0_list_declared_roots($tempDir, $cleanProject) as $dRoot) {
        $dPath = rtrim((string) ($dRoot['path'] ?? ''), '/');
        $dLabel = (string) ($dRoot['label'] ?? '');
        if ($dPath === '') {
            continue;
        }
        if ($dLabel !== '' && ($relNoLead === $dLabel || str_starts_with($relNoLead, $dLabel . '/'))) {
            $rest = ltrim(substr($relNoLead, strlen($dLabel)), '/');
            ai0_postel_push_candidate($candidates, $rest === '' ? $dPath : ($dPath . '/' . $rest));
        } else {
            ai0_postel_push_candidate($candidates, $dPath . '/' . $relNoLead);
        }
    }
}

/**
 * @param array<string, mixed> $iconsCfg
 * @return array<int, string>
 */
function ai0_postel_collect_candidates(
    string $trimmed,
    string $cleanBrowse,
    string $cleanProject,
    array $iconsCfg,
    string $tempDir
): array {
    $candidates = [];
    $direct = ai0_parse_input_path($trimmed, $cleanBrowse, $iconsCfg);
    if ($direct !== '' && str_starts_with($direct, '/')) {
        ai0_postel_push_candidate($candidates, $direct);
    }
    $relNoLead = ltrim($trimmed, '/');
    if ($trimmed === '.' || $trimmed === './') {
        ai0_postel_push_candidate($candidates, $cleanBrowse);
    } else {
        ai0_postel_push_base_rel($candidates, $cleanBrowse, $trimmed, $relNoLead);
    }
    if ($cleanProject !== $cleanBrowse) {
        ai0_postel_push_base_rel($candidates, $cleanProject, $trimmed, $relNoLead);
    }
    if ($relNoLead !== '' && $tempDir !== '' && function_exists('ai0_list_declared_roots')) {
        ai0_postel_push_declared_roots($candidates, $relNoLead, $tempDir, $cleanProject);
    }
    return $candidates;
}

/**
 * @param array<string, mixed> $iconsCfg
 * @return array{matched: bool, kind: string, dir: string, file_rel: string, fallback_query: string}
 */
function ai0_resolve_postel_path(
    string $rawInput,
    string $browseRoot,
    string $projectRoot,
    array $iconsCfg = [],
    string $tempDir = ''
): array {
    $bs = chr(92);
    $trimmed = trim(str_replace($bs, '/', $rawInput));
    $cleanBrowse = rtrim(str_replace($bs, '/', $browseRoot), '/') ?: '/';
    $cleanProject = rtrim(str_replace($bs, '/', $projectRoot), '/') ?: '/';
    if ($trimmed === '') {
        return ['matched' => true, 'kind' => 'dir', 'dir' => $cleanBrowse, 'file_rel' => '', 'fallback_query' => ''];
    }
    foreach (ai0_postel_collect_candidates($trimmed, $cleanBrowse, $cleanProject, $iconsCfg, $tempDir) as $cand) {
        if (is_dir($cand)) {
            return ['matched' => true, 'kind' => 'dir', 'dir' => $cand, 'file_rel' => '', 'fallback_query' => ''];
        }
        if (is_file($cand)) {
            $parentDir = rtrim(str_replace($bs, '/', dirname($cand)), '/') ?: '/';
            return ['matched' => true, 'kind' => 'file', 'dir' => $parentDir, 'file_rel' => basename($cand), 'fallback_query' => ''];
        }
    }
    return ['matched' => false, 'kind' => 'none', 'dir' => $cleanBrowse, 'file_rel' => '', 'fallback_query' => $trimmed];
}