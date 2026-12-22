<?php
// PATH: ai0/tools/audit/audit-rules.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

require_once __DIR__ . '/audit-config.php';
require_once __DIR__ . '/audit-rules-layers.php';
require_once __DIR__ . '/audit-rules-meta.php';
require_once __DIR__ . '/audit-rules-assets.php';
require_once __DIR__ . '/audit-rules-complexity.php';
require_once __DIR__ . '/audit-rules-compat.php';
require_once __DIR__ . '/audit-rules-hygiene.php';
require_once __DIR__ . '/audit-rules-project.php';

final class AuditRules
{
    /**
     * @param array<string, mixed>|null $tiersCfg
     * @param array<string, mixed>|null $auditCfg
     * @return array<string, mixed>
     */
    public static function checkFile(
        string $relPath,
        string $content,
        ?array $tiersCfg = null,
        string $absPath = '',
        string $profile = 'j0',
        ?array $auditCfg = null
    ): array {
        $cfg = $auditCfg ?? AuditConfig::load();
        $ext = AuditRulesMeta::extForPath($relPath);
        $allowedExts = (array) ($cfg['scan']['auditable_extensions'] ?? ['php', 'js', 'css', 'html', 'json', 'env']);
        if (!in_array($ext, $allowedExts, true)) {
            return AuditRulesMeta::emptyResult();
        }
        $lines = explode("\n", str_replace(["\r\n", "\r"], "\n", $content));
        $state = ['issues' => [], 'waived' => 0, 'fileIgnores' => [], 'lineIgnores' => [], 'usedFile' => [], 'usedLine' => []];
        AuditRulesMeta::extractIgnores($lines, $state['fileIgnores'], $state['lineIgnores']);
        $add = self::makeCollector($state);

        $codeLines = in_array($ext, ['json', 'env'], true) ? 0 : AuditRulesMeta::countCodeLines($lines, $ext);
        $ctx = [
            'rel' => $relPath, 'ext' => $ext, 'lines' => $lines, 'content' => $content,
            'codeLines' => $codeLines, 'tiers' => $tiersCfg, 'abs' => $absPath, 'profile' => $profile, 'cfg' => $cfg,
        ];
        self::runChecks($ctx, $add);
        AuditRulesMeta::reportUnusedIgnores($state);
        return [
            'status' => AuditRulesMeta::computeStatus($state['issues'], $state['waived']),
            'code_lines' => $codeLines,
            'waived' => $state['waived'],
            'layer_counts' => AuditRulesLayers::countByLayer($state['issues']),
            'issues' => $state['issues'],
        ];
    }

    /** @param array<string, mixed> $state */
    private static function makeCollector(array &$state): callable
    {
        return static function (string $rule, string $sev, int $line, string $msg, ?string $layer = null) use (&$state): void {
            if (isset($state['fileIgnores'][$rule])) {
                $state['usedFile'][$rule] = true;
                $state['waived']++;
                return;
            }
            if (isset($state['lineIgnores'][$line][$rule])) {
                $state['usedLine'][$line][$rule] = true;
                $state['waived']++;
                return;
            }
            $state['issues'][] = [
                'rule' => $rule,
                'layer' => AuditRulesLayers::layerForRule($rule, $layer),
                'severity' => $sev,
                'line' => $line,
                'message' => $msg,
            ];
        };
    }

    /** @param array<string, mixed> $ctx */
    private static function runChecks(array $ctx, callable $add): void
    {
        $ext = (string) $ctx['ext'];
        $cfg = (array) $ctx['cfg'];
        $profile = (string) $ctx['profile'];
        $layers = AuditConfig::activeLayers($cfg, $profile);
        $hasPrinciples = in_array(AuditRulesLayers::PRINCIPLES, $layers, true);
        $hasProject = in_array(AuditRulesLayers::PROJECT, $layers, true);
        if (in_array($ext, ['json', 'env'], true)) {
            AuditRulesSecurity::check($ctx['rel'], $ext, $ctx['lines'], $add);
            if ($hasProject) {
                AuditRulesProject::check($ctx['rel'], $ext, $ctx['lines'], $cfg, $profile, $add);
            }
            return;
        }
        if (in_array($ext, ['js', 'php', 'css'], true)) {
            self::checkLineCeiling((int) $ctx['codeLines'], $add);
            AuditRulesHygiene::check($ctx['lines'], $ext, $add);
        }
        self::dispatchAssetChecks($ctx, $hasPrinciples, $add);
        $roots = (array) ($cfg['css_root_selectors'] ?? [':root', ':host', '[data-ipax']);
        AuditRulesComplexity::check($ctx['rel'], $ext, $ctx['content'], $add, $profile, $roots, $hasPrinciples);
        AuditRulesCompat::check($ctx['rel'], $ext, $ctx['lines'], $add, (array) ($cfg['compat_rules'] ?? []));
        if ($hasProject) {
            AuditRulesProject::check($ctx['rel'], $ext, $ctx['lines'], $cfg, $profile, $add);
            if (is_array($ctx['tiers']) && !empty($ctx['tiers']['order'])) {
                AuditRulesLayers::checkTierBoundary($ctx['rel'], $ctx['content'], $ctx['tiers'], $add);
            }
        }
    }

    private static function checkLineCeiling(int $codeLines, callable $add): void
    {
        if ($codeLines > 250) {
            $add('line-ceiling', 'fix_needed', 1, "Code lines ({$codeLines}) exceed 250 ceiling.");
        } elseif ($codeLines > 150) {
            $add('line-ceiling', 'warning', 1, "Code lines ({$codeLines}) exceed 150 warning threshold.");
        }
    }

    /** @param array<string, mixed> $ctx */
    private static function dispatchAssetChecks(array $ctx, bool $hasPrinciples, callable $add): void
    {
        $ext = (string) $ctx['ext'];
        if ($ext === 'js') {
            AuditRulesAssets::checkJs($ctx['lines'], $ctx['content'], $add, $ctx['profile'], $hasPrinciples);
            if ($ctx['abs'] !== '') {
                AuditRulesAssets::checkJsSyntax($ctx['abs'], $add);
            }
        } elseif ($ext === 'css') {
            AuditRulesAssets::checkCss($ctx['rel'], $ctx['lines'], $add, $ctx['profile'], $hasPrinciples);
        } elseif ($ext === 'php' || $ext === 'html') {
            $guardCfg = is_array($ctx['cfg']['php_guard'] ?? null) ? $ctx['cfg']['php_guard'] : [];
            AuditRulesAssets::checkMarkupAndPhp(
                $ctx['rel'], $ext, $ctx['lines'], $ctx['content'], $add, $ctx['profile'], $ctx['abs'], $guardCfg, $hasPrinciples
            );
        }
    }
}