<?php
// PATH: ai0/ui/ui-layout-widgets.php
declare(strict_types=1);

function ai0_ui_h(string $s): string
{
    return htmlspecialchars($s, ENT_QUOTES, 'UTF-8');
}

/**
 * Unified icon renderer (SVG inline, asset filename via j0 S(), or emoji/text).
 *
 * @param array<string, mixed>|string $spec
 */
function ai0_render_icon(array|string $spec, string $extraClass = ''): string
{
    $rawIcon = is_array($spec) ? (string) ($spec['icon'] ?? '') : $spec;
    if ($rawIcon === '') {
        return '';
    }
    $specClass = is_array($spec) ? trim((string) ($spec['class'] ?? '')) : '';
    $safeCls = ai0_ui_h(trim('j0ui-icon ' . $specClass . ' ' . $extraClass));
    $trimmed = ltrim($rawIcon);

    if (str_starts_with(strtolower($trimmed), '<svg')) {
        return '<span class="' . $safeCls . '" aria-hidden="true">' . $trimmed . '</span>';
    }
    if (preg_match('/^[a-zA-Z0-9._\/-]+\.(svg|png|webp|jpg|jpeg|gif)$/i', $trimmed) === 1) {
        $src = function_exists('S') ? S($trimmed) : $trimmed;
        return '<img class="' . $safeCls . '" src="' . ai0_ui_h($src) . '" alt="" aria-hidden="true">';
    }
    return '<span class="' . $safeCls . '" aria-hidden="true">' . ai0_ui_h($rawIcon) . '</span>';
}

/**
 * @param array<string, mixed> $marker
 * @return array{dir: string, tag: string, icon_url: string, rel: string}
 */
function ai0_resolve_where_marker(array $marker, string $cleanAbs, string $defaultRoot, string $ai0Dir): array
{
    $dir = (string) $marker['dir'];
    $rawIcon = (string) ($marker['data']['icon'] ?? '');
    $isAsset = preg_match('/\.(svg|png|webp|jpg|jpeg|gif)$/i', $rawIcon) === 1;
    $iconUrl = ($isAsset && $rawIcon !== '' && function_exists('ai0_resolve_icon_url'))
        ? (ai0_resolve_icon_url($rawIcon, $defaultRoot, $ai0Dir) ?? '')
        : '';
    $tag = $isAsset
        ? ((string) ($marker['data']['label'] ?? basename($dir) ?: 'root'))
        : ($rawIcon !== '' ? $rawIcon : '🏠');
    $rel = ($dir !== '' && str_starts_with($cleanAbs . '/', $dir . '/'))
        ? ltrim(substr($cleanAbs, strlen($dir)), '/')
        : '';
    return ['dir' => $dir, 'tag' => $tag, 'icon_url' => $iconUrl, 'rel' => $rel];
}

/**
 * SSOT renderer for the collapsible root-relative path widget (j0ui-where-wrap).
 *
 * @param array<string, mixed> $ctx
 * @param array<string, mixed> $iconsCfg
 */
function ai0_render_where_path(string $targetAbs, array $ctx, array $iconsCfg = []): string
{
    $bs = chr(92);
    $cleanAbs = rtrim(str_replace($bs, '/', $targetAbs), '/') ?: '/';
    $defaultRoot = rtrim(str_replace($bs, '/', (string) ($ctx['root'] ?? '')), '/');
    $ai0Dir = (string) ($ctx['ai0_dir'] ?? dirname(__DIR__));
    $marker = function_exists('ai0_find_root_marker') ? ai0_find_root_marker($cleanAbs, $iconsCfg) : null;

    if ($marker === null) {
        $display = function_exists('ai0_format_display_path') ? ai0_format_display_path($cleanAbs, $iconsCfg) : $cleanAbs;
        return '<span class="j0ui-inspector-val j0ui-where-wrap">' . ai0_ui_h($display) . '</span>';
    }

    $m = ai0_resolve_where_marker($marker, $cleanAbs, $defaultRoot, $ai0Dir);
    $btn = '<button type="button" class="j0ui-root-tag"'
        . ' data-j0-where-toggle="collapsed"'
        . ' data-j0-marker-tag="' . ai0_ui_h($m['tag']) . '"'
        . ' data-j0-marker-dir="' . ai0_ui_h($m['dir']) . '"';
    if ($m['icon_url'] !== '') {
        $btn .= ' data-j0-marker-icon-url="' . ai0_ui_h($m['icon_url']) . '">'
            . '<img class="j0ui-tree-icon" src="' . ai0_ui_h($m['icon_url']) . '" alt=""> ▸';
    } else {
        $btn .= '>' . ai0_ui_h($m['tag']) . ' ▸';
    }
    $btn .= '</button>';
    $rest = $m['rel'] !== '' ? ('<span>/' . ai0_ui_h($m['rel']) . '</span>') : '';
    return '<span class="j0ui-inspector-val j0ui-where-wrap">' . $btn . $rest . '</span>';
}

