<?php
// PATH: j0/core/j0-closest.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

if (!function_exists('j0_closest_match_in_dir')) {
    /** @param array<int, string> $targets */
    function j0_closest_match_in_dir(string $cursor, array $targets, string $bs): ?string
    {
        foreach ($targets as $relTarget) {
            $cleanTarget = ltrim(str_replace($bs, '/', (string) $relTarget), '/');
            if ($cleanTarget !== '' && file_exists($cursor . '/' . $cleanTarget)) {
                return $cleanTarget;
            }
        }
        return null;
    }
}

if (!function_exists('j0_closest')) {
    /**
     * Traverses upward from $startDir until any relative path in $targets exists.
     * Operates lexically without resolving symlinks so host project roots remain intact.
     *
     * @param array<int, string> $targets
     * @return array{root: string, match: string, base_dir: string, target_abs: string, origin_abs: string, up_rel: string, down_rel: string}|null
     */
    function j0_closest(string $startDir, array $targets, int $maxLevels = 12): ?array
    {
        $bs = chr(92);
        $origin = rtrim(str_replace($bs, '/', $startDir), '/');
        $cursor = $origin;
        $downSegments = [];

        for ($level = 0; $level <= $maxLevels; $level++) {
            $hit = j0_closest_match_in_dir($cursor, $targets, $bs);
            if ($hit !== null) {
                return [
                    'root'       => $cursor,
                    'match'      => $hit,
                    'base_dir'   => explode('/', $hit)[0],
                    'target_abs' => $cursor . '/' . $hit,
                    'origin_abs' => $origin,
                    'up_rel'     => $level === 0 ? '' : str_repeat('../', $level),
                    'down_rel'   => $downSegments === [] ? '' : implode('/', array_reverse($downSegments)),
                ];
            }

            $parent = dirname($cursor);
            if ($parent === $cursor) {
                break;
            }
            $downSegments[] = basename($cursor);
            $cursor = $parent;
        }

        return null;
    }
}