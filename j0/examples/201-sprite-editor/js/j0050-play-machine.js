(function () {
    'use strict';

    const root = typeof globalThis !== 'undefined' ? globalThis : {};
    const store = root.j0 && typeof root.j0.ns === 'function' ? root.j0.ns('pintor.store') : root.PintorStore;
    if (typeof document === 'undefined' || !store) {
        return;
    }

    function stepWalk(dir) {
        const st = store.get();
        const seqName = dir > 0 ? 'walk_e' : 'walk_w';
        const seq = store.data().sequences[seqName];
        if (!seq) {
            return;
        }
        const nextX = Math.max(-32, Math.min(184, st.gx + dir * 6));
        const dist = Math.abs(nextX - st.gx);
        const nextF = st.seq === seqName ? (st.fIdx + 1) % seq.frames.length : 0;
        if (nextX <= -8 && (st.gz || 0) <= 4 && st.paint < 100) {
            store.set({ gx: nextX, gz: 0, seq: 'refill_left', fIdx: 0, paint: 100, walked: st.walked + dist, play: false });
            return;
        }
        store.set({ gx: nextX, gz: 0, seq: seqName, fIdx: nextF, walked: st.walked + dist, play: false });
    }

    function stepClimb(dirZ) {
        const st = store.get();
        const seq = store.data().sequences.climb_left;
        if (!seq) {
            return;
        }
        const nextZ = Math.max(0, Math.min(24, (st.gz || 0) + dirZ * 4));
        const nextF = st.seq === 'climb_left' ? (st.fIdx + 1) % seq.frames.length : 0;
        store.set({
            gz: nextZ,
            seq: nextZ === 0 ? 'idle_se' : 'climb_left',
            fIdx: nextZ === 0 ? 0 : nextF,
            walked: st.walked + Math.abs(nextZ - (st.gz || 0)),
            play: false
        });
    }

    function stepPaint() {
        const st = store.get();
        const seq = store.data().sequences.work_n;
        if (!seq) {
            return;
        }
        if (st.paint <= 0) {
            store.set({ seq: 'idle_sw', fIdx: 0, play: false });
            return;
        }
        const segIdx = Math.max(0, Math.min(st.wall.length - 1, Math.floor((st.gx + 24) / 16)));
        const nextWall = st.wall.slice();
        nextWall[segIdx] = true;
        const nextF = st.seq === 'work_n' ? (st.fIdx + 1) % seq.frames.length : 0;
        store.set({
            seq: 'work_n',
            fIdx: nextF,
            paint: Math.max(0, st.paint - 15),
            wall: nextWall,
            play: false
        });
    }

    function handlePlayKey(ev) {
        const st = store.get();
        if (st.mode !== 3) {
            return;
        }
        const tag = document.activeElement ? document.activeElement.tagName : '';
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
            return;
        }
        if (ev.key === 'ArrowLeft') {
            ev.preventDefault();
            stepWalk(-1);
        } else if (ev.key === 'ArrowRight') {
            ev.preventDefault();
            stepWalk(1);
        } else if (ev.key === 'ArrowUp') {
            ev.preventDefault();
            stepClimb(1);
        } else if (ev.key === 'ArrowDown') {
            ev.preventDefault();
            stepClimb(-1);
        } else if (ev.key === ' ') {
            ev.preventDefault();
            stepPaint();
        }
    }

    function advanceTick(time) {
        const st = store.get();
        if (st.play && time - st.tick > 200) {
            const seq = store.data().sequences[st.seq];
            if (!seq || !Array.isArray(seq.frames) || seq.frames.length === 0) {
                store.set({ play: false, fIdx: 0, tick: time });
                root.requestAnimationFrame(advanceTick);
                return;
            }
            let nF = st.fIdx + 1;
            let nSeq = st.seq;
            let nx = st.gx;
            let ny = st.gy;
            let keepPlaying = true;
            if (nF >= seq.frames.length) {
                const an = seq.meta ? seq.meta.auto_next : st.seq;
                if (st.mode !== 3 || an === true || an === st.seq) {
                    nF = 0;
                    if (st.mode === 3 && seq.meta && seq.meta.stride) {
                        nx += seq.meta.stride.x || 0;
                        ny += seq.meta.stride.y || 0;
                    }
                } else if (an === false || an === '') {
                    nF = seq.frames.length - 1;
                    keepPlaying = false;
                } else {
                    nF = 0;
                    nSeq = an;
                }
            }
            store.set({ play: keepPlaying, fIdx: nF, seq: nSeq, gx: nx, gy: ny, tick: time });
        }
        root.requestAnimationFrame(advanceTick);
    }

    document.addEventListener('keydown', handlePlayKey);
    root.requestAnimationFrame(advanceTick);
})();