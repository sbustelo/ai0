<?php
// PATH: ai0/tools/files/dumper-view.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit;
}

require_once __DIR__ . '/dumper-view-tree.php';
require_once __DIR__ . '/dumper-view-toolbar.php';
require_once __DIR__ . '/dumper-view-inspector.php';
require_once __DIR__ . '/dumper-view-panels.php';
require_once __DIR__ . '/dumper-view-extra-tabs.php';

/**
 * Renders the dumper UI view, root navigation controls, VFS category persistence, and context menu.
 *
 * @param array<string, mixed> $vm
 */
/**
 * @param array<string, mixed> $vm
 * @return array<string, mixed>
 */
function dumper_normalize_vm(array $vm): array
{
    $defaults = [
        'scan'           => ['tree' => [], 'counts' => [], 'total_files' => 0, 'included_files' => 0],
        'categories'     => [],
        'dumpOutput'     => null,
        'downloadName'   => 'dump.txt',
        'compact'        => false,
        'browseRoot'     => '',
        'icons'          => [],
        'isShallowMode'  => false,
        'explicitScan'   => false,
        'purgeScan'      => ['discard' => [], 'backup' => [], 'disabled' => [], 'os_junk' => []],
        'restoreScan'    => ['batches' => [], 'total_files' => 0],
        'activeTab'      => 'view',
        'apiUrl'         => '',
        'highlightedRel' => '',
        'defaultRoot'    => '',
    ];
    $m = array_merge($defaults, $vm);
    if (!in_array((string) $m['activeTab'], ['view', 'dump', 'patcher', 'i18n', 'config', 'purge', 'restore'], true)) {
        $m['activeTab'] = 'view';
    }
    $rootMeta = ($m['browseRoot'] !== '' && function_exists('ai0_dir_meta_read')) ? ai0_dir_meta_read((string) $m['browseRoot']) : null;
    $m['rootColor'] = (is_array($rootMeta) && !empty($rootMeta['color']))
        ? (preg_replace('/[^a-z]/', '', strtolower((string) $rootMeta['color'])) ?: '')
        : '';
    return $m;
}

/**
 * @param array<string, mixed> $vm
 * @param array<string, mixed> $m
 * @param array<string, mixed> $ctxForIcon
 */
function dumper_render_left_form(array $vm, array $m, array $ctxForIcon): void
{
    $currentRoot = (string) $m['browseRoot'];
    $isShallow = !empty($m['isShallowMode']);
    $rootColor = (string) $m['rootColor'];
    $highlighted = trim((string) $m['highlightedRel']);
    $scan = (array) $m['scan'];
    $colorAttr = $rootColor !== '' ? (' data-j0-label-color="' . dumper_h($rootColor) . '"') : '';
    ?>
    <form method="post" class="j0ui-pane-form" data-j0-dumper-form>
        <input type="hidden" name="action" value="generate_dump">
        <input type="hidden" name="active_tab" value="dump">
        <input type="hidden" name="browse_root" value="<?= dumper_h($currentRoot) ?>">
        <input type="hidden" name="scan" value="<?= !empty($m['explicitScan']) ? '1' : '0' ?>">
        <input type="hidden" name="compact" value="<?= !empty($m['compact']) ? '1' : '0' ?>" data-j0-compact-input>
        <input type="hidden" name="resolve_symlinks" value="<?= !empty($m['resolveSymlinks']) ? '1' : '0' ?>" data-j0-symlinks-input>

        <j0-pane class="j0ui-pane" data-j0-root-pane<?= $colorAttr ?>>
            <j0-region role="head">
                <?php dumper_render_tree_toolbar($vm, $currentRoot, $isShallow, $ctxForIcon); ?>
            </j0-region>
            <j0-region role="body">
                <?php if ($isShallow): ?>
                    <?php dumper_render_shallow_list((array) ($vm['shallowItems'] ?? []), $currentRoot, $highlighted, $ctxForIcon); ?>
                <?php else: ?>
                    <ul class="j0ui-tree-root j0ui-scroll-area" data-j0-tree-root>
                        <?php dumper_render_tree_nodes((array) ($scan['tree'] ?? []), $highlighted, $currentRoot, $ctxForIcon); ?>
                    </ul>
                    <div class="j0ui-miller-host" data-j0-miller-host data-j0-hidden="true"></div>
                <?php endif; ?>
            </j0-region>
        </j0-pane>
    </form>
    <?php
}

