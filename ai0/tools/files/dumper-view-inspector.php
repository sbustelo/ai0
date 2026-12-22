<?php
// PATH: ai0/tools/files/dumper-view-inspector.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit;
}

function dumper_render_perm_row(string $label, string $permKey): void
{
    ?>
    <tr>
        <td><?= dumper_h($label) ?></td>
        <td>
            <select class="j0ui-btn j0ui-perm-select" data-j0-perm="<?= dumper_h($permKey) ?>" disabled>
                <option value="rw"><?= dumper_h(L('Read & Write', 'Lectura y Escritura')) ?></option>
                <option value="r"><?= dumper_h(L('Read only', 'Solo lectura')) ?></option>
                <option value="none"><?= dumper_h(L('No Access', 'Sin acceso')) ?></option>
            </select>
        </td>
    </tr>
    <?php
}

function dumper_render_inspector_head(): void
{
    $iconTitle = dumper_h(L('Change root icon', 'Cambiar ícono de raíz'));
    $renTitle = dumper_h(L('Rename', 'Renombrar'));
    $backTitle = dumper_h(L('Back to container folder (Esc)', 'Volver a la carpeta contenedora (Esc)'));
    ?>
    <j0-region role="head">
        <div class="j0ui-view-controls">
            <label class="j0ui-cat-main">
                <input type="checkbox" checked data-j0-view-toggle="underscore">
                <span><?= dumper_h(L('Show commented (_)', 'Mostrar comentados (_)')) ?></span>
            </label>
            <label class="j0ui-cat-main">
                <input type="checkbox" checked data-j0-view-toggle="dot">
                <span><?= dumper_h(L('Show hidden (.)', 'Mostrar invisibles (.)')) ?></span>
            </label>
        </div>
        <div class="j0ui-alert-inline" data-j0-insp-status data-j0-hidden="true"></div>
        <div class="j0ui-inspector-head">
            <div class="j0ui-inspector-title">
                <button type="button" class="j0ui-inspector-big-icon-btn" data-j0-insp-edit-root-icon data-j0-editable="true" title="<?= $iconTitle ?>">
                    <span class="j0ui-inspector-big-icon" data-j0-insp-big-icon>📁</span>
                    <span class="j0ui-big-icon-overlay j0ui-icon-mono" aria-hidden="true">✏️</span>
                </button>
                <div class="j0ui-inspector-name-wrap">
                    <span class="j0ui-inspector-name" data-j0-insp-name>/</span>
                    <button type="button" class="j0ui-edit-lock j0ui-icon-mono" data-j0-insp-edit-name data-j0-hidden="true" title="<?= $renTitle ?>">✏️</button>
                </div>
            </div>
            <button type="button" class="j0ui-btn j0ui-push-end" data-j0-insp-back-root data-j0-hidden="true" title="<?= $backTitle ?>">↩ <?= dumper_h(L('Container', 'Contenedor')) ?></button>
        </div>
    </j0-region>
    <?php
}

function dumper_render_inspector_grid(): void
{
    ?>
    <details class="j0ui-details" open>
        <summary><?= dumper_h(L('General', 'General')) ?></summary>
        <div class="j0ui-details-body">
            <div class="j0ui-inspector-grid">
                <div class="j0ui-where-block">
                    <span class="j0ui-inspector-key"><?= dumper_h(L('Where', 'Ubicación')) ?></span>
                    <span class="j0ui-inspector-val j0ui-where-wrap" data-j0-insp-path></span>
                </div>
                <span class="j0ui-inspector-key"><?= dumper_h(L('Kind:', 'Tipo:')) ?></span>
                <span class="j0ui-inspector-val" data-j0-insp-kind>Folder</span>
                <span class="j0ui-inspector-key"><?= dumper_h(L('Size:', 'Tamaño:')) ?></span>
                <span class="j0ui-inspector-val" data-j0-insp-size>-</span>
                <span class="j0ui-inspector-key"><?= dumper_h(L('Modified:', 'Modificado:')) ?></span>
                <span class="j0ui-inspector-val" data-j0-insp-mtime>-</span>
                <span class="j0ui-inspector-key" data-j0-insp-items-row><?= dumper_h(L('Items:', 'Ítems:')) ?></span>
                <span class="j0ui-inspector-val" data-j0-insp-items>0</span>
                <span class="j0ui-inspector-key" data-j0-insp-cat-row data-j0-hidden="true"><?= dumper_h(L('Category:', 'Categoría:')) ?></span>
                <span class="j0ui-inspector-val" data-j0-insp-cat-val data-j0-hidden="true"><span class="j0ui-badge j0ui-badge-accent" data-j0-insp-cat-badge></span></span>
                <span class="j0ui-inspector-key" data-j0-insp-root-row data-j0-hidden="true"><?= dumper_h(L('Root:', 'Raíz:')) ?></span>
                <span class="j0ui-inspector-val" data-j0-insp-root-val data-j0-hidden="true">
                    <label class="j0ui-cat-main">
                        <input type="checkbox" data-j0-insp-root-toggle>
                        <span><?= dumper_h(L('Declared Project Root', 'Project Root declarado')) ?></span>
                    </label>
                </span>
            </div>
        </div>
    </details>
    <?php
}

