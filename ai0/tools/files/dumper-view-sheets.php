<?php
// PATH: ai0/tools/files/dumper-view-sheets.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit;
}

/**
 * @param array<string, mixed> $purgeScan
 * @param array<string, mixed> $restoreScan
 */
function dumper_render_maintenance_sheets(
    array $purgeScan,
    array $restoreScan,
    int $purgeCount,
    int $restoreCount,
    string $scopeRel,
    string $currentRoot,
    bool $explicitScan
): void {
    $closeTxt = dumper_h(L('Close', 'Cerrar'));
    ?>
    <template data-j0-template="ai0-sheet-purge">
        <div class="j0ui-window-sheet-inner">
            <div class="j0ui-window-sheet-head">
                <strong><?= dumper_h(L('Trash', 'Papelera')) ?> <span class="j0ui-badge"><?= $purgeCount ?></span></strong>
                <button type="button" class="j0ui-btn j0ui-btn--sm" data-j0-action="ui:sheet-close"><?= $closeTxt ?></button>
            </div>
            <div class="j0ui-window-sheet-body">
                <?php purge_render_view([
                    'scan' => $purgeScan, 'flash' => null, 'scopeRel' => $scopeRel,
                    'restoreUrl' => '', 'activeRoot' => $currentRoot,
                    'embedded' => true, 'explicitScan' => $explicitScan,
                ]); ?>
            </div>
        </div>
    </template>
    <template data-j0-template="ai0-sheet-restore">
        <div class="j0ui-window-sheet-inner">
            <div class="j0ui-window-sheet-head">
                <strong><?= dumper_h(L('Restore points', 'Puntos de restauración')) ?> <span class="j0ui-badge"><?= $restoreCount ?></span></strong>
                <button type="button" class="j0ui-btn j0ui-btn--sm" data-j0-action="ui:sheet-close"><?= $closeTxt ?></button>
            </div>
            <div class="j0ui-window-sheet-body">
                <?php restore_render_view([
                    'scan' => $restoreScan, 'flash' => null, 'scopeRel' => $scopeRel,
                    'purgeUrl' => '', 'activeRoot' => $currentRoot,
                    'embedded' => true, 'explicitScan' => $explicitScan,
                ]); ?>
            </div>
        </div>
    </template>
    <?php
}