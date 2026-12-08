<?php
// PATH: ai0/tools/files/files-tools-ctrl.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit;
}

require_once dirname(__DIR__) . '/i18n-batch/i18n-batch-engine.php';

/** @return array<int, array<string, mixed>> */
function files_load_settings_exts(): array
{
    $settingsDir = dirname(__DIR__) . '/settings';
    $exclude = [$settingsDir . '/api.php', $settingsDir . '/settings-panel.php'];
    $simCore = defined('J0_SIMULATE_CORE') && J0_SIMULATE_CORE === true;
    $exts = [];
    foreach (j0_scan_files($settingsDir, ['php'], ['_', '.'], $exclude) as $extFile) {
        $normExt = str_replace(chr(92), '/', $extFile);
        if ($simCore && str_contains($normExt, '/ext--')) {
            continue;
        }
        $loaded = require $extFile;
        if (is_array($loaded)) {
            $exts[] = $loaded;
        }
    }
    return $exts;
}

/**
 * @param array<string, mixed> $state
 * @param array<string, mixed> $ctx
 * @param array<int, array<string, mixed>> $settingsExts
 */
function files_handle_settings_post(string $action, array &$state, array $ctx, array $settingsExts): ?string
{
    if ($action === 'toggle_debug') {
        $state['debug'] = !((bool) ($state['debug'] ?? false));
        ai0_save_state($ctx, $state);
        $lbl = $state['debug']
            ? L('ENABLED (individual asset tags)', 'ACTIVADO (archivos individuales)')
            : L('DISABLED (compiled .min bundle)', 'DESACTIVADO (bundle .min compilado)');
        return L('DEBUG mode {0}.', 'Modo DEBUG {0}.', [$lbl]);
    }
    if ($action === 'rebuild_ui') {
        j0_use('bundler');
        $buildPaths = ai0_ui_build_paths($ctx);
        $outBase = $buildPaths['out_base'];
        $sigPre = dirname($outBase) . '/.' . basename($outBase);
        @unlink($sigPre . '.css.sig');
        @unlink($sigPre . '.js.sig');
        $resCss = j0_build_bundle(['sources' => ai0_ui_css_sources(), 'out_file' => $outBase . '.css', 'ext' => 'css']);
        $resJs = j0_build_bundle(array_merge(
            ['sources' => ai0_ui_js_sources(), 'out_file' => $outBase . '.js', 'ext' => 'js'],
            ai0_ui_js_build_options()
        ));
        return L('UI rebuilt (CSS: {0}, JS: {1}).', 'UI recompilada (CSS: {0}, JS: {1}).', [$resCss['reason'], $resJs['reason']]);
    }
    foreach ($settingsExts as $ext) {
        if (isset($ext['handle_post']) && is_callable($ext['handle_post'])) {
            $extFlash = ($ext['handle_post'])($action, $state, $ctx);
            if (is_string($extFlash)) {
                return $extFlash;
            }
        }
    }
    return null;
}

/** @return array<string, string> */
function files_load_app_info(): array
{
    $file = AI0_DIR . '/ai0config/app-info.json';
    $raw = (is_file($file) && is_readable($file)) ? json_decode((string) file_get_contents($file), true) : [];
    $info = is_array($raw) ? $raw : [];
    $url = (string) ($info['url'] ?? '');
    return [
        'version'  => (string) ($info['version'] ?? ''),
        'date'     => (string) ($info['date'] ?? ''),
        'url'      => $url,
        'urlLabel' => (string) preg_replace('#^https?://#i', '', rtrim($url, '/')),
    ];
}

/**
 * @param array<string, mixed> $ctx
 * @param array<string, mixed> $post
 * @return array<string, mixed>
 */
/** @return array<string, mixed> */
function files_read_json_array(string $file): array
{
    if (!is_file($file)) {
        return [];
    }
    $decoded = json_decode((string) file_get_contents($file), true);
    return is_array($decoded) ? $decoded : [];
}

function files_build_i18n_vm(array $ctx, array $post, string $activeRoot): array
{
    $i18nCfg = j0_config_json('i18n', $ctx['domains']);
    $rawLangs = $i18nCfg['langs'] ?? [];
    $langs = (is_array($rawLangs) && $rawLangs !== []) ? $rawLangs : ['en', 'es'];
    $primary = (string) ($langs[0] ?? 'en');
    $units = I18nBatchEngine::discoverUnits($activeRoot);
    $selUnit = (string) ($post['unit'] ?? ($units[0] ?? ''));
    $target = strtolower(trim((string) ($post['target_lang'] ?? ($langs[1] ?? $primary))));
    $dumpIn = trim((string) ($post['m_dump_json'] ?? ''));
    $diff = null;
    $prompt = '';

    if ($selUnit !== '' && in_array($selUnit, $units, true)) {
        $uDir = $selUnit === '.' ? $activeRoot : (rtrim($activeRoot, '/') . '/' . $selUnit);
        $srcArr = $dumpIn !== '' ? json_decode($dumpIn, true) : files_read_json_array($uDir . '/i18n/' . $primary . '.json');
        $tgtArr = files_read_json_array($uDir . '/i18n/' . $target . '.json');
        $diff = I18nBatchEngine::diff(is_array($srcArr) ? $srcArr : [], $tgtArr);
        $prompt = I18nBatchEngine::buildDeltaPrompt($selUnit, $target, $diff);
    }

    return [
        'units' => $units, 'selectedUnit' => $selUnit, 'langs' => $langs, 'primaryLang' => $primary,
        'targetLang' => $target, 'dumpInput' => $dumpIn, 'diff' => $diff, 'deltaPrompt' => $prompt, 'activeRoot' => $activeRoot,
    ];
}