// PATH: j0/src/0500-ui-patterns/j0505b-drag-dom.js
(function () {
    'use strict';

    const j0 = globalThis.j0;
    if (!j0 || !j0.ui || !j0.ui.dragBounds) {
        return;
    }

    function cssScale(el) {
        const r = el.getBoundingClientRect();
        return {
            x: el.offsetWidth ? r.width / el.offsetWidth : 1,
            y: el.offsetHeight ? r.height / el.offsetHeight : 1
        };
    }

    function snapValue(val, snap) {
        if (!snap || snap === 0) {
            return val;
        }
        if (Array.isArray(snap)) {
            return snap.reduce((prev, cur) => (Math.abs(cur - val) < Math.abs(prev - val) ? cur : prev));
        }
        return Math.round(val / snap) * snap;
    }

    function setCursor(cursor) {
        document.documentElement.style.setProperty('cursor', cursor, 'important');
        document.documentElement.style.setProperty('user-select', cursor ? 'none' : '', 'important');
    }

    function clearCursor() {
        document.documentElement.style.removeProperty('cursor');
        document.documentElement.style.removeProperty('user-select');
    }

    function createGhost(el) {
        const rect = el.getBoundingClientRect();
        const ghost = el.cloneNode(true);
        Object.assign(ghost.style, {
            position: 'fixed',
            left: rect.left + 'px',
            top: rect.top + 'px',
            width: rect.width + 'px',
            height: rect.height + 'px',
            opacity: '0.5',
            pointerEvents: 'none',
            zIndex: '99999',
            boxSizing: 'border-box'
        });
        document.body.appendChild(ghost);
        el.style.opacity = '0.3';
        return ghost;
    }

    function removeGhost(ghost, el) {
        if (ghost) {
            ghost.remove();
        }
        if (el) {
            el.style.opacity = '';
        }
    }

    function findScrollContainer(el) {
        let p = el.parentElement;
        while (p && p !== document.body) {
            const st = getComputedStyle(p);
            if (/auto|scroll/.test(st.overflow + st.overflowX + st.overflowY)) {
                return p;
            }
            p = p.parentElement;
        }
        return null;
    }

    function autoScroll(container, clientX, clientY) {
        if (!container) {
            return;
        }
        const rect = container.getBoundingClientRect();
        const style = getComputedStyle(container);
        if (/auto|scroll/.test(style.overflowX || style.overflow)) {
            if (clientX < rect.left + 40) {
                container.scrollLeft -= 10;
            }
            if (clientX > rect.right - 40) {
                container.scrollLeft += 10;
            }
        }
        if (/auto|scroll/.test(style.overflowY || style.overflow)) {
            if (clientY < rect.top + 40) {
                container.scrollTop -= 10;
            }
            if (clientY > rect.bottom - 40) {
                container.scrollTop += 10;
            }
        }
    }

    function resolveBounds(bounds, el) {
        if (!bounds || bounds === 'parent') {
            return j0.ui.dragBounds.rect(el.parentElement);
        }
        if (bounds === 'viewport') {
            return j0.ui.dragBounds.viewport();
        }
        if (bounds instanceof Element) {
            return j0.ui.dragBounds.rect(bounds);
        }
        return bounds;
    }

    j0.ui._dragDom = {
        cssScale,
        snapValue,
        setCursor,
        clearCursor,
        createGhost,
        removeGhost,
        findScrollContainer,
        autoScroll,
        resolveBounds
    };
})();