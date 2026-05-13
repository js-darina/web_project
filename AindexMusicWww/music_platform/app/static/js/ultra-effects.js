(function initUltraEffects() {
    const playButton = document.getElementById("toggle-play");
    const audioElement = document.getElementById("global-audio-player");
    if (!audioElement) return;
    /** Turbo снова выполняет script: второй IIFE ломает WebAudio (один MediaElementSource на audio) и каждый кадр сбрасывает полоски. */
    if (window.__AINX_ULTRA_EFFECTS_INIT__) {
        window.__AINX_ULTRA_EFFECTS_RESYNC?.();
        return;
    }
    /** Turbo Drive подменяет body: кэшированные узлы отвязываются — обновляем в rescanTurboDom. */
    let fxToggle = null;
    let runesHost = null;
    let strikesHost = null;
    let shockwavesHost = null;
    let sparksHost = null;
    let barsHost = null;
    let trackFrequencyBars = [];
    let trackOrbitBars = [];
    let oscCanvas = null;

    let beatTimeout = null;
    let playingState = false;
    let rafId = null;
    let lastRafTs = 0;
    let lastBeatTs = 0;
    let lastStrikeTs = 0;
    let lastShockwaveTs = 0;
    let hitClassTimer = null;
    let audioContext = null;
    let analyser = null;
    let frequencyData = null;
    let timeDomainData = null;
    let oscCtx = null;
    let oscLastW = 0;
    let oscLastH = 0;
    let sourceNode = null;
    const EQ_FREQUENCIES = [60, 170, 310, 600, 1000, 3000, 6000, 12000, 14000, 16000];
    let eqNodes = [];
    let eqEnabled = false;
    let reverbConvolver = null;
    let reverbWetGain = null;
    let reverbDryGain = null;
    let reverbRoomSize = 0;
    let pannerNode = null;
    let pannerLfo = null;
    let pannerLfoGain = null;
    let pan8dDepth = 0;
    let pan8dRate = 0.18;
    let mufflerNode = null;
    let mufflerEnabled = false;
    let mufflerCutoff = 500;
    let compressorNode = null;
    let compressorAmount = 0;
    let distortionNode = null;
    let distortionAmount = 0;
    let gateNode = null;
    let gateEnabled = false;
    let gateRhythm = "1/8";
    let gateIntervalId = null;
    let gateNextStepTime = 0;
    const GATE_RHYTHMS = {
        "1/2": 1,
        "1/4": 0.5,
        "1/8": 0.25,
        "1/16": 0.125,
        "1/32": 0.0625,
        "1/64": 0.03125,
        "1/128": 0.015625,
        "1/256": 0.0078125,
    };
    let bassEnergySmoothed = 0;
    let ambientEnergySmoothed = 0;
    let bars = [];
    let barLevels = [];
    let trackFrequencyLevels = [];
    let trackOrbitLevels = [];
    let pageHidden = document.hidden;
    let resumeWarmupUntil = 0;
    let frameSkip = 0;
    document.body.classList.toggle("fx-visibility-paused", pageHidden);

    function random(min, max) {
        return Math.random() * (max - min) + min;
    }

    function initAudioAnalysis() {
        if (!audioElement || analyser) return;
        const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
        if (!AudioContextCtor) return;
        try {
            audioContext = new AudioContextCtor();
            analyser = audioContext.createAnalyser();
            analyser.fftSize = 1024;
            analyser.smoothingTimeConstant = 0.8;
            frequencyData = new Uint8Array(analyser.frequencyBinCount);
            timeDomainData = new Uint8Array(analyser.fftSize);
            sourceNode = audioContext.createMediaElementSource(audioElement);
            eqNodes = EQ_FREQUENCIES.map((freq) => {
                const node = audioContext.createBiquadFilter();
                node.type = "peaking";
                node.frequency.value = freq;
                node.Q.value = 1.05;
                node.gain.value = 0;
                return node;
            });
            reverbConvolver = audioContext.createConvolver();
            reverbWetGain = audioContext.createGain();
            reverbDryGain = audioContext.createGain();
            pannerNode = audioContext.createStereoPanner();
            pannerLfo = audioContext.createOscillator();
            pannerLfoGain = audioContext.createGain();
            pannerLfo.type = "sine";
            pannerLfo.connect(pannerLfoGain);
            pannerLfoGain.connect(pannerNode.pan);
            pannerLfo.start();
            mufflerNode = audioContext.createBiquadFilter();
            mufflerNode.type = "lowpass";
            compressorNode = audioContext.createDynamicsCompressor();
            distortionNode = audioContext.createWaveShaper();
            distortionNode.oversample = "4x";
            gateNode = audioContext.createGain();
            gateNode.gain.value = 1;
            setPan8dDepth(pan8dDepth);
            setPan8dRate(pan8dRate);
            setMufflerEnabled(mufflerEnabled);
            setMufflerCutoff(mufflerCutoff);
            setCompressorAmount(compressorAmount);
            setDistortionAmount(distortionAmount);
            setTranceGateRhythm(gateRhythm);
            setTranceGateEnabled(gateEnabled);
            setReverbRoomSize(reverbRoomSize);
            reconnectGraph();
            announceAudioGraphReady();
        } catch (_) {
            analyser = null;
            frequencyData = null;
            timeDomainData = null;
            eqNodes = [];
            reverbConvolver = null;
            reverbWetGain = null;
            reverbDryGain = null;
            pannerNode = null;
            pannerLfo = null;
            pannerLfoGain = null;
            mufflerNode = null;
            compressorNode = null;
            distortionNode = null;
            gateNode = null;
            if (gateIntervalId) {
                clearInterval(gateIntervalId);
                gateIntervalId = null;
            }
        }
    }

    function disconnectNodeSafe(node) {
        try {
            node.disconnect();
        } catch (_) {}
    }

    function reconnectGraph() {
        if (!sourceNode || !analyser || !audioContext) return;
        disconnectNodeSafe(sourceNode);
        disconnectNodeSafe(analyser);
        eqNodes.forEach(disconnectNodeSafe);
        if (reverbConvolver) disconnectNodeSafe(reverbConvolver);
        if (reverbWetGain) disconnectNodeSafe(reverbWetGain);
        if (reverbDryGain) disconnectNodeSafe(reverbDryGain);
        if (pannerNode) disconnectNodeSafe(pannerNode);
        if (pannerLfoGain) disconnectNodeSafe(pannerLfoGain);
        if (mufflerNode) disconnectNodeSafe(mufflerNode);
        if (compressorNode) disconnectNodeSafe(compressorNode);
        if (distortionNode) disconnectNodeSafe(distortionNode);
        if (gateNode) disconnectNodeSafe(gateNode);

        let inputNode = sourceNode;
        if (eqEnabled && eqNodes.length) {
            sourceNode.connect(eqNodes[0]);
            for (let i = 0; i < eqNodes.length - 1; i += 1) {
                eqNodes[i].connect(eqNodes[i + 1]);
            }
            inputNode = eqNodes[eqNodes.length - 1];
        }
        if (mufflerEnabled && mufflerNode) {
            inputNode.connect(mufflerNode);
            inputNode = mufflerNode;
        }
        if (pannerNode) {
            inputNode.connect(pannerNode);
            inputNode = pannerNode;
        }
        if (compressorNode) {
            inputNode.connect(compressorNode);
            inputNode = compressorNode;
        }
        if (distortionNode && distortionAmount > 0.0001) {
            inputNode.connect(distortionNode);
            inputNode = distortionNode;
        }
        if (reverbConvolver && reverbWetGain && reverbDryGain) {
            inputNode.connect(reverbDryGain);
            inputNode.connect(reverbConvolver);
            reverbConvolver.connect(reverbWetGain);
            if (gateNode) {
                reverbDryGain.connect(gateNode);
                reverbWetGain.connect(gateNode);
                gateNode.connect(analyser);
            } else {
                reverbDryGain.connect(analyser);
                reverbWetGain.connect(analyser);
            }
        } else {
            if (gateNode) {
                inputNode.connect(gateNode);
                gateNode.connect(analyser);
            } else {
                inputNode.connect(analyser);
            }
        }
        analyser.connect(audioContext.destination);
    }

    function setEqEnabled(next) {
        eqEnabled = Boolean(next);
        reconnectGraph();
    }

    function setEqBands(values) {
        if (!Array.isArray(values)) return;
        for (let i = 0; i < eqNodes.length; i += 1) {
            const n = eqNodes[i];
            if (!n) continue;
            const raw = Number(values[i]);
            const gain = Number.isFinite(raw) ? Math.max(-12, Math.min(12, raw)) : 0;
            n.gain.value = gain;
        }
    }

    function generateImpulse(durationSeconds) {
        if (!audioContext) return null;
        const dur = Math.max(0.06, Math.min(3.8, durationSeconds));
        const length = Math.floor(audioContext.sampleRate * dur);
        const impulse = audioContext.createBuffer(2, length, audioContext.sampleRate);
        for (let ch = 0; ch < 2; ch += 1) {
            const data = impulse.getChannelData(ch);
            for (let i = 0; i < length; i += 1) {
                const decay = Math.pow(1 - i / length, 2.3);
                data[i] = (Math.random() * 2 - 1) * decay;
            }
        }
        return impulse;
    }

    function setReverbRoomSize(next) {
        const v = Number(next);
        reverbRoomSize = Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0;
        if (!audioContext || !reverbConvolver || !reverbWetGain || !reverbDryGain) return;
        reverbConvolver.buffer = generateImpulse(0.12 + reverbRoomSize * 3.1);
        reverbWetGain.gain.value = reverbRoomSize * 0.6;
        reverbDryGain.gain.value = 1 - reverbRoomSize * 0.22;
    }

    function setPan8dDepth(next) {
        const v = Number(next);
        pan8dDepth = Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0;
        if (!pannerLfoGain) return;
        pannerLfoGain.gain.value = pan8dDepth;
        if (pannerNode && pan8dDepth <= 0.0001) pannerNode.pan.value = 0;
    }

    function setPan8dRate(next) {
        const v = Number(next);
        pan8dRate = Number.isFinite(v) ? Math.max(0.02, Math.min(1.2, v)) : 0.18;
        if (!pannerLfo) return;
        pannerLfo.frequency.value = pan8dRate;
    }

    function setMufflerEnabled(next) {
        mufflerEnabled = Boolean(next);
        reconnectGraph();
    }

    function setMufflerCutoff(next) {
        const v = Number(next);
        mufflerCutoff = Number.isFinite(v) ? Math.max(200, Math.min(5000, v)) : 500;
        if (!mufflerNode) return;
        mufflerNode.frequency.value = mufflerCutoff;
        mufflerNode.Q.value = 0.85;
    }

    function setCompressorAmount(next) {
        const v = Number(next);
        compressorAmount = Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0;
        if (!compressorNode) return;
        compressorNode.threshold.value = -8 - (compressorAmount * 42); // -> -50dB at 100%
        compressorNode.ratio.value = 1 + (compressorAmount * 14); // -> 15:1 at 100%
        compressorNode.knee.value = 5 + (compressorAmount * 28);
        compressorNode.attack.value = 0.002 + (compressorAmount * 0.028);
        compressorNode.release.value = 0.08 + (compressorAmount * 0.62);
    }

    function makeDistortionCurve(amount) {
        const a = Math.max(0, Number(amount) || 0);
        const k = Math.max(2, a * 3.5);
        const samples = 44100;
        const curve = new Float32Array(samples);
        const deg = Math.PI / 180;
        for (let i = 0; i < samples; i += 1) {
            const x = (i * 2) / samples - 1;
            curve[i] = ((3 + k) * x * 20 * deg) / (Math.PI + k * Math.abs(x));
        }
        return curve;
    }

    function setDistortionAmount(next) {
        const v = Number(next);
        distortionAmount = Number.isFinite(v) ? Math.max(0, Math.min(100, v)) : 0;
        if (!distortionNode) return;
        distortionNode.curve = distortionAmount <= 0.0001 ? null : makeDistortionCurve(distortionAmount);
        reconnectGraph();
    }

    function stopGateClock() {
        if (gateIntervalId) {
            clearInterval(gateIntervalId);
            gateIntervalId = null;
        }
    }

    function startGateClock() {
        stopGateClock();
        if (!gateEnabled || !audioContext || !gateNode) return;
        const stepDur = GATE_RHYTHMS[gateRhythm] || GATE_RHYTHMS["1/8"];
        gateNextStepTime = audioContext.currentTime + 0.02;
        gateIntervalId = setInterval(() => {
            if (!gateEnabled || !audioContext || !gateNode) return;
            const now = audioContext.currentTime;
            while (gateNextStepTime <= now + 0.05) {
                const openAt = gateNextStepTime;
                const closeAt = openAt + stepDur * 0.58;
                gateNode.gain.setTargetAtTime(1, openAt, 0.006);
                gateNode.gain.setTargetAtTime(0.14, closeAt, 0.018);
                window.dispatchEvent(new CustomEvent("aindex:trance-gate-pulse", { detail: { rhythm: gateRhythm } }));
                gateNextStepTime += stepDur;
            }
        }, 30);
    }

    function setTranceGateEnabled(next) {
        gateEnabled = Boolean(next);
        if (gateEnabled) {
            startGateClock();
        } else {
            stopGateClock();
            if (audioContext && gateNode) gateNode.gain.setTargetAtTime(1, audioContext.currentTime, 0.01);
        }
    }

    function setTranceGateRhythm(next) {
        const mode = String(next || "");
        gateRhythm = GATE_RHYTHMS[mode] ? mode : "1/8";
        if (gateEnabled) startGateClock();
    }

    function announceAudioGraphReady() {
        window.aindexAudioGraph = {
            frequencies: EQ_FREQUENCIES.slice(),
            setEqEnabled,
            setEqBands,
            setReverbRoomSize,
            setPan8dDepth,
            setPan8dRate,
            setMufflerEnabled,
            setMufflerCutoff,
            setCompressorAmount,
            setDistortionAmount,
            setTranceGateEnabled,
            setTranceGateRhythm,
        };
        window.dispatchEvent(new CustomEvent("aindex:audio-graph-ready", {
            detail: { frequencies: EQ_FREQUENCIES.slice() },
        }));
    }

    function readSpectrumFrame() {
        if (!analyser || !frequencyData) return null;
        analyser.getByteFrequencyData(frequencyData);
        const bassBins = 6; // focus low frequencies
        let sum = 0;
        for (let i = 0; i < bassBins; i += 1) sum += frequencyData[i];
        const bassEnergy = (sum / bassBins) / 255;
        bassEnergySmoothed = bassEnergySmoothed * 0.72 + bassEnergy * 0.28;
        let peakRaw = 0;
        for (let i = 0; i < frequencyData.length; i += 1) {
            if (frequencyData[i] > peakRaw) peakRaw = frequencyData[i];
        }
        const eqBands = EQ_FREQUENCIES.map((_, bandIdx) => {
            const at = Math.min(
                frequencyData.length - 1,
                Math.floor((bandIdx / EQ_FREQUENCIES.length) * (frequencyData.length * 0.9)),
            );
            return (frequencyData[at] || 0) / 255;
        });
        return {
            bass: bassEnergySmoothed,
            bins: frequencyData,
            peak: peakRaw / 255,
            eqBands,
        };
    }

    /** Истина с элемента audio: события плеера после Turbo могут опоздать — визуализаторы не должны от этого гаснуть. */
    function audioActuallyPlaying() {
        if (!audioElement) return false;
        const src = String(audioElement.currentSrc || audioElement.src || "").trim();
        return Boolean(src) && !audioElement.paused;
    }

    function audioVizLive() {
        return Boolean(playingState || audioActuallyPlaying());
    }

    function getTrackPageRootId() {
        const root = document.querySelector(".track-page-root[data-track-id]");
        if (!root) return null;
        const id = Number(root.dataset.trackId);
        return Number.isFinite(id) && id > 0 ? id : null;
    }

    /** На странице трека орбита/полосы только если в плеере выбран этот же трек (по id). */
    function trackPageScopeVizActive() {
        const pageId = getTrackPageRootId();
        if (pageId === null) return true;
        let tid = null;
        try {
            tid = window.__AINX_PLAYER_CURRENT_TRACK_ID__;
        } catch (_) {
            tid = null;
        }
        if (!Number.isFinite(tid) || tid < 1) return false;
        return Number(tid) === Number(pageId);
    }

    function ensureBars() {
        if (!barsHost || bars.length) return;
        const barCount = 56;
        bars = [];
        barLevels = new Array(barCount).fill(0);
        for (let i = 0; i < barCount; i += 1) {
            const bar = document.createElement("span");
            bar.className = "ultra-wave-bar";
            bar.style.setProperty("--angle", `${((i / barCount) * 360).toFixed(2)}deg`);
            barsHost.appendChild(bar);
            bars.push(bar);
        }
    }

    function resetBars() {
        for (let i = 0; i < bars.length; i += 1) {
            bars[i].style.setProperty("--bar-scale", "0.12");
            bars[i].style.setProperty("--bar-opacity", "0.5");
        }
    }

    function updateBars(spectrum) {
        if (!bars.length) return;
        if (!spectrum || !spectrum.bins) {
            resetBars();
            return;
        }
        const bins = spectrum.bins;
        const maxIdx = Math.max(10, Math.floor(bins.length * 0.68));
        for (let i = 0; i < bars.length; i += 1) {
            const idx = Math.min(maxIdx - 1, Math.floor((i / bars.length) * maxIdx) + 2);
            const value = (bins[idx] || 0) / 255;
            barLevels[i] = barLevels[i] * 0.7 + value * 0.3;
            const scale = 0.14 + barLevels[i] * 1.75;
            const opacity = 0.42 + Math.min(0.58, barLevels[i] * 0.9);
            bars[i].style.setProperty("--bar-scale", scale.toFixed(3));
            bars[i].style.setProperty("--bar-opacity", opacity.toFixed(3));
        }
    }

    function resetTrackFrequency() {
        for (let i = 0; i < trackFrequencyBars.length; i += 1) {
            trackFrequencyBars[i].style.setProperty("--freq-scale", "0.08");
            trackFrequencyBars[i].style.setProperty("--freq-opacity", "0.4");
            trackFrequencyLevels[i] = 0;
        }
    }

    function updateTrackFrequency(spectrum) {
        if (!trackFrequencyBars.length) return;
        if (!spectrum || !spectrum.bins) {
            resetTrackFrequency();
            return;
        }
        const bins = spectrum.bins;
        const maxIdx = Math.max(20, Math.floor(bins.length * 0.9));
        for (let i = 0; i < trackFrequencyBars.length; i += 1) {
            const idx = Math.min(maxIdx - 1, Math.floor((i / trackFrequencyBars.length) * maxIdx));
            const value = (bins[idx] || 0) / 255;
            trackFrequencyLevels[i] = trackFrequencyLevels[i] * 0.68 + value * 0.32;
            const scale = 0.06 + trackFrequencyLevels[i] * 0.94;
            const opacity = 0.35 + Math.min(0.6, trackFrequencyLevels[i] * 0.9);
            trackFrequencyBars[i].style.setProperty("--freq-scale", scale.toFixed(3));
            trackFrequencyBars[i].style.setProperty("--freq-opacity", opacity.toFixed(3));
        }
    }

    function resetTrackOrbit() {
        for (let i = 0; i < trackOrbitBars.length; i += 1) {
            trackOrbitBars[i].style.setProperty("--orbit-scale", "0.12");
            trackOrbitBars[i].style.setProperty("--orbit-opacity", "0.45");
            trackOrbitLevels[i] = 0;
        }
    }

    function updateTrackOrbit(spectrum) {
        if (!trackOrbitBars.length) return;
        if (!spectrum || !spectrum.bins) {
            resetTrackOrbit();
            return;
        }
        const bins = spectrum.bins;
        const maxIdx = Math.max(14, Math.floor(bins.length * 0.8));
        for (let i = 0; i < trackOrbitBars.length; i += 1) {
            const idx = Math.min(maxIdx - 1, Math.floor((i / trackOrbitBars.length) * maxIdx));
            const value = (bins[idx] || 0) / 255;
            trackOrbitLevels[i] = trackOrbitLevels[i] * 0.72 + value * 0.28;
            const scale = 0.12 + trackOrbitLevels[i] * 1.15;
            const opacity = 0.34 + Math.min(0.62, trackOrbitLevels[i] * 0.94);
            trackOrbitBars[i].style.setProperty("--orbit-scale", scale.toFixed(3));
            trackOrbitBars[i].style.setProperty("--orbit-opacity", opacity.toFixed(3));
        }
    }

    function syncOscCanvasSize() {
        if (!oscCanvas) return;
        const rect = oscCanvas.getBoundingClientRect();
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const w = Math.max(1, Math.round(rect.width * dpr));
        const h = Math.max(1, Math.round(rect.height * dpr));
        if (w !== oscLastW || h !== oscLastH) {
            oscCanvas.width = w;
            oscCanvas.height = h;
            oscLastW = w;
            oscLastH = h;
            oscCtx = oscCanvas.getContext("2d");
        }
        if (!oscCtx) oscCtx = oscCanvas.getContext("2d");
    }

    function clearCoverOscilloscope() {
        if (!oscCanvas) return;
        syncOscCanvasSize();
        if (!oscCtx) return;
        oscCtx.clearRect(0, 0, oscCanvas.width, oscCanvas.height);
    }

    function drawCoverOscilloscope(td) {
        if (!oscCanvas || !td || !td.length) return;
        syncOscCanvasSize();
        if (!oscCtx) return;
        const w = oscCanvas.width;
        const h = oscCanvas.height;
        oscCtx.clearRect(0, 0, w, h);
        const accentRaw = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim();
        const accent = accentRaw && accentRaw.length ? accentRaw : "#c9b4ff";
        const slice = td.length;
        const mid = h * 0.5;
        const amp = h * 0.42;
        oscCtx.lineJoin = "round";
        oscCtx.lineCap = "round";
        oscCtx.lineWidth = Math.max(1.35, Math.min(w, h) * 0.0028);
        oscCtx.strokeStyle = accent;
        oscCtx.shadowColor = accent;
        oscCtx.shadowBlur = w * 0.022;
        oscCtx.beginPath();
        for (let i = 0; i < slice; i += 1) {
            const v = (td[i] - 128) / 128;
            const x = (i / Math.max(1, slice - 1)) * w;
            const y = mid - v * amp;
            if (i === 0) oscCtx.moveTo(x, y);
            else oscCtx.lineTo(x, y);
        }
        oscCtx.stroke();
        oscCtx.shadowBlur = 0;
    }

    function ensureRunes() {
        if (!runesHost || runesHost.childElementCount) return;
        for (let i = 0; i < 3; i += 1) {
            const rune = document.createElement("span");
            rune.className = "ultra-rune";
            rune.style.setProperty("--size", `${(520 - i * 110).toFixed(0)}px`);
            rune.style.setProperty("--angle", `${(i * 27).toFixed(0)}deg`);
            rune.style.setProperty("--duration", `${(10 + i * 2.6).toFixed(2)}s`);
            runesHost.appendChild(rune);
        }
    }

    function spawnStrike(forceFlash = false) {
        if (!strikesHost || !isUltra()) return;
        const strike = document.createElement("span");
        strike.className = "ultra-strike";
        strike.style.setProperty("--angle", `${random(-35, 35).toFixed(2)}deg`);
        strikesHost.appendChild(strike);
        strike.addEventListener("animationend", () => strike.remove());
    }

    function spawnShockwave() {
        if (!shockwavesHost || !isUltra()) return;
        if (shockwavesHost.childElementCount > 6) return;
        const wave = document.createElement("span");
        wave.className = "ultra-wave-shockwave";
        shockwavesHost.appendChild(wave);
        wave.addEventListener("animationend", () => wave.remove());
    }

    function spawnSparks() {
        if (!sparksHost || !isUltra()) return;
        const count = 5;
        if (sparksHost.childElementCount > 20) return;
        for (let i = 0; i < count; i += 1) {
            const spark = document.createElement("span");
            spark.className = "ultra-wave-spark";
            const angle = (Math.PI * 2 * i) / count + random(-0.2, 0.2);
            const distance = random(42, 118);
            spark.style.setProperty("--dx", `${Math.cos(angle) * distance}px`);
            spark.style.setProperty("--dy", `${Math.sin(angle) * distance}px`);
            sparksHost.appendChild(spark);
            spark.addEventListener("animationend", () => spark.remove());
        }
    }

    function isUltra() {
        if (!fxToggle) return document.body.classList.contains("fx-mode-ultra");
        return fxToggle.value === "ultra" || document.body.classList.contains("fx-mode-ultra");
    }

    function isUldm() {
        if (!fxToggle) return document.body.classList.contains("fx-mode-uldm");
        return fxToggle.value === "uldm" || document.body.classList.contains("fx-mode-uldm");
    }

    function pulseBeat() {
        // Disabled: no full-screen beat flashing.
    }

    function triggerCutscene() {
        // Disabled to avoid any full-screen flicker/morph effect.
    }

    function setUltraLive(enabled) {
        document.body.classList.toggle("fx-ultra-live", enabled && isUltra());
    }

    function applyReactiveHit(intensity) {
        if (!isUltra()) return;
        const normalized = Math.max(0, Math.min(1.6, intensity));
        const scale = 1 + normalized * 0.12;
        const jitter = normalized > 0.5 ? 1.8 : 0.8;
        const jx = (Math.random() * 2 - 1) * jitter;
        const jy = (Math.random() * 2 - 1) * jitter;
        document.body.style.setProperty("--react-scale", scale.toFixed(3));
        document.body.style.setProperty("--react-jitter-x", `${jx.toFixed(2)}px`);
        document.body.style.setProperty("--react-jitter-y", `${jy.toFixed(2)}px`);
        if (hitClassTimer) clearTimeout(hitClassTimer);
        hitClassTimer = setTimeout(() => {
            document.body.style.setProperty("--react-scale", "1");
            document.body.style.setProperty("--react-jitter-x", "0px");
            document.body.style.setProperty("--react-jitter-y", "0px");
        }, 120);
    }

    function syncFromToggle() {
        const on = isUltra();
        document.body.classList.toggle("fx-ultra", on);
        ensureRunes();
        ensureBars();
        if (isUldm()) resetBars();
        if (!audioVizLive() || !trackPageScopeVizActive()) {
            resetTrackFrequency();
            resetTrackOrbit();
        }
        if (!on) {
            document.body.classList.remove("fx-ultra-live", "ultra-cutscene-active", "fx-flash", "fx-audio-hit");
            if (strikesHost) strikesHost.innerHTML = "";
            if (shockwavesHost) shockwavesHost.innerHTML = "";
            if (sparksHost) sparksHost.innerHTML = "";
            document.body.style.setProperty("--react-scale", "1");
            document.body.style.setProperty("--react-jitter-x", "0px");
            document.body.style.setProperty("--react-jitter-y", "0px");
        }
        if (isUldm()) {
            document.body.style.setProperty("--bass-ambient", "0");
        }
    }

    function rescanTurboDom() {
        fxToggle = document.getElementById("fx-mode-toggle");
        runesHost = document.getElementById("ultra-runes");
        strikesHost = document.getElementById("ultra-strikes");
        shockwavesHost = document.querySelector(".ultra-wave-shockwaves");
        sparksHost = document.querySelector(".ultra-wave-sparks");
        const nextBarsHost = document.querySelector(".ultra-wave-bars");
        const waveBarsStillValid =
            bars.length > 0 &&
            barsHost &&
            nextBarsHost === barsHost &&
            bars[0] &&
            nextBarsHost.contains(bars[0]);
        if (!waveBarsStillValid && bars.length) {
            bars = [];
            barLevels = [];
        }
        barsHost = nextBarsHost;
        if (barsHost && !bars.length) {
            ensureBars();
        }
        trackFrequencyBars = Array.from(document.querySelectorAll(".track-frequency-bar"));
        trackOrbitBars = Array.from(document.querySelectorAll(".track-orbit-bar"));
        trackFrequencyLevels = new Array(trackFrequencyBars.length).fill(0);
        trackOrbitLevels = new Array(trackOrbitBars.length).fill(0);
        oscCanvas = document.getElementById("track-wide-oscilloscope");
        oscCtx = null;
        oscLastW = 0;
        oscLastH = 0;
        if (fxToggle && fxToggle.dataset.aindexUltraFxToggle !== "1") {
            fxToggle.dataset.aindexUltraFxToggle = "1";
            fxToggle.addEventListener("change", syncFromToggle);
        }
        syncFromToggle();
        queueMicrotask(() => {
            if (!audioActuallyPlaying()) return;
            initAudioAnalysis();
            if (audioContext && audioContext.state === "suspended") {
                audioContext.resume().catch(() => {});
            }
        });
    }

    window.__AINX_ULTRA_EFFECTS_RESYNC = rescanTurboDom;
    window.__AINX_ULTRA_EFFECTS_INIT__ = true;
    document.addEventListener("turbo:load", () => {
        window.__AINX_ULTRA_EFFECTS_RESYNC?.();
    });
    rescanTurboDom();

    if (playButton && playButton.dataset.aindexUltraPlayHook !== "1") {
        playButton.dataset.aindexUltraPlayHook = "1";
        playButton.addEventListener("click", () => {
            initAudioAnalysis();
            if (audioContext && audioContext.state === "suspended") {
                audioContext.resume().catch(() => {});
            }
            // Do not flash/cutscene when user pauses playback.
            if (isUltra() && audioElement && !audioElement.paused) triggerCutscene();
        });
    }

    window.addEventListener("aindex:track-started", () => {
        initAudioAnalysis();
        if (audioContext && audioContext.state === "suspended") {
            audioContext.resume().catch(() => {});
        }
        if (!isUltra()) return;
        triggerCutscene();
        pulseBeat();
        setTimeout(() => pulseBeat(), 180);
        spawnStrike(true);
        spawnShockwave();
        spawnSparks();
        setTimeout(() => spawnStrike(false), 180);
    });

    window.addEventListener("aindex:player-state", (event) => {
        const detail = event.detail || {};
        playingState = audioActuallyPlaying();
        const currentTime = Number(detail.currentTime || 0);
        if (!isUltra()) return;

        if (playingState) {
            setUltraLive(true);
            const spectrum = readSpectrumFrame();
            const bassReactive = spectrum ? spectrum.bass : null;
            const pulse = bassReactive !== null ? bassReactive * 1.9 : Math.sin(currentTime * 3.8) + Math.sin(currentTime * 7.1);
            if (pulse > 0.52) {
                pulseBeat();
                applyReactiveHit(Math.abs(pulse));
            }
            if (pulse > 0.62 && Math.random() > 0.55) {
                spawnStrike(false);
                spawnShockwave();
                if (Math.random() > 0.45) spawnSparks();
            }

        } else {
            setUltraLive(false);
        }
    });

    ["play", "playing"].forEach((evt) => {
        audioElement.addEventListener(evt, () => {
            playingState = true;
        });
    });
    audioElement.addEventListener("pause", () => {
        playingState = false;
    });
    audioElement.addEventListener("ended", () => {
        playingState = false;
    });

    function tick(ts) {
        if (pageHidden) {
            rafId = window.requestAnimationFrame(tick);
            return;
        }
        const inWarmup = ts < resumeWarmupUntil;
        if (!lastRafTs) lastRafTs = ts;
        lastRafTs = ts;

        frameSkip = (frameSkip + 1) % 3;
        /* ULDM отключает тяжёлый фон (орбы и т.д.), но спектр нужен для полос на странице трека и «Моя волна». */
        const live = audioVizLive();
        const allowSpectrumRead = live && (!inWarmup || frameSkip === 0);
        const spectrum = allowSpectrumRead ? readSpectrumFrame() : null;
        const scopeOk = trackPageScopeVizActive();
        const trackSpectrum = scopeOk ? spectrum : null;
        if (!inWarmup || frameSkip === 0) updateBars(spectrum);
        if (!inWarmup || frameSkip === 0) updateTrackFrequency(trackSpectrum);
        if (!inWarmup || frameSkip === 0) updateTrackOrbit(trackSpectrum);

        const wavePage =
            document.body.classList.contains("track-page-active") ||
            document.body.classList.contains("playlist-page-active");
        const oscOn =
            oscCanvas && !document.body.classList.contains("hide-track-oscilloscope") && wavePage;
        if (oscOn && analyser && timeDomainData && live && scopeOk) {
            if (!inWarmup || frameSkip === 0) {
                analyser.getByteTimeDomainData(timeDomainData);
                drawCoverOscilloscope(timeDomainData);
            }
        } else if (oscCanvas) {
            clearCoverOscilloscope();
        }

        if (spectrum && !isUldm()) {
            ambientEnergySmoothed = ambientEnergySmoothed * 0.78 + spectrum.bass * 0.22;
            document.body.style.setProperty("--bass-ambient", Math.min(1, ambientEnergySmoothed).toFixed(3));
        } else if (!live || isUldm()) {
            ambientEnergySmoothed *= 0.82;
            document.body.style.setProperty("--bass-ambient", Math.max(0, ambientEnergySmoothed).toFixed(3));
        }
        if (spectrum && live) {
            window.dispatchEvent(new CustomEvent("aindex:audio-spectrum", {
                detail: {
                    peak: spectrum.peak || 0,
                    eqBands: Array.isArray(spectrum.eqBands) ? spectrum.eqBands : [],
                },
            }));
        }
        if (pannerNode && live && pan8dDepth > 0.0001) {
            const t = Date.now() * 0.001;
            const swing = Math.sin(t * (pan8dRate * Math.PI * 2));
            pannerNode.pan.value = Math.max(-1, Math.min(1, swing * pan8dDepth));
        }

        if (isUltra() && live) {
            const intensity = spectrum ? spectrum.bass : 0;
            if (!inWarmup && ts - lastBeatTs > 1150) {
                pulseBeat();
                lastBeatTs = ts;
            }
            if (!inWarmup && ts - lastStrikeTs > (intensity > 0.48 ? 780 : 1050)) {
                spawnStrike(Math.random() > 0.88);
                lastStrikeTs = ts;
            }
            if (!inWarmup && ts - lastShockwaveTs > (intensity > 0.52 ? 700 : 980) && Math.random() > 0.5) {
                spawnShockwave();
                lastShockwaveTs = ts;
            }
        }
        rafId = window.requestAnimationFrame(tick);
    }

    rafId = window.requestAnimationFrame(tick);

    document.addEventListener("visibilitychange", () => {
        pageHidden = document.hidden;
        document.body.classList.toggle("fx-visibility-paused", pageHidden);
        if (pageHidden) {
            document.body.classList.remove("fx-audio-hit", "fx-flash");
            document.body.style.setProperty("--bass-ambient", "0");
            return;
        }
        // Prevent burst-spawn after tab resume and avoid first-frame spike.
        const now = performance.now();
        resumeWarmupUntil = now + 720;
        document.body.classList.add("fx-resume-warmup");
        setTimeout(() => document.body.classList.remove("fx-resume-warmup"), 760);
        lastRafTs = now;
        lastBeatTs = now;
        lastStrikeTs = now;
        lastShockwaveTs = now;
        if (playingState && audioContext && audioContext.state === "suspended") {
            audioContext.resume().catch(() => {});
        }
    });

    window.addEventListener("beforeunload", () => {
        if (rafId) cancelAnimationFrame(rafId);
        if (beatTimeout) clearTimeout(beatTimeout);
        if (hitClassTimer) clearTimeout(hitClassTimer);
        if (gateIntervalId) clearInterval(gateIntervalId);
    });
})();
