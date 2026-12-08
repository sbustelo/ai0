<?php
// PATH: ai0/tools/purge/purge-view-groups.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

/**
 * @param array<int, array{rel: string, marker: string, warn: bool}> $reclaimItems
 * @param array<int, array<string, mixed>> $disabled
 * @param array<int, array<string, mixed>> $osJunk
 * @return array<int, array<string, mixed>>
 */
function purge_build_view_groups(array $reclaimItems, array $disabled, array $osJunk): array
{
    $disabledItems = array_map(
        static fn(array $e): array => ['rel' => (string) $e['rel'], 'marker' => '_', 'warn' => false],
        $disabled
    );
    $osItems = array_map(
        static fn(array $e): array => ['rel' => (string) $e['rel'], 'marker' => (string) $e['marker'], 'warn' => false],
        $osJunk
    );

    return [
        [
            'title'       => L(
                'Preselected: Discarded (_🗑️ / __) & Backups (_📦)',
                'Preseleccionados: Descartados (_🗑️ / __) y Respaldos (_📦)'
            ),
            'desc'        => L(
                'Mechanical backups and discarded files marked by default for safe cleanup.',
                'Respaldos mecánicos y archivos descartados marcados por defecto para limpieza segura.'
            ),
            'empty_msg'   => L('Nothing queued for reclamation.', 'Nada en cola para limpiar.'),
            'items'       => $reclaimItems,
            'preselected' => true,
        ],
        [
            'title'       => L('Protected: Disabled / Private (_)', 'Protegidos: Deshabilitados / Privados (_)'),
            'desc'        => L(
                'Human-disabled modules or private notes. Unchecked by default.',
                'Módulos deshabilitados manualmente o notas privadas. Desmarcados por defecto.'
            ),
            'empty_msg'   => L('No single-underscore items found.', 'No se encontraron elementos con guion bajo simple.'),
            'items'       => $disabledItems,
            'preselected' => false,
        ],
        [
            'title'       => L(
                'Preselected: OS Junk (.DS_Store / Thumbs.db / ._*)',
                'Preseleccionados: Basura del Sistema (.DS_Store / Thumbs.db / ._*)'
            ),
            'desc'        => L(
                'Operating system metadata files safe to purge.',
                'Archivos de metadatos del sistema operativo seguros de eliminar.'
            ),
            'empty_msg'   => L('No OS junk files detected.', 'No se detectó basura del sistema operativo.'),
            'items'       => $osItems,
            'preselected' => true,
        ],
    ];
}

/** @param array<string, mixed> $grp */
function purge_render_group_card(array $grp, string $ofWord): void
{
    $grpItems = (array) $grp['items'];
    $grpTotal = count($grpItems);
    $pre = !empty($grp['preselected']);
    $grpChecked = $pre ? $grpTotal : 0;
    $isEmpty = ($grpTotal === 0);
    $ofEsc = htmlspecialchars($ofWord, ENT_QUOTES, 'UTF-8');
    $selAllTxt = htmlspecialchars(L('Select all', 'Seleccionar todo'), ENT_QUOTES, 'UTF-8');
    $clearTxt = htmlspecialchars(L('Clear', 'Limpiar'), ENT_QUOTES, 'UTF-8');
    ?>
    <details class="j0ui-card j0ui-purge-group" data-j0-purge-group <?= $isEmpty ? 'data-j0-empty="true"' : '' ?>>
        <summary class="j0ui-purge-summary">
            <?= htmlspecialchars((string) $grp['title'], ENT_QUOTES, 'UTF-8') ?>
            (<span data-j0-purge-counter data-j0-label-of="<?= $ofEsc ?>"><?= $grpChecked ?> <?= $ofEsc ?> <?= $grpTotal ?></span>)
        </summary>
        <div class="j0ui-purge-body">
            <p class="j0ui-muted"><?= htmlspecialchars((string) $grp['desc'], ENT_QUOTES, 'UTF-8') ?></p>
            <?php if ($isEmpty): ?>
                <p class="j0ui-muted"><?= htmlspecialchars((string) $grp['empty_msg'], ENT_QUOTES, 'UTF-8') ?></p>
            <?php else: ?>
                <div class="j0ui-actions">
                    <button type="button" class="j0ui-btn" data-j0-purge-select="all"><?= $selAllTxt ?></button>
                    <button type="button" class="j0ui-btn" data-j0-purge-select="none"><?= $clearTxt ?></button>
                </div>
                <ul class="j0ui-cat-list">
                    <?php foreach ($grpItems as $entry): ?>
                        <?php
                        $relEsc = htmlspecialchars((string) $entry['rel'], ENT_QUOTES, 'UTF-8');
                        $mkEsc = htmlspecialchars((string) $entry['marker'], ENT_QUOTES, 'UTF-8');
                        $warnCls = !empty($entry['warn']) ? 'j0ui-badge-warning' : '';
                        ?>
                        <li class="j0ui-cat-item">
                            <label class="j0ui-cat-main j0ui-mono">
                                <input type="checkbox" name="items[]" value="<?= $relEsc ?>" <?= $pre ? 'checked' : '' ?>>
                                <span><?= $relEsc ?></span>
                            </label>
                            <span class="j0ui-badge <?= $warnCls ?>"><?= $mkEsc ?></span>
                        </li>
                    <?php endforeach; ?>
                </ul>
            <?php endif; ?>
        </div>
    </details>
    <?php
}