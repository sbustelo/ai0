<?php
// PATH: ai0/ai0src/actions/0190-symlink/action.php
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
        $freeName = ai0_suggest_free_name($destDir, basename($src), is_dir($src));
        $dst = rtrim($destDir, '/') . '/' . $freeName;
        if (!@symlink($src, $dst)) {
            return ['ok' => false, 'message' => L('Failed to create symlink.', 'Error al crear el symlink.')];
        }
        $parentRel = trim((string) ($target['rel'] ?? ''), '/');
        $selectRel = $parentRel !== '' ? ($parentRel . '/' . $freeName) : $freeName;
        return [
            'ok'             => true,
            'reload'         => false,
            'refresh_tree'   => true,
            'select_rel'     => $selectRel,
            'clipboard_used' => true,
            'message'        => L('Symlink created: {0}', 'Symlink creado: {0}', [$freeName]),
        ];
    },
];