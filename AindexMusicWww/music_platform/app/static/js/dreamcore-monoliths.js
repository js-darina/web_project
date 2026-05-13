/**
 * Парящие объекты fx-monolith-layer.
 * Illusionary: пружина (overshoot) по позиции, хвосты у трёх ядер, пульс от баса
 * (--bass-ambient из ultra-effects), параллакс слоя. Иначе — мягкий LERP.
 */
(function initDreamcoreMonoliths() {
    const layer = document.getElementById("fx-monolith-layer");
    if (!layer) return;
    const nodes = Array.from(layer.querySelectorAll(".fx-monolith"));

    const PRIMARY = 3;
    const TRAIL_SLOTS = 4;

    const specs = [
        { ox: 0.11, oy: 0.14, size: 0.42, speed: 0.48, phase: 0.0, amp: 42, tz: -200, rotM: 20, scale: 1.05, mouseGain: 1.18 },
        { ox: 0.76, oy: 0.34, size: 0.32, speed: 0.62, phase: 2.12, amp: 50, tz: -280, rotM: 24, scale: 1.12, mouseGain: 1.05 },
        { ox: 0.44, oy: 0.56, size: 0.26, speed: 0.58, phase: 4.22, amp: 38, tz: -120, rotM: 18, scale: 0.98, mouseGain: 1.28 },
        {
            shard: true,
            ox: 0.84,
            oy: 0.74,
            size: 0.15,
            speed: 0.92,
            phase: 1.15,
            amp: 58,
            tz: -360,
            rotM: 32,
            scale: 1.0,
            mouseGain: 1.55,
        },
        {
            shard: true,
            ox: 0.18,
            oy: 0.76,
            size: 0.12,
            speed: 1.08,
            phase: 3.35,
            amp: 54,
            tz: -90,
            rotM: 36,
            scale: 0.88,
            mouseGain: 1.62,
        },
        {
            shard: true,
            ox: 0.9,
            oy: 0.2,
            size: 0.13,
            speed: 0.74,
            phase: 5.05,
            amp: 48,
            tz: -440,
            rotM: 28,
            scale: 1.05,
            mouseGain: 1.35,
        },
        {
            shard: true,
            ox: 0.06,
            oy: 0.46,
            size: 0.1,
            speed: 1.02,
            phase: 2.65,
            amp: 62,
            tz: -220,
            rotM: 38,
            scale: 0.72,
            mouseGain: 1.68,
        },
    ];

    if (nodes.length !== specs.length) return;

    const trailHist = [[], [], []];
    const trailByObj = [[], [], []];
    const trailWrap = document.createElement("div");
    trailWrap.className = "fx-monolith-trail-wrap";
    trailWrap.setAttribute("aria-hidden", "true");
    const kinds = ["a", "b", "c"];
    for (let i = 0; i < PRIMARY; i++) {
        for (let k = 0; k < TRAIL_SLOTS; k++) {
            const el = document.createElement("div");
            el.className = `fx-monolith fx-monolith--${kinds[i]} fx-monolith-trail fx-monolith-trail--d${k}`;
            trailWrap.appendChild(el);
            trailByObj[i].push(el);
        }
    }
    layer.insertBefore(trailWrap, nodes[0]);

    let prevFrameTime = performance.now();
    let glitchEl = null;
    let glitchRemoveAt = 0;
    let nextGlitchAt = performance.now() + 3500 + Math.random() * 4500;
    let pulseStart = 0;

    let mouseTx = 0.5;
    let mouseTy = 0.5;
    let mouseNx = 0.5;
    let mouseNy = 0.5;

    let perspNx = 50;
    let perspNy = 42;

    let beatEnergy = 0;
    let isPlaying = false;
    let trailSampleMs = 0;

    let wasIllusionary = document.body.classList.contains("theme-illusionary");

    window.addEventListener(
        "mousemove",
        (e) => {
            const w = window.innerWidth;
            const h = window.innerHeight;
            if (w < 2 || h < 2) return;
            mouseTx = e.clientX / w;
            mouseTy = e.clientY / h;
        },
        { passive: true },
    );

    window.addEventListener("aindex:player-state", (e) => {
        isPlaying = Boolean(e.detail && e.detail.isPlaying);
    });

    function uldm() {
        return document.body.classList.contains("fx-mode-uldm");
    }

    function reducedMotion() {
        return document.body.classList.contains("reduced-motion-ui");
    }

    function smoothFxTransitions() {
        return !document.body.classList.contains("no-smooth-fx");
    }

    function trackPage() {
        return document.body.classList.contains("track-page-active");
    }

    function illusionary() {
        return document.body.classList.contains("theme-illusionary");
    }

    function oppression() {
        return document.body.classList.contains("theme-oppression");
    }

    function lerp(a, b, t) {
        return a + (b - a) * t;
    }

    function illusionLerpAlpha() {
        if (reducedMotion()) return 0.12;
        return 0.052;
    }

    function defaultLerpAlpha() {
        if (reducedMotion()) return 0.14;
        return 0.11;
    }

    function shardLerpAlpha() {
        if (reducedMotion()) return 0.14;
        return 0.058;
    }

    function detectIllusionaryTransition() {
        const ill = illusionary();
        if (ill !== wasIllusionary) {
            if (!ill) {
                state.forEach((st) => {
                    st.vx = 0;
                    st.vy = 0;
                });
                trailHist.forEach((h) => {
                    h.length = 0;
                });
                trailByObj.forEach((row) =>
                    row.forEach((tel) => {
                        tel.style.opacity = "0";
                    }),
                );
            } else {
                trailHist.forEach((h) => {
                    h.length = 0;
                });
            }

            const impactOk = smoothFxTransitions() && !reducedMotion();

            if (impactOk) {
                if (ill) {
                    layer.classList.remove("fx-monolith-layer--ill-exit");
                    layer.style.animation = "none";
                    void layer.offsetWidth;
                    layer.classList.add("fx-monolith-layer--ill-enter");
                    window.setTimeout(() => layer.classList.remove("fx-monolith-layer--ill-enter"), 1060);
                } else {
                    layer.classList.remove("fx-monolith-layer--ill-enter");
                    layer.style.animation = "none";
                    void layer.offsetWidth;
                    layer.classList.add("fx-monolith-layer--ill-exit");
                    window.setTimeout(() => {
                        layer.classList.remove("fx-monolith-layer--ill-exit");
                        layer.style.animation = "";
                        layer.style.filter = "";
                        layer.style.opacity = "";
                        layer.style.transform = "";
                    }, 720);
                }
            }
            wasIllusionary = ill;
        }
    }

    function glitchPickPool() {
        if (illusionary()) return nodes;
        return nodes.filter((el) => !el.classList.contains("fx-monolith--shard"));
    }

    function clearGlitch(now) {
        if (glitchEl && now >= glitchRemoveAt) {
            glitchEl.classList.remove("fx-monolith--glitch");
            glitchEl = null;
        }
    }

    function scheduleNextGlitch(now) {
        if (illusionary()) {
            nextGlitchAt = now + 1900 + Math.random() * 3400;
        } else {
            nextGlitchAt = now + 4800 + Math.random() * 6200;
        }
    }

    function maybeGlitch(now) {
        if (reducedMotion() || document.hidden || document.body.classList.contains("fx-visibility-paused")) return;
        if (now < nextGlitchAt || glitchEl) return;
        const pool = glitchPickPool();
        if (!pool.length) return;
        glitchEl = pool[Math.floor(Math.random() * pool.length)];
        glitchEl.classList.add("fx-monolith--glitch");
        glitchRemoveAt = now + (illusionary() ? 150 + Math.random() * 150 : 120 + Math.random() * 160);
        scheduleNextGlitch(now);
    }

    const state = specs.map(() => ({
        tx: 0,
        ty: 0,
        vx: 0,
        vy: 0,
        rx: 0,
        ry: 0,
        rz: 0,
    }));

    function pulseScale(now) {
        if (!pulseStart) return 1;
        const e = now - pulseStart;
        if (e > 620) {
            pulseStart = 0;
            return 1;
        }
        const damp = Math.exp(-e / 210);
        return 1 + damp * (0.14 * Math.sin(e * 0.052) + 0.08 * Math.sin(e * 0.11 + 0.7));
    }

    function kickPulse() {
        if (uldm()) return;
        pulseStart = performance.now();
        if (illusionary()) beatEnergy = Math.min(1, beatEnergy + 0.44);
    }

    function updateBeat(dt, ill) {
        let target = 0;
        if (ill && isPlaying && !document.hidden && !document.body.classList.contains("fx-visibility-paused")) {
            const ambient = parseFloat(getComputedStyle(document.body).getPropertyValue("--bass-ambient"));
            if (Number.isFinite(ambient) && ambient > 0.004) {
                target = Math.min(1, ambient * 1.45);
            } else {
                const t = performance.now() / 1000;
                target = 0.09 + Math.abs(Math.sin(t * Math.PI * 2 * 2.06)) * 0.22;
            }
        }
        beatEnergy = lerp(beatEnergy, target, Math.min(1, 12 * dt));
    }

    function stepPosSpring(st, rawTx, rawTy, dt, ill, opp, shard, posAlphaSoft) {
        if (reducedMotion()) {
            st.tx = lerp(st.tx, rawTx, posAlphaSoft);
            st.ty = lerp(st.ty, rawTy, posAlphaSoft);
            st.vx = 0;
            st.vy = 0;
            return;
        }
        if (ill) {
            const k = shard ? 56 : 50;
            const d = shard ? 10.8 : 9.6;
            const ax = k * (rawTx - st.tx) - d * st.vx;
            const ay = k * (rawTy - st.ty) - d * st.vy;
            st.vx += ax * dt;
            st.vy += ay * dt;
            st.tx += st.vx * dt;
            st.ty += st.vy * dt;
            return;
        }
        if (opp && !shard) {
            /* Тягучая «масляная» инерция: слабее пружина, сильнее демпф — долго тянется к цели и к курсору. */
            const k = 24;
            const d = 14.2;
            const ax = k * (rawTx - st.tx) - d * st.vx;
            const ay = k * (rawTy - st.ty) - d * st.vy;
            st.vx += ax * dt;
            st.vy += ay * dt;
            st.tx += st.vx * dt;
            st.ty += st.vy * dt;
            return;
        }
        st.tx = lerp(st.tx, rawTx, posAlphaSoft);
        st.ty = lerp(st.ty, rawTy, posAlphaSoft);
        st.vx = 0;
        st.vy = 0;
    }

    function buildTransform(bx, by, tz, st, sc, dim, el) {
        el.style.width = `${dim}px`;
        el.style.height = `${dim}px`;
        el.style.transform = [
            `translate3d(${bx}px, ${by}px, ${tz}px)`,
            "translate(-50%, -50%)",
            `rotateX(${st.rx}deg)`,
            `rotateY(${st.ry}deg)`,
            `rotateZ(${st.rz}deg)`,
            `translate3d(${st.tx}px, ${st.ty}px, 0)`,
            `scale(${sc})`,
        ].join(" ");
    }

    function pushTrailSample(i, snap) {
        const h = trailHist[i];
        h.push(snap);
        if (h.length > TRAIL_SLOTS + 3) h.shift();
    }

    function frame(now) {
        requestAnimationFrame(frame);

        const dt = Math.min(0.05, Math.max(1 / 200, (now - prevFrameTime) / 1000));
        prevFrameTime = now;

        clearGlitch(now);
        maybeGlitch(now);

        if (uldm()) {
            layer.style.opacity = "0";
            layer.style.visibility = "hidden";
            return;
        }
        layer.style.opacity = "";
        layer.style.visibility = "";

        detectIllusionaryTransition();

        if (document.body.classList.contains("fx-visibility-paused")) {
            trailByObj.forEach((row) =>
                row.forEach((tel) => {
                    tel.style.opacity = "0";
                }),
            );
            return;
        }

        const w = window.innerWidth;
        const h = window.innerHeight;

        const ill = illusionary();
        const opp = oppression();
        updateBeat(dt, ill);

        const mouseAlpha = ill ? 0.042 : opp ? 0.02 : 0.12;
        mouseNx = lerp(mouseNx, mouseTx, mouseAlpha);
        mouseNy = lerp(mouseNy, mouseTy, mouseAlpha);

        if (ill && !reducedMotion()) {
            const tx = 50 + (mouseNx - 0.5) * 11;
            const ty = 38 + (mouseNy - 0.5) * 9;
            perspNx = lerp(perspNx, tx, 0.038);
            perspNy = lerp(perspNy, ty, 0.038);
            layer.style.perspectiveOrigin = `${perspNx}% ${perspNy}%`;
        } else if (opp && !reducedMotion()) {
            const tx = 50 + (mouseNx - 0.5) * 6.5;
            const ty = 42 + (mouseNy - 0.5) * 5.5;
            perspNx = lerp(perspNx, tx, 0.024);
            perspNy = lerp(perspNy, ty, 0.024);
            layer.style.perspectiveOrigin = `${perspNx}% ${perspNy}%`;
        } else {
            perspNx = lerp(perspNx, 50, 0.08);
            perspNy = lerp(perspNy, 42, 0.08);
            if (Math.abs(perspNx - 50) < 0.15 && Math.abs(perspNy - 42) < 0.15) {
                layer.style.perspectiveOrigin = "";
                perspNx = 50;
                perspNy = 42;
            } else {
                layer.style.perspectiveOrigin = `${perspNx}% ${perspNy}%`;
            }
        }

        const ampMul = trackPage() ? 0.52 : 1;
        const spdMul = reducedMotion() ? 0.38 : 1;
        const rotMul = reducedMotion() ? 0.35 : 1;
        const t = now / 1000;
        const pScale = pulseScale(now);

        const posAlphaBase = ill ? illusionLerpAlpha() : defaultLerpAlpha();
        const rotAlphaBase = ill ? lerp(illusionLerpAlpha(), 0.09, 0.5) : defaultLerpAlpha() * 0.92;
        const epicAmp = ill ? 1.22 : opp ? 1.12 : 1;

        const beatBoost = ill && !reducedMotion() ? 1 + beatEnergy * 0.31 : 1;
        const oppSpd = opp ? 0.62 : 1;

        trailSampleMs += dt * 1000;
        const trailSnapNow = ill && !reducedMotion() && trailSampleMs >= 30;
        if (trailSnapNow) trailSampleMs = 0;

        nodes.forEach((el, i) => {
            const s = specs[i];
            if (s.shard && !ill) return;

            const st = state[i];
            const shard = Boolean(s.shard);
            const posAlphaSoft = shard && ill ? shardLerpAlpha() : posAlphaBase;
            const rotAlpha = shard && ill ? lerp(shardLerpAlpha(), 0.11, 0.45) : rotAlphaBase;

            const dimMul = shard ? (ill ? 1.0 : 0) : ill ? 1.08 : 1;
            const dim = Math.min(w, h) * s.size * (trackPage() ? 0.68 : 1) * dimMul;

            let rawTx =
                Math.sin(t * s.speed * spdMul * oppSpd + s.phase) * s.amp * ampMul * epicAmp +
                Math.sin(t * s.speed * 0.31 * spdMul * oppSpd + 1.7) * s.amp * 0.24 * ampMul * epicAmp;
            let rawTy =
                Math.cos(t * s.speed * 0.84 * spdMul * oppSpd + s.phase * 0.55) * s.amp * 1.08 * ampMul * epicAmp +
                Math.sin(t * s.speed * 0.27 * spdMul * oppSpd) * s.amp * 0.18 * ampMul * epicAmp;

            if (ill) {
                const pull = Math.min(w, h) * (shard ? 0.11 : 0.096);
                rawTx += (mouseNx - 0.5) * pull * s.mouseGain;
                rawTy += (mouseNy - 0.5) * pull * s.mouseGain * 0.92;

                const orbR = (shard ? 36 : 32) * ampMul;
                rawTx += Math.cos(t * (shard ? 0.42 : 0.36) + s.phase * 1.1 + i * 0.63) * orbR;
                rawTy += Math.sin(t * (shard ? 0.42 : 0.36) + s.phase * 1.1 + i * 0.63) * orbR;

                rawTx += Math.sin(t * 0.23 + i * 1.1) * (shard ? 16 : 13) * ampMul;
                rawTy += Math.cos(t * 0.2 + i * 1.35) * (shard ? 15 : 11) * ampMul;
            } else if (opp && !shard) {
                const pull = Math.min(w, h) * 0.088;
                rawTx += (mouseNx - 0.5) * pull * s.mouseGain;
                rawTy += (mouseNy - 0.5) * pull * s.mouseGain * 0.9;
                const orbR = 26 * ampMul;
                rawTx += Math.cos(t * 0.22 + s.phase + i * 0.8) * orbR;
                rawTy += Math.sin(t * 0.22 + s.phase + i * 0.8) * orbR;
            }

            const rawRx = Math.sin(t * s.speed * 0.44 * oppSpd + i) * s.rotM * rotMul * (shard ? 1.12 : 1);
            const rawRy = Math.cos(t * s.speed * 0.36 * oppSpd + i * 1.2) * s.rotM * 0.88 * rotMul * (shard ? 1.08 : 1);
            const rawRz = Math.sin(t * s.speed * 0.51 * oppSpd + s.phase) * s.rotM * 1.18 * rotMul * (shard ? 1.15 : 1);

            stepPosSpring(st, rawTx, rawTy, dt, ill, opp, shard, posAlphaSoft);

            const rotAlphaUse =
                (ill || opp) && !reducedMotion() && !shard
                    ? Math.min(0.44, rotAlpha * (ill ? 2.2 : 1.65))
                    : rotAlpha;
            st.rx = lerp(st.rx, rawRx, rotAlphaUse);
            st.ry = lerp(st.ry, rawRy, rotAlphaUse);
            st.rz = lerp(st.rz, rawRz, rotAlphaUse);

            const bx = s.ox * w;
            const by = s.oy * h;
            const sc =
                s.scale *
                pScale *
                beatBoost *
                (trackPage() ? 0.86 : 1) *
                (shard && ill ? 1.04 : 1);

            buildTransform(bx, by, s.tz, st, sc, dim, el);

            if (trailSnapNow && i < PRIMARY) {
                pushTrailSample(i, {
                    bx,
                    by,
                    dim,
                    sc,
                    tz: s.tz,
                    tx: st.tx,
                    ty: st.ty,
                    rx: st.rx,
                    ry: st.ry,
                    rz: st.rz,
                });
            }
        });

        if (ill && !reducedMotion()) {
            for (let i = 0; i < PRIMARY; i++) {
                const h = trailHist[i];
                trailByObj[i].forEach((tel, k) => {
                    const lag = k + 2;
                    const snap = h.length >= lag ? h[h.length - lag] : null;
                    if (!snap) {
                        tel.style.opacity = "0";
                        return;
                    }
                    const fade = 0.04 + (k / TRAIL_SLOTS) * 0.11;
                    tel.style.opacity = String(fade);
                    tel.style.width = `${snap.dim}px`;
                    tel.style.height = `${snap.dim}px`;
                    tel.style.transform = [
                        `translate3d(${snap.bx}px, ${snap.by}px, ${snap.tz}px)`,
                        "translate(-50%, -50%)",
                        `rotateX(${snap.rx}deg)`,
                        `rotateY(${snap.ry}deg)`,
                        `rotateZ(${snap.rz}deg)`,
                        `translate3d(${snap.tx}px, ${snap.ty}px, 0)`,
                        `scale(${snap.sc * 0.94})`,
                    ].join(" ");
                });
            }
        } else {
            trailByObj.forEach((row) =>
                row.forEach((tel) => {
                    tel.style.opacity = "0";
                }),
            );
        }
    }

    const dreamPlayBtn = document.getElementById("toggle-play");
    if (dreamPlayBtn && dreamPlayBtn.dataset.aindexDreamPlayHook !== "1") {
        dreamPlayBtn.dataset.aindexDreamPlayHook = "1";
        dreamPlayBtn.addEventListener("click", kickPulse);
    }
    if (!window.__AINX_DREAMCORE_TRACK_STARTED__) {
        window.__AINX_DREAMCORE_TRACK_STARTED__ = true;
        window.addEventListener("aindex:track-started", kickPulse);
    }

    document.addEventListener("visibilitychange", () => {
        if (!document.hidden) prevFrameTime = performance.now();
    });

    requestAnimationFrame(frame);
})();
