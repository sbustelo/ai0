<?php
// PATH: ai0/tools/audit/audit-rules-security.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

final class AuditRulesSecurity
{
    /** @param array<int, string> $lines */
    public static function check(string $relPath, string $ext, array $lines, callable $add): void
    {
        $isPrivateCfg = preg_match('/(?:^|\/)_[a-z0-9_-]*config\//i', $relPath) === 1;
        foreach ($lines as $idx => $raw) {
            $lineNo = $idx + 1;
            if (preg_match('/[\x{202A}-\x{202E}\x{2066}-\x{2069}]/u', $raw) === 1) {
                $add('sec-unicode-bidi', 'fix_needed', $lineNo, 'Dangerous Unicode bidi override character detected (Trojan Source).');
            }
            $t = trim($raw);
            if (self::isComment($t, $ext)) {
                continue;
            }
            self::checkSecrets($t, $ext, $lineNo, $isPrivateCfg, $add);
            if ($ext === 'php') {
                self::checkPhpSinks($t, $lineNo, $add);
            } elseif ($ext === 'js' || $ext === 'html') {
                self::checkJsSinks($t, $lineNo, $add);
            }
        }
    }

    private static function isComment(string $t, string $ext): bool
    {
        if ($t === '' || str_starts_with($t, '//') || str_starts_with($t, '*') || str_starts_with($t, '/*')) {
            return true;
        }
        return ($ext === 'env' || $ext === 'php') && str_starts_with($t, '#');
    }

    private static function checkSecrets(
        string $line,
        string $ext,
        int $lineNo,
        bool $isPrivateCfg,
        callable $add
    ): void {
        $pkMarker = 'BEGIN ' . 'PRIVATE KEY';
        $rsaMarker = 'BEGIN RSA ' . 'PRIVATE KEY';
        if (str_contains($line, $pkMarker) || str_contains($line, $rsaMarker)) {
            $add('sec-secret-leak', 'fix_needed', $lineNo, 'Private key material detected in source file.');
            return;
        }
        $tokenRe = '/\b(?:AKIA[0-9A-Z]{16}|ghp_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}'
            . '|sk_live_[A-Za-z0-9]{20,}|xox[baprs]-[A-Za-z0-9-]{10,})\b/';
        if (preg_match($tokenRe, $line) === 1) {
            $add('sec-secret-leak', 'fix_needed', $lineNo, 'Hardcoded provider secret or API token detected.');
            return;
        }
        if ($isPrivateCfg) {
            return;
        }
        $keyNames = '(?:api_key|api_secret|db_pass|db_password|secret_key|client_secret|auth_token|access_token)';
        $quotedRe = '/(?:["\']?' . $keyNames . '["\']?)\s*[:=]\s*[\'"][^\'"]{8,}[\'"]/i';
        $envRe = '/^[A-Z0-9_]*' . $keyNames . '\s*=\s*["\']?[^\s"\'#]{8,}/i';
        if (preg_match($quotedRe, $line) === 1 || ($ext === 'env' && preg_match($envRe, $line) === 1)) {
            $add('sec-secret-leak', 'fix_needed', $lineNo, 'Hardcoded credential outside private _*config/ directory.');
        }
    }

    private static function checkPhpSinks(string $line, int $lineNo, callable $add): void
    {
        $sinkRe = '/\b(?:eval|unserialize|shell_exec|system|passthru)\s*\(/i';
        if (preg_match($sinkRe, $line) === 1) {
            $add('sec-dangerous-sink', 'fix_needed', $lineNo, 'Dangerous PHP execution or deserialization sink detected.');
        }
        if (preg_match('/CURLOPT_SSL_VERIFYPEER\s*,\s*(?:false|0)\b/i', $line) === 1) {
            $add('sec-dangerous-sink', 'fix_needed', $lineNo, 'TLS certificate verification disabled (CURLOPT_SSL_VERIFYPEER).');
        }
        if (preg_match('/Access-Control-Allow-Origin\s*:\s*\*/i', $line) === 1) {
            $add('sec-dangerous-sink', 'fix_needed', $lineNo, 'Wildcard CORS header (Access-Control-Allow-Origin wildcard) detected.');
        }
    }

    private static function checkJsSinks(string $line, int $lineNo, callable $add): void
    {
        $jsSinkRe = '/(?:\beval\s*\(|\bnew\s+Function\s*\(|\bdocument\.write\s*\(|\.outerHTML\b|\binsertAdjacentHTML\s*\()/';
        if (preg_match($jsSinkRe, $line) === 1) {
            $add('sec-dangerous-sink', 'fix_needed', $lineNo, 'Dangerous JS execution or HTML injection sink detected.');
        }
        $jsProtoRe = '/[\'"]java' . 'script:/i';
        if (preg_match($jsProtoRe, $line) === 1) {
            $add('sec-dangerous-sink', 'fix_needed', $lineNo, 'Unsafe javascript: URL protocol detected.');
        }
    }
}