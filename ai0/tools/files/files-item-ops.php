<?php
// PATH: ai0/tools/files/files-item-ops.php
declare(strict_types=1);

/**
 * Handles single-item POST operations (rename, toggle _, reveal, snapshot, discard).
 *
 * @param array<string, mixed> $post
 * @return array{flash: string, flash_type: string}|null
 */
function files_handle_item_post(string $postAction, array $post, string $scanRoot): ?array
{
    $relItem = ltrim(str_replace(chr(92), '/', trim((string) ($post['rel_path'] ?? ''))), '/');
    return match ($postAction) {
        'rename_item'    => files_op_rename_item($relItem, trim((string) ($post['new_name'] ?? '')), $scanRoot),
        'toggle_disable' => files_op_toggle_disable($relItem, $scanRoot),
        'reveal_finder'  => files_op_reveal_finder($relItem, $scanRoot),
        'snapshot_item'  => files_op_snapshot_item($relItem, $scanRoot),
        'discard_item'   => files_op_discard_item($relItem, $scanRoot),
        default          => null,
    };
}

/** @return array{flash: string, flash_type: string} */
function files_op_rename_item(string $relItem, string $newName, string $scanRoot): array
{
    $bs = chr(92);
    $badName = $newName === '' || str_contains($newName, '/') || str_contains($newName, $bs) || str_contains($newName, '..');
    if ($relItem === '' || str_contains($relItem, '..') || $badName) {
        return ['flash' => L('Invalid item path or new name for rename.', 'Ruta o nombre nuevo inválido para renombrar.'), 'flash_type' => 'j0ui-alert-danger'];
    }
    $srcFull = $scanRoot . '/' . $relItem;
    $dstFull = dirname($srcFull) . '/' . $newName;
    if (!file_exists($srcFull)) {
        return ['flash' => L('Target item not found.', 'Elemento objetivo no encontrado.'), 'flash_type' => 'j0ui-alert-danger'];
    }
    if (file_exists($dstFull)) {
        return ['flash' => L('Destination name already exists.', 'El nombre de destino ya existe.'), 'flash_type' => 'j0ui-alert-danger'];
    }
    if (!@rename($srcFull, $dstFull)) {
        return ['flash' => L('Failed to rename item.', 'Error al renombrar el elemento.'), 'flash_type' => 'j0ui-alert-danger'];
    }
    return ['flash' => L('Renamed to {0}.', 'Renombrado a {0}.', [$newName]), 'flash_type' => 'j0ui-alert-success'];
}

/** @return array{flash: string, flash_type: string} */
function files_op_toggle_disable(string $relItem, string $scanRoot): array
{
    if ($relItem === '' || str_contains($relItem, '..')) {
        return ['flash' => L('Invalid item path for disable toggle.', 'Ruta inválida para alternar prefijo _.'), 'flash_type' => 'j0ui-alert-danger'];
    }
    $srcFull = $scanRoot . '/' . $relItem;
    $base = basename($srcFull);
    $nextBase = str_starts_with($base, '_') ? substr($base, 1) : ('_' . $base);
    $dstFull = dirname($srcFull) . '/' . $nextBase;
    if (!file_exists($srcFull) || $nextBase === '') {
        return ['flash' => L('Target item not found.', 'Elemento objetivo no encontrado.'), 'flash_type' => 'j0ui-alert-danger'];
    }
    if (file_exists($dstFull)) {
        return ['flash' => L('Destination name already exists.', 'El nombre de destino ya existe.'), 'flash_type' => 'j0ui-alert-danger'];
    }
    if (!@rename($srcFull, $dstFull)) {
        return ['flash' => L('Failed to toggle _ prefix.', 'Error al alternar el prefijo _.'), 'flash_type' => 'j0ui-alert-danger'];
    }
    return ['flash' => L('Toggled: {0} -> {1}', 'Alternado: {0} -> {1}', [$base, $nextBase]), 'flash_type' => 'j0ui-alert-success'];
}

