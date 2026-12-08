<?php
// PATH: j0/src/0140-templates/p0010-templates.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

require_once dirname(__DIR__, 2) . '/core/j0-locate.php';
require_once dirname(__DIR__, 2) . '/core/j0-scan.php';

if (!function_exists('H')) {
    /**
     * Isomorphic SSR template renderer (alias for j0_text / T using j0-locate Union Mount).
     *
     * @param array<string, mixed> $vars
     * @param array{deep?: bool, cache?: bool} $options
     */
    function H(string $id, array $vars = [], array $options = []): string
    {
        $out = j0_text($id, $vars, $options);
        return is_string($out) ? $out : '';
    }
}

if (!function_exists('j0_template_id_from_file')) {
    /**
     * Derives the canonical global template ID from a .html file path (or data-j0-templateid override).
     */
    function j0_template_id_from_file(string $absFile, string $rawHtml = ''): string
    {
        if ($rawHtml !== '' && preg_match('/data-j0-templateid=["\']([^"\']+)["\']/i', $rawHtml, $m) === 1) {
            return strtolower(trim($m[1]));
        }
        $base = basename($absFile, '.html');
        $clean = function_exists('j0_strip_order_prefix')
            ? j0_strip_order_prefix($base)
            : (string) preg_replace('/^[a-z]?(?:\d+[a-z]?|zz\d{0,2})-/i', '', $base);
        return strtolower(explode('--', $clean, 2)[0]);
    }
}

if (!function_exists('j0_compile_client_template')) {
    /**
     * Converts a single isomorphic .html file into a browser <template id="j0-tpl--{id}"> block.
     *
     * @return array{id: string, html: string}
     */
    function j0_compile_client_template(string $absFile, ?string $explicitId = null): array
    {
        if (!is_file($absFile)) {
            return ['id' => '', 'html' => ''];
        }
        $raw = (string) file_get_contents($absFile);
        $tplId = ($explicitId !== null && $explicitId !== '')
            ? strtolower(trim($explicitId))
            : j0_template_id_from_file($absFile, $raw);

        if ($tplId === '') {
            return ['id' => '', 'html' => ''];
        }

        $html = (string) preg_replace('/<j0-ifphp>[\s\S]*?<\/j0-ifphp>/i', '', $raw);
        $html = str_ireplace(['<j0-ifjs>', '</j0-ifjs>'], '', $html);
        $html = (string) preg_replace('/\s+data-j0-meta=([\'"]).*?\1/s', '', $html);
        $html = trim($html);

        return [
            'id'   => $tplId,
            'html' => '<template id="j0-tpl--' . htmlspecialchars($tplId, ENT_QUOTES, 'UTF-8') . '">' . "\n" . $html . "\n</template>",
        ];
    }
}

if (!function_exists('j0_render_client_templates')) {
    /**
     * Compiles and concatenates client <template> blocks from one or more directories/files for inline <head> injection.
     *
     * @param string|array<int, string> $sources
     */
    function j0_render_client_templates(string|array $sources): string
    {
        $bs = chr(92);
        $files = [];
        foreach ((array) $sources as $src) {
            $clean = rtrim(str_replace($bs, '/', (string) $src), '/');
            if (is_file($clean) && str_ends_with(strtolower($clean), '.html')) {
                $files[] = $clean;
            } elseif (is_dir($clean)) {
                $files = array_merge($files, j0_scan_files($clean, ['html'], ['_', '.']));
            }
        }

        $files = array_values(array_unique($files));
        $seen = [];
        $blocks = [];
        foreach ($files as $file) {
            $compiled = j0_compile_client_template($file);
            if ($compiled['id'] === '' || isset($seen[$compiled['id']])) {
                continue;
            }
            $seen[$compiled['id']] = true;
            $blocks[] = $compiled['html'];
        }

        return implode("\n", $blocks);
    }
}