function dumper_render_view(array $vm): void
{
    $m = dumper_normalize_vm($vm);
    $currentRoot = (string) $m['browseRoot'];
    $iconsCfg = (array) $m['icons'];
    $isShallow = !empty($m['isShallowMode']);
    $apiUrl = dumper_h((string) $m['apiUrl']);
    $ctxForIcon = ['root' => (string) ($m['defaultRoot'] ?: $currentRoot), 'ai0_dir' => dirname(__DIR__, 2)];
    $splitAria = dumper_h(L('Resize explorer columns', 'Redimensionar columnas del explorador'));

    ?>
    <div class="j0ui-grid-explorer" data-j0-tree-host data-j0-files-workspace data-j0-api-url="<?= $apiUrl ?>" data-j0-tree-root-key="<?= dumper_h($currentRoot) ?>">
        <?php dumper_render_left_form($vm, $m, $ctxForIcon); ?>
        <div class="j0ui-col-splitter" role="separator" aria-orientation="vertical" aria-label="<?= $splitAria ?>" data-j0-files-splitter></div>
        <j0-pane class="j0ui-pane j0ui-files-right-pane">
            <?php if ($isShallow): ?>
                <?php dumper_render_shallow_right_pane($vm, $currentRoot, $ctxForIcon); ?>
            <?php else: ?>
                <?php
                dumper_render_workspace_tabs(
                    $vm,
                    (string) $m['activeTab'],
                    $apiUrl,
                    (array) $m['scan'],
                    (array) $m['categories'],
                    !empty($m['compact']),
                    (array) $m['purgeScan'],
                    (array) $m['restoreScan'],
                    $currentRoot,
                    !empty($m['explicitScan'])
                );
                ?>
            <?php endif; ?>
        </j0-pane>
    </div>
    <?php
    ai0_render_context_menu($iconsCfg, ['root_field' => 'browse_root', 'can_reveal' => !empty($vm['canRevealFinder'])]);
    dumper_render_ssot_boot($iconsCfg, $currentRoot, (string) ($vm['defaultRoot'] ?? ''));
}



/**
 * @param array<string, mixed> $vm
 * @param array<string, mixed> $scan
 * @param array<string, array<string, mixed>> $categories
 * @param array<string, mixed> $purgeScan
 * @param array<string, mixed> $restoreScan
 */
function dumper_render_workspace_tabs(
    array $vm,
    string $activeTab,
    string $apiUrl,
    array $scan,
    array $categories,
    bool $compact,
    array $purgeScan,
    array $restoreScan,
    string $currentRoot,
    bool $explicitScan
): void {
    $purgeCount = count($purgeScan['discard'] ?? []) + count($purgeScan['backup'] ?? []) + count($purgeScan['os_junk'] ?? []);
    $restoreCount = count($restoreScan['batches'] ?? []);
    $scopeRel = (string) ($vm['scopeRel'] ?? '');
    $patcherVm = is_array($vm['patcherVm'] ?? null) ? $vm['patcherVm'] : [];
    $i18nVm = is_array($vm['i18nVm'] ?? null) ? $vm['i18nVm'] : [];
    $configVm = is_array($vm['configVm'] ?? null) ? $vm['configVm'] : [];
    ?>
    <j0-region role="body" data-j0-pane-group="explorer-workspace">
        <?php
        dumper_render_inspector_panel($activeTab, $apiUrl, $purgeCount, $restoreCount);
        dumper_render_dump_panel($activeTab, $scan, $categories, $compact);
        dumper_render_patcher_pane($activeTab, $patcherVm);
        dumper_render_i18n_pane($activeTab, $i18nVm);
        dumper_render_config_pane($activeTab, $configVm);
        ?>
        <j0-pane class="<?= $activeTab === 'purge' ? 'j0ui-active' : '' ?>" data-j0-panel="purge">
            <?php purge_render_view(['scan' => $purgeScan, 'flash' => null, 'scopeRel' => $scopeRel, 'restoreUrl' => '', 'activeRoot' => $currentRoot, 'embedded' => true, 'explicitScan' => $explicitScan]); ?>
        </j0-pane>
        <j0-pane class="<?= $activeTab === 'restore' ? 'j0ui-active' : '' ?>" data-j0-panel="restore">
            <?php restore_render_view(['scan' => $restoreScan, 'flash' => null, 'scopeRel' => $scopeRel, 'purgeUrl' => '', 'activeRoot' => $currentRoot, 'embedded' => true, 'explicitScan' => $explicitScan]); ?>
        </j0-pane>
    </j0-region>
    <?php
}