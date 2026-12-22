<?php
// PATH: j0/core/j0-locate-web.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

if (!function_exists('j0_rel_url_under_root')) {
    function j0_rel_url_under_root(string $fileNorm, string $rootNorm): ?string
    {
        if ($fileNorm === $rootNorm) {
            return '/';
        }
        if (str_starts_with($fileNorm, $rootNorm . '/')) {
            return substr($fileNorm, strlen($rootNorm));
        }
        return null;
    }
}

if (!function_exists('j0_path_to_web_url')) {
    function j0_path_to_web_url(string $absPath): ?string
    {
        $bs = chr(92);
        $docRoot = isset($_SERVER['DOCUMENT_ROOT']) ? rtrim(str_replace($bs, '/', (string) $_SERVER['DOCUMENT_ROOT']), '/') : '';
        if ($docRoot === '') {
            return null;
        }
        $normFile = j0_logical_path($absPath);
        $relUrl = j0_rel_url_under_root($normFile, $docRoot);
        if ($relUrl === null) {
            $realDoc = @realpath($docRoot);
            $realNorm = @realpath($normFile);
            if ($realDoc === false || $realNorm === false) {
                return null;
            }
            $rDoc = rtrim(str_replace($bs, '/', $realDoc), '/');
            $rNorm = rtrim(str_replace($bs, '/', $realNorm), '/');
            $relUrl = j0_rel_url_under_root($rNorm, $rDoc);
            if ($relUrl === null) {
                return null;
            }
        }
        if (defined('J0_BASE_URL') && is_string(J0_BASE_URL) && J0_BASE_URL !== '') {
            return rtrim(J0_BASE_URL, '/') . '/' . ltrim($relUrl, '/');
        }
        return '/' . ltrim($relUrl, '/');
    }
}