function dumper_render_inspector_sections(): void
{
    $lockTitle = dumper_h(L('Unlock permissions', 'Desbloquear permisos'));
    ?>
    <details class="j0ui-details" open>
        <summary>
            <span><?= dumper_h(L('Sharing & Permissions', 'Compartir y Permisos')) ?></span>
            <button type="button" class="j0ui-btn j0ui-btn--primary j0ui-push-end" data-j0-perm-save data-j0-hidden="true"><?= dumper_h(L('Save', 'Guardar')) ?></button>
            <button type="button" class="j0ui-edit-lock j0ui-icon-mono" data-j0-perm-lock data-j0-locked="true" title="<?= $lockTitle ?>">🔒</button>
        </summary>
        <div class="j0ui-details-body">
            <table class="j0ui-perm-table">
                <tbody>
                    <?php
                    dumper_render_perm_row(L('Owner (Me)', 'Propietario (Yo)'), 'owner');
                    dumper_render_perm_row(L('Group', 'Grupo'), 'group');
                    dumper_render_perm_row(L('Everyone', 'Todos'), 'everyone');
                    ?>
                </tbody>
            </table>
        </div>
    </details>
    <details class="j0ui-details" data-j0-insp-preview-section data-j0-hidden="true" open>
        <summary><?= dumper_h(L('Preview (first 2048 chars)', 'Vista previa (primeros 2048 caracteres)')) ?></summary>
        <div class="j0ui-details-body">
            <pre class="j0ui-preview-box" data-j0-insp-preview></pre>
        </div>
    </details>
    <?php
}

function dumper_render_inspector_maintenance(int $purgeCount, int $restoreCount): void
{
    if ($purgeCount === 0 && $restoreCount === 0) {
        return;
    }
    ?>
    <div class="j0ui-insp-maint">
        <?php if ($purgeCount > 0): ?>
            <div class="j0ui-insp-maint-row">
                <span><?= dumper_h(L('Trash', 'Papelera')) ?> <span class="j0ui-badge"><?= $purgeCount ?></span></span>
                <button type="button" class="j0ui-btn j0ui-btn--sm" data-j0-sheet-open="ai0-sheet-purge" data-j0-sheet-placement="top"><?= dumper_h(L('Review...', 'Revisar...')) ?></button>
            </div>
        <?php endif; ?>
        <?php if ($restoreCount > 0): ?>
            <div class="j0ui-insp-maint-row">
                <span><?= dumper_h(L('Restore points', 'Puntos de restauración')) ?> <span class="j0ui-badge"><?= $restoreCount ?></span></span>
                <button type="button" class="j0ui-btn j0ui-btn--sm" data-j0-sheet-open="ai0-sheet-restore" data-j0-sheet-placement="top"><?= dumper_h(L('Review...', 'Revisar...')) ?></button>
            </div>
        <?php endif; ?>
    </div>
    <?php
}

function dumper_render_inspector_panel(string $activeTab, string $apiUrl, int $purgeCount = 0, int $restoreCount = 0): void
{
    $cls = $activeTab === 'view' ? 'j0ui-active' : '';
    ?>
    <j0-pane class="<?= $cls ?>" data-j0-panel="view" data-j0-inspector-host data-j0-api-url="<?= $apiUrl ?>">
        <?php dumper_render_inspector_head(); ?>
        <j0-region role="body" class="j0ui-scroll-area">
            <?php
            dumper_render_inspector_maintenance($purgeCount, $restoreCount);
            dumper_render_inspector_grid();
            dumper_render_inspector_sections();
            ?>
        </j0-region>
    </j0-pane>
    <?php
}