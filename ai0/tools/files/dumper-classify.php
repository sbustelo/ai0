<?php
// PATH: ai0/tools/files/dumper-classify.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit;
}

final class DumperClassify
{
    public static function isHeavyDir(string $name): bool
    {
        return in_array(strtolower($name), ['node_modules', 'vendor', '.git'], true);
    }

    /** @param array<string, mixed> $config */
    public static function classifyPath(string $targetAbs, string $baseRoot, array $config): string
    {
        $state = self::resolveInheritedState($targetAbs, rtrim($baseRoot, '/'), $config);
        return $state['cat'] ?? 'none';
    }

    /**
     * @param array<string, mixed> $config
     * @return array{cat: ?string, excluded: bool}
     */
    public static function resolveInheritedState(string $dir, string $rootClean, array $config): array
    {
        if ($dir === $rootClean || !str_starts_with($dir, $rootClean . '/')) {
            return ['cat' => null, 'excluded' => false];
        }
        $categories = is_array($config['categories'] ?? null) ? $config['categories'] : [];
        $prefixCfg = is_array($config['prefixes'] ?? null) ? $config['prefixes'] : [];
        $j0Pragmas = is_array($config['j0_pragmas'] ?? null) ? $config['j0_pragmas'] : [];

        $cursor = $rootClean;
        $cat = null;
        $excluded = false;
        foreach (explode('/', substr($dir, strlen($rootClean) + 1)) as $part) {
            if ($part === '') {
                continue;
            }
            $raw = @scandir($cursor);
            $siblings = is_array($raw) ? array_values(array_diff($raw, ['.', '..'])) : [];
            $own = self::classifyItem($part, $cursor, $siblings, $categories, $prefixCfg, $j0Pragmas);
            if ($own !== null) {
                $cat = $own;
                if ((bool) ($categories[$own]['default_excluded'] ?? true)) {
                    $excluded = true;
                }
            }
            $cursor .= '/' . $part;
        }
        return ['cat' => $cat, 'excluded' => $excluded];
    }

    /**
     * @param array<int, string> $siblingItems
     * @param array<string, array<string, mixed>> $categories
     * @param array<string, mixed> $prefixCfg
     * @param array<string, mixed> $j0Pragmas
     */
    public static function classifyItem(
        string $name,
        string $dir,
        array $siblingItems,
        array $categories,
        array $prefixCfg,
        array $j0Pragmas
    ): ?string {
        if (str_starts_with($name, '_') || (function_exists('j0_has_disabled_tag') && j0_has_disabled_tag($name))) {
            return self::classifyByPrefix($name, $categories, $prefixCfg);
        }
        $artifactKind = self::detectJ0Artifact($name, $dir, $siblingItems, $j0Pragmas);
        if ($artifactKind !== null) {
            foreach ($categories as $catId => $def) {
                if ((string) ($def['j0_artifact'] ?? '') === $artifactKind) {
                    return (string) $catId;
                }
            }
        }
        foreach ($categories as $catId => $def) {
            $pattern = (string) ($def['pattern'] ?? '');
            if ($pattern !== '' && @preg_match($pattern, $name) === 1) {
                return (string) $catId;
            }
        }
        return null;
    }

    /**
     * @param array<string, array<string, mixed>> $categories
     * @param array<string, mixed> $prefixCfg
     */
    private static function classifyByPrefix(string $name, array $categories, array $prefixCfg): ?string
    {
        if (!str_starts_with($name, '_')) {
            return isset($categories['disabled']) ? 'disabled' : null;
        }
        if (function_exists('j0_classify_prefix')) {
            $prefixInfo = j0_classify_prefix($name, $prefixCfg);
            $state = (string) ($prefixInfo['state'] ?? 'disabled');
            foreach ($categories as $catId => $def) {
                if ((string) ($def['prefix_state'] ?? '') === $state) {
                    return (string) $catId;
                }
            }
        }
        return isset($categories['disabled']) ? 'disabled' : null;
    }

    /**
     * @param array<int, string> $siblingItems
     * @param array<string, mixed> $j0Pragmas
     */
    private static function detectJ0Artifact(string $name, string $dir, array $siblingItems, array $j0Pragmas): ?string
    {
        $lower = strtolower($name);
        if (!str_ends_with($lower, '.js') && !str_ends_with($lower, '.css')) {
            return null;
        }
        $abs = $dir . '/' . $name;
        if (!is_file($abs)) {
            return null;
        }
        if (preg_match('/\.min\.(js|css)\z/', $lower) === 1) {
            return 'minified';
        }
        if (self::matchesPragma($abs, (array) ($j0Pragmas['minified'] ?? []))) {
            return 'minified';
        }
        if (preg_match('/^(.+)\.(js|css)\z/', $name, $m) === 1) {
            $hasSiblingDir = in_array($m[1], $siblingItems, true) && is_dir($dir . '/' . $m[1]);
            $hasSig = in_array('.' . $name . '.sig', $siblingItems, true);
            if ($hasSiblingDir || $hasSig || self::matchesPragma($abs, (array) ($j0Pragmas['compiled'] ?? []))) {
                return 'compiled';
            }
        }
        return null;
    }

    /** @param array<int, mixed> $pragmas */
    private static function matchesPragma(string $absFile, array $pragmas): bool
    {
        if ($pragmas === [] || !is_readable($absFile)) {
            return false;
        }
        $fh = @fopen($absFile, 'rb');
        if (!is_resource($fh)) {
            return false;
        }
        $head = (string) @fread($fh, 512);
        @fclose($fh);
        foreach ($pragmas as $pragma) {
            if (is_string($pragma) && $pragma !== '' && str_contains($head, $pragma)) {
                return true;
            }
        }
        return false;
    }

}