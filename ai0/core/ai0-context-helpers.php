<?php
// PATH: ai0/core/ai0-context-helpers.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

/**
 * @param array<string, mixed> $stubCtx
 * @return array<string, mixed>
 */
function ai0_resolve_stub_context(array $stubCtx, string $docRoot, string $scriptName): array
{
    $ctx = $stubCtx;
    $ctx['via_stub'] = true;
    if ($docRoot === '' || $scriptName === '' || !is_dir($docRoot)) {
        return $ctx;
    }
    $ctxRoot = rtrim(str_replace(chr(92), '/', (string) ($ctx['root'] ?? '')), '/');
    if ($ctxRoot !== '' && $ctxRoot !== $docRoot && !str_starts_with($ctxRoot . '/', $docRoot . '/')) {
        $startDir = rtrim(dirname($docRoot . '/' . ltrim($scriptName, '/')), '/');
        $found = ai0_find_mount_upward($startDir, $docRoot);
        if ($found !== null) {
            $ctx['base_dir'] = $found['base_dir'];
            $ctx['root'] = $found['root'];
        }
    }
    return $ctx;
}

function ai0_compute_up_rel(string $root, string $scriptClean): string
{
    if ($root !== '/' && str_starts_with($scriptClean . '/', $root . '/')) {
        $sub = trim(substr($scriptClean, strlen($root)), '/');
        $depth = $sub === '' ? 0 : count(explode('/', $sub));
        return $depth === 0 ? '' : str_repeat('../', $depth);
    }
    if ($root === '/' && $scriptClean !== '') {
        $sub = trim($scriptClean, '/');
        $depth = $sub === '' ? 0 : count(explode('/', $sub));
        return $depth === 0 ? '' : str_repeat('../', $depth);
    }
    return '';
}

/** @return array<string, mixed> */
function ai0_resolve_fresh_context(string $ai0Dir, string $docRoot, string $scriptName, string $fallbackDir): array
{
    $bs = chr(92);
    $ai0Clean = rtrim($ai0Dir, '/');
    $root = '';
    $baseDir = basename($ai0Clean);
    $scriptClean = '';

    if ($docRoot !== '' && $scriptName !== '' && is_dir($docRoot)) {
        $scriptClean = rtrim(dirname($docRoot . '/' . ltrim($scriptName, '/')), '/');
        $found = ai0_find_mount_upward($scriptClean, $docRoot);
        if ($found !== null) {
            $baseDir = $found['base_dir'];
            $root = $found['root'];
        }
    }
    if ($root === '') {
        $scriptFile = (string) ($_SERVER['SCRIPT_FILENAME'] ?? '');
        $scriptClean = $scriptFile !== ''
            ? rtrim(dirname(str_replace($bs, '/', $scriptFile)), '/')
            : rtrim(str_replace($bs, '/', $fallbackDir), '/');
        $root = rtrim(str_replace($bs, '/', dirname($ai0Clean)), '/') ?: '/';
    }

    return [
        'root'       => $root,
        'match'      => $baseDir,
        'base_dir'   => $baseDir,
        'target_abs' => $scriptClean,
        'origin_abs' => $root,
        'up_rel'     => ai0_compute_up_rel($root, $scriptClean),
        'down_rel'   => '',
        'via_stub'   => false,
    ];
}

/** @param array<string, mixed> $ctx */
function ai0_resolve_active_project_root(array $ctx, string $rootClean): string
{
    $bs = chr(92);
    $state = ai0_get_state($ctx);
    $saved = rtrim(str_replace($bs, '/', (string) ($state['project_root'] ?? '')), '/');
    $reqRaw = trim((string) ($_GET['set_root'] ?? ''));
    $req = $reqRaw !== '' ? (rtrim(str_replace($bs, '/', $reqRaw), '/') ?: '/') : '';

    if ($req !== '' && !str_contains($req, '..') && is_dir($req)) {
        if ($saved !== $req) {
            $state['project_root'] = $req;
            ai0_save_state($ctx, $state);
        }
        return $req;
    }
    if ($saved !== '' && !str_contains($saved, '..') && is_dir($saved)) {
        return $saved;
    }
    if ($saved !== $rootClean) {
        $state['project_root'] = $rootClean;
        ai0_save_state($ctx, $state);
    }
    return $rootClean;
}