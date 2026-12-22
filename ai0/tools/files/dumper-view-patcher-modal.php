<?php
// PATH: ai0/tools/files/dumper-view-patcher-modal.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit;
}

/** @param array<string, mixed> $p */
function dumper_render_patcher_mismatch_modal(array $p): void
{
    $mis = is_array($p['rootMismatch'] ?? null) ? $p['rootMismatch'] : null;
    if ($mis === null) {
        return;
    }
    $act = ((string) ($mis['action'] ?? 'apply')) === 'dry_run' ? 'patcher_dry_run' : 'patcher_apply';
    $title = dumper_h(L('Project Root Mismatch', 'Diferencia de Project Root'));
    $lead = dumper_h(L(
        'The active Project Root differs from the declared ROOT path:',
        'El Project Root activo difiere de la ruta ROOT declarada:'
    ));
    $curRoot = dumper_h((string) ($mis['current'] ?? ''));
    $decRoot = dumper_h((string) ($mis['declared'] ?? ''));
    ?>
    <div class="j0ui-modal-backdrop" role="dialog" aria-modal="true" aria-label="<?= $title ?>">
        <div class="j0ui-modal">
            <div class="j0ui-modal-head"><h3><?= $title ?></h3></div>
            <p><?= $lead ?></p>
            <div class="j0ui-subbox j0ui-mono">
                <div><strong><?= dumper_h(L('Current:', 'Actual:')) ?></strong> <?= $curRoot ?></div>
                <div><strong><?= dumper_h(L('Declared:', 'Declarado:')) ?></strong> <?= $decRoot ?></div>
            </div>
            <form method="post" class="j0ui-modal-foot">
                <input type="hidden" name="active_tab" value="patcher">
                <input type="hidden" name="confirm_root_switch" value="1">
                <textarea name="commands" data-j0-hidden="true"><?= dumper_h((string) ($p['commands'] ?? '')) ?></textarea>
                <a class="j0ui-btn" href="?tab=patcher"><?= dumper_h(L('Cancel', 'Cancelar')) ?></a>
                <button type="submit" name="action" value="<?= $act ?>" class="j0ui-btn j0ui-btn--primary">
                    <?= dumper_h(L('Switch Root & Run', 'Cambiar Raíz y Ejecutar')) ?>
                </button>
            </form>
        </div>
    </div>
    <?php
}