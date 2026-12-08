<?php
// PATH: ai0/tools/audit/audit-map-graph.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

final class AuditMapGraph
{
    /**
     * @param array<int, string> $files
     * @param array<string, array<int, array{base: string, levels: int, rel: string}>> $rawReqs
     * @return array{
     *   depends_on: array<string, array<int, string>>,
     *   consumed_by: array<string, array<int, string>>,
     *   broken_php_deps: array<int, string>
     * }
     */
    public static function buildPhpGraph(string $root, array $files, array $rawReqs): array
    {
        $known = array_fill_keys($files, true);
        $dependsOn = [];
        $consumedBy = [];
        $broken = [];

        foreach ($rawReqs as $caller => $reqs) {
            foreach ($reqs as $spec) {
                $target = self::resolveTargetPath($root, $caller, $spec);
                if ($target === '') {
                    continue;
                }
                if (!isset($known[$target]) && !is_file($root . '/' . $target)) {
                    $broken[] = "{$caller} -> {$target}";
                    continue;
                }
                self::pushEdge($dependsOn, $caller, $target);
                self::pushEdge($consumedBy, $target, $caller);
            }
        }

        ksort($dependsOn, SORT_NATURAL);
        ksort($consumedBy, SORT_NATURAL);
        $broken = array_values(array_unique($broken));
        sort($broken, SORT_NATURAL);

        return ['depends_on' => $dependsOn, 'consumed_by' => $consumedBy, 'broken_php_deps' => $broken];
    }

    /**
     * @param array<string, mixed> $maps
     * @return array{
     *   broken_templates: array<int, string>,
     *   zombie_templates: array<int, string>,
     *   zombie_services: array<int, string>
     * }
     */
    public static function computeDeadLinks(array &$maps): array
    {
        $rawProps = (array) ($maps['raw_j0_props'] ?? []);
        foreach ((array) ($maps['services'] ?? []) as $svc => $providers) {
            $extUsers = array_values(array_diff((array) ($rawProps[$svc] ?? []), (array) $providers));
            foreach ($extUsers as $uRel) {
                $maps['service_consumers'][$svc] ??= [];
                if (!in_array($uRel, $maps['service_consumers'][$svc], true)) {
                    $maps['service_consumers'][$svc][] = $uRel;
                }
            }
        }

        $tplDefs = array_keys((array) ($maps['templates'] ?? []));
        $tplMounts = array_keys((array) ($maps['template_mounts'] ?? []));
        $brokenTpl = array_values(array_diff($tplMounts, $tplDefs));
        $zombieTpl = array_values(array_diff($tplDefs, $tplMounts));

        $svcDefs = array_keys((array) ($maps['services'] ?? []));
        $svcUsed = array_keys((array) ($maps['service_consumers'] ?? []));
        $zombieSvc = array_values(array_diff($svcDefs, $svcUsed));

        sort($brokenTpl, SORT_NATURAL);
        sort($zombieTpl, SORT_NATURAL);
        sort($zombieSvc, SORT_NATURAL);

        return [
            'broken_templates' => $brokenTpl,
            'zombie_templates' => $zombieTpl,
            'zombie_services'  => $zombieSvc,
        ];
    }

    /** @param array{base: string, levels: int, rel: string} $spec */
    private static function resolveTargetPath(string $root, string $caller, array $spec): string
    {
        $base = $spec['base'];
        if ($base === 'J0_DIR') {
            $baseDir = 'j0';
        } elseif ($base === 'AI0_DIR') {
            $baseDir = 'ai0';
        } else {
            $baseDir = dirname($caller);
            for ($i = 0; $i < $spec['levels']; $i++) {
                $baseDir = dirname($baseDir);
            }
        }
        $prefix = ($baseDir === '.' || $baseDir === '' || $baseDir === '/') ? '' : (trim($baseDir, '/') . '/');
        $combined = $prefix . ltrim($spec['rel'], '/');
        $norm = self::normalizeRel($combined);
        return str_starts_with($norm, '../') ? '' : $norm;
    }

    private static function normalizeRel(string $path): string
    {
        $parts = [];
        foreach (explode('/', str_replace(chr(92), '/', $path)) as $seg) {
            if ($seg === '' || $seg === '.') {
                continue;
            }
            if ($seg === '..') {
                if ($parts === []) {
                    return '../' . $path;
                }
                array_pop($parts);
                continue;
            }
            $parts[] = $seg;
        }
        return implode('/', $parts);
    }

    /** @param array<string, array<int, string>> $adj */
    private static function pushEdge(array &$adj, string $from, string $to): void
    {
        $adj[$from] ??= [];
        if (!in_array($to, $adj[$from], true)) {
            $adj[$from][] = $to;
            sort($adj[$from], SORT_NATURAL);
        }
    }
}