/**
 * Renders the unified floating context menu shared by files and patcher.
 *
 * @param array<string, mixed> $iconsCfg
 * @param array<string, mixed> $opts
 */
function ai0_render_context_menu(array $iconsCfg, array $opts = []): void
{
    $menuIcons = is_array($iconsCfg['context_menu'] ?? null) ? $iconsCfg['context_menu'] : [];
    $rootField = ai0_ui_h((string) ($opts['root_field'] ?? 'browse_root'));
    $canReveal = !empty($opts['can_reveal']);

    $getIcon = static function (string $key, string $fallback) use ($menuIcons): array {
        $entry = is_array($menuIcons[$key] ?? null) ? $menuIcons[$key] : [];
        $ico = (isset($entry['icon']) && is_string($entry['icon']) && $entry['icon'] !== '') ? $entry['icon'] : $fallback;
        $cls = (isset($entry['class']) && is_string($entry['class'])) ? trim($entry['class']) : '';
        return ['icon' => $ico, 'class' => $cls];
    };

    $icoRename = $getIcon('rename', '✏️');
    $icoToggle = $getIcon('toggle_disable', '🫥');
    $icoReveal = $getIcon('reveal', '🔍');
    $icoSnap = $getIcon('snapshot', '📦');
    $icoDiscard = $getIcon('discard', '🗑️');
    ?>
    <div class="j0ui-context-menu" role="menu" data-j0-context-menu data-j0-root-field="<?= $rootField ?>" data-j0-hidden="true" data-j0-prompt-rename="<?= ai0_ui_h(L('New name:', 'Nuevo nombre:')) ?>" data-j0-confirm-discard="<?= ai0_ui_h(L('Mark item as discarded (_🗑️)?', '¿Marcar elemento como descartado (_🗑️)?')) ?>">
        <button type="button" role="menuitem" class="j0ui-menu-item" data-j0-ctx-action="rename">
            <span class="j0ui-menu-icon <?= ai0_ui_h($icoRename['class']) ?>" aria-hidden="true"><?= $icoRename['icon'] ?></span>
            <span><?= ai0_ui_h(L('Rename', 'Renombrar')) ?></span>
        </button>
        <button type="button" role="menuitem" class="j0ui-menu-item" data-j0-ctx-action="toggle_disable">
            <span class="j0ui-menu-icon <?= ai0_ui_h($icoToggle['class']) ?>" aria-hidden="true"><?= $icoToggle['icon'] ?></span>
            <span><?= ai0_ui_h(L('Toggle _', 'Alternar _')) ?></span>
        </button>
        <?php if ($canReveal): ?>
            <button type="button" role="menuitem" class="j0ui-menu-item" data-j0-ctx-action="reveal">
                <span class="j0ui-menu-icon <?= ai0_ui_h($icoReveal['class']) ?>" aria-hidden="true"><?= $icoReveal['icon'] ?></span>
                <span><?= ai0_ui_h(L('Reveal in Finder', 'Mostrar en Finder')) ?></span>
            </button>
        <?php endif; ?>
        <button type="button" role="menuitem" class="j0ui-menu-item" data-j0-ctx-action="snapshot">
            <span class="j0ui-menu-icon <?= ai0_ui_h($icoSnap['class']) ?>" aria-hidden="true"><?= $icoSnap['icon'] ?></span>
            <span><?= ai0_ui_h(L('Snapshot', 'Snapshot')) ?></span>
        </button>
        <div class="j0ui-menu-divider" role="separator"></div>
        <button type="button" role="menuitem" class="j0ui-menu-item j0ui-menu-item--danger" data-j0-ctx-action="discard">
            <span class="j0ui-menu-icon <?= ai0_ui_h($icoDiscard['class']) ?>" aria-hidden="true"><?= $icoDiscard['icon'] ?></span>
            <span><?= ai0_ui_h(L('Discard', 'Descartar')) ?></span>
        </button>
    </div>
    <?php
}