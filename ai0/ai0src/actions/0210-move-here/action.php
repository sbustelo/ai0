<?php
// PATH: ai0/ai0src/actions/0210-move-here/action.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit;
}

return [
    'match' => static function (array $target, array $ctx): bool {
        $clip = (string) ($ctx['clipboard_abs'] ?? '');
        $destDir = rtrim((string) ($target['abs'] ?? ''), '/');
        if ($clip === '' || (!file_exists($clip) && !is_link($clip))) {
            return false;
        }
        return rtrim(dirname($clip), '/') !== $destDir;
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
            return ['ok' => false, 'message' => L('Cannot move a folder inside itself.', 'No se puede mover una carpeta dentro de sí misma.')];
        }
        $freeName = ai0_suggest_free_name($destDir, basename($src), is_dir($src));
        $dst = rtrim($destDir, '/') . '/' . $freeName;
        if (!@rename($src, $dst)) {
            return ['ok' => false, 'message' => L('Failed to move item.', 'Error al mover el elemento.')];
        }
        $parentRel = trim((string) ($target['rel'] ?? ''), '/');
        $selectRel = $parentRel !== '' ? ($parentRel . '/' . $freeName) : $freeName;
        return [
            'ok'              => true,
            'reload'          => false,
            'refresh_tree'    => true,
            'select_rel'      => $selectRel,
            'clipboard_clear' => true,
            'message'         => L('Moved: {0}', 'Movido: {0}', [$freeName]),
        ];
    },
];