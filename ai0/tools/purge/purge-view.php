<?php
// PATH: ai0/tools/purge/purge-view.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

require_once __DIR__ . '/purge-view-groups.php';

/**
 * @param array<string, mixed> $vm
 * @return array<string, mixed>
 */
function purge_prepare_view_context(array $vm): array
{
    $scan = is_array($vm['scan'] ?? null)
        ? $vm['scan']
        : ['discard' => [], 'backup' => [], 'disabled' => [], 'os_junk' => []];
    $discard = is_array($scan['discard'] ?? null) ? $scan['discard'] : [];
    $backup = is_array($scan['backup'] ?? null) ? $scan['backup'] : [];
    $disabled = is_array($scan['disabled'] ?? null) ? $scan['disabled'] : [];
    $osJunk = is_array($scan['os_junk'] ?? null) ? $scan['os_junk'] : [];

    $reclaim = [];
    foreach ($discard as $dItem) {
        $reclaim[] = ['rel' => (string) $dItem['rel'], 'marker' => (string) $dItem['marker'], 'warn' => true];
    }
    foreach ($backup as $bItem) {
        $reclaim[] = ['rel' => (string) $bItem['rel'], 'marker' => (string) $bItem['marker'], 'warn' => false];
    }

    $checked = count($reclaim) + count($osJunk);
    $scopeRel = (string) ($vm['scopeRel'] ?? '');
    return [
        'flash'      => isset($vm['flash']) && is_string($vm['flash']) ? $vm['flash'] : null,
        'scopeLabel' => $scopeRel === '' ? L('Entire project', 'Proyecto completo') : $scopeRel,
        'checked'    => $checked,
        'totalAny'   => $checked + count($disabled),
        'restoreUrl' => htmlspecialchars((string) ($vm['restoreUrl'] ?? ''), ENT_QUOTES, 'UTF-8'),
        'activeRoot' => htmlspecialchars((string) ($vm['activeRoot'] ?? ''), ENT_QUOTES, 'UTF-8'),
        'embedded'   => !empty($vm['embedded']),
        'scanFlag'   => !empty($vm['explicitScan']) ? '1' : '0',
        'groups'     => purge_build_view_groups($reclaim, $disabled, $osJunk),
    ];
}

function purge_render_submit_btn(int $checked, int $totalAny): void
{
    if ($totalAny <= 0) {
        return;
    }
    $disAttr = $checked === 0 ? 'disabled' : '';
    ?>
    <button type="submit" class="j0ui-btn j0ui-btn--danger" data-j0-purge-submit <?= $disAttr ?>>
        <span><?= htmlspecialchars(L('Delete selected items', 'Eliminar seleccionados'), ENT_QUOTES, 'UTF-8') ?></span>
        <span class="j0ui-nowrap">(<span data-j0-purge-total><?= $checked ?></span>)</span>
    </button>
    <?php
}

/** @param array<string, mixed> $vm */
function purge_render_view(array $vm): void
{
    $c = purge_prepare_view_context($vm);
    $confirmMsg = htmlspecialchars(
        L('Permanently delete selected items?', '¿Eliminar permanentemente los elementos seleccionados?'),
        ENT_QUOTES,
        'UTF-8'
    );
    $ofWord = L('of', 'de');
    ?>
    <?php if ($c['flash'] !== null): ?>
        <div class="j0ui-alert-inline j0ui-alert-success"><?= htmlspecialchars($c['flash'], ENT_QUOTES, 'UTF-8') ?></div>
    <?php endif; ?>
    <form method="post" class="j0ui-pane-form" data-j0-purge-form data-j0-confirm="<?= $confirmMsg ?>">
        <input type="hidden" name="action" value="purge_selected">
        <input type="hidden" name="active_tab" value="purge">
        <input type="hidden" name="browse_root" value="<?= $c['activeRoot'] ?>">
        <input type="hidden" name="scan" value="<?= $c['scanFlag'] ?>">
        <j0-region role="head">
        <div class="j0ui-tree-toolbar">
            <div>
                <strong><?= htmlspecialchars(L('Space Reclamation', 'Limpieza de Espacio'), ENT_QUOTES, 'UTF-8') ?></strong>
                <span class="j0ui-badge"><?= htmlspecialchars($c['scopeLabel'], ENT_QUOTES, 'UTF-8') ?></span>
            </div>
            <div class="j0ui-push-end">
                <?php if (!$c['embedded'] && $c['restoreUrl'] !== ''): ?>
                    <a class="j0ui-btn" href="<?= $c['restoreUrl'] ?>"><?= htmlspecialchars(L('Restore _📦 batches', 'Restaurar lotes _📦'), ENT_QUOTES, 'UTF-8') ?></a>
                <?php endif; ?>
                <?php purge_render_submit_btn((int) $c['checked'], (int) $c['totalAny']); ?>
            </div>
        </div>
        </j0-region>
        <j0-region role="body" class="j0ui-scroll-area">
        <div class="j0ui-stack">
            <?php foreach ($c['groups'] as $grp): ?>
                <?php purge_render_group_card($grp, $ofWord); ?>
            <?php endforeach; ?>
        </div>
        </j0-region>
    </form>
    <?php
}