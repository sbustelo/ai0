<?php
// PATH: ai0/tools/files/dumper-hints.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit;
}

require_once __DIR__ . '/dumper-classify.php';

final class DumperHints
{
    /** @return array{has_children: bool, has: string, meta_file: ?string} */
    public static function inspectDirChildrenSummary(string $dirPath): array
    {
        $entries = @scandir($dirPath);
        if (!is_array($entries)) {
            return ['has_children' => false, 'has' => '', 'meta_file' => null];
        }
        $hasChildren = false;
        $hasSet = [];
        $metaFile = null;
        $langHits = 0;

        foreach ($entries as $entry) {
            if ($entry === '.' || $entry === '..' || $entry === '_j0-temp') {
                continue;
            }
            $childPath = $dirPath . '/' . $entry;
            if ($metaFile === null && preg_match('/^\.[0-9a-f]{8,16}\.metadata\.json\z/i', $entry) === 1 && is_file($childPath)) {
                $metaFile = $childPath;
            }
            $hasChildren = true;
            if (!is_dir($childPath)) {
                self::recordFileHint(strtolower($entry), $hasSet, $langHits);
            }
        }
        if ($langHits >= 2) {
            $hasSet['langs'] = true;
        }
        return ['has_children' => $hasChildren, 'has' => implode(',', array_keys($hasSet)), 'meta_file' => $metaFile];
    }

    /** @param array<string, bool> $hasSet */
    private static function recordFileHint(string $cName, array &$hasSet, int &$langHits): void
    {
        $cExt = pathinfo($cName, PATHINFO_EXTENSION);
        $cStem = $cExt !== '' ? substr($cName, 0, -(strlen($cExt) + 1)) : $cName;
        if (in_array($cExt, ['js', 'mjs', 'css', 'html', 'htm', 'php'], true)) {
            $key = $cExt === 'mjs' ? 'js' : ($cExt === 'htm' ? 'html' : $cExt);
            $hasSet[$key] = true;
        }
        if ($cName === 'meta.json') {
            $hasSet['meta'] = true;
        }
        if ($cExt === 'php' && in_array($cStem, ['en', 'es', 'fr', 'de', 'pt', 'it'], true)) {
            $langHits++;
        }
        if ($cExt === 'php' && str_starts_with($cName, 'api-')) {
            $hasSet['endpoints'] = true;
        }
    }

    /** @return array<string, mixed> */
    public static function extractSingleNodeHints(
        string $absPath,
        string $rawName,
        bool $isDir,
        string $hasList,
        string $iconRoot,
        string $ai0Dir,
        ?string $metaFile = null
    ): array {
        $out = [
            'color' => '', 'is_project_root' => false, 'has' => $hasList,
            'raw_custom_icon' => '', 'custom_icon' => '', 'custom_icon_frame' => '',
            'custom_icon_transform' => null, 'custom_icon_box' => null, 'custom_icon_tint' => null, 'note' => '',
        ];
        if ($isDir && function_exists('ai0_dir_meta_read')) {
            $mData = ai0_dir_meta_read($absPath, $metaFile);
            if (is_array($mData)) {
                self::applyDirMetaHints($out, $mData, $iconRoot, $ai0Dir);
            }
            return $out;
        }
        if (!$isDir && str_ends_with(strtolower($rawName), '.md') && str_contains($rawName, '---') && is_readable($absPath)) {
            $rawMd = trim((string) @file_get_contents($absPath, false, null, 0, 4096));
            if ($rawMd !== '' && !str_contains($rawMd, "\0")) {
                $out['note'] = $rawMd;
            }
        }
        return $out;
    }

    /**
     * @param array<string, mixed> $out
     * @param array<string, mixed> $mData
     */
    private static function applyDirMetaHints(array &$out, array $mData, string $iconRoot, string $ai0Dir): void
    {
        $out['is_project_root'] = !empty($mData['is_project_root']);
        if (!empty($mData['color'])) {
            $out['color'] = preg_replace('/[^a-z]/', '', strtolower((string) $mData['color'])) ?: '';
        }
        if (isset($mData['note']) && is_string($mData['note'])) {
            $out['note'] = trim($mData['note']);
        }
        $cfRaw = $mData['custom_icon_frame'] ?? false;
        $out['custom_icon_frame'] = is_string($cfRaw) ? trim($cfRaw) : ($cfRaw === true ? 'folder' : '');
        foreach (['custom_icon_transform', 'custom_icon_box', 'custom_icon_tint'] as $k) {
            if (isset($mData[$k]) && is_array($mData[$k])) {
                $out[$k] = $mData[$k];
            }
        }
        self::applyMetaIcon($out, $mData, $iconRoot, $ai0Dir);
    }

    /**
     * @param array<string, mixed> $out
     * @param array<string, mixed> $mData
     */
    private static function applyMetaIcon(array &$out, array $mData, string $iconRoot, string $ai0Dir): void
    {
        $rawIcon = isset($mData['icon']) && is_string($mData['icon']) ? trim($mData['icon']) : '';
        if ($rawIcon === '') {
            return;
        }
        $out['raw_custom_icon'] = $rawIcon;
        $isAsset = preg_match('/\.(svg|png|webp|jpg|jpeg|gif)$/i', $rawIcon) === 1;
        $resolvedUrl = ($isAsset && function_exists('ai0_resolve_icon_url')) ? ai0_resolve_icon_url($rawIcon, $iconRoot, $ai0Dir) : null;
        $out['custom_icon'] = ($resolvedUrl !== null && $resolvedUrl !== '') ? $resolvedUrl : $rawIcon;
    }
}