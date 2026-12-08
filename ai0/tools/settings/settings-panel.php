<?php
// PATH: ai0/tools/settings/settings-panel.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit;
}

/**
 * Renders the Appearance & Typography controls (live JS widget).
 */
function settings_render_font_combo_field(string $slot, string $label, string $placeholder): void
{
    $safeSlot = htmlspecialchars($slot, ENT_QUOTES, 'UTF-8');
    $safePh = htmlspecialchars($placeholder, ENT_QUOTES, 'UTF-8');
    ?>
    <div class="j0ui-field">
        <label class="j0ui-settings-label"><?= htmlspecialchars($label, ENT_QUOTES, 'UTF-8') ?></label>
        <div class="j0ui-font-combo" data-ai0-font-combo="<?= $safeSlot ?>">
            <input type="text" class="j0ui-input-text" autocomplete="off" spellcheck="false" placeholder="<?= $safePh ?>" data-ai0-font-input>
            <ul class="j0ui-font-menu" role="listbox" data-j0-hidden="true" data-ai0-font-menu></ul>
        </div>
        <span class="j0ui-muted" data-ai0-font-status="<?= $safeSlot ?>"></span>
    </div>
    <?php
}

function settings_render_typography_section(): void
{
    $uiPh = L('System UI, Inter, Public Sans...', 'System UI, Inter, Public Sans...');
    $lstPh = L('Default monospace, JetBrains Mono...', 'Monospace por defecto, JetBrains Mono...');
    $lead = L('Enter any system or Google Fonts typeface name.', 'Escribí cualquier tipografía instalada o de Google Fonts.');
    ?>
    <section class="j0ui-section" data-ai0-typography-settings>
        <h2><?= htmlspecialchars(L('Appearance & Typography', 'Apariencia y Tipografía'), ENT_QUOTES, 'UTF-8') ?></h2>
        <p class="j0ui-muted"><?= htmlspecialchars($lead, ENT_QUOTES, 'UTF-8') ?></p>
        <div class="j0ui-settings-grid">
            <?php
            settings_render_font_combo_field('ui', L('Interface typeface', 'Tipografía de interfaz'), $uiPh);
            settings_render_font_combo_field('listing', L('File listing typeface', 'Tipografía de listados'), $lstPh);
            ?>
            <div class="j0ui-field">
                <label class="j0ui-settings-label">
                    <?= htmlspecialchars(L('Base size', 'Tamaño base'), ENT_QUOTES, 'UTF-8') ?>
                    <span class="j0ui-badge" data-ai0-size-readout>16px</span>
                </label>
                <input type="range" min="12" max="22" step="1" value="16" class="j0ui-range" data-ai0-root-size>
            </div>
            <div class="j0ui-field">
                <label class="j0ui-settings-label">
                    <?= htmlspecialchars(L('Base weight', 'Peso base'), ENT_QUOTES, 'UTF-8') ?>
                    <span class="j0ui-badge" data-ai0-weight-readout>400</span>
                </label>
                <input type="range" min="200" max="600" step="50" value="400" class="j0ui-range" data-ai0-weight-normal>
            </div>
        </div>
        <div class="j0ui-actions">
            <button type="button" class="j0ui-btn" data-ai0-action="typography:reset">
                <?= htmlspecialchars(L('Reset defaults', 'Restablecer valores'), ENT_QUOTES, 'UTF-8') ?>
            </button>
        </div>
    </section>
    <?php
}

/**
 * Renders the Environment actions section (Rebuild UI, DEBUG toggle, and extensions) inline.
 *
 * @param array<string, mixed> $ctx
 * @param array<int, array<string, mixed>> $settingsExts
 */
function settings_render_env_section(array $ctx, bool $debug, array $settingsExts = []): void
{
    $dbgLabel = $debug ? L('Disable DEBUG', 'Desactivar DEBUG') : L('Enable DEBUG', 'Activar DEBUG');
    $scope = ((string) ($ctx['down_rel'] ?? '')) === '' ? '/' : (string) $ctx['down_rel'];
    ?>
    <section class="j0ui-section">
        <h2><?= htmlspecialchars(L('Environment', 'Entorno'), ENT_QUOTES, 'UTF-8') ?></h2>
        <div class="j0ui-actions">
            <form method="post" class="j0ui-inline-form">
                <input type="hidden" name="active_tab" value="config">
                <input type="hidden" name="action" value="rebuild_ui">
                <button type="submit" class="j0ui-btn"><?= htmlspecialchars(L('Rebuild UI', 'Recompilar UI'), ENT_QUOTES, 'UTF-8') ?></button>
            </form>
            <form method="post" class="j0ui-inline-form">
                <input type="hidden" name="active_tab" value="config">
                <input type="hidden" name="action" value="toggle_debug">
                <button type="submit" class="j0ui-btn <?= $debug ? 'j0ui-btn--danger' : '' ?>">
                    <?= htmlspecialchars($dbgLabel, ENT_QUOTES, 'UTF-8') ?>
                </button>
            </form>
            <?php foreach ($settingsExts as $ext): ?>
                <?php if (isset($ext['render_env']) && is_callable($ext['render_env'])): ?>
                    <?php ($ext['render_env'])($ctx); ?>
                <?php endif; ?>
            <?php endforeach; ?>
            <span class="j0ui-mono">
                <?= htmlspecialchars(L('Engine', 'Motor'), ENT_QUOTES, 'UTF-8') ?>:
                <?= htmlspecialchars((string) ($ctx['base_dir'] ?? 'ai0'), ENT_QUOTES, 'UTF-8') ?> |
                <?= htmlspecialchars(L('Scope', 'Alcance'), ENT_QUOTES, 'UTF-8') ?>:
                <?= htmlspecialchars($scope, ENT_QUOTES, 'UTF-8') ?>
            </span>
        </div>
    </section>
    <?php
}

/** @param array<string, string> $appInfo */
function settings_render_about_section(array $appInfo): void
{
    $ver = trim(($appInfo['version'] !== '' ? 'v' . $appInfo['version'] : '')
        . ($appInfo['version'] !== '' && $appInfo['date'] !== '' ? ' • ' : '') . $appInfo['date']);
    $alt = htmlspecialchars(L("Quality, or that's a paddlin'", 'Calidad, o tabla'), ENT_QUOTES, 'UTF-8');
    ?>
    <section class="j0ui-section j0ui-settings-brand" aria-label="<?= $alt ?>">
        <div class="j0ui-settings-brand-stack">
            <img class="j0ui-settings-brand-layer" src="<?= S('sbqot.svg') ?>" alt="" aria-hidden="true">
            <img class="j0ui-settings-brand-layer" src="<?= S(L('sbqot-en.svg', 'sbqot-es.svg')) ?>" alt="<?= $alt ?>">
        </div>
        <?php if ($ver !== ''): ?>
            <p class="j0ui-settings-brand-ver"><?= htmlspecialchars($ver, ENT_QUOTES, 'UTF-8') ?></p>
        <?php endif; ?>
        <?php if ($appInfo['url'] !== ''): ?>
            <p class="j0ui-settings-brand-link">
                <a href="<?= htmlspecialchars($appInfo['url'], ENT_QUOTES, 'UTF-8') ?>" target="_blank" rel="noopener noreferrer">
                    <?= htmlspecialchars($appInfo['urlLabel'], ENT_QUOTES, 'UTF-8') ?>
                </a>
            </p>
        <?php endif; ?>
    </section>
    <?php
}