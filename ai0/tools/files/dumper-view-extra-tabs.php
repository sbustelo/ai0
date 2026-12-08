<?php
// PATH: ai0/tools/files/dumper-view-extra-tabs.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit;
}

require_once __DIR__ . '/dumper-view-patcher.php';
require_once dirname(__DIR__) . '/settings/settings-panel.php';
require_once dirname(__DIR__) . '/i18n-batch/i18n-batch-view.php';

function dumper_render_sync_pane(string $activeTab): void
{
    $lead = L(
        'Configure FTP server connection first, then browse the remote filesystem side-by-side with local Files.',
        'Configurá primero la conexión FTP al servidor para navegar el filesystem remoto lado a lado con Files.'
    );
    ?>
    <j0-pane class="<?= $activeTab === 'sync' ? 'j0ui-active' : '' ?>" data-j0-panel="sync">
        <j0-region role="body" class="j0ui-scroll-area">
            <section class="j0ui-section">
                <h2>Sync</h2>
                <p class="j0ui-muted"><?= dumper_h($lead) ?></p>
            </section>
        </j0-region>
    </j0-pane>
    <?php
}

/** @param array<string, mixed> $i18nVm */
function dumper_render_i18n_pane(string $activeTab, array $i18nVm): void
{
    ?>
    <j0-pane class="<?= $activeTab === 'i18n' ? 'j0ui-active' : '' ?>" data-j0-panel="i18n">
        <j0-region role="body" class="j0ui-scroll-area">
            <?php i18n_batch_render_view($i18nVm); ?>
        </j0-region>
    </j0-pane>
    <?php
}

/** @param array<string, mixed> $cfgVm */
function dumper_render_config_pane(string $activeTab, array $cfgVm): void
{
    $ctx = is_array($cfgVm['ctx'] ?? null) ? $cfgVm['ctx'] : [];
    $debug = !empty($cfgVm['debug']);
    $exts = is_array($cfgVm['exts'] ?? null) ? $cfgVm['exts'] : [];
    $appInfo = is_array($cfgVm['appInfo'] ?? null) ? $cfgVm['appInfo'] : ['version' => '', 'date' => '', 'url' => '', 'urlLabel' => ''];
    ?>
    <j0-pane class="<?= $activeTab === 'config' ? 'j0ui-active' : '' ?>" data-j0-panel="config">
        <j0-region role="body" class="j0ui-scroll-area">
            <?php
            settings_render_typography_section();
            settings_render_env_section($ctx, $debug, $exts);
            settings_render_about_section($appInfo);
            ?>
        </j0-region>
    </j0-pane>
    <?php
}