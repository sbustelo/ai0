<?php
// PATH: ai0/tools/files/dumper-view-patcher.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit;
}

require_once __DIR__ . '/dumper-view-patcher-modal.php';

/** @param array<string, mixed> $p */
function dumper_render_patcher_extra_action(array $p): void
{
    if (!empty($p['already'])) {
        $confirm = dumper_h(L('Already applied. Force re-apply anyway?', 'Ya fue aplicado. ¿Forzar re-aplicación?'));
        $lblForce = dumper_h(L('Force Re-apply', 'Forzar re-aplicación'));
        ?>
        <form method="post" class="j0ui-inline-form" data-j0-confirm="<?= $confirm ?>" data-j0-patcher-form>
            <input type="hidden" name="active_tab" value="patcher">
            <input type="hidden" name="action" value="patcher_apply">
            <input type="hidden" name="force_reapply" value="1">
            <textarea name="commands" data-j0-hidden="true"><?= dumper_h((string) ($p['commands'] ?? '')) ?></textarea>
            <button type="submit" class="j0ui-btn j0ui-btn--ghost-danger"><?= $lblForce ?></button>
        </form>
        <?php
        return;
    }
    if (!empty($p['canRollback'])) {
        $rbCls = !empty($p['hasErrors']) ? 'j0ui-btn j0ui-btn--danger' : 'j0ui-btn j0ui-btn--ghost-danger';
        ?>
        <form method="post" class="j0ui-inline-form">
            <input type="hidden" name="active_tab" value="patcher">
            <input type="hidden" name="action" value="patcher_rollback">
            <input type="hidden" name="timestamp" value="<?= dumper_h((string) ($p['timestamp'] ?? '')) ?>">
            <button type="submit" class="<?= $rbCls ?>"><?= dumper_h(L('Rollback batch', 'Revertir lote')) ?></button>
        </form>
        <?php
    }
}

/** @param array<string, mixed> $p */
function dumper_render_patcher_output_foot(array $p, bool $isHeavy): void
{
    $dlName = dumper_h((string) ($p['downloadName'] ?? 'output.txt'));
    $hasOut = trim((string) ($p['output'] ?? '')) !== '';
    $disAttr = $hasOut ? '' : ' disabled';
    $copyCls = $isHeavy ? 'j0ui-btn' : 'j0ui-btn j0ui-btn--primary';
    $dlCls = $isHeavy ? 'j0ui-btn j0ui-btn--primary' : 'j0ui-btn';
    ?>
    <div class="j0ui-actions">
        <button type="button" class="<?= $copyCls ?>" data-j0-action="copy-target" data-j0-target="patcher-out"<?= $disAttr ?>>
            <?= dumper_h(L('Copy for AI', 'Copiar para la IA')) ?>
        </button>
        <button type="button" class="<?= $dlCls ?>" data-j0-action="download-target"
            data-j0-target="patcher-out" data-j0-filename="<?= $dlName ?>"<?= $disAttr ?>>
            <?= dumper_h(L('Download .txt', 'Descargar .txt')) ?>
        </button>
        <label class="j0ui-muted j0ui-push-end">
            <input type="checkbox" checked data-j0-save-tokens="patcher-out">
            <?= dumper_h(L('Save tokens', 'Ahorrar tokens')) ?>
        </label>
        <?php dumper_render_patcher_extra_action($p); ?>
    </div>
    <?php
}

/** @param array<string, mixed> $p */
/** @param array<string, mixed> $p */
function dumper_render_patcher_out_bar(array $p, string $sizeLabel, bool $isHeavy): void
{
    $badge = (string) ($p['badge'] ?? '');
    $runLabel = (string) ($p['runLabel'] ?? '');
    $bCls = (!empty($p['hasErrors']) || !empty($p['already'])) ? 'j0ui-badge-warning' : 'j0ui-badge-accent';
    $sizeCls = $isHeavy ? 'j0ui-badge j0ui-badge-warning' : 'j0ui-muted j0ui-mono';
    ?>
    <div class="j0ui-patcher-bar">
        <strong>Output</strong>
        <?php if ($runLabel !== ''): ?>
            <span class="j0ui-muted j0ui-mono" data-j0-patcher-run-id><?= dumper_h($runLabel) ?></span>
        <?php endif; ?>
        <?php if ($badge !== ''): ?>
            <span class="j0ui-badge <?= $bCls ?>" data-j0-patcher-status-badge><?= dumper_h($badge) ?></span>
        <?php endif; ?>
        <span class="j0ui-patcher-running-pill" data-j0-patcher-spinner hidden>
            <svg class="j0ui-patcher-spin-icon" viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
                <circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="26 12"/>
            </svg>
            <span><?= dumper_h(L('Running...', 'Ejecutando...')) ?></span>
        </span>
        <?php if ($sizeLabel !== ''): ?>
            <span class="j0ui-push-end <?= $sizeCls ?>"><?= dumper_h($sizeLabel) ?></span>
        <?php endif; ?>
    </div>
    <?php
}

/** @param array<string, mixed> $p */
function dumper_render_patcher_out_pane(array $p): void
{
    $outStr = (string) ($p['output'] ?? '');
    $outBytes = strlen($outStr);
    $outLines = $outStr === '' ? 0 : (substr_count($outStr, "\n") + 1);
    $isHeavy = $outLines > 1500 || $outBytes > 51200;
    $sizeLabel = $outBytes > 0 ? ($outLines . ' L · ' . round($outBytes / 1024, 1) . ' KB') : '';
    $outPh = dumper_h(L(
        'Execution report, audit, or requested dump appears here...',
        'El reporte, auditoría o dump solicitado aparece acá...'
    ));
    $escOut = htmlspecialchars($outStr, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
    ?>
    <div class="j0ui-patcher-out" data-j0-patcher-out-pane>
        <?php dumper_render_patcher_out_bar($p, $sizeLabel, $isHeavy); ?>
        <div class="j0ui-patcher-body">
            <textarea class="j0ui-textarea j0ui-textarea--fill" readonly
                data-j0-copy-source="patcher-out" placeholder="<?= $outPh ?>"><?= $escOut ?></textarea>
        </div>
        <div class="j0ui-patcher-foot"><?php dumper_render_patcher_output_foot($p, $isHeavy); ?></div>
    </div>
    <?php
}

function dumper_render_patcher_pane(string $activeTab, array $p): void
{
    $cls = $activeTab === 'patcher' ? 'j0ui-active' : '';
    $inPh = dumper_h(M('patcher.placeholder', 'Paste ai0 commands (CREATE, PATCH, MOVE, DISABLE, DISCARD, DUMP, TREE)...'));
    $splitLbl = dumper_h(L('Resize Request and Output', 'Redimensionar Entrada y Salida'));
    $lblRun = dumper_h(L('Run / Apply', 'Ejecutar / Aplicar'));
    $lblDry = dumper_h(L('Dry-Run Preview', 'Vista previa (Dry-Run)'));
    $cmds = dumper_h((string) ($p['commands'] ?? ''));
    ?>
    <j0-pane class="<?= $cls ?> j0ui-patcher-split" data-j0-panel="patcher" data-j0-patcher-split>
        <form method="post" class="j0ui-patcher-req" data-j0-patcher-req data-j0-patcher-form>
            <input type="hidden" name="active_tab" value="patcher">
            <div class="j0ui-patcher-bar">
                <strong>Request</strong>
                <span class="j0ui-muted">ai0 commands</span>
            </div>
            <div class="j0ui-patcher-body">
                <textarea
                    name="commands"
                    class="j0ui-textarea j0ui-textarea--fill"
                    spellcheck="false"
                    placeholder="<?= $inPh ?>"
                ><?= $cmds ?></textarea>
            </div>
            <div class="j0ui-patcher-foot">
                <div class="j0ui-actions">
                    <button type="submit" name="action" value="patcher_apply" class="j0ui-btn j0ui-btn--primary"><?= $lblRun ?></button>
                    <button type="submit" name="action" value="patcher_dry_run" class="j0ui-btn"><?= $lblDry ?></button>
                </div>
            </div>
        </form>
        <div class="j0ui-row-splitter" role="separator" aria-orientation="horizontal" aria-label="<?= $splitLbl ?>" data-j0-patcher-splitter></div>
        <?php dumper_render_patcher_out_pane($p); ?>
        <?php dumper_render_patcher_mismatch_modal($p); ?>
    </j0-pane>
    <?php
}