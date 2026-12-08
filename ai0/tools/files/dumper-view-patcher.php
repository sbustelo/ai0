<?php
// PATH: ai0/tools/files/dumper-view-patcher.php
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
    $lead = dumper_h(L('The active Project Root differs from the declared ROOT path:', 'El Project Root activo difiere de la ruta ROOT declarada:'));
    ?>
    <div class="j0ui-modal-backdrop" role="dialog" aria-modal="true" aria-label="<?= $title ?>">
        <div class="j0ui-modal">
            <div class="j0ui-modal-head"><h3><?= $title ?></h3></div>
            <p><?= $lead ?></p>
            <div class="j0ui-subbox j0ui-mono">
                <div><strong><?= dumper_h(L('Current:', 'Actual:')) ?></strong> <?= dumper_h((string) ($mis['current'] ?? '')) ?></div>
                <div><strong><?= dumper_h(L('Declared:', 'Declarado:')) ?></strong> <?= dumper_h((string) ($mis['declared'] ?? '')) ?></div>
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

/** @param array<string, mixed> $p */
function dumper_render_patcher_output_foot(array $p, bool $isHeavy): void
{
    $dlName = dumper_h((string) ($p['downloadName'] ?? 'output.txt'));
    $hasOut = trim((string) ($p['output'] ?? '')) !== '';
    $disAttr = $hasOut ? '' : ' disabled';
    $copyCls = $isHeavy ? 'j0ui-btn' : 'j0ui-btn j0ui-btn--primary';
    $dlCls = $isHeavy ? 'j0ui-btn j0ui-btn--primary' : 'j0ui-btn';
    $reapplyConfirm = dumper_h(L('Already applied. Force re-apply anyway?', 'Ya fue aplicado. ¿Forzar re-aplicación?'));
    ?>
    <div class="j0ui-actions">
        <button type="button" class="<?= $copyCls ?>" data-j0-action="copy-target" data-j0-target="patcher-out"<?= $disAttr ?>>
            <?= dumper_h(L('Copy for AI', 'Copiar para la IA')) ?>
        </button>
        <button type="button" class="<?= $dlCls ?>" data-j0-action="download-target" data-j0-target="patcher-out" data-j0-filename="<?= $dlName ?>"<?= $disAttr ?>>
            <?= dumper_h(L('Download .txt', 'Descargar .txt')) ?>
        </button>
        <?php if (!empty($p['already'])): ?>
            <form method="post" class="j0ui-inline-form j0ui-push-end" data-j0-confirm="<?= $reapplyConfirm ?>">
                <input type="hidden" name="active_tab" value="patcher">
                <input type="hidden" name="action" value="patcher_apply">
                <input type="hidden" name="force_reapply" value="1">
                <textarea name="commands" data-j0-hidden="true"><?= dumper_h((string) ($p['commands'] ?? '')) ?></textarea>
                <button type="submit" class="j0ui-btn j0ui-btn--ghost-danger"><?= dumper_h(L('Force Re-apply', 'Forzar re-aplicación')) ?></button>
            </form>
        <?php elseif (!empty($p['canRollback'])): ?>
            <?php $rbCls = !empty($p['hasErrors']) ? 'j0ui-btn j0ui-btn--danger' : 'j0ui-btn j0ui-btn--ghost-danger'; ?>
            <form method="post" class="j0ui-inline-form j0ui-push-end">
                <input type="hidden" name="active_tab" value="patcher">
                <input type="hidden" name="action" value="patcher_rollback">
                <input type="hidden" name="timestamp" value="<?= dumper_h((string) ($p['timestamp'] ?? '')) ?>">
                <button type="submit" class="<?= $rbCls ?>"><?= dumper_h(L('Rollback batch', 'Revertir lote')) ?></button>
            </form>
        <?php endif; ?>
    </div>
    <?php
}

/** @param array<string, mixed> $p */
function dumper_render_patcher_pane(string $activeTab, array $p): void
{
    $cls = $activeTab === 'patcher' ? 'j0ui-active' : '';
    $badge = (string) ($p['badge'] ?? '');
    $outStr = (string) ($p['output'] ?? '');
    $outBytes = strlen($outStr);
    $outLines = $outStr === '' ? 0 : (substr_count($outStr, "\n") + 1);
    $isHeavy = $outLines > 1500 || $outBytes > 51200;
    $sizeLabel = $outBytes > 0 ? ($outLines . ' L · ' . round($outBytes / 1024, 1) . ' KB') : '';
    $bCls = (!empty($p['hasErrors']) || !empty($p['already'])) ? 'j0ui-badge-warning' : 'j0ui-badge-accent';
    $inPh = dumper_h(M('patcher.placeholder', 'Paste ai0 commands (CREATE, PATCH, MOVE, DISABLE, DISCARD, DUMP, TREE)...'));
    $outPh = dumper_h(L('Execution report, audit, or requested dump appears here...', 'El reporte, auditoría o dump solicitado aparece acá...'));
    $splitLbl = dumper_h(L('Resize Request and Output', 'Redimensionar Entrada y Salida'));
    ?>
    <j0-pane class="<?= $cls ?> j0ui-patcher-split" data-j0-panel="patcher" data-j0-patcher-split>
        <form method="post" class="j0ui-patcher-req" data-j0-patcher-req>
            <input type="hidden" name="active_tab" value="patcher">
            <div class="j0ui-patcher-bar">
                <strong>Request</strong>
                <span class="j0ui-muted">ai0 commands</span>
            </div>
            <div class="j0ui-patcher-body">
                <textarea name="commands" class="j0ui-textarea j0ui-textarea--fill" spellcheck="false" placeholder="<?= $inPh ?>"><?= dumper_h((string) ($p['commands'] ?? '')) ?></textarea>
            </div>
            <div class="j0ui-patcher-foot">
                <div class="j0ui-actions">
                    <button type="submit" name="action" value="patcher_apply" class="j0ui-btn j0ui-btn--primary"><?= dumper_h(L('Run / Apply', 'Ejecutar / Aplicar')) ?></button>
                    <button type="submit" name="action" value="patcher_dry_run" class="j0ui-btn"><?= dumper_h(L('Dry-Run Preview', 'Vista previa (Dry-Run)')) ?></button>
                </div>
            </div>
        </form>
        <div class="j0ui-row-splitter" role="separator" aria-orientation="horizontal" aria-label="<?= $splitLbl ?>" data-j0-patcher-splitter></div>
        <div class="j0ui-patcher-out">
            <div class="j0ui-patcher-bar">
                <strong>Output</strong>
                <?php if ($badge !== ''): ?>
                    <span class="j0ui-badge <?= $bCls ?>"><?= dumper_h($badge) ?></span>
                <?php endif; ?>
                <?php if ($sizeLabel !== ''): ?>
                    <span class="j0ui-push-end <?= $isHeavy ? 'j0ui-badge j0ui-badge-warning' : 'j0ui-muted j0ui-mono' ?>"><?= dumper_h($sizeLabel) ?></span>
                <?php endif; ?>
            </div>
            <div class="j0ui-patcher-body">
                <textarea class="j0ui-textarea j0ui-textarea--fill" readonly data-j0-copy-source="patcher-out" placeholder="<?= $outPh ?>"><?= htmlspecialchars($outStr, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8') ?></textarea>
            </div>
            <div class="j0ui-patcher-foot"><?php dumper_render_patcher_output_foot($p, $isHeavy); ?></div>
        </div>
        <?php dumper_render_patcher_mismatch_modal($p); ?>
    </j0-pane>
    <?php
}