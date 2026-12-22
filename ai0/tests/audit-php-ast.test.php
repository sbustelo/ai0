<?php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    define('J0_EXEC', true);
}

$root = dirname(__DIR__, 2);
require_once $root . '/ai0/tools/audit/audit-php-ast.php';

function ast_assert(bool $cond, string $msg): void
{
    if (!$cond) {
        fwrite(STDERR, "FAIL: {$msg}\n");
        exit(1);
    }
}

// 1. GUARDED_MODULE (J0_EXEC, custom ABSPATH, CLI SAPI, short-circuit).
$g1 = "<?php\ndeclare(strict_types=1);\nif (!defined('J0_EXEC')) { exit('No'); }\necho 1;\n";
ast_assert(AuditPhpAst::classify($g1) === AuditPhpAst::GUARDED_MODULE, 'J0_EXEC if-exit must classify as GUARDED_MODULE');

$g2 = "<?php\nif (!defined('ABSPATH')) exit;\necho 1;\n";
ast_assert(
    AuditPhpAst::classify($g2, '', ['constants' => ['ABSPATH']]) === AuditPhpAst::GUARDED_MODULE,
    'Custom ABSPATH guard must classify as GUARDED_MODULE'
);

$g3 = "<?php\nif (PHP_SAPI !== 'cli') { exit(1); }\necho 1;\n";
ast_assert(AuditPhpAst::classify($g3) === AuditPhpAst::GUARDED_MODULE, 'CLI SAPI guard must classify as GUARDED_MODULE');

$g4 = "<?php\ndefined('J0_EXEC') || exit;\necho 1;\n";
ast_assert(AuditPhpAst::classify($g4) === AuditPhpAst::GUARDED_MODULE, 'Short-circuit guard must classify as GUARDED_MODULE');

// 2. ROOT_ENTRYPOINT (define and configured boot function).
$r1 = "<?php\ndefine('J0_EXEC', true);\necho 'booted';\n";
ast_assert(AuditPhpAst::classify($r1) === AuditPhpAst::ROOT_ENTRYPOINT, 'define(J0_EXEC) must classify as ROOT_ENTRYPOINT');

$r2 = "<?php\nj0_boot(__DIR__);\necho 'booted';\n";
ast_assert(AuditPhpAst::classify($r2) === AuditPhpAst::ROOT_ENTRYPOINT, 'j0_boot() call must classify as ROOT_ENTRYPOINT');

// 3. TRANSITIVE_ENTRYPOINT (valid boot chain, pure-decl negative, cycle safety).
$tmp = rtrim(sys_get_temp_dir(), '/') . '/ai0_ast_' . uniqid('', true);
mkdir($tmp . '/sub', 0775, true);
file_put_contents($tmp . '/boot.php', "<?php\ndefine('J0_EXEC', true);\n");
file_put_contents($tmp . '/sub/entry.php', "<?php\nrequire_once dirname(__DIR__) . '/boot.php';\necho 'ok';\n");
file_put_contents($tmp . '/decl-only.php', '<?php' . "\n" . 'function j0_boot(string ' . chr(36) . 'd): void {}' . "\n");
file_put_contents($tmp . '/bad-entry.php', "<?php\nrequire_once __DIR__ . '/decl-only.php';\necho 'bad';\n");
file_put_contents($tmp . '/cyc-a.php', "<?php\nrequire_once __DIR__ . '/cyc-b.php';\n");
file_put_contents($tmp . '/cyc-b.php', "<?php\nrequire_once __DIR__ . '/cyc-a.php';\n");

$entryCode = (string) file_get_contents($tmp . '/sub/entry.php');
ast_assert(
    AuditPhpAst::classify($entryCode, $tmp . '/sub/entry.php') === AuditPhpAst::TRANSITIVE_ENTRYPOINT,
    'require_once to ROOT_ENTRYPOINT must classify as TRANSITIVE_ENTRYPOINT'
);

$badEntryCode = (string) file_get_contents($tmp . '/bad-entry.php');
ast_assert(
    AuditPhpAst::classify($badEntryCode, $tmp . '/bad-entry.php') === AuditPhpAst::UNGUARDED,
    'require_once to pure declaration file must fail as UNGUARDED'
);

$cycCode = (string) file_get_contents($tmp . '/cyc-a.php');
ast_assert(
    AuditPhpAst::classify($cycCode, $tmp . '/cyc-a.php') === AuditPhpAst::UNGUARDED,
    'Cyclic require_once must terminate safely as UNGUARDED'
);

foreach (['sub/entry.php', 'boot.php', 'decl-only.php', 'bad-entry.php', 'cyc-a.php', 'cyc-b.php'] as $f) {
    @unlink($tmp . '/' . $f);
}
@rmdir($tmp . '/sub');
@rmdir($tmp);

// 4. PURE_DECLARATIONS.
$p1 = implode("\n", [
    '<?php',
    'declare(strict_types=1);',
    'function a(): int',
    '{',
    '    return 1;',
    '}',
    "if (!function_exists('b')) {",
    '    function b(): void {}',
    '}',
    'final class C {}',
]) . "\n";
ast_assert(AuditPhpAst::classify($p1) === AuditPhpAst::PURE_DECLARATIONS, 'Pure declarations must classify as PURE_DECLARATIONS');

// 5. UNGUARDED cases (comment fake guard, inline HTML, top-level return).
$u1 = "<?php\n// J0_EXEC\necho 'leak';\n";
ast_assert(AuditPhpAst::classify($u1) === AuditPhpAst::UNGUARDED, 'Comment mentioning J0_EXEC must not pass php-guard');

$u2 = "<div>raw html</div><?php define('J0_EXEC', true); ?>";
ast_assert(AuditPhpAst::classify($u2) === AuditPhpAst::UNGUARDED, 'Inline HTML before define must classify as UNGUARDED');

$u3 = "<?php\nreturn ['secret' => 1];\n";
ast_assert(AuditPhpAst::classify($u3) === AuditPhpAst::UNGUARDED, 'Top-level return without guard must classify as UNGUARDED');

// 6. check() skips tests/ and reports UNGUARDED on regular paths.
$rGuardDefine = "<?php\nif (!defined('J0_EXEC')) {\n    define('J0_EXEC', true);\n}\necho 'ok';\n";
ast_assert(
    AuditPhpAst::classify($rGuardDefine) === AuditPhpAst::ROOT_ENTRYPOINT,
    'Guarded define(J0_EXEC) must classify as ROOT_ENTRYPOINT'
);

$rFqDefine = "<?php\n\\define('J0_EXEC', true);\necho 'ok';\n";
ast_assert(
    AuditPhpAst::classify($rFqDefine) === AuditPhpAst::ROOT_ENTRYPOINT,
    'Fully-qualified define(J0_EXEC) must classify as ROOT_ENTRYPOINT'
);

$uDeclSmuggle = "<?php\nfunction fake(): void {\n    define('J0_EXEC', true);\n}\necho 'leak';\n";
ast_assert(
    AuditPhpAst::classify($uDeclSmuggle) === AuditPhpAst::UNGUARDED,
    'define() inside a function declaration must not classify as ROOT_ENTRYPOINT'
);

final class AstTestSink
{
    /** @var array<int, string> */
    public array $hits = [];

    public function add(string $rule): void
    {
        $this->hits[] = $rule;
    }
}

$sinkSkip = new AstTestSink();
AuditPhpAst::check('ai0/tests/sample.php', $u1, '', [], [$sinkSkip, 'add']);
ast_assert($sinkSkip->hits === [], 'Files inside tests/ must be skipped by AuditPhpAst::check');

$sinkHit = new AstTestSink();
AuditPhpAst::check('mod/sample.php', $u1, '', [], [$sinkHit, 'add']);
ast_assert($sinkHit->hits === ['php-guard'], 'Unguarded PHP outside tests/ must emit php-guard');

echo "OK: audit-php-ast.test.php passed\n";