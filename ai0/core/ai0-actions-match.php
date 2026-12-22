<?php
// PATH: ai0/core/ai0-actions-match.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

/**
 * Returns vendor and user action directories in priority order (vendor -> project -> _project).
 *
 * @param array<string, mixed> $ctx
 * @return array<int, string>
 */
function ai0_action_roots(array $ctx): array
{
    $bs = chr(92);
    $ai0Dir = rtrim(str_replace($bs, '/', (string) ($ctx['ai0_dir'] ?? dirname(__DIR__))), '/');
    $root = rtrim(str_replace($bs, '/', (string) ($ctx['root'] ?? '')), '/');

    $candidates = [];
    $ai0Chain = function_exists('j0_self_chain') ? j0_self_chain($ai0Dir) : [$ai0Dir];
    foreach ($ai0Chain as $layer) {
        $candidates[] = $layer . '/ai0src/actions';
    }
    if ($root !== '') {
        foreach (function_exists('j0_self_chain') ? j0_self_chain($root) : [$root] as $rLayer) {
            $candidates[] = $rLayer . '/ai0src/actions';
            $candidates[] = $rLayer . '/_ai0src/actions';
        }
    }

    $dirs = [];
    foreach ($candidates as $dir) {
        if ($dir !== '' && is_dir($dir) && !in_array($dir, $dirs, true)) {
            $dirs[] = $dir;
        }
    }
    return $dirs;
}

/**
 * Checks whether an item matches an action's applies_to selectors (e.g. 'file', 'dir', 'file.discard', '.discard').
 *
 * @param array<int, string> $selectors
 */
function ai0_action_matches_applies(array $selectors, string $itemType, string $itemCat): bool
{
    if ($selectors === []) {
        return true;
    }

    foreach ($selectors as $raw) {
        $sel = strtolower(trim((string) $raw));
        if ($sel === '' || $sel === '*' || $sel === 'both') {
            return true;
        }
        if ($sel === $itemType || $sel === $itemType . 's') {
            return true;
        }
        if (str_starts_with($sel, '.')) {
            if ($itemCat !== '' && substr($sel, 1) === $itemCat) {
                return true;
            }
            continue;
        }
        if (str_contains($sel, '.')) {
            [$subj, $cat] = explode('.', $sel, 2);
            $subjMatch = ($subj === $itemType || $subj === $itemType . 's');
            if ($subjMatch && $itemCat !== '' && $cat === $itemCat) {
                return true;
            }
        }
    }

    return false;
}