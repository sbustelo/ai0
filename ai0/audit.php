<?php
// PATH: ai0/audit.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    define('J0_EXEC', true);
}

$fmt = strtolower((string) ($_GET['format'] ?? ($_POST['format'] ?? '')));
$accept = strtolower((string) ($_SERVER['HTTP_ACCEPT'] ?? ''));
if ($fmt === 'text' || (str_contains($accept, 'text/plain') && !str_contains($accept, 'text/html'))) {
    require __DIR__ . '/tools/audit/audit-widget.php';
    exit;
}
?><!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>ai0 AUDIT — Standalone Code Debt &amp; Complexity Checker</title>
    <style>
        :root {
            --bg: #16181d;
            --surface: #1f2229;
            --field: #111318;
            --border: #343946;
            --ink: #e8ecf2;
            --muted: #9aa3b2;
            --accent: #3b82f6;
            --on-accent: #ffffff;
            --mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
            --sans: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        }
        * {
            box-sizing: border-box;
        }
        body {
            margin: 0;
            min-height: 100dvh;
            display: flex;
            flex-direction: column;
            background: var(--bg);
            color: var(--ink);
            font-family: var(--sans);
            font-size: 14px;
        }
        header {
            padding: 12px 18px;
            border-bottom: 1px solid var(--border);
            background: var(--surface);
            display: flex;
            align-items: baseline;
            justify-content: space-between;
            gap: 12px;
        }
        header h1 {
            margin: 0;
            font-size: 16px;
            font-weight: 600;
        }
        header span {
            color: var(--muted);
            font-size: 12px;
        }
        main {
            flex: 1;
            display: flex;
            min-height: 0;
        }
        .ai0-audit-widget {
            flex: 1;
            display: grid;
            grid-template-columns: minmax(320px, 44%) 1fr;
            gap: 16px;
            padding: 16px;
            min-height: 0;
        }
        .ai0-audit-form, .ai0-audit-result {
            background: var(--surface);
            border: 1px solid var(--border);
            border-radius: 7px;
            padding: 14px;
            display: flex;
            flex-direction: column;
            gap: 10px;
            min-height: 0;
        }
        .ai0-audit-field {
            display: flex;
            flex-direction: column;
            gap: 4px;
        }
        .ai0-audit-field--grow {
            flex: 1;
            min-height: 0;
        }
        .ai0-audit-field label {
            font-size: 12px;
            color: var(--muted);
            font-weight: 600;
        }
        .ai0-audit-form select,
        .ai0-audit-form input[type="text"],
        .ai0-audit-form input[type="file"],
        .ai0-audit-form textarea {
            width: 100%;
            background: var(--field);
            color: var(--ink);
            border: 1px solid var(--border);
            border-radius: 5px;
            padding: 7px 9px;
            font-size: 13px;
        }
        .ai0-audit-form textarea {
            flex: 1;
            resize: vertical;
            font-family: var(--mono);
            line-height: 1.45;
        }
        .ai0-audit-actions button {
            background: var(--accent);
            color: var(--on-accent);
            border: 0;
            border-radius: 5px;
            padding: 8px 16px;
            font-weight: 600;
            cursor: pointer;
        }
        .ai0-audit-output {
            margin: 0;
            flex: 1;
            overflow: auto;
            background: var(--field);
            border: 1px solid var(--border);
            border-radius: 5px;
            padding: 12px;
            font-family: var(--mono);
            font-size: 12.5px;
            line-height: 1.5;
            white-space: pre-wrap;
        }
        @media (max-width: 860px) {
            .ai0-audit-widget {
                grid-template-columns: 1fr;
            }
        }
    </style>
</head>
<body>
    <header>
        <h1>ai0 AUDIT</h1>
        <span>Processed in RAM &bull; Zero files stored</span>
    </header>
    <main>
        <?php require __DIR__ . '/tools/audit/audit-widget.php'; ?>
    </main>
</body>
</html>