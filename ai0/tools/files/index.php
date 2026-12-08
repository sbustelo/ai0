<?php
// PATH: ai0/tools/files/index.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    define('J0_EXEC', true);
}

require_once dirname(__DIR__, 2) . '/core/ai0-context.php';
require_once dirname(__DIR__, 2) . '/ui/ui-layout.php';
require_once __DIR__ . '/dumper-config.php';
require_once __DIR__ . '/dumper-scanner.php';
require_once __DIR__ . '/dumper-formatter.php';
require_once __DIR__ . '/dumper-view.php';
require_once __DIR__ . '/files-post-handler.php';
require_once __DIR__ . '/files-scan-state.php';
require_once __DIR__ . '/files-patcher-ctrl.php';
require_once __DIR__ . '/files-tools-ctrl.php';
require_once dirname(__DIR__) . '/purge/purge-manager.php';
require_once dirname(__DIR__) . '/purge/purge-view.php';
require_once dirname(__DIR__) . '/restore/restore-manager.php';
require_once dirname(__DIR__) . '/restore/restore-view.php';

$ctx = ai0_resolve_context(__DIR__);
$state = ai0_get_state($ctx);
$debug = (bool) ($state['debug'] ?? false);

$dumperConfig = dumper_load_config($ctx);

$bs = chr(92);
$defaultRoot = rtrim(str_replace($bs, '/', (string) ($ctx['project_root'] ?? $ctx['root'] ?? __DIR__)), '/');
if ($defaultRoot === '') {
    $defaultRoot = '/';
}

$iconsCfg = j0_config_json('icons', $ctx['domains']);
$navHighlightedRel = '';
$navInput = trim((string) ($_GET['nav'] ?? ''));

if ($navInput !== '' && function_exists('ai0_resolve_postel_path')) {
    $fromRaw = (string) ($_GET['from'] ?? '');
    $fromClean = $fromRaw !== '' ? ai0_parse_input_path($fromRaw, $defaultRoot, $iconsCfg) : '';
    $fromRoot = ($fromClean !== '' && !str_contains($fromClean, '..') && is_dir($fromClean)) ? $fromClean : $defaultRoot;
    $navRes = ai0_resolve_postel_path($navInput, $fromRoot, $defaultRoot, $iconsCfg, (string) ($ctx['temp_dir'] ?? ''));
    $browseRoot = $navRes['dir'];
    if ($navRes['matched'] && $navRes['kind'] === 'file') {
        $navHighlightedRel = $navRes['file_rel'];
    } elseif (!$navRes['matched']) {
        $_GET['q'] = $navRes['fallback_query'];
    }
} else {
    $requestedRoot = (string) ($_POST['browse_root'] ?? $_GET['browse'] ?? $_GET['root'] ?? '');
    $cleanReqRoot = ai0_parse_input_path($requestedRoot, $defaultRoot, $iconsCfg);
    if ($cleanReqRoot === '') {
        $cleanReqRoot = '/';
    }

    $browseRoot = ($requestedRoot !== '' && !str_contains($cleanReqRoot, '..') && is_dir($cleanReqRoot))
        ? $cleanReqRoot
        : $defaultRoot;
}

if (((string) ($_GET['init_root'] ?? '')) === '1') {
    if (ai0_set_project_root($ctx, $browseRoot)) {
        $defaultRoot = $browseRoot;
    }
} else {
    $nearestMarker = ai0_find_root_marker($browseRoot, $iconsCfg);
    if ($nearestMarker !== null && $nearestMarker['dir'] !== '' && $nearestMarker['dir'] !== $defaultRoot) {
        if (ai0_set_project_root($ctx, $nearestMarker['dir'])) {
            $defaultRoot = $nearestMarker['dir'];
        }
    }
}

$scopeRel = (string) ($ctx['down_rel'] ?? '');
if (isset($_GET['scope']) && $_GET['scope'] === 'root') {
    $scopeRel = '';
}
if ($browseRoot !== $defaultRoot) {
    $scopeRel = '';
}
$scanRoot = $scopeRel !== '' ? rtrim($browseRoot, '/') . '/' . trim($scopeRel, '/') : $browseRoot;
$isInsideDefault = ($browseRoot === $defaultRoot) || str_starts_with(rtrim($browseRoot, '/') . '/', rtrim($defaultRoot, '/') . '/');
$explicitScan = ((string) ($_POST['scan'] ?? $_GET['scan'] ?? '')) === '1';
$isShallowMode = !$isInsideDefault && !$explicitScan;
$ctx['active_root'] = $defaultRoot;

$flash = null;
$flashType = 'j0ui-alert-success';
$dumpOutput = null;
$compact = false;

$rawTab = (string) ($_POST['active_tab'] ?? $_GET['tab'] ?? '');
$validTabs = ['view', 'dump', 'patcher', 'sync', 'i18n', 'config', 'purge', 'restore'];
$hasExplicitTab = in_array($rawTab, $validTabs, true);
$activeTab = $hasExplicitTab ? $rawTab : 'view';

