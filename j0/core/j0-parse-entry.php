<?php
// PATH: j0/core/j0-parse-entry.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

if (!function_exists('j0_classify_prefix')) {
    require_once __DIR__ . '/j0-prefix.php';
}

if (!function_exists('j0_order_prefix_pattern')) {
    /** SSOT regex for j0 order prefixes (e.g. 0010-, j0019a-, h0019z-, zz-, zz05-). */
    function j0_order_prefix_pattern(): string
    {
        return '/^([pjch])?(?:(\d{2,4})([a-z])?|zz(\d{0,2}))-/i';
    }
}

if (!function_exists('j0_strip_order_prefix')) {
    function j0_strip_order_prefix(string $name): string
    {
        return (string) preg_replace(j0_order_prefix_pattern(), '', $name);
    }
}

if (!function_exists('j0_parse_entry_head')) {
    /**
     * @return array{order: int|null, asset_type: string, is_separator: bool, sem_id: string}
     */
    function j0_parse_entry_head(string $head): array
    {
        if (preg_match('/^([pjch])?(?:(\d{2,4})([a-z])?|zz(\d{0,2}))-(.*)$/i', $head, $m) === 1) {
            $rest = $m[5];
            $isSep = str_starts_with($rest, '___');
            $order = $m[2] !== '' ? (int) $m[2] : (10000 + (int) ($m[4] !== '' ? $m[4] : 0));
            return [
                'order'        => $order,
                'asset_type'   => strtolower($m[1]),
                'is_separator' => $isSep,
                'sem_id'       => $isSep ? trim(substr($rest, 3), '-') : strtolower(trim($rest)),
            ];
        }
        $isSep = str_starts_with($head, '___');
        return [
            'order'        => null,
            'asset_type'   => '',
            'is_separator' => $isSep,
            'sem_id'       => $isSep ? trim(substr($head, 3), '-') : strtolower(trim($head)),
        ];
    }
}

if (!function_exists('j0_parse_entry')) {
    /**
     * @param array<string, mixed> $prefixConfig
     * @return array<string, mixed>
     */
    function j0_parse_entry(string $name, array $prefixConfig = []): array
    {
        $isHidden = str_starts_with($name, '.');
        $prefixMeta = j0_classify_prefix($name, $prefixConfig);
        $marker = $prefixMeta['marker'];
        $clean = $marker !== '' ? substr(j0_normalize_prefix_text($name), strlen($marker)) : $name;
        if ($isHidden) {
            $clean = ltrim($clean, '.');
        }

        $partsSpace = explode(' ', $clean, 2);
        $machine = $partsSpace[0];
        $comment = isset($partsSpace[1]) ? trim($partsSpace[1]) : '';
        $ext = pathinfo($machine, PATHINFO_EXTENSION);
        $stem = $ext !== '' ? substr($machine, 0, -(strlen($ext) + 1)) : $machine;

        $tagSplit = explode('--', $stem, 2);
        $tags = isset($tagSplit[1]) && $tagSplit[1] !== ''
            ? array_values(array_filter(explode('-', strtolower($tagSplit[1]))))
            : [];
        $headInfo = j0_parse_entry_head($tagSplit[0]);

        $tagDisabled = !$isHidden && $prefixMeta['state'] === 'active' && in_array('disabled', $tags, true);

        return [
            'raw'          => $name,
            'state'        => $isHidden ? 'hidden' : ($tagDisabled ? 'disabled' : $prefixMeta['state']),
            'marker'       => $isHidden ? '.' : ($tagDisabled ? '--disabled' : $marker),
            'is_hidden'    => $isHidden,
            'is_separator' => $headInfo['is_separator'],
            'order'        => $headInfo['order'],
            'asset_type'   => $headInfo['asset_type'],
            'sem_id'       => $headInfo['sem_id'],
            'tags'         => $tags,
            'comment'      => $comment,
        ];
    }
}