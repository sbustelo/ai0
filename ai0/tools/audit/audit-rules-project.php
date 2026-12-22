<?php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

require_once __DIR__ . '/audit-config.php';

final class AuditRulesProject
{
    /**
     * @param array<int, string> $lines
     * @param array<string, mixed> $cfg
     */
    public static function check(
        string $relPath,
        string $ext,
        array $lines,
        array $cfg,
        string $profile,
        callable $add
    ): void {
        if (!in_array('project', AuditConfig::activeLayers($cfg, $profile), true)) {
            return;
        }
        $ctx = [
            'path' => str_replace(chr(92), '/', $relPath),
            'ext' => $ext,
            'profile' => $profile,
            'lines' => $lines,
        ];
        self::checkWhitelists($ctx, (array) ($cfg['token_whitelists'] ?? []), $add);
        self::checkPatterns($ctx, (array) ($cfg['scoped_patterns'] ?? []), 'pattern', $add);
        self::checkPatterns($ctx, (array) ($cfg['path_boundaries'] ?? []), 'forbidden_regex', $add);
        self::checkPatterns($ctx, (array) ($cfg['custom_rules'] ?? []), 'pattern', $add);
    }

    /** @param array<string, mixed> $ctx @param array<int, mixed> $rules */
    private static function checkWhitelists(array $ctx, array $rules, callable $add): void
    {
        foreach ($rules as $rule) {
            if (!is_array($rule) || !self::ruleApplies($rule, $ctx)) {
                continue;
            }
            if ((string) ($rule['prefix'] ?? '') !== '') {
                self::scanWhitelist($ctx, $rule, $add);
            }
        }
    }

    /** @param array<string, mixed> $ctx @param array<string, mixed> $rule */
    private static function scanWhitelist(array $ctx, array $rule, callable $add): void
    {
        $prefix = (string) $rule['prefix'];
        $allowed = array_fill_keys(
            array_map('strtolower', array_map('strval', (array) ($rule['allowed'] ?? []))),
            true
        );
        $id = (string) ($rule['id'] ?? 'token-whitelist');
        $sev = (string) ($rule['severity'] ?? 'fix_needed');
        $regex = '#' . preg_quote($prefix, '#') . '[a-z0-9-]+#i';
        $inBlock = false;
        foreach ($ctx['lines'] as $idx => $raw) {
            $t = trim($raw);
            if (self::isCommentLine($t, $ctx['ext'], $inBlock) || !str_contains($t, $prefix)) {
                continue;
            }
            if (preg_match_all($regex, $t, $matches) < 1) {
                continue;
            }
            foreach (array_unique($matches[0]) as $tok) {
                if (!isset($allowed[strtolower($tok)])) {
                    $add($id, $sev, $idx + 1, "Unapproved token '{$tok}' outside '{$prefix}*' whitelist.");
                }
            }
        }
    }

    /** @param array<string, mixed> $ctx @param array<int, mixed> $rules */
    private static function checkPatterns(array $ctx, array $rules, string $patKey, callable $add): void
    {
        foreach ($rules as $rule) {
            if (!is_array($rule) || !self::ruleApplies($rule, $ctx)) {
                continue;
            }
            $pat = (string) ($rule[$patKey] ?? '');
            if ($pat === '') {
                continue;
            }
            $id = (string) ($rule['id'] ?? 'project-rule');
            $meta = [
                'id' => $id,
                'sev' => (string) ($rule['severity'] ?? 'fix_needed'),
                'msg' => (string) ($rule['message'] ?? "Project rule '{$id}' violated."),
            ];
            self::scanPattern($ctx, $pat, $meta, $add);
        }
    }

    /** @param array<string, mixed> $ctx @param array{id: string, sev: string, msg: string} $meta */
    private static function scanPattern(array $ctx, string $pat, array $meta, callable $add): void
    {
        $inBlock = false;
        foreach ($ctx['lines'] as $idx => $raw) {
            if (!self::isCommentLine(trim($raw), $ctx['ext'], $inBlock) && @preg_match('#' . $pat . '#i', $raw) === 1) {
                $add($meta['id'], $meta['sev'], $idx + 1, $meta['msg']);
            }
        }
    }

    /** @param array<string, mixed> $rule @param array<string, mixed> $ctx */
    private static function ruleApplies(array $rule, array $ctx): bool
    {
        if (($rule['enabled'] ?? true) === false) {
            return false;
        }
        $profiles = $rule['profiles'] ?? null;
        if (is_array($profiles) && $profiles !== [] && !in_array($ctx['profile'], $profiles, true)) {
            return false;
        }
        $exts = array_map('strtolower', array_map('strval', (array) ($rule['ext'] ?? [])));
        if ($exts !== [] && !in_array($ctx['ext'], $exts, true)) {
            return false;
        }
        $scope = (string) ($rule['scope_regex'] ?? '');
        if ($scope !== '' && @preg_match('#' . $scope . '#i', $ctx['path']) !== 1) {
            return false;
        }
        $allow = (string) ($rule['allow_path_regex'] ?? '');
        return $allow === '' || @preg_match('#' . $allow . '#i', $ctx['path']) !== 1;
    }

    private static function isCommentLine(string $t, string $ext, bool &$inBlock): bool
    {
        if ($t === '') {
            return true;
        }
        if ($inBlock) {
            if (str_contains($t, '*/')) {
                $inBlock = false;
            }
            return true;
        }
        if (str_starts_with($t, '/*')) {
            $inBlock = !str_contains($t, '*/');
            return true;
        }
        return str_starts_with($t, '//')
            || str_starts_with($t, '*')
            || ($ext === 'php' && str_starts_with($t, '#'))
            || str_starts_with($t, '<!--');
    }

    /** @param array<string, mixed> $tiersCfg */
}