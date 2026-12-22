<?php
// PATH: ai0/j0/src/0190-bundler/p0020-minify.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

if (!function_exists('j0_minify_extract_banner')) {
    function j0_minify_extract_banner(string $code): string
    {
        // @j0:pure
        $trimmed = ltrim($code);
        if (strncmp($trimmed, '/*!', 3) !== 0) {
            return '';
        }
        $endPos = strpos($trimmed, '*/');
        if ($endPos === false) {
            return '';
        }
        return substr($trimmed, 0, $endPos + 2);
    }
}

if (!function_exists('j0_minify_curl_post')) {
    function j0_minify_curl_post(string $apiUrl, string $payload, int $timeout): ?string
    {
        $ch = curl_init($apiUrl);
        if ($ch === false) {
            return null;
        }
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_POST           => true,
            CURLOPT_POSTFIELDS     => $payload,
            CURLOPT_TIMEOUT        => $timeout,
            CURLOPT_CONNECTTIMEOUT => min(4, $timeout),
            CURLOPT_SSL_VERIFYPEER => true,
        ]);
        $response = curl_exec($ch);
        $httpCode = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
        if (is_string($response) && $httpCode === 200 && trim($response) !== '') {
            return $response;
        }
        return null;
    }
}

if (!function_exists('j0_minify_remote')) {
    /** @param array<string, mixed> $options */
    function j0_minify_remote(string $code, string $type, array $options = []): ?string
    {
        $defaultUrl = $type === 'css'
            ? 'https://www.toptal.com/developers/cssminifier/api/raw'
            : 'https://www.toptal.com/developers/javascript-minifier/api/raw';
        $apiUrl = (isset($options['api_url']) && is_string($options['api_url']) && $options['api_url'] !== '')
            ? $options['api_url']
            : $defaultUrl;
        $timeout = isset($options['timeout']) ? max(1, (int) $options['timeout']) : 8;
        $payload = http_build_query(['input' => $code]);

        if (function_exists('curl_init')) {
            return j0_minify_curl_post($apiUrl, $payload, $timeout);
        }
        $context = stream_context_create([
            'http' => [
                'method'  => 'POST',
                'header'  => "Content-Type: application/x-www-form-urlencoded\r\n",
                'content' => $payload,
                'timeout' => $timeout,
            ],
        ]);
        $response = @file_get_contents($apiUrl, false, $context);
        return (is_string($response) && trim($response) !== '') ? $response : null;
    }
}

if (!function_exists('j0_minify_try_local')) {
    /** @param array<string, mixed> $options */
    function j0_minify_try_local(string $code, string $type, array $options): ?string
    {
        if (isset($options['local_plugin']) && is_callable($options['local_plugin'])) {
            $res = ($options['local_plugin'])($code, $type, $options);
            if (is_string($res) && trim($res) !== '') {
                return $res;
            }
        }
        $pluginFile = __DIR__ . '/plugins/minify-local.php';
        if (is_file($pluginFile)) {
            require_once $pluginFile;
            if (function_exists('j0_minify_local')) {
                $res = j0_minify_local($code, $type, $options);
                if (is_string($res) && trim($res) !== '') {
                    return $res;
                }
            }
        }
        return null;
    }
}

if (!function_exists('j0_minify_dispatch')) {
    /** @param array<string, mixed> $options */
    function j0_minify_dispatch(string $code, string $type, array $options = []): string
    {
        if (trim($code) === '') {
            return '';
        }
        $local = j0_minify_try_local($code, $type, $options);
        if ($local !== null) {
            return $local;
        }
        if (empty($options['allow_remote'])) {
            $stamp = gmdate('Y-m-d\TH:i:s\Z');
            return "/*! [j0-minify] REMOTE DISABLED ({$type}): local plugin absent and remote minification disabled for protected code at {$stamp}. Serving uncompacted source. */\n" . $code;
        }
        $minified = j0_minify_remote($code, $type, $options);
        if ($minified !== null) {
            $banner = j0_minify_extract_banner($code);
            return ($banner !== '' && strpos($minified, $banner) === false) ? ($banner . "\n" . $minified) : $minified;
        }
        $stamp = gmdate('Y-m-d\TH:i:s\Z');
        return "/*! [j0-minify] UNMINIFIED FALLBACK ({$type}): local plugin absent and remote minifier unavailable at {$stamp}. Serving uncompacted source. */\n" . $code;
    }
}

if (!function_exists('j0_minify_css')) {
    /**
     * @param array<string, mixed> $options
     */
    function j0_minify_css(string $code, array $options = []): string
    {
        return j0_minify_dispatch($code, 'css', $options);
    }
}

if (!function_exists('j0_minify_js')) {
    /**
     * @param array<string, mixed> $options
     */
    function j0_minify_js(string $code, array $options = []): string
    {
        return j0_minify_dispatch($code, 'js', $options);
    }
}