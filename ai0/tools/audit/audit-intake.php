<?php
// PATH: ai0/tools/audit/audit-intake.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

require_once __DIR__ . '/audit-config.php';
require_once __DIR__ . '/audit-config-merge.php';
require_once __DIR__ . '/audit-rules.php';
require_once __DIR__ . '/audit-rules-meta.php';
require_once __DIR__ . '/audit-rules-layers.php';
require_once __DIR__ . '/audit-format.php';
require_once __DIR__ . '/audit-intake-diff.php';

final class AuditIntake
{
    private const ALLOWED_EXTS = ['php', 'js', 'css', 'html', 'json', 'env'];
    private const PROFILES = ['universal', 'strict-ui', 'j0'];
    private const STYLES = ['pro', 'cute'];
    private const MAX_FILES = 60;
    private const MAX_BYTES = 1572864;

    /**
     * @param array<string, mixed> $post
     * @param array<string, mixed> $files
     * @return array<string, mixed>
     */
    public static function handleRequest(array $post, array $files, string $method): array
    {
        $rawProf = strtolower(trim((string) ($post['profile'] ?? 'universal')));
        $profile = in_array($rawProf, self::PROFILES, true) ? $rawProf : 'universal';
        $rawStyle = strtolower(trim((string) ($post['style'] ?? 'pro')));
        $style = in_array($rawStyle, self::STYLES, true) ? $rawStyle : 'pro';
        $filename = self::sanitizeFilename((string) ($post['filename'] ?? 'snippet.js'));
        $code = (string) ($post['code'] ?? '');
        $prevState = (string) ($post['prev_state'] ?? '');
        $base = [
            'submitted' => strtoupper($method) === 'POST', 'profile' => $profile, 'style' => $style,
            'filename' => $filename, 'code' => $code, 'summary' => '', 'report' => '',
            'error' => '', 'turn' => 0, 'next_state' => '',
        ];
        if (!$base['submitted']) {
            return $base;
        }
        [$items, $err] = self::collectPayload($files['files'] ?? null, $code, $filename);
        $overlay = self::decodeOverlay((string) ($post['project_config'] ?? ''));
        $run = ($err === '')
            ? self::auditItemsWithDiff($items, $profile, $prevState, $style, $overlay)
            : ['summary' => '', 'report' => '', 'turn' => 0, 'next_state' => $prevState];
        return array_replace($base, [
            'summary' => $run['summary'], 'report' => $run['report'],
            'error' => $err, 'turn' => $run['turn'], 'next_state' => $run['next_state'],
        ]);
    }

    /**
     * @param array<int, array{name: string, content: string}> $items
     * @param array<string, mixed>|null $projectOverlay
     * @return array{summary: string, report: string, turn: int, next_state: string}
     */
    public static function auditItemsWithDiff(
        array $items,
        string $profile = 'universal',
        string $prevState = '',
        string $style = 'pro',
        ?array $projectOverlay = null
    ): array {
        AuditFormat::setStyle($style);
        $cfg = AuditConfig::load();
        if (is_array($projectOverlay) && $projectOverlay !== []) {
            $cfg = AuditConfigMerge::mergeAudit($cfg, $projectOverlay);
        }
        $eval = self::evaluateItems($items, $profile, $cfg);
        if ($eval['audited'] === 0) {
            $msg = '// AUDIT: No supported files (.php, .js, .css, .html, .json, .env) provided.';
            return ['summary' => $msg, 'report' => $msg, 'turn' => 0, 'next_state' => $prevState];
        }
        $details = AuditRulesLayers::flattenBuckets($eval['buckets']);
        $res = AuditFormat::buildReport($profile, $eval['audited'], $eval['counts'], $details, $eval['layers']);
        $diff = AuditIntakeDiff::computeTurnDiff($eval['entries'], $prevState);
        $report = $diff['diff_block'] !== '' ? ($diff['diff_block'] . "\n\n" . $res['report']) : $res['report'];
        return ['summary' => $res['summary'], 'report' => $report, 'turn' => $diff['turn'], 'next_state' => $diff['next_state']];
    }

