<?php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}
?>
<aside class="pintor-sidebar" aria-label="Sprite Editor Controls">
    <header class="pintor-header">
        <div>
            <h1 class="pintor-title">201 · Shlemiel Sprite Editor</h1>
            <p class="pintor-subtitle">j0 + IPAX Playable Rig &amp; State Machine</p>
        </div>
        <div class="pintor-header-actions">
            <button type="button" class="pintor-btn" data-pintor-theme title="Toggle Light/Dark">Theme</button>
            <button type="button" class="pintor-btn pintor-btn--primary" data-pintor-save>Save JSON</button>
        </div>
    </header>

    <div class="pintor-status-bar" role="status" aria-live="polite" data-pintor-status>
        Ready · Edit rig or switch to Mode 3 to play
    </div>

    <div class="pintor-segmented" role="group" aria-label="Editor Mode">
        <button type="button" class="pintor-seg-btn is-active" data-pintor-mode="1">1. Taller</button>
        <button type="button" class="pintor-seg-btn" data-pintor-mode="2">2. Coreo</button>
        <button type="button" class="pintor-seg-btn" data-pintor-mode="3">3. Play</button>
    </div>

    <section class="pintor-section" aria-label="Viewport and Sequence">
        <div class="pintor-row">
            <label class="pintor-field-group">
                <span>Stage</span>
                <select class="pintor-select" data-pintor-bg>
                    <option value="dark">Dark</option>
                    <option value="mid">Mid</option>
                    <option value="light">Light</option>
                </select>
            </label>
            <label class="pintor-field-group pintor-field-group--narrow">
                <span>Zoom</span>
                <input type="number" class="pintor-input" data-pintor-zoom value="8" min="1" max="16">
            </label>
            <label class="pintor-field-group pintor-field-group--grow">
                <span>Sequence</span>
                <select class="pintor-select" data-pintor-seq></select>
            </label>
            <button type="button" class="pintor-btn" data-pintor-seq-clone title="Duplicate Sequence">+Seq</button>
        </div>
    </section>

    <section class="pintor-section" aria-label="Playback and Frame Authoring">
        <div class="pintor-row">
            <button type="button" class="pintor-btn" data-pintor-prev title="Previous Frame (,)">Prev</button>
            <button type="button" class="pintor-btn pintor-btn--primary" data-pintor-play>Play</button>
            <button type="button" class="pintor-btn" data-pintor-next title="Next Frame (.)">Next</button>
            <button type="button" class="pintor-btn" data-pintor-reset>Reset</button>
            <span class="pintor-mono-pill" data-pintor-frame-lbl>F: 0</span>
        </div>

        <div class="pintor-row">
            <label class="pintor-field-group pintor-field-group--grow">
                <span>Sprite</span>
                <select class="pintor-select" data-pintor-sprite></select>
            </label>
            <label class="pintor-field-group pintor-field-group--narrow">
                <span>Rot</span>
                <select class="pintor-select" data-pintor-rot>
                    <option value="0">0°</option>
                    <option value="90">90°</option>
                    <option value="180">180°</option>
                    <option value="270">270°</option>
                    <option value="-90">-90°</option>
                </select>
            </label>
            <label class="pintor-check">
                <input type="checkbox" data-pintor-flipx>
                <span>FlipX</span>
            </label>
        </div>

        <div class="pintor-row">
            <button type="button" class="pintor-btn" data-pintor-frame-add>+ Frame</button>
            <button type="button" class="pintor-btn" data-pintor-frame-del>- Frame</button>
            <label class="pintor-field-group pintor-field-group--grow">
                <span>Drag Target</span>
                <select class="pintor-select" data-pintor-target>
                    <option value="camera">Camera Pan</option>
                    <option value="actor-delta">Actor Delta (DX, DY)</option>
                    <option value="actor-pivot">Actor Body Pivot (PX, PY)</option>
                    <option value="brush-offset">Actor Brush Offset (BX, BY)</option>
                    <option value="actor-shadow">Actor Global Shadow</option>
                    <option value="stride">Sequence Stride (X, Y)</option>
                    <option value="tank-position">Tank World Pos (X, Y)</option>
                    <option value="tank-pivot">Tank Pivot (PX, PY)</option>
                    <option value="tank-shadow">Tank Shadow</option>
                    <option value="ladder-position">Ladder World Pos (X, Y)</option>
                    <option value="ladder-pivot">Ladder Pivot (PX, PY)</option>
                    <option value="ladder-shadow">Ladder Shadow</option>
                </select>
            </label>
        </div>
    </section>

    <section class="pintor-play-hud" data-pintor-play-hud hidden aria-label="Arcade Play Telemetry">
        <div class="pintor-hud-metrics">
            <span>Paint: <strong data-pintor-hud-paint>100%</strong></span>
            <span>Wall: <strong data-pintor-hud-wall>0/12</strong></span>
            <span>Walked: <strong data-pintor-hud-walked>0 px</strong></span>
        </div>
        <p class="pintor-hud-keys">Arrows: walk / climb · Space: paint wall · Near tank: auto-refill</p>
    </section>

    <section class="pintor-json-wrap" data-pintor-code-wrap aria-label="Sequence JSON Editor">
        <div class="pintor-row">
            <span class="pintor-section-label" data-pintor-json-scope-lbl>Sequence JSON</span>
            <button type="button" class="pintor-btn" data-pintor-json-scope title="Switch between active Sequence and global_config">Seq / Global</button>
            <button type="button" class="pintor-btn" data-pintor-json-format>Format</button>
            <button type="button" class="pintor-btn" data-pintor-json-reset>Reset</button>
        </div>
        <div class="pintor-code-path" data-pintor-code-path>sequences.walk_e</div>
        <div class="pintor-code-error" data-pintor-code-error hidden></div>
        <div class="pintor-code-body">
            <div class="pintor-code-gutter" data-pintor-code-gutter aria-hidden="true"></div>
            <div class="pintor-code-stack">
                <pre class="pintor-code-backdrop" data-pintor-code-backdrop aria-hidden="true"></pre>
                <textarea class="pintor-code-input" spellcheck="false" autocomplete="off" autocorrect="off" autocapitalize="off" data-pintor-json aria-label="Sequence JSON"></textarea>
            </div>
        </div>
    </section>
</aside>