$domains = ($browseRoot === $defaultRoot)
    ? $ctx['domains']
    : j0_config_domains($browseRoot, $ctx['ai0_dir'], 'ai0');
$scopedCfg = ($browseRoot === $defaultRoot) ? $dumperConfig : dumper_load_config(['domains' => $domains]);
$prefixCfg = is_array($scopedCfg['prefixes'] ?? null) ? $scopedCfg['prefixes'] : [];

j0_i18n_config(['unit_dirs' => [dirname(__DIR__) . '/patcher']]);
$settingsExts = files_load_settings_exts();
$patcherVm = files_build_patcher_vm('', [], null, null, $defaultRoot, null, $ctx, $iconsCfg);
$projectName = basename($browseRoot) ?: 'project';
$downloadName = "_{$projectName}-" . date('Y-m-d--H-i-s') . '.dump.txt';

if (($_SERVER['REQUEST_METHOD'] ?? '') === 'POST') {
    $postAction = (string) ($_POST['action'] ?? '');
    $cfgFlash = files_handle_settings_post($postAction, $state, $ctx, $settingsExts);
    if ($cfgFlash !== null) {
        $flash = $cfgFlash;
        $debug = (bool) ($state['debug'] ?? false);
        $activeTab = 'config';
        $hasExplicitTab = true;
    } else {
        $pRes = files_handle_patcher_post($postAction, $_POST, $ctx, $defaultRoot, $iconsCfg);
        if ($pRes !== null) {
            $patcherVm = $pRes;
            $activeTab = 'patcher';
            $hasExplicitTab = true;
        } elseif ($postAction === 'i18n_analyze') {
            $activeTab = 'i18n';
            $hasExplicitTab = true;
        } else {
            $postRes = files_handle_post($ctx, $_POST, $browseRoot, $scanRoot, $defaultRoot, $dumperConfig, $prefixCfg, $activeTab, $hasExplicitTab);
            $flash = $postRes['flash'];
            $flashType = $postRes['flash_type'];
            $dumpOutput = $postRes['dump_output'];
            $compact = $postRes['compact'];
            $activeTab = $postRes['active_tab'];
            $hasExplicitTab = $postRes['has_explicit_tab'];
            if (is_string($dumpOutput)) {
                $patcherVm['output'] = $dumpOutput;
                $patcherVm['badge'] = 'DUMP';
                $patcherVm['downloadName'] = $downloadName;
                $activeTab = 'patcher';
                $hasExplicitTab = true;
            }
        }
    }
}

$scanState = files_build_scan_state($browseRoot, $scopeRel, $defaultRoot, $isShallowMode, $ctx, $dumperConfig, $prefixCfg);
$i18nVm = files_build_i18n_vm($ctx, $_POST, $defaultRoot);
$configVm = ['ctx' => $ctx, 'debug' => $debug, 'exts' => $settingsExts, 'appInfo' => files_load_app_info()];
$fullProjectUrl = (!$isShallowMode && $scopeRel !== '') ? '?scope=root' : null;

$ctx['active_tab'] = $activeTab;
$ctx['has_explicit_tab'] = $hasExplicitTab;
ai0_render_head('ai0', $ctx, 'files', $debug);
if ($flash !== null) {
    echo '<div class="j0ui-alert-inline j0ui-flash-toast ' . htmlspecialchars($flashType, ENT_QUOTES, 'UTF-8') . '">' . htmlspecialchars($flash, ENT_QUOTES, 'UTF-8') . '</div>';
}
dumper_render_view([
    'scan'            => $scanState['scan'],
    'categories'      => $dumperConfig['categories'],
    'compact'         => $compact,
    'resolveSymlinks' => isset($_POST['resolve_symlinks']) && $_POST['resolve_symlinks'] === '1',
    'scopeRel'        => $scopeRel,
    'fullProjectUrl'  => $fullProjectUrl,
    'pathLevels'      => $scanState['path_levels'],
    'browseRoot'      => $browseRoot,
    'canRevealFinder' => PHP_OS_FAMILY === 'Darwin',
    'icons'           => $iconsCfg,
    'apiUrl'          => ai0_url($ctx, 'tools/files/api.php'),
    'tempDir'         => (string) ($ctx['temp_dir'] ?? ''),
    'defaultRoot'     => $defaultRoot,
    'isShallowMode'   => $isShallowMode,
    'explicitScan'    => $explicitScan,
    'shallowItems'    => $scanState['shallow_items'],
    'purgeScan'       => $scanState['purge_scan'],
    'restoreScan'     => $scanState['restore_scan'],
    'activeTab'       => $activeTab,
    'hasExplicitTab'  => $hasExplicitTab,
    'patcherVm'       => $patcherVm,
    'i18nVm'          => $i18nVm,
    'configVm'        => $configVm,
    'highlightedRel'  => $navHighlightedRel !== '' ? $navHighlightedRel : (string) ($_POST['rel_path'] ?? ''),
]);
ai0_render_foot($ctx, $debug);