/** @return array{flash: string, flash_type: string} */
function files_op_reveal_finder(string $relItem, string $scanRoot): array
{
    if (PHP_OS_FAMILY !== 'Darwin') {
        return ['flash' => L('Reveal in Finder is available only on macOS.', 'Mostrar en Finder solo está disponible en macOS.'), 'flash_type' => 'j0ui-alert-warning'];
    }
    $realTarget = realpath($relItem !== '' ? ($scanRoot . '/' . $relItem) : $scanRoot);
    $realRoot = realpath($scanRoot);
    if (str_contains($relItem, '..') || $realTarget === false || !file_exists($realTarget)) {
        return ['flash' => L('Target path does not exist.', 'La ruta objetivo no existe.'), 'flash_type' => 'j0ui-alert-danger'];
    }
    if ($realRoot !== false && $realTarget !== $realRoot && !str_starts_with($realTarget . '/', $realRoot . '/')) {
        return ['flash' => L('Target path is outside active root.', 'La ruta objetivo está fuera de la raíz activa.'), 'flash_type' => 'j0ui-alert-danger'];
    }
    $out = [];
    $code = 0;
    @exec('/usr/bin/open -R ' . escapeshellarg($realTarget) . ' 2>&1', $out, $code);
    if ($code !== 0) {
        $esc = str_replace(['\\', '"'], ['\\\\', '\\"'], $realTarget);
        $osaOut = [];
        $osaCode = 0;
        $cmd = '/usr/bin/osascript -e ' . escapeshellarg('tell application "Finder" to reveal POSIX file "' . $esc . '"')
            . ' -e ' . escapeshellarg('tell application "Finder" to activate') . ' 2>&1';
        @exec($cmd, $osaOut, $osaCode);
        $code = $osaCode === 0 ? 0 : $code;
        $out = $osaCode !== 0 ? array_merge($out, $osaOut) : $out;
    }
    if ($code !== 0) {
        return ['flash' => L('Failed to reveal in Finder: {0}', 'No se pudo mostrar en Finder: {0}', [implode(' ', $out)]), 'flash_type' => 'j0ui-alert-danger'];
    }
    return ['flash' => L('Revealed in Finder: {0}', 'Mostrado en Finder: {0}', [basename($realTarget)]), 'flash_type' => 'j0ui-alert-success'];
}

/** @return array{flash: string, flash_type: string} */
function files_op_snapshot_item(string $relItem, string $scanRoot): array
{
    $realTarget = realpath($relItem !== '' ? ($scanRoot . '/' . $relItem) : $scanRoot);
    $realRoot = realpath($scanRoot);
    if (str_contains($relItem, '..') || $realTarget === false || !file_exists($realTarget)) {
        return ['flash' => L('Target path does not exist.', 'La ruta objetivo no existe.'), 'flash_type' => 'j0ui-alert-danger'];
    }
    if ($realRoot !== false && $realTarget !== $realRoot && !str_starts_with($realTarget . '/', $realRoot . '/')) {
        return ['flash' => L('Target path is outside active root.', 'La ruta objetivo está fuera de la raíz activa.'), 'flash_type' => 'j0ui-alert-danger'];
    }
    if (is_dir($realTarget)) {
        $zipRes = ai0_create_zip_snapshot($realTarget);
        return ['flash' => $zipRes['message'], 'flash_type' => $zipRes['ok'] ? 'j0ui-alert-success' : 'j0ui-alert-danger'];
    }
    j0_use('fs-io');
    $bakPath = j0_backup_rotate($realTarget, "_\u{1F4E6}", date('Y-m-d\TH-i-s'), false);
    if (is_string($bakPath) && is_file($bakPath)) {
        return ['flash' => L('Snapshot created: {0}', 'Snapshot creado: {0}', [basename($bakPath)]), 'flash_type' => 'j0ui-alert-success'];
    }
    return ['flash' => L('Failed to create snapshot.', 'Error al crear el snapshot.'), 'flash_type' => 'j0ui-alert-danger'];
}

/** @return array{flash: string, flash_type: string} */
function files_op_discard_item(string $relItem, string $scanRoot): array
{
    $realTarget = $relItem !== '' ? realpath($scanRoot . '/' . $relItem) : false;
    $realRoot = realpath($scanRoot);
    if ($relItem === '' || str_contains($relItem, '..') || $realTarget === false || !file_exists($realTarget)) {
        return ['flash' => L('Target path does not exist.', 'La ruta objetivo no existe.'), 'flash_type' => 'j0ui-alert-danger'];
    }
    if ($realRoot !== false && (!str_starts_with($realTarget . '/', $realRoot . '/') || $realTarget === $realRoot)) {
        return ['flash' => L('Target path is outside active root.', 'La ruta objetivo está fuera de la raíz activa.'), 'flash_type' => 'j0ui-alert-danger'];
    }
    $base = basename($realTarget);
    $discardPrefix = "_\u{1F5D1}";
    if (str_starts_with($base, $discardPrefix)) {
        return ['flash' => L('Already discarded: {0}', 'Ya descartado: {0}', [$base]), 'flash_type' => 'j0ui-alert-warning'];
    }
    $dstFull = dirname($realTarget) . '/' . $discardPrefix . $base;
    if (file_exists($dstFull)) {
        $info = pathinfo($realTarget);
        $ext = isset($info['extension']) && $info['extension'] !== '' ? ('.' . $info['extension']) : '';
        $dstFull = dirname($realTarget) . '/' . $discardPrefix . $info['filename'] . '_' . date('Y-m-d\TH-i-s') . $ext;
    }
    if (!@rename($realTarget, $dstFull)) {
        return ['flash' => L('Failed to discard item.', 'Error al descartar el elemento.'), 'flash_type' => 'j0ui-alert-danger'];
    }
    return ['flash' => L('Discarded: {0}', 'Descartado: {0}', [basename($dstFull)]), 'flash_type' => 'j0ui-alert-success'];
}