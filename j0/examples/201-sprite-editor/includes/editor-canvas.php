<?php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}
?>
<main class="pintor-stage" aria-label="Sprite Viewport">
    <div class="pintor-camera is-draggable" data-pintor-camera>
        <div class="pintor-ecosystem" data-pintor-ecosystem>
            <div class="pintor-axis pintor-axis--x" data-pintor-axis-x hidden></div>
            <div class="pintor-axis pintor-axis--y" data-pintor-axis-y hidden></div>

            <div class="pintor-wall-strip" data-pintor-wall hidden></div>

            <div class="pintor-layer-shadows">
                <div class="pintor-shadow pintor-sprite-sh-tank" data-pintor-shadow-tank data-drag-target="tank-shadow"></div>
                <div class="pintor-shadow pintor-sprite-sh-ladder" data-pintor-shadow-ladder data-drag-target="ladder-shadow"></div>
                <div class="pintor-shadow pintor-sprite-sh-man" data-pintor-shadow-actor data-drag-target="actor-shadow"></div>
            </div>

            <div class="pintor-layer-entities">
                <div class="pintor-prop" data-pintor-prop-tank data-drag-target="tank-position">
                    <div class="pintor-crosshair"></div>
                    <div class="pintor-collision-box" data-pintor-col-tank></div>
                    <div class="pintor-pivot-wrapper" data-pintor-tank-pivot>
                        <div class="pintor-frame pintor-sprite-tank"></div>
                    </div>
                </div>

                <div class="pintor-prop" data-pintor-prop-ladder data-drag-target="ladder-position">
                    <div class="pintor-crosshair"></div>
                    <div class="pintor-collision-box" data-pintor-col-ladder></div>
                    <div class="pintor-pivot-wrapper" data-pintor-ladder-pivot>
                        <div class="pintor-frame pintor-sprite-ladder"></div>
                    </div>
                </div>

                <div data-pintor-onion></div>

                <div class="pintor-actor" data-pintor-actor data-drag-target="actor-delta">
                    <div class="pintor-crosshair" data-pintor-actor-crosshair></div>
                    <div class="pintor-pivot-wrapper" data-pintor-actor-pivot>
                        <div class="pintor-frame" data-pintor-actor-body data-drag-target="actor-pivot"></div>
                        <div class="pintor-frame" data-pintor-actor-brush data-drag-target="brush-offset"></div>
                    </div>
                </div>
            </div>
        </div>
    </div>

    <template data-pintor-tpl="ghost">
        <div class="pintor-actor pintor-ghost" data-drag-target="actor-delta">
            <div class="pintor-pivot-wrapper" data-pintor-ghost-pivot>
                <div class="pintor-frame" data-pintor-ghost-body></div>
            </div>
        </div>
    </template>

    <template data-pintor-tpl="wall-seg">
        <div class="pintor-wall-seg"></div>
    </template>
</main>