<?php
// PATH: ai0/ai0src/actions/0200-paste/action.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit;
}

return [
    'match' => static function (array $target, array $ctx): bool {
        $clip = (string) ($ctx['clipboard_abs'] ?? '');
        return $clip !== '' && (file_exists($clip) || is_link($clip));
    },
    'run' => static function (array $target, array $ctx): array {
        $src = (string) ($ctx['clipboard_abs'] ?? '');
        $destDir = (string) ($target['abs'] ?? '');
        if ($src === '' || (!file_exists($src) && !is_link($src)) || $destDir === '' || !is_dir($destDir)) {
            return ['ok' => false, 'message' => L('Clipboard source or target folder not found.', 'No se encontró el origen copiado o la carpeta destino.')];
        }
        $realSrc = @realpath($src);
        $realDest = @realpath($destDir);
        if (is_dir($src) && !is_link($src) && $realSrc !== false && $realDest !== false && ($realDest === $realSrc || str_starts_with($realDest . '/', $realSrc . '/'))) {
            return ['ok' => false, 'message' => L('Cannot paste a folder inside itself.', 'No se puede pegar una carpeta dentro de sí misma.')];
        }
        $freeName = ai0_suggest_free_name($destDir, basename($src), is_dir($src));
        $dst = rtrim($destDir, '/') . '/' . $freeName;
        if (!ai0_copy_recursive($src, $dst)) {
            return ['ok' => false, 'message' => L('Failed to paste item.', 'Error al pegar el elemento.')];
        }
        $parentRel = trim((string) ($target['rel'] ?? ''), '/');
        $selectRel = $parentRel !== '' ? ($parentRel . '/' . $freeName) : $freeName;
        return [
            'ok'             => true,
            'reload'         => false,
            'refresh_tree'   => true,
            'select_rel'     => $selectRel,
            'clipboard_used' => true,
            'message'        => L('Pasted: {0}', 'Pegado: {0}', [$freeName]),
        ];
    },
];