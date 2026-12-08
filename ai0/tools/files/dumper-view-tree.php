<?php
// PATH: ai0/tools/files/dumper-view-tree.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit;
}

function dumper_h(string $s): string
{
    return htmlspecialchars($s, ENT_QUOTES, 'UTF-8');
}

/**
 * @param array<string, mixed> $hints
 */
function dumper_render_custom_icon_attrs(array $hints): string
{
    $parts = [];
    $strMap = [
        'custom_icon'       => 'data-j0-custom-icon',
        'custom_icon_frame' => 'data-j0-custom-icon-frame',
        'note'              => 'data-j0-note',
    ];
    foreach ($strMap as $key => $attr) {
        $val = (string) ($hints[$key] ?? '');
        if ($val !== '') {
            $parts[] = $attr . '="' . dumper_h($val) . '"';
        }
    }
    $jsonMap = [
        'custom_icon_transform' => 'data-j0-custom-icon-transform',
        'custom_icon_box'       => 'data-j0-custom-icon-box',
        'custom_icon_tint'      => 'data-j0-custom-icon-tint',
    ];
    foreach ($jsonMap as $key => $attr) {
        if (!empty($hints[$key])) {
            $enc = (string) json_encode($hints[$key], JSON_UNESCAPED_SLASHES);
            $parts[] = $attr . '="' . dumper_h($enc) . '"';
        }
    }
    return implode(' ', $parts);
}

/**
 * @param array<string, mixed> $node
 * @param array<string, mixed> $hints
 */
function dumper_build_tree_node_attrs(array $node, array $hints, bool $isDir, bool $isLazy, string $rel, string $name): string
{
    $attrs = [];
    $color = (string) ($hints['color'] ?? '');
    if ($color !== '') {
        $attrs[] = 'data-j0-label-color="' . dumper_h($color) . '"';
    }
    $flags = [
        'data-j0-project-root' => !empty($hints['is_project_root']),
        'data-j0-symlink'      => !empty($node['is_symlink']),
        'data-j0-os-hidden'    => !empty($node['os_hidden']),
        'data-j0-dimmed'       => str_starts_with($name, '_') || str_starts_with($name, '.'),
    ];
    foreach ($flags as $attr => $on) {
        if ($on) {
            $attrs[] = $attr . '="true"';
        }
    }
    $has = (string) ($hints['has'] ?? '');
    if ($has !== '') {
        $attrs[] = 'data-j0-has="' . dumper_h($has) . '"';
    }
    $iconAttrs = dumper_render_custom_icon_attrs($hints);
    if ($iconAttrs !== '') {
        $attrs[] = $iconAttrs;
    }
    $attrs[] = 'data-j0-tree-node';
    $attrs[] = 'data-j0-node-type="' . ($isDir ? 'dir' : 'file') . '"';
    $attrs[] = 'data-j0-node-path="' . dumper_h($rel) . '"';
    $attrs[] = 'data-j0-node-name="' . dumper_h($name) . '"';
    $attrs[] = 'data-j0-cat="' . dumper_h((string) ($node['cat'] ?? 'none')) . '"';
    $attrs[] = 'data-j0-excluded="' . (!empty($node['excluded']) ? 'true' : 'false') . '"';
    $attrs[] = 'data-j0-loaded="' . ($isLazy ? 'false' : 'true') . '"';
    $attrs[] = 'data-j0-collapsed="true"';
    return implode(' ', $attrs);
}

/**
 * @param array<int, array<string, mixed>> $nodes
 * @param array<string, mixed> $ctxForIcon
 */
/**
 * @param array<string, mixed> $node
 * @param array<string, mixed> $ctxForIcon
 * @return array<string, mixed>
 */
function dumper_prepare_tree_node(array $node, string $highlightedRel, string $baseRoot, array $ctxForIcon): array
{
    $isDir = !empty($node['is_dir']);
    $loaded = is_array($node['children'] ?? null) ? $node['children'] : [];
    $hasChildren = $isDir && (!empty($node['has_children']) || $loaded !== []);
    $isLazy = $hasChildren && $loaded === [];
    $rawRel = (string) ($node['rel'] ?? '');
    $rawName = (string) ($node['name'] ?? '');
    $absPath = ($baseRoot !== '' && $rawRel !== '') ? (rtrim($baseRoot, '/') . '/' . $rawRel) : '';
    $hints = array_key_exists('has', $node)
        ? $node
        : DumperHints::extractSingleNodeHints($absPath, $rawName, $isDir, '', (string) ($ctxForIcon['root'] ?? $baseRoot), dirname(__DIR__, 2));

    return [
        'loaded'       => $loaded,
        'has_children' => $hasChildren,
        'raw_rel'      => $rawRel,
        'raw_name'     => $rawName,
        'is_sel'       => $highlightedRel !== '' && $rawRel === $highlightedRel,
        'is_named'     => !$isDir || !empty($node['heavy']) || $isLazy,
        'checked'      => empty($node['excluded']),
        'li_attrs'     => dumper_build_tree_node_attrs($node, $hints, $isDir, $isLazy, $rawRel, $rawName),
    ];
}

/**
 * @param array<int, array<string, mixed>> $nodes
 * @param array<string, mixed> $ctxForIcon
 */
function dumper_render_tree_nodes(
    array $nodes,
    string $highlightedRel = '',
    string $baseRoot = '',
    array $ctxForIcon = [],
    int $depth = 0
): void {
    if ($ctxForIcon === []) {
        $ctxForIcon = ['root' => $baseRoot, 'ai0_dir' => dirname(__DIR__, 2)];
    }
    foreach ($nodes as $node) {
        $n = dumper_prepare_tree_node($node, $highlightedRel, $baseRoot, $ctxForIcon);
        $depthStyle = !empty($node['is_dir']) ? (' style="--j0-tree-depth: ' . $depth . ';"') : '';
        ?>
        <li class="j0ui-tree-node <?= $n['is_sel'] ? 'j0ui-tree-node--selected' : '' ?>"<?= $depthStyle ?> <?= $n['li_attrs'] ?>>
            <div class="j0ui-tree-row">
                <?php if ($n['has_children']): ?>
                    <button type="button" class="j0ui-tree-caret" data-j0-tree-toggle>▸</button>
                <?php else: ?>
                    <span class="j0ui-tree-caret-spacer"></span>
                <?php endif; ?>
                <input type="checkbox" data-j0-tree-check <?= $n['is_named'] ? 'name="selected_files[]"' : '' ?> value="<?= dumper_h($n['raw_rel']) ?>" <?= $n['checked'] ? 'checked' : '' ?>>
                <span class="j0ui-tree-label" data-j0-tree-select title="<?= dumper_h($n['raw_name']) ?>"></span>
                <button type="button" class="j0ui-row-menu-trigger" data-j0-row-menu-trigger aria-label="<?= dumper_h(L('Item actions', 'Acciones del elemento')) ?>">▾</button>
            </div>
            <?php if ($n['has_children']): ?>
                <ul class="j0ui-tree-branch">
                    <?php if ($n['loaded'] !== []): ?>
                        <?php dumper_render_tree_nodes($n['loaded'], $highlightedRel, $baseRoot, $ctxForIcon, $depth + 1); ?>
                    <?php endif; ?>
                </ul>
            <?php endif; ?>
        </li>
        <?php
    }
}

