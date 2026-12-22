<?php
declare(strict_types=1);

define('J0_EXEC', true);

require_once dirname(__DIR__, 2) . '/api.php';
j0_use('i18n', 'fs-io', 'bundler');

$failures = [];

function j0_test_assert(bool $cond, string $label, array &$failures): void
{
    if (!$cond) {
        $failures[] = $label;
    }
}

// 0110-i18n pure contracts
j0_test_assert(
    j0_i18n_pure_normalize_langs([' EN ', 'Es', '']) === ['en', 'es'],
    'i18n_normalize_langs_nominal',
    $failures
);
j0_test_assert(
    j0_i18n_pure_match_accept_lang('es-AR,es;q=0.9,en;q=0.8', ['en', 'es']) === 'es',
    'i18n_match_accept_lang_prefix',
    $failures
);
j0_test_assert(
    j0_i18n_pure_match_accept_lang('fr-FR,fr;q=0.9', ['en', 'es']) === null,
    'i18n_match_accept_lang_miss',
    $failures
);
j0_test_assert(
    j0_i18n_interpolate('Hello {name} {missing}', ['name' => 'j0']) === 'Hello j0 {missing}',
    'i18n_interpolate_nominal',
    $failures
);

// 0190-bundler pure contracts
j0_test_assert(
    j0_build_is_bleed_path('src/0500-ipax--bleed/c0010.css') === true,
    'bundler_bleed_tag_dir',
    $failures
);
j0_test_assert(
    j0_build_is_bleed_path('src/0500-ipax/c0010.css') === false,
    'bundler_bleed_tag_clean',
    $failures
);
j0_test_assert(
    j0_minify_extract_banner("/*! banner */\nbody{}") === '/*! banner */',
    'bundler_extract_banner_nominal',
    $failures
);
j0_test_assert(
    j0_minify_extract_banner('/* normal */ body{}') === '',
    'bundler_extract_banner_none',
    $failures
);

// 0180-fs-io atomic save contract
$tmpDir = sys_get_temp_dir() . '/j0-test-base-os-' . uniqid('', true);
$tmpFile = $tmpDir . '/sample.txt';
$first = j0_smart_save($tmpFile, "hello\n", false);
$second = j0_smart_save($tmpFile, "hello\n", false);
j0_test_assert($first['written'] === true && $first['reason'] === 'saved', 'fs_io_smart_save_write', $failures);
j0_test_assert($second['written'] === false && $second['reason'] === 'unchanged', 'fs_io_smart_save_unchanged', $failures);
@unlink($tmpFile);
@rmdir($tmpDir);

if ($failures !== []) {
    fwrite(STDERR, "FAIL base-os-contracts: " . implode(', ', $failures) . "\n");
    exit(1);
}

echo "PASS base-os-contracts\n";