    /**
     * @param array<int, array{name: string, content: string}> $items
     * @param array<string, mixed> $cfg
     * @return array<string, mixed>
     */
    private static function evaluateItems(array $items, string $profile, array $cfg): array
    {
        $counts = ['ok' => 0, 'warning' => 0, 'fix_needed' => 0, 'waived' => 0, 'cached' => 0];
        $layers = [AuditRulesLayers::GENERAL => 0, AuditRulesLayers::PRINCIPLES => 0, AuditRulesLayers::PROJECT => 0];
        $buckets = [AuditRulesLayers::GENERAL => [], AuditRulesLayers::PRINCIPLES => [], AuditRulesLayers::PROJECT => []];
        $entries = [];
        $audited = 0;
        foreach ($items as $item) {
            $name = self::sanitizeFilename((string) ($item['name'] ?? 'snippet.js'));
            if (!in_array(AuditRulesMeta::extForPath($name), self::ALLOWED_EXTS, true)) {
                continue;
            }
            $audited++;
            $entry = AuditRules::checkFile($name, (string) ($item['content'] ?? ''), null, '', $profile, $cfg);
            $entries[$name] = $entry;
            $st = (string) ($entry['status'] ?? 'ok');
            $counts[$st] = ($counts[$st] ?? 0) + 1;
            foreach (AuditRulesLayers::countByLayer((array) ($entry['issues'] ?? [])) as $k => $n) {
                $layers[$k] += $n;
            }
            AuditFormat::appendLayeredEntry($name, $entry, $buckets);
        }
        return ['audited' => $audited, 'counts' => $counts, 'layers' => $layers, 'buckets' => $buckets, 'entries' => $entries];
    }

    /** @return array{0: array<int, array{name: string, content: string}>, 1: string} */
    private static function collectPayload(mixed $bag, string $code, string $filename): array
    {
        $items = [];
        $totalBytes = 0;
        $err = self::collectUploads($bag, $items, $totalBytes);
        if ($err === '' && trim($code) !== '') {
            $totalBytes += strlen($code);
            if ($totalBytes > self::MAX_BYTES) {
                $err = 'Payload exceeds 1.5 MB limit.';
            } else {
                array_push($items, ...AuditIntakeDiff::parseTextPayload($code, $filename));
            }
        }
        if ($err === '' && $items === []) {
            $err = 'Paste code or upload at least one .php, .js, .css, .html, .json, or .env file.';
        }
        return [$items, $err];
    }

    /** @param array<int, array{name: string, content: string}> $items */
    private static function collectUploads(mixed $bag, array &$items, int &$totalBytes): string
    {
        if (!is_array($bag) || !isset($bag['name'])) {
            return '';
        }
        $names = is_array($bag['name']) ? $bag['name'] : [$bag['name']];
        $tmps = is_array($bag['tmp_name'] ?? null) ? $bag['tmp_name'] : [$bag['tmp_name'] ?? ''];
        $errs = is_array($bag['error'] ?? null) ? $bag['error'] : [$bag['error'] ?? UPLOAD_ERR_NO_FILE];
        foreach ($names as $idx => $rawName) {
            $code = (int) ($errs[$idx] ?? UPLOAD_ERR_NO_FILE);
            if ($code === UPLOAD_ERR_NO_FILE || trim((string) $rawName) === '') {
                continue;
            }
            if (count($items) >= self::MAX_FILES) {
                return 'Upload limit exceeded (max 60 files per run).';
            }
            $msg = self::readSingleUpload((string) $rawName, (string) ($tmps[$idx] ?? ''), $code, $items, $totalBytes);
            if ($msg !== '') {
                return $msg;
            }
        }
        return '';
    }

    /** @param array<int, array{name: string, content: string}> $items */
    private static function readSingleUpload(
        string $rawName,
        string $tmp,
        int $errCode,
        array &$items,
        int &$totalBytes
    ): string {
        if ($errCode !== UPLOAD_ERR_OK || $tmp === '' || !is_uploaded_file($tmp)) {
            return 'Upload failed for file: ' . basename($rawName);
        }
        $size = (int) (@filesize($tmp) ?: 0);
        if (($totalBytes + $size) > self::MAX_BYTES) {
            return 'Payload exceeds 1.5 MB limit.';
        }
        $name = self::sanitizeFilename($rawName);
        if (in_array(AuditRulesMeta::extForPath($name), self::ALLOWED_EXTS, true)) {
            $totalBytes += $size;
            $items[] = ['name' => $name, 'content' => (string) @file_get_contents($tmp)];
        }
        return '';
    }

    public static function sanitizeFilename(string $raw): string
    {
        $clean = (string) preg_replace('/^[a-zA-Z]:\//', '', trim(str_replace(chr(92), '/', $raw)));
        $segs = [];
        foreach (explode('/', ltrim($clean, '/')) as $seg) {
            $s = trim((string) preg_replace('/[\x00-\x1F\x7F]/', '', $seg));
            if ($s !== '' && $s !== '.' && $s !== '..') {
                $segs[] = $s;
            }
        }
        if ($segs === []) {
            return 'snippet.js';
        }
        $path = implode('/', $segs);
        return in_array(AuditRulesMeta::extForPath($path), self::ALLOWED_EXTS, true) ? $path : ($path . '.js');
    }

    /** @return array<string, mixed>|null */
    private static function decodeOverlay(string $raw): ?array
    {
        $trimmed = trim($raw);
        if ($trimmed === '' || strlen($trimmed) > 131072) {
            return null;
        }
        $decoded = json_decode($trimmed, true);
        return is_array($decoded) ? $decoded : null;
    }
}