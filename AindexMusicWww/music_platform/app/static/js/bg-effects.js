(function initBackgroundEffects() {
    const fxToggle = document.getElementById("fx-mode-toggle");
    const orbsHost = document.getElementById("fx-orbs");
    const ringsHost = document.getElementById("fx-rings");
    const cubesHost = document.getElementById("fx-cubes");
    const shardsHost = document.getElementById("fx-shards");
    const particlesHost = document.getElementById("fx-particles");
    const sparklesHost = document.getElementById("fx-sparkles");
    const radialsHost = document.getElementById("fx-radials");
    if (!orbsHost || !ringsHost || !cubesHost || !shardsHost || !particlesHost || !sparklesHost || !radialsHost) return;

    const isMobile = window.matchMedia("(max-width: 992px)").matches;
    const isTrackPage = Boolean(document.querySelector(".track-page-root"));
    document.body.classList.toggle("track-page-active", isTrackPage);
    let dynamicParticlesEnabled = true;
    let reactiveIntensityTarget = 0;
    let reactiveIntensitySmoothed = 0;
    let particleNodes = [];
    let shardNodes = [];
    let parallaxTargetX = 0;
    let parallaxTargetY = 0;
    let parallaxCurrentX = 0;
    let parallaxCurrentY = 0;
    let fxRaf = 0;

    function getCounts(mode) {
        const high = mode === "high";
        const ultra = mode === "ultra";
        const uldm = mode === "uldm";
        if (uldm) {
            return {
                orbCount: 0,
                ringCount: 0,
                cubeCount: 0,
                shardCount: 0,
                particleCount: 0,
                sparkleCount: 0,
                radialCount: 0,
            };
        }
        const amp = ultra ? 1.35 : 1;
        const factor = (value) => Math.max(1, Math.round(value * amp));
        if (isTrackPage) {
            // On track page keep heavier layers lower and prioritize lightweight particles.
            return {
                orbCount: factor(isMobile ? 2 : 3),
                ringCount: factor(isMobile ? 1 : 2),
                cubeCount: factor(isMobile ? 4 : 6),
                shardCount: factor(isMobile ? 10 : 16),
                particleCount: factor(isMobile ? (ultra ? 78 : 52) : (ultra ? 132 : 92)),
                sparkleCount: factor(isMobile ? (ultra ? 44 : 30) : (ultra ? 86 : 58)),
                radialCount: factor(isMobile ? 1 : 2),
            };
        }
        return {
            orbCount: factor(isMobile ? (high ? 4 : 2) : (high ? 5 : 3)),
            ringCount: factor(isMobile ? (high ? 3 : 2) : (high ? 4 : 2)),
            cubeCount: factor(isMobile ? (high ? 10 : 7) : (high ? 16 : 10)),
            shardCount: factor(isMobile ? (high ? 26 : 18) : (high ? 44 : 28)),
            particleCount: factor(isMobile ? (high ? 50 : 34) : (high ? 82 : 54)),
            sparkleCount: factor(isMobile ? (high ? 32 : 22) : (high ? 70 : 48)),
            radialCount: factor(isMobile ? (high ? 2 : 1) : (high ? 4 : 2)),
        };
    }

    function random(min, max) {
        return Math.random() * (max - min) + min;
    }

    function createCube() {
        const cube = document.createElement("span");
        cube.className = "fx-cube";
        const size = random(22, 68);
        cube.style.setProperty("--size", `${size.toFixed(0)}px`);
        cube.style.left = `${random(2, 95).toFixed(2)}%`;
        cube.style.top = `${random(10, 92).toFixed(2)}%`;
        cube.style.setProperty("--duration", `${random(13, 24).toFixed(2)}s`);
        cube.style.setProperty("--delay", `${random(-15, 0).toFixed(2)}s`);
        return cube;
    }

    function createOrb() {
        const orb = document.createElement("span");
        orb.className = "fx-orb";
        const size = random(120, 260);
        orb.style.setProperty("--size", `${size.toFixed(0)}px`);
        orb.style.left = `${random(-5, 88).toFixed(2)}%`;
        orb.style.top = `${random(-2, 84).toFixed(2)}%`;
        orb.style.setProperty("--duration", `${random(16, 28).toFixed(2)}s`);
        orb.style.setProperty("--delay", `${random(-20, 0).toFixed(2)}s`);
        return orb;
    }

    function createRing() {
        const ring = document.createElement("span");
        ring.className = "fx-ring";
        const size = random(180, 360);
        ring.style.setProperty("--size", `${size.toFixed(0)}px`);
        ring.style.left = `${random(-8, 82).toFixed(2)}%`;
        ring.style.top = `${random(6, 90).toFixed(2)}%`;
        ring.style.setProperty("--tilt", `${random(-18, 24).toFixed(2)}deg`);
        ring.style.setProperty("--duration", `${random(18, 30).toFixed(2)}s`);
        ring.style.setProperty("--delay", `${random(-18, 0).toFixed(2)}s`);
        return ring;
    }

    function createShard() {
        const shard = document.createElement("span");
        const variantRoll = Math.random();
        const variantClass = variantRoll < 0.4 ? "thin" : (variantRoll > 0.78 ? "prism" : "");
        shard.className = `fx-shard ${variantClass}`.trim();
        const size = random(12, 28);
        shard.style.setProperty("--size", `${size.toFixed(2)}px`);
        shard.style.left = `${random(0, 100).toFixed(2)}%`;
        shard.style.top = `${random(45, 100).toFixed(2)}%`;
        shard.style.setProperty("--dx", `${random(-90, 90).toFixed(2)}px`);
        shard.style.setProperty("--dy", `${random(180, 390).toFixed(2)}px`);
        shard.style.setProperty("--duration", `${random(10, 20).toFixed(2)}s`);
        shard.style.setProperty("--delay", `${random(-18, 0).toFixed(2)}s`);
        shard.dataset.baseDuration = shard.style.getPropertyValue("--duration");
        shard.dataset.baseSize = shard.style.getPropertyValue("--size");
        return shard;
    }

    function createParticle() {
        const p = document.createElement("span");
        p.className = "fx-particle";
        const size = random(1.5, 4.2);
        p.style.setProperty("--size", `${size.toFixed(2)}px`);
        p.style.left = `${random(0, 100).toFixed(2)}%`;
        p.style.top = `${random(45, 100).toFixed(2)}%`;
        p.style.setProperty("--dx", `${random(-80, 80).toFixed(2)}px`);
        p.style.setProperty("--dy", `${random(140, 360).toFixed(2)}px`);
        p.style.setProperty("--duration", `${random(8, 16).toFixed(2)}s`);
        p.style.setProperty("--delay", `${random(-14, 0).toFixed(2)}s`);
        p.dataset.baseDuration = p.style.getPropertyValue("--duration");
        p.dataset.baseSize = p.style.getPropertyValue("--size");
        return p;
    }

    function parseSeconds(str, fallback) {
        const n = parseFloat(String(str || "").replace("s", "").trim());
        return Number.isFinite(n) ? n : fallback;
    }

    function parsePx(str, fallback) {
        const n = parseFloat(String(str || "").replace("px", "").trim());
        return Number.isFinite(n) ? n : fallback;
    }

    function applyDynamicParticleMotion() {
        const particles = particleNodes;
        const shards = shardNodes;
        if (!dynamicParticlesEnabled || document.body.classList.contains("fx-dynamic-particles-off")) {
            particles.forEach((p) => {
                p.style.setProperty("--duration", p.dataset.baseDuration || "12s");
                p.style.setProperty("--size", p.dataset.baseSize || "3px");
                p.style.opacity = "";
            });
            shards.forEach((s) => {
                s.style.setProperty("--duration", s.dataset.baseDuration || "16s");
                s.style.setProperty("--size", s.dataset.baseSize || "22px");
                s.style.opacity = "";
            });
            return;
        }
        const subBass = reactiveIntensitySmoothed;
        const speedMul = 1 + subBass * 0.85; // smooth breathing, no sudden jumps
        const sizeMul = 1 + subBass * 0.16;
        particles.forEach((p) => {
            const baseSec = parseSeconds(p.dataset.baseDuration, 12);
            const baseSize = parsePx(p.dataset.baseSize, 3);
            p.style.setProperty("--duration", `${Math.max(4.8, baseSec / speedMul).toFixed(2)}s`);
            p.style.setProperty("--size", `${Math.max(1.5, baseSize * sizeMul).toFixed(2)}px`);
            p.style.opacity = (0.52 + subBass * 0.18).toFixed(3);
        });
        shards.forEach((s) => {
            const baseSec = parseSeconds(s.dataset.baseDuration, 16);
            const baseSize = parsePx(s.dataset.baseSize, 20);
            s.style.setProperty("--duration", `${Math.max(6.4, baseSec / (1 + subBass * 0.5)).toFixed(2)}s`);
            s.style.setProperty("--size", `${Math.max(10, baseSize * (1 + subBass * 0.08)).toFixed(2)}px`);
            s.style.opacity = (0.42 + subBass * 0.1).toFixed(3);
        });
    }

    function applyParallax() {
        const x = parallaxCurrentX;
        const y = parallaxCurrentY;
        orbsHost.style.transform = `translate3d(${(x * 18).toFixed(2)}px, ${(y * 14).toFixed(2)}px, 0)`;
        ringsHost.style.transform = `translate3d(${(x * 13).toFixed(2)}px, ${(y * 10).toFixed(2)}px, 0)`;
        cubesHost.style.transform = `translate3d(${(x * 10).toFixed(2)}px, ${(y * 8).toFixed(2)}px, 0)`;
        shardsHost.style.transform = `translate3d(${(x * 8).toFixed(2)}px, ${(y * 7).toFixed(2)}px, 0)`;
        particlesHost.style.transform = `translate3d(${(x * 6).toFixed(2)}px, ${(y * 5).toFixed(2)}px, 0)`;
        sparklesHost.style.transform = `translate3d(${(x * 5).toFixed(2)}px, ${(y * 4).toFixed(2)}px, 0)`;
        radialsHost.style.transform = `translate3d(${(x * 11).toFixed(2)}px, ${(y * 9).toFixed(2)}px, 0)`;
    }

    function tickReactiveMotion() {
        reactiveIntensitySmoothed += (reactiveIntensityTarget - reactiveIntensitySmoothed) * 0.08; // LERP
        parallaxCurrentX += (parallaxTargetX - parallaxCurrentX) * 0.06;
        parallaxCurrentY += (parallaxTargetY - parallaxCurrentY) * 0.06;
        applyDynamicParticleMotion();
        applyParallax();
        fxRaf = window.requestAnimationFrame(tickReactiveMotion);
    }

    function createRadial() {
        const radial = document.createElement("span");
        radial.className = "fx-radial";
        const size = random(180, 420);
        radial.style.setProperty("--size", `${size.toFixed(0)}px`);
        radial.style.left = `${random(-8, 86).toFixed(2)}%`;
        radial.style.top = `${random(10, 85).toFixed(2)}%`;
        radial.style.setProperty("--duration", `${random(11, 24).toFixed(2)}s`);
        radial.style.setProperty("--delay", `${random(-18, 0).toFixed(2)}s`);
        return radial;
    }

    function createSparkle() {
        const sparkle = document.createElement("span");
        sparkle.className = "fx-sparkle";
        const size = random(1.1, 3.2);
        sparkle.style.setProperty("--size", `${size.toFixed(2)}px`);
        sparkle.style.left = `${random(0, 100).toFixed(2)}%`;
        sparkle.style.top = `${random(4, 96).toFixed(2)}%`;
        sparkle.style.setProperty("--duration", `${random(2.8, 6.8).toFixed(2)}s`);
        sparkle.style.setProperty("--delay", `${random(-5, 0).toFixed(2)}s`);
        return sparkle;
    }

    function renderScene(mode) {
        const { orbCount, ringCount, cubeCount, shardCount, particleCount, sparkleCount, radialCount } = getCounts(mode);
        orbsHost.innerHTML = "";
        ringsHost.innerHTML = "";
        cubesHost.innerHTML = "";
        shardsHost.innerHTML = "";
        particlesHost.innerHTML = "";
        sparklesHost.innerHTML = "";
        radialsHost.innerHTML = "";

        for (let i = 0; i < orbCount; i += 1) orbsHost.appendChild(createOrb());
        for (let i = 0; i < ringCount; i += 1) ringsHost.appendChild(createRing());
        for (let i = 0; i < cubeCount; i += 1) cubesHost.appendChild(createCube());
        for (let i = 0; i < shardCount; i += 1) shardsHost.appendChild(createShard());
        for (let i = 0; i < particleCount; i += 1) particlesHost.appendChild(createParticle());
        for (let i = 0; i < sparkleCount; i += 1) sparklesHost.appendChild(createSparkle());
        for (let i = 0; i < radialCount; i += 1) radialsHost.appendChild(createRadial());
        particleNodes = Array.from(particlesHost.querySelectorAll(".fx-particle"));
        shardNodes = Array.from(shardsHost.querySelectorAll(".fx-shard"));
        applyDynamicParticleMotion();
    }

    let currentFxMode = "high";

    function persistState() {
        try {
            localStorage.setItem("aindex.fxMode", currentFxMode);
        } catch (_) {
            // ignore storage failures
        }
    }

    function applyFxMode(mode) {
        currentFxMode = mode === "lite" || mode === "ultra" || mode === "uldm" ? mode : "high";
        const ultraEnabled = currentFxMode === "ultra";
        document.body.classList.remove("fx-mode-high", "fx-mode-lite", "fx-mode-ultra", "fx-mode-uldm");
        document.body.classList.add(`fx-mode-${currentFxMode}`);
        document.body.classList.toggle("fx-ultra", ultraEnabled);
        if (fxToggle) fxToggle.value = currentFxMode;
        persistState();
        renderScene(currentFxMode);
    }

    let initialMode = "high";
    try {
        const savedMode = localStorage.getItem("aindex.fxMode");
        if (savedMode === "high" || savedMode === "lite" || savedMode === "ultra" || savedMode === "uldm") initialMode = savedMode;
    } catch (_) {
        // ignore storage failures
    }

    if (fxToggle) {
        fxToggle.addEventListener("change", (event) => applyFxMode(event.target.value));
    }

    applyFxMode(initialMode);
    fxRaf = window.requestAnimationFrame(tickReactiveMotion);

    window.addEventListener("mousemove", (event) => {
        const nx = (event.clientX / window.innerWidth) * 2 - 1;
        const ny = (event.clientY / window.innerHeight) * 2 - 1;
        parallaxTargetX = Math.max(-1, Math.min(1, nx));
        parallaxTargetY = Math.max(-1, Math.min(1, ny));
    });
    window.addEventListener("mouseleave", () => {
        parallaxTargetX = 0;
        parallaxTargetY = 0;
    });

    window.addEventListener("aindex:settings-applied", (event) => {
        const settings = event.detail || {};
        dynamicParticlesEnabled = settings.dynamicParticles !== false;
        applyDynamicParticleMotion();
    });
    window.addEventListener("aindex:audio-spectrum", (event) => {
        const d = event.detail || {};
        const bands = Array.isArray(d.eqBands) ? d.eqBands : [];
        const subBass = Number(bands[0] || 0); // react only to lowest/sub-bass zone
        reactiveIntensityTarget = Number.isFinite(subBass) ? Math.max(0, Math.min(1, subBass)) : 0;
    });
    window.addEventListener("beforeunload", () => {
        if (fxRaf) cancelAnimationFrame(fxRaf);
    });
})();
