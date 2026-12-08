<?php
// PATH: ai0/ai0src/actions/0160-new-file/action.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit;
}

return [
    'run' => static function (array $target, array $ctx, array $params): array {
        $parentDir = (string) ($target['abs'] ?? '');
        $name = trim((string) ($params['new_name'] ?? ''));
        if ($parentDir === '' || !is_dir($parentDir)) {
            return ['ok' => false, 'message' => L('Target folder not found.', 'Carpeta objetivo no encontrada.')];
        }
        if ($name === '' || str_contains($name, '/') || str_contains($name, chr(92)) || str_contains($name, '..')) {
            return ['ok' => false, 'code' => 'invalid', 'message' => L('Please provide a valid name.', 'Ingresá un nombre válido.')];
        }
        $dst = rtrim($parentDir, '/') . '/' . $name;
        if (file_exists($dst) || is_link($dst)) {
            $suggested = ai0_suggest_free_name($parentDir, $name, false);
            return [
                'ok'        => false,
                'code'      => 'exists',
                'suggested' => $suggested,
                'message'   => L('"{0}" already exists.', '"{0}" ya existe.', [$name]),
            ];
        }
        if (@file_put_contents($dst, '') === false) {
            return ['ok' => false, 'message' => L('Failed to create file.', 'Error al crear el archivo.')];
        }
        $parentRel = trim((string) ($target['rel'] ?? ''), '/');
        $selectRel = $parentRel !== '' ? ($parentRel . '/' . $name) : $name;
        return [
            'ok'           => true,
            'reload'       => false,
            'refresh_tree' => true,
            'select_rel'   => $selectRel,
            'message'      => L('Created file: {0}', 'Archivo creado: {0}', [$name]),
        ];
    },
];