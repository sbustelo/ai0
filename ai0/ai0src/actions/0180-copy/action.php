<?php
// PATH: ai0/ai0src/actions/0180-copy/action.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit;
}

return [
    'run' => static function (array $target): array {
        $abs = (string) ($target['abs'] ?? '');
        if ($abs === '' || (!file_exists($abs) && !is_link($abs))) {
            return ['ok' => false, 'message' => L('Target item not found.', 'Elemento objetivo no encontrado.')];
        }
        return [
            'ok'        => true,
            'reload'    => false,
            'clipboard' => [
                'abs'  => $abs,
                'name' => basename($abs),
                'type' => (string) ($target['type'] ?? 'file'),
                'used' => false,
            ],
            'message'   => L('Copied: {0}', 'Copiado: {0}', [basename($abs)]),
        ];
    },
];