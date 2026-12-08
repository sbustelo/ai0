<?php
// PATH: ai0/tools/restore/restore-view.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

/** @param array<string, mixed> $entry */
function restore_render_file_row(array $entry, string $activeRoot, string $scanFlag, string $btnSingle): void
{
    $origEsc = htmlspecialchars((string) $entry['orig_rel'], ENT_QUOTES, 'UTF-8');
    $bakRel = (string) $entry['backup_rel'];
    $bakRelEsc = htmlspecialchars($bakRel, ENT_QUOTES, 'UTF-8');
    $bakBaseEsc = htmlspecialchars(basename($bakRel), ENT_QUOTES, 'UTF-8');
    ?>
    <li class="j0ui-restore-row">
        <span><?= $origEsc ?> <span class="j0ui-muted">(<?= $bakBaseEsc ?>)</span></span>
        <form method="post" class="j0ui-inline-form">
            <input type="hidden" name="action" value="restore_single">
            <input type="hidden" name="active_tab" value="restore">
            <input type="hidden" name="browse_root" value="<?= $activeRoot ?>">
            <input type="hidden" name="scan" value="<?= $scanFlag ?>">
            <input type="hidden" name="backup_rel" value="<?= $bakRelEsc ?>">
            <button type="submit" class="j0ui-btn"><?= $btnSingle ?></button>
        </form>
    </li>
    <?php
}

/** @param array<int, array<string, mixed>> $entries */
function restore_render_batch_card(string $ts, array $entries, string $activeRoot, string $scanFlag): void
{
    $tsEsc = htmlspecialchars($ts, ENT_QUOTES, 'UTF-8');
    $confirmEsc = htmlspecialchars(
        L('Restore entire batch {0}?', '¿Restaurar el lote completo {0}?', [$ts]),
        ENT_QUOTES,
        'UTF-8'
    );
    $filesTxt = htmlspecialchars(L('files', 'archivos'), ENT_QUOTES, 'UTF-8');
    $btnBatch = htmlspecialchars(L('Restore Batch', 'Restaurar Lote'), ENT_QUOTES, 'UTF-8');
    $btnSingle = htmlspecialchars(L('Restore file', 'Restaurar archivo'), ENT_QUOTES, 'UTF-8');
    ?>
    <div class="j0ui-restore-batch">
        <div class="j0ui-restore-head">
            <div>
                <strong class="j0ui-mono"><?= $tsEsc ?></strong>
                <span class="j0ui-badge"><?= count($entries) ?> <?= $filesTxt ?></span>
            </div>
            <form method="post" class="j0ui-inline-form" data-j0-confirm="<?= $confirmEsc ?>">
                <input type="hidden" name="action" value="restore_batch">
                <input type="hidden" name="active_tab" value="restore">
                <input type="hidden" name="browse_root" value="<?= $activeRoot ?>">
                <input type="hidden" name="scan" value="<?= $scanFlag ?>">
                <input type="hidden" name="timestamp" value="<?= $tsEsc ?>">
                <button type="submit" class="j0ui-btn j0ui-btn--primary"><?= $btnBatch ?></button>
            </form>
        </div>
        <ul class="j0ui-restore-files j0ui-mono">
            <?php foreach ($entries as $entry): ?>
                <?php restore_render_file_row((array) $entry, $activeRoot, $scanFlag, $btnSingle); ?>
            <?php endforeach; ?>
        </ul>
    </div>
    <?php
}

/** @param array<string, mixed> $vm */
function restore_render_view(array $vm): void
{
    $scan = is_array($vm['scan'] ?? null) ? $vm['scan'] : ['batches' => [], 'total_files' => 0];
    $flash = isset($vm['flash']) && is_string($vm['flash']) ? $vm['flash'] : null;
    $scopeRel = (string) ($vm['scopeRel'] ?? '');
    $scopeEsc = htmlspecialchars($scopeRel === '' ? L('Entire project', 'Proyecto completo') : $scopeRel, ENT_QUOTES, 'UTF-8');
    $batches = is_array($scan['batches'] ?? null) ? $scan['batches'] : [];
    $purgeUrl = htmlspecialchars((string) ($vm['purgeUrl'] ?? ''), ENT_QUOTES, 'UTF-8');
    $activeRoot = htmlspecialchars((string) ($vm['activeRoot'] ?? ''), ENT_QUOTES, 'UTF-8');
    $scanFlag = !empty($vm['explicitScan']) ? '1' : '0';
    $titleTxt = htmlspecialchars(L('Backup Batches', 'Lotes de Respaldo'), ENT_QUOTES, 'UTF-8');
    $filesWord = htmlspecialchars(L('backup files', 'archivos de respaldo'), ENT_QUOTES, 'UTF-8');
    ?>
    <?php if ($flash !== null): ?>
        <div class="j0ui-alert-inline j0ui-alert-success"><?= htmlspecialchars($flash, ENT_QUOTES, 'UTF-8') ?></div>
    <?php endif; ?>
    <j0-pane class="<?= !empty($vm['embedded']) ? '' : 'j0ui-card j0ui-pane-card' ?>">
        <j0-region role="head">
        <div class="j0ui-tree-toolbar">
            <div>
                <strong><?= $titleTxt ?> <code class="j0ui-mono">_📦</code> (<?= count($batches) ?>)</strong>
                <span class="j0ui-badge"><?= $scopeEsc ?></span>
                <span class="j0ui-muted"><?= (int) ($scan['total_files'] ?? 0) ?> <?= $filesWord ?></span>
            </div>
            <?php if (empty($vm['embedded']) && $purgeUrl !== ''): ?>
                <div class="j0ui-push-end">
                    <a class="j0ui-btn" href="<?= $purgeUrl ?>"><?= htmlspecialchars(L('Clean up in purge', 'Limpiar en purge'), ENT_QUOTES, 'UTF-8') ?></a>
                </div>
            <?php endif; ?>
        </div>
        </j0-region>
        <j0-region role="body" class="j0ui-scroll-area">
        <?php if ($batches === []): ?>
            <p class="j0ui-muted"><?= htmlspecialchars(L('No timestamped _📦 backup batches found.', 'No se encontraron lotes de respaldo _📦.'), ENT_QUOTES, 'UTF-8') ?></p>
        <?php else: ?>
            <div class="j0ui-stack">
                <?php foreach ($batches as $ts => $entries): ?>
                    <?php restore_render_batch_card((string) $ts, (array) $entries, $activeRoot, $scanFlag); ?>
                <?php endforeach; ?>
            </div>
        <?php endif; ?>
        </j0-region>
    </j0-pane>
    <?php
}