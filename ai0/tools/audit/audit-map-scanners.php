<?php
// PATH: ai0/tools/audit/audit-map-scanners.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

final class AuditMapScanners
{
    /** @param array<string, mixed> $maps */
    public static function scanJs(string $rel, string $content, array &$maps): void
    {
        self::scanJsBusAndTemplates($rel, $content, $maps);
        self::scanJsServices($rel, $content, $maps);
    }

    /** @param array<string, mixed> $maps */
    private static function scanJsBusAndTemplates(string $rel, string $content, array &$maps): void
    {
        if (preg_match_all('/\bbus\??\.(emit|on|once)\s*\(\s*[\'"]([a-zA-Z0-9_.:-]+)[\'"]/', $content, $m, PREG_SET_ORDER) > 0) {
            foreach ($m as $hit) {
                self::addEvent($maps['events'], $hit[2], $hit[1] === 'emit' ? 'emit' : 'on', $rel);
            }
        }
        if (preg_match_all('/\bmountTemplate\s*\(\s*[\'"]([a-zA-Z0-9_.-]+)[\'"]/', $content, $tm) > 0) {
            foreach (array_unique($tm[1]) as $tpl) {
                self::addUnique($maps['template_mounts'], $tpl, $rel);
            }
        }
        if (preg_match_all('/\bdata-j0-([a-z0-9-]+)/', $content, $hm) > 0) {
            foreach (array_unique($hm[1]) as $hk) {
                self::addUnique($maps['hooks'], 'data-j0-' . $hk, $rel);
            }
        }
    }

    /** @param array<string, mixed> $maps */
    private static function scanJsServices(string $rel, string $content, array &$maps): void
    {
        if (preg_match_all('/\bj0\??\.register\s*\(\s*[\'"]([a-zA-Z0-9_.:-]+)[\'"]/', $content, $sm) > 0) {
            foreach (array_unique($sm[1]) as $svc) {
                self::addUnique($maps['services'], $svc, $rel);
            }
        }
        if (preg_match_all('/\bj0\.services\.([a-zA-Z0-9_]+)\s*=/', $content, $dm) > 0) {
            foreach (array_unique($dm[1]) as $svc) {
                self::addUnique($maps['services'], $svc, $rel);
            }
        }
        if (preg_match_all('/\bj0\??\.(?:get|when)\s*\(\s*[\'"]([a-zA-Z0-9_.:-]+)[\'"]/', $content, $cm) > 0) {
            foreach (array_unique($cm[1]) as $svc) {
                self::addUnique($maps['service_consumers'], $svc, $rel);
            }
        }
        if (preg_match_all('/\bj0\??\.(?:services\.)?([a-zA-Z0-9_]+)\b(?!\s*=[^=])/', $content, $pm) > 0) {
            foreach (array_unique($pm[1]) as $prop) {
                self::addUnique($maps['raw_j0_props'], $prop, $rel);
            }
        }
    }

    /** @param array<string, mixed> $maps */
    public static function scanMarkup(string $rel, string $content, bool $isPhp, array &$maps): void
    {
        if (!$isPhp && str_ends_with(strtolower($rel), '.html')) {
            $base = basename($rel, '.html');
            $stripped = function_exists('j0_strip_order_prefix')
                ? j0_strip_order_prefix($base)
                : (string) preg_replace('/^[a-z]?(?:\d+[a-z]?|zz\d{0,2})-/i', '', $base);
            $tplId = strtolower(explode('--', $stripped, 2)[0]);
            if ($tplId !== '') {
                self::addUnique($maps['templates'], $tplId, $rel);
            }
        }
        if (preg_match_all('/\bdata-j0-template\s*=\s*[\'"]([a-zA-Z0-9_.-]+)[\'"]/', $content, $tm) > 0) {
            foreach (array_unique($tm[1]) as $tpl) {
                self::addUnique($maps['templates'], $tpl, $rel);
            }
        }
        if (preg_match_all('/\bdata-j0-action\s*=\s*[\'"]([a-zA-Z0-9_.:-]+)[\'"]/', $content, $am) > 0) {
            foreach (array_unique($am[1]) as $ev) {
                self::addEvent($maps['events'], $ev, 'emit', $rel);
            }
        }
        if (preg_match_all('/\bdata-j0-([a-z0-9-]+)/', $content, $hm) > 0) {
            foreach (array_unique($hm[1]) as $hk) {
                self::addUnique($maps['hooks'], 'data-j0-' . $hk, $rel);
            }
        }
        if ($isPhp) {
            self::scanPhpDeps($rel, $content, $maps['php_deps'], $maps['raw_php_reqs']);
        }
    }

    /** @param array<string, array<int, string>> $tokens */
    public static function scanCss(string $rel, string $content, array &$tokens): void
    {
        if (preg_match_all('/var\(\s*(--ipax-[a-z0-9-]+)\b/', $content, $m) > 0) {
            foreach (array_unique($m[1]) as $tok) {
                self::addUnique($tokens, $tok, $rel);
            }
        }
    }

    /**
     * @param array<string, array<int, string>> $deps
     * @param array<string, array<int, array{base: string, levels: int, rel: string}>> $rawReqs
     */
    private static function scanPhpDeps(string $rel, string $content, array &$deps, array &$rawReqs): void
    {
        if (preg_match_all('/\b(j0_use|j0_asset_dir|j0_asset_path|j0_src)\s*\(\s*[\'"]([^\'"]+)[\'"]/', $content, $m, PREG_SET_ORDER) > 0) {
            foreach ($m as $hit) {
                self::addUnique($deps, $hit[1] . ':' . $hit[2], $rel);
            }
        }
        $re = '/\b(?:require_once|require|include_once)\b\s*\(?\s*(?:(__DIR__|J0_DIR|AI0_DIR)|dirname\(\s*__DIR__\s*(?:,\s*(\d+))?\s*\))\s*\.\s*[\'"]([^\'"]+\.php)[\'"]/';
        if (preg_match_all($re, $content, $rm, PREG_SET_ORDER) === 0) {
            return;
        }
        foreach ($rm as $hit) {
            $isConst = $hit[1] !== '';
            $base = $isConst ? $hit[1] : 'DIR';
            $up = $isConst ? 0 : (($hit[2] ?? '') !== '' ? (int) $hit[2] : 1);
            $rawReqs[$rel][] = ['base' => $base, 'levels' => $up, 'rel' => $hit[3]];
            self::addUnique($deps, 'req:' . basename($hit[3]), $rel);
        }
    }

    /** @param array<string, array{emit: array<int, string>, on: array<int, string>}> $events */
    private static function addEvent(array &$events, string $ev, string $kind, string $rel): void
    {
        $events[$ev] ??= ['emit' => [], 'on' => []];
        if (!in_array($rel, $events[$ev][$kind], true)) {
            $events[$ev][$kind][] = $rel;
        }
    }

    /** @param array<string, array<int, string>> $bucket */
    private static function addUnique(array &$bucket, string $key, string $rel): void
    {
        $bucket[$key] ??= [];
        if (!in_array($rel, $bucket[$key], true)) {
            $bucket[$key][] = $rel;
        }
    }
}