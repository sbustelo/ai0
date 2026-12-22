<?php
// PATH: ai0/tools/audit/audit-widget.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    define('J0_EXEC', true);
}

require_once __DIR__ . '/audit-intake.php';

return (static function (): string {
    $method = (string) ($_SERVER['REQUEST_METHOD'] ?? 'GET');
    $state = AuditIntake::handleRequest($_POST, $_FILES, $method);

    $fmt = strtolower((string) ($_GET['format'] ?? ($_POST['format'] ?? '')));
    $accept = strtolower((string) ($_SERVER['HTTP_ACCEPT'] ?? ''));
    $wantsPlain = $fmt === 'text' || (str_contains($accept, 'text/plain') && !str_contains($accept, 'text/html'));

    if ($state['submitted'] && $wantsPlain) {
        if (!headers_sent()) {
            header('Content-Type: text/plain; charset=UTF-8');
        }
        $plain = $state['error'] !== '' ? ('ERROR: ' . $state['error']) : $state['report'];
        echo $plain;
        return $plain;
    }

    $esc = static fn(string $v): string => htmlspecialchars($v, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
    $prof = $state['profile'];
    $style = $state['style'];
    $profiles = [
        'universal' => 'Universal (Complexity, Size, AI Truncation, Security)',
        'strict-ui' => 'Strict UI (+ Zero HTML-in-JS, Inline Styles, Hardcoded Colors, CSS #id)',
        'j0'        => 'j0 Full (+ IIFE, data-* Hooks, IPAX 34-Token Whitelist)',
    ];
    $styles = [
        'pro'  => 'Pro (sober labels)',
        'cute' => "Paddlin' (indie emojis)",
    ];
    $output = $state['error'] !== ''
        ? ('// ERROR: ' . $state['error'])
        : ($state['report'] !== '' ? $state['report'] : '// Paste code or select files (.php, .js, .css, .html) and run AUDIT.');
    ?>
<div class="ai0-audit-widget" data-audit-widget>
    <form class="ai0-audit-form" method="post" enctype="multipart/form-data">
        <input type="hidden" name="prev_state" value="<?= $esc($state['next_state']) ?>">
        <div class="ai0-audit-field">
            <label for="ai0-audit-profile">Rule profile</label>
            <select id="ai0-audit-profile" name="profile">
                <?php foreach ($profiles as $key => $label): ?>
                    <option value="<?= $esc($key) ?>"<?= $prof === $key ? ' selected' : '' ?>><?= $esc($label) ?></option>
                <?php endforeach; ?>
            </select>
        </div>

        <div class="ai0-audit-field">
            <label for="ai0-audit-style">Report tone</label>
            <select id="ai0-audit-style" name="style">
                <?php foreach ($styles as $key => $label): ?>
                    <option value="<?= $esc($key) ?>"<?= $style === $key ? ' selected' : '' ?>><?= $esc($label) ?></option>
                <?php endforeach; ?>
            </select>
        </div>

        <div class="ai0-audit-field">
            <label for="ai0-audit-files">Upload files (.php, .js, .css, .html)</label>
            <input id="ai0-audit-files" type="file" name="files[]" multiple accept=".php,.js,.css,.html">
        </div>

        <div class="ai0-audit-field">
            <label for="ai0-audit-filename">Or paste snippet (filename for language detection)</label>
            <input id="ai0-audit-filename" type="text" name="filename" value="<?= $esc($state['filename']) ?>" placeholder="checkout.js">
        </div>

        <div class="ai0-audit-field ai0-audit-field--grow">
            <textarea id="ai0-audit-code" name="code" rows="16" spellcheck="false" placeholder="Paste code or multiple files separated by === FILE: path === ..."><?= $esc($state['code']) ?></textarea>
        </div>

        <div class="ai0-audit-actions">
            <button type="submit">Run AUDIT</button>
            <?php if ($state['turn'] > 0): ?>
                <a href="">Reset session (turn <?= (int) $state['turn'] ?>)</a>
            <?php endif; ?>
        </div>
    </form>

    <div class="ai0-audit-result">
        <pre class="ai0-audit-output" data-audit-output><?= $esc($output) ?></pre>
    </div>
</div>
<?php
    return $state['report'];
})();