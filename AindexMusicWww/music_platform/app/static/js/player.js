/* Кастомный веб-плеер: очередь, переключение, громкость и прогресс. */
(function initMusicPlayer() {
    const audioElement = document.getElementById("global-audio-player");
    if (!audioElement) return;
    /* Turbo подменяет body и снова выполняет теги script — без guard на кнопке висит несколько togglePlay (пауза → сразу play + лишние тосты). */
    if (window.__AINX_MUSIC_PLAYER_INIT__) return;
    window.__AINX_MUSIC_PLAYER_INIT__ = true;

    const playButton = document.getElementById("toggle-play");
    const prevButton = document.getElementById("prev-track");
    const nextButton = document.getElementById("next-track");
    const progressBar = document.getElementById("progress-bar");
    const volumeSlider = document.getElementById("volume-slider");
    const currentTimeLabel = document.getElementById("current-time");
    const durationTimeLabel = document.getElementById("duration-time");
    const titleLabel = document.getElementById("player-track-title");
    const artistLabel = document.getElementById("player-track-artist");
    const coverImage = document.getElementById("player-cover");
    const trackPageLink = document.getElementById("player-track-page-link");
    const volumeToggleButton = document.getElementById("volume-toggle");
    const volumeHighIcon = document.getElementById("volume-icon-high");
    const volumeLowIcon = document.getElementById("volume-icon-low");
    const volumeMuteIcon = document.getElementById("volume-icon-mute");
    const repeatTrackButton = document.getElementById("repeat-track");

    // Центральное состояние плеера хранится в одном объекте:
    // это упрощает переключение треков и синхронизацию UI.
    const state = { queue: [], currentIndex: -1, isPlaying: false };
    let repeatOne = false;
    let queueLoopEnabled = false;
    const EQ_STORAGE_KEY = "aindex.equalizer.v1";
    const REVERB_STORAGE_KEY = "aindex.reverb.v1";
    const PAN8D_STORAGE_KEY = "aindex.pan8d.v1";
    const MUFFLER_STORAGE_KEY = "aindex.muffler.v1";
    const COMPRESSOR_STORAGE_KEY = "aindex.compressor.v1";
    const DISTORTION_STORAGE_KEY = "aindex.distortion.v1";
    const TRANCE_GATE_STORAGE_KEY = "aindex.trancegate.v1";
    const QUALITY_STORAGE_KEY = "aindex.sound.quality.v1";
    const EQ_FREQUENCIES = [60, 170, 310, 600, 1000, 3000, 6000, 12000, 14000, 16000];
    const EQ_PRESETS = {
        reset: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        bassBoost: [5, 4, 3, 1, 0, -1, -2, -2, -2, -2],
        crystal: [-2, -1, 0, 1, 2, 3, 4, 4, 3, 2],
    };
    let eqSettings = { enabled: false, bands: EQ_PRESETS.reset.slice() };
    let eqSyncPending = false;
    let playbackRate = 1;
    let reverbRoomSize = 0;
    let pan8dDepth = 0;
    let pan8dRate = 0.18;
    let mufflerEnabled = false;
    let mufflerCutoff = 500;
    let compressorAmount = 0;
    let distortionAmount = 0;
    let tranceGateEnabled = false;
    let tranceGateRhythm = "1/8";
    let qualityProfile = "optimal";
    /** Страховка, если `ended` не сработал (обрезанный конец MP3) + защита от двойного вызова с `ended`. */
    let trackEndAdvanceQueued = false;
    const NEAR_END_EPS_SEC = 0.28;

    /** Сохранение плеера при переходе «Назад» / смене страницы (полная перезагрузка сбрасывала бы аудио). */
    const PLAYER_RESUME_KEY = "aindexPlayerResume.v1";
    const PLAYER_RESUME_MAX_AGE_MS = 45 * 60 * 1000;

    function buildPlayerResumePayload() {
        if (state.currentIndex < 0 || !state.queue.length) return null;
        const cur = state.queue[state.currentIndex];
        if (!cur || !cur.streamUrl) return null;
        return {
            v: 1,
            savedAt: Date.now(),
            currentIndex: state.currentIndex,
            currentTime: Number.isFinite(audioElement.currentTime) ? audioElement.currentTime : 0,
            wasPlaying: Boolean(state.isPlaying && !audioElement.paused),
            queue: state.queue.map((t) => ({
                id: Number(t.id),
                title: t.title || "",
                artist: t.artist || "",
                streamUrl: t.streamUrl || "",
                coverUrl: t.coverUrl || "",
            })),
        };
    }

    function savePlayerResumeToSession() {
        const payload = buildPlayerResumePayload();
        if (!payload) {
            /* Не удаляем ключ: кратковременное «пустое» состояние (например, visibility hidden при переходе)
               не должно стирать только что сохранённый снимок с другой страницы. Устаревание — по savedAt в tryRestore. */
            return;
        }
        try {
            sessionStorage.setItem(PLAYER_RESUME_KEY, JSON.stringify(payload));
        } catch {
            /* quota / private mode */
        }
    }

    function tryRestorePlayerResumeFromSession() {
        let raw = null;
        try {
            raw = sessionStorage.getItem(PLAYER_RESUME_KEY);
        } catch {
            return false;
        }
        if (!raw) return false;
        let data = null;
        try {
            data = JSON.parse(raw);
        } catch {
            try {
                sessionStorage.removeItem(PLAYER_RESUME_KEY);
            } catch {
                /* ignore */
            }
            return false;
        }
        if (!data || data.v !== 1 || !Array.isArray(data.queue) || !data.queue.length) return false;
        if (!Number.isFinite(data.savedAt) || Date.now() - data.savedAt > PLAYER_RESUME_MAX_AGE_MS) {
            try {
                sessionStorage.removeItem(PLAYER_RESUME_KEY);
            } catch {
                /* ignore */
            }
            return false;
        }
        const normalized = data.queue
            .map((row) => ({
                id: Number(row.id),
                title: String(row.title || "").trim(),
                artist: String(row.artist || "").trim(),
                streamUrl: String(row.streamUrl || "").trim(),
                coverUrl: String(row.coverUrl || "").trim() || "https://placehold.co/64x64/181818/ffffff?text=%E2%99%AB",
            }))
            .filter((t) => Number.isFinite(t.id) && t.id > 0 && t.streamUrl);
        if (!normalized.length) return false;

        state.queue = normalized;
        state.currentIndex = Math.min(Math.max(0, Number(data.currentIndex) || 0), normalized.length - 1);
        const track = state.queue[state.currentIndex];
        const seekTo = Math.max(0, Number(data.currentTime) || 0);
        const wasPlaying = Boolean(data.wasPlaying);

        updatePlayerMeta(track);

        let resumeFinalized = false;
        let resumeTimer = null;
        const finalizeResume = () => {
            if (resumeFinalized) return;
            resumeFinalized = true;
            if (resumeTimer != null) {
                clearTimeout(resumeTimer);
                resumeTimer = null;
            }
            try {
                const d = audioElement.duration;
                if (Number.isFinite(d) && d > 0) {
                    audioElement.currentTime = Math.min(seekTo, Math.max(0, d - 0.08));
                }
            } catch {
                /* ignore */
            }
            if (wasPlaying) {
                audioElement
                    .play()
                    .then(() => {
                        state.isPlaying = true;
                        updatePlayButton();
                        emitTrackStarted(track);
                        emitPlayerState();
                    })
                    .catch((err) => {
                        console.error("Ошибка воспроизведения после возврата:", err);
                        state.isPlaying = false;
                        updatePlayButton();
                        emitPlayerState();
                    });
            } else {
                state.isPlaying = false;
                updatePlayButton();
                emitPlayerState();
            }
        };

        const onMeta = () => finalizeResume();
        audioElement.addEventListener("loadedmetadata", onMeta, { once: true });
        resumeTimer = setTimeout(() => {
            audioElement.removeEventListener("loadedmetadata", onMeta);
            finalizeResume();
        }, 3200);

        audioElement.src = track.streamUrl;

        queueMicrotask(() => {
            if (resumeFinalized) return;
            if (audioElement.readyState >= 1 && Number.isFinite(audioElement.duration) && audioElement.duration > 0) {
                audioElement.removeEventListener("loadedmetadata", onMeta);
                if (resumeTimer != null) {
                    clearTimeout(resumeTimer);
                    resumeTimer = null;
                }
                finalizeResume();
            }
        });

        syncTrackPlayButtons();
        return true;
    }

    window.addEventListener("pagehide", savePlayerResumeToSession);
    window.addEventListener("beforeunload", savePlayerResumeToSession);
    document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "hidden") savePlayerResumeToSession();
    });

    function emitPlayerState() {
        const playingId = resyncCurrentIndexFromAudioSrc();
        const hasSrc = Boolean(String(audioElement.currentSrc || audioElement.src || "").trim());
        const reallyPlaying = hasSrc && !audioElement.paused;
        state.isPlaying = reallyPlaying;
        const currentTrackId = playingId;
        try {
            window.__AINX_PLAYER_CURRENT_TRACK_ID__ = currentTrackId;
        } catch (_) {
            /* ignore */
        }
        window.dispatchEvent(new CustomEvent("aindex:player-state", {
            detail: {
                isPlaying: reallyPlaying,
                currentTrackId,
                volume: audioElement.volume,
                currentTime: audioElement.currentTime || 0,
                duration: audioElement.duration || 0,
            },
        }));
    }

    function emitTrackStarted(track) {
        window.dispatchEvent(new CustomEvent("aindex:track-started", {
            detail: {
                id: track?.id ?? null,
                title: track?.title ?? "",
                artist: track?.artist ?? "",
            },
        }));
    }

    function emitQueueLoopState() {
        window.dispatchEvent(new CustomEvent("aindex:queue-loop", {
            detail: { enabled: Boolean(queueLoopEnabled) },
        }));
    }

    // Форматирует длительность из секунд в удобный вид MM:SS.
    function formatTime(seconds) {
        if (!Number.isFinite(seconds) || seconds < 0) return "00:00";
        const mins = Math.floor(seconds / 60).toString().padStart(2, "0");
        const secs = Math.floor(seconds % 60).toString().padStart(2, "0");
        return `${mins}:${secs}`;
    }

    // Извлекает данные трека из data-атрибутов кнопки "Слушать".
    function readTrack(button) {
        const tUn = window.aindexI18n ? window.aindexI18n.t("track.untitled") : "Без названия";
        const tArt = window.aindexI18n ? window.aindexI18n.t("track.unknownArtist") : "Неизвестный исполнитель";
        return {
            id: Number(button.dataset.trackId),
            title: button.dataset.title || tUn,
            artist: button.dataset.artist || tArt,
            streamUrl: button.dataset.streamUrl,
            coverUrl: button.dataset.coverUrl,
        };
    }

    function streamUrlsMatch(a, b) {
        const sa = String(a || "").trim();
        const sb = String(b || "").trim();
        if (!sa || !sb) return false;
        if (sa === sb) return true;
        try {
            return new URL(sa, window.location.href).href === new URL(sb, window.location.href).href;
        } catch {
            return false;
        }
    }

    /** После Turbo очередь может пересобраться с DOM — восстанавливаем индекс по фактическому src у audio. Возвращает id трека из очереди, совпавшего с src, или null. */
    function resyncCurrentIndexFromAudioSrc() {
        const url = String(audioElement.currentSrc || audioElement.src || "").trim();
        if (!url || !state.queue.length) return null;
        const idx = state.queue.findIndex((t) => streamUrlsMatch(t.streamUrl, url));
        if (idx < 0) return null;
        state.currentIndex = idx;
        const id = Number(state.queue[idx].id);
        return Number.isFinite(id) && id > 0 ? id : null;
    }

    function flashIllusionaryTitleFly() {
        if (!titleLabel) return;
        if (!document.body.classList.contains("theme-illusionary")) return;
        if (document.body.classList.contains("reduced-motion-ui")) return;
        if (document.body.classList.contains("no-smooth-fx")) return;
        titleLabel.classList.remove("player-track-title--ill-fly");
        void titleLabel.offsetWidth;
        titleLabel.classList.add("player-track-title--ill-fly");
        titleLabel.addEventListener(
            "animationend",
            () => titleLabel.classList.remove("player-track-title--ill-fly"),
            { once: true },
        );
    }

    function syncPlayerTrackPageLink(track) {
        if (!trackPageLink) return;
        const id = track && Number(track.id);
        const tAria = window.aindexI18n ? window.aindexI18n.t("player.openTrackPage") : "Открыть страницу трека";
        if (Number.isFinite(id) && id > 0) {
            trackPageLink.href = `/track/${id}`;
            trackPageLink.classList.remove("player-track-page-link--idle");
            trackPageLink.removeAttribute("aria-disabled");
            trackPageLink.setAttribute("aria-label", tAria);
        } else {
            trackPageLink.href = "#";
            trackPageLink.classList.add("player-track-page-link--idle");
            trackPageLink.setAttribute("aria-disabled", "true");
            trackPageLink.removeAttribute("aria-label");
        }
    }

    // Обновляет метаданные в нижнем плеере: название, артист и обложка.
    function updatePlayerMeta(track) {
        if (titleLabel) {
            titleLabel.removeAttribute("data-i18n");
            titleLabel.dataset.playerMeta = "playing";
            titleLabel.textContent = track.title;
        }
        if (artistLabel) {
            artistLabel.removeAttribute("data-i18n");
            artistLabel.dataset.playerMeta = "playing";
            artistLabel.textContent = track.artist;
        }
        if (coverImage) {
            coverImage.src = track.coverUrl;
            const tCover = window.aindexI18n ? window.aindexI18n.t("player.coverArtAlt") : "Обложка";
            const safeTitle = (track.title || "").trim();
            coverImage.alt = safeTitle ? `${safeTitle} — ${tCover}` : tCover;
        }
        syncPlayerTrackPageLink(track);
        flashIllusionaryTitleFly();
        if (window.aindexSettings && window.aindexSettings.read && window.aindexSettings.read().adaptivePalette !== false) {
            queueMicrotask(() => applyAdaptiveAccentFromCover(track.coverUrl));
        }
    }

    function normalizeRgbForAccent(r, g, b) {
        const rr = Math.max(0, Math.min(255, Math.round(r)));
        const gg = Math.max(0, Math.min(255, Math.round(g)));
        const bb = Math.max(0, Math.min(255, Math.round(b)));
        return [rr, gg, bb];
    }

    function applyAdaptiveAccentFromCover(coverUrl) {
        if (!coverUrl) return;
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.onload = () => {
            try {
                const canvas = document.createElement("canvas");
                const size = 28;
                canvas.width = size;
                canvas.height = size;
                const ctx = canvas.getContext("2d", { willReadFrequently: true });
                if (!ctx) return;
                ctx.drawImage(img, 0, 0, size, size);
                const { data } = ctx.getImageData(0, 0, size, size);
                let r = 0;
                let g = 0;
                let b = 0;
                let count = 0;
                for (let i = 0; i < data.length; i += 4) {
                    const alpha = data[i + 3];
                    if (alpha < 24) continue;
                    r += data[i];
                    g += data[i + 1];
                    b += data[i + 2];
                    count += 1;
                }
                if (!count) return;
                const [rr, gg, bb] = normalizeRgbForAccent(r / count, g / count, b / count);
                const rgb = `${rr}, ${gg}, ${bb}`;
                const hex = `#${[rr, gg, bb].map((x) => x.toString(16).padStart(2, "0")).join("")}`;
                document.documentElement.style.setProperty("--accent", hex);
                document.documentElement.style.setProperty("--accent-rgb", rgb);
                document.body.style.setProperty("--accent", hex);
                document.body.style.setProperty("--accent-rgb", rgb);
            } catch (_) {}
        };
        img.src = coverUrl;
    }

    function setPlayerIdleMeta() {
        if (titleLabel) {
            titleLabel.setAttribute("data-i18n", "player.idleTitle");
            titleLabel.dataset.playerMeta = "idle";
            titleLabel.textContent = window.aindexI18n ? window.aindexI18n.t("player.idleTitle") : "Ничего не играет";
        }
        if (artistLabel) {
            artistLabel.setAttribute("data-i18n", "player.idleArtist");
            artistLabel.dataset.playerMeta = "idle";
            artistLabel.textContent = window.aindexI18n ? window.aindexI18n.t("player.idleArtist") : "Выберите трек";
        }
        if (coverImage) {
            coverImage.alt = "";
        }
        syncPlayerTrackPageLink(null);
    }

    function normalizeEqSettings(raw) {
        const input = raw && typeof raw === "object" ? raw : {};
        const enabled = Boolean(input.enabled);
        const bandsRaw = Array.isArray(input.bands) ? input.bands : [];
        const bands = EQ_FREQUENCIES.map((_, i) => {
            const v = Number(bandsRaw[i]);
            if (!Number.isFinite(v)) return 0;
            return Math.max(-12, Math.min(12, v));
        });
        return { enabled, bands };
    }

    function loadEqSettings() {
        try {
            const raw = localStorage.getItem(EQ_STORAGE_KEY);
            if (!raw) return normalizeEqSettings(null);
            return normalizeEqSettings(JSON.parse(raw));
        } catch (_) {
            return normalizeEqSettings(null);
        }
    }

    function saveEqSettings() {
        try {
            localStorage.setItem(EQ_STORAGE_KEY, JSON.stringify(eqSettings));
        } catch (_) {}
    }

    function loadReverbRoomSize() {
        try {
            const raw = localStorage.getItem(REVERB_STORAGE_KEY);
            if (!raw) return 0;
            const parsed = JSON.parse(raw);
            const value = Number(parsed.roomSize);
            if (!Number.isFinite(value)) return 0;
            return Math.max(0, Math.min(1, value));
        } catch (_) {
            return 0;
        }
    }

    function saveReverbRoomSize() {
        try {
            localStorage.setItem(REVERB_STORAGE_KEY, JSON.stringify({ roomSize: reverbRoomSize }));
        } catch (_) {}
    }

    function loadPan8d() {
        try {
            const raw = localStorage.getItem(PAN8D_STORAGE_KEY);
            if (!raw) return { depth: 0, rate: 0.18 };
            const parsed = JSON.parse(raw);
            const depth = Number(parsed.depth);
            const rate = Number(parsed.rate);
            return {
                depth: Number.isFinite(depth) ? Math.max(0, Math.min(1, depth)) : 0,
                rate: Number.isFinite(rate) ? Math.max(0.02, Math.min(1.2, rate)) : 0.18,
            };
        } catch (_) {
            return { depth: 0, rate: 0.18 };
        }
    }

    function savePan8d() {
        try {
            localStorage.setItem(PAN8D_STORAGE_KEY, JSON.stringify({ depth: pan8dDepth, rate: pan8dRate }));
        } catch (_) {}
    }

    function loadMuffler() {
        try {
            const raw = localStorage.getItem(MUFFLER_STORAGE_KEY);
            if (!raw) return { enabled: false, cutoff: 500 };
            const parsed = JSON.parse(raw);
            const cutoff = Number(parsed.cutoff);
            return {
                enabled: Boolean(parsed.enabled),
                cutoff: Number.isFinite(cutoff) ? Math.max(200, Math.min(5000, cutoff)) : 500,
            };
        } catch (_) {
            return { enabled: false, cutoff: 500 };
        }
    }

    function saveMuffler() {
        try {
            localStorage.setItem(MUFFLER_STORAGE_KEY, JSON.stringify({ enabled: mufflerEnabled, cutoff: mufflerCutoff }));
        } catch (_) {}
    }

    function loadCompressorAmount() {
        try {
            const raw = localStorage.getItem(COMPRESSOR_STORAGE_KEY);
            if (!raw) return 0;
            const parsed = JSON.parse(raw);
            const v = Number(parsed.amount);
            return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0;
        } catch (_) {
            return 0;
        }
    }

    function saveCompressorAmount() {
        try {
            localStorage.setItem(COMPRESSOR_STORAGE_KEY, JSON.stringify({ amount: compressorAmount }));
        } catch (_) {}
    }

    function loadDistortionAmount() {
        try {
            const raw = localStorage.getItem(DISTORTION_STORAGE_KEY);
            if (!raw) return 0;
            const parsed = JSON.parse(raw);
            const v = Number(parsed.amount);
            return Number.isFinite(v) ? Math.max(0, Math.min(100, v)) : 0;
        } catch (_) {
            return 0;
        }
    }

    function saveDistortionAmount() {
        try {
            localStorage.setItem(DISTORTION_STORAGE_KEY, JSON.stringify({ amount: distortionAmount }));
        } catch (_) {}
    }

    function loadTranceGate() {
        try {
            const raw = localStorage.getItem(TRANCE_GATE_STORAGE_KEY);
            if (!raw) return { enabled: false, rhythm: "1/8" };
            const parsed = JSON.parse(raw);
            const rhythm = ["1/2", "1/4", "1/8", "1/16", "1/32", "1/64", "1/128", "1/256"].includes(parsed.rhythm) ? parsed.rhythm : "1/8";
            return { enabled: Boolean(parsed.enabled), rhythm };
        } catch (_) {
            return { enabled: false, rhythm: "1/8" };
        }
    }

    function saveTranceGate() {
        try {
            localStorage.setItem(TRANCE_GATE_STORAGE_KEY, JSON.stringify({ enabled: tranceGateEnabled, rhythm: tranceGateRhythm }));
        } catch (_) {}
    }

    function normalizeQuality(raw) {
        const value = String(raw || "").toLowerCase();
        if (value === "excellent" || value === "optimal" || value === "economy") return value;
        return "optimal";
    }

    function loadQualityProfile() {
        try {
            const raw = localStorage.getItem(QUALITY_STORAGE_KEY);
            if (!raw) return "optimal";
            const parsed = JSON.parse(raw);
            return normalizeQuality(parsed.quality);
        } catch (_) {
            return "optimal";
        }
    }

    function saveQualityProfile() {
        try {
            localStorage.setItem(QUALITY_STORAGE_KEY, JSON.stringify({ quality: qualityProfile }));
        } catch (_) {}
    }

    function applyEqToAudioGraph() {
        const graph = window.aindexAudioGraph;
        if (!graph || typeof graph.setEqEnabled !== "function" || typeof graph.setEqBands !== "function") {
            eqSyncPending = true;
            return;
        }
        graph.setEqEnabled(eqSettings.enabled);
        graph.setEqBands(eqSettings.bands);
        if (typeof graph.setReverbRoomSize === "function") graph.setReverbRoomSize(reverbRoomSize);
        if (typeof graph.setPan8dDepth === "function") graph.setPan8dDepth(pan8dDepth);
        if (typeof graph.setPan8dRate === "function") graph.setPan8dRate(pan8dRate);
        if (typeof graph.setMufflerEnabled === "function") graph.setMufflerEnabled(mufflerEnabled);
        if (typeof graph.setMufflerCutoff === "function") graph.setMufflerCutoff(mufflerCutoff);
        if (typeof graph.setCompressorAmount === "function") graph.setCompressorAmount(compressorAmount);
        if (typeof graph.setDistortionAmount === "function") graph.setDistortionAmount(distortionAmount);
        if (typeof graph.setTranceGateEnabled === "function") graph.setTranceGateEnabled(tranceGateEnabled);
        if (typeof graph.setTranceGateRhythm === "function") graph.setTranceGateRhythm(tranceGateRhythm);
        eqSyncPending = false;
    }

    function formatEqFreq(freq) {
        if (freq >= 1000) return `${freq / 1000}k`;
        return `${freq}`;
    }

    function initEqualizerUI() {
        const openBtn = document.getElementById("open-sound-settings");
        const modal = document.getElementById("sound-settings-modal");
        if (!openBtn || !modal) return;
        const closeBtn = document.getElementById("close-sound-settings");
        const closeOverlay = modal.querySelector("[data-close-sound-settings]");
        const toggle = document.getElementById("equalizer-enabled");
        const panel = document.getElementById("equalizer-panel");
        const slidersHost = document.getElementById("equalizer-sliders");
        const resetBtn = document.getElementById("equalizer-reset");
        const bassBtn = document.getElementById("equalizer-bass-boost");
        const crystalBtn = document.getElementById("equalizer-crystal");
        const randomBtn = document.getElementById("equalizer-random");
        const resetAllBtn = document.getElementById("sound-reset-all");
        const speedRange = document.getElementById("playback-speed-range");
        const speedValue = document.getElementById("playback-speed-value");
        const speedPresetHost = document.getElementById("playback-speed-presets");
        const pan8dDepthRange = document.getElementById("pan8d-depth");
        const pan8dDepthValue = document.getElementById("pan8d-depth-value");
        const pan8dRateRange = document.getElementById("pan8d-rate");
        const pan8dRateValue = document.getElementById("pan8d-rate-value");
        const mufflerEnabledToggle = document.getElementById("muffler-enabled");
        const mufflerCutoffRange = document.getElementById("muffler-cutoff");
        const mufflerCutoffValue = document.getElementById("muffler-cutoff-value");
        const compressorRange = document.getElementById("compressor-amount");
        const compressorValue = document.getElementById("compressor-amount-value");
        const distortionRange = document.getElementById("distortion-amount");
        const distortionValue = document.getElementById("distortion-amount-value");
        const tranceGateEnabledToggle = document.getElementById("trance-gate-enabled");
        const tranceGateRhythmHost = document.getElementById("trance-gate-rhythm");
        const tranceGateSection = document.getElementById("trance-gate-section");
        const qualityList = document.getElementById("sound-quality-list");
        const reverbRange = document.getElementById("reverb-room-size");
        const reverbValue = document.getElementById("reverb-room-size-value");
        const peakFill = document.getElementById("eq-peak-meter-fill");
        const peakClip = document.getElementById("eq-peak-meter-clip");
        if (!toggle || !panel || !slidersHost || !resetBtn || !bassBtn || !crystalBtn || !randomBtn || !resetAllBtn || !speedRange || !speedValue || !speedPresetHost || !pan8dDepthRange || !pan8dDepthValue || !pan8dRateRange || !pan8dRateValue || !mufflerEnabledToggle || !mufflerCutoffRange || !mufflerCutoffValue || !compressorRange || !compressorValue || !distortionRange || !distortionValue || !tranceGateEnabledToggle || !tranceGateRhythmHost || !tranceGateSection || !qualityList || !reverbRange || !reverbValue || !peakFill || !peakClip) return;
        if (openBtn.dataset.aindexEqUiBound === "1") return;
        openBtn.dataset.aindexEqUiBound = "1";

        eqSettings = loadEqSettings();
        reverbRoomSize = loadReverbRoomSize();
        ({ depth: pan8dDepth, rate: pan8dRate } = loadPan8d());
        ({ enabled: mufflerEnabled, cutoff: mufflerCutoff } = loadMuffler());
        compressorAmount = loadCompressorAmount();
        distortionAmount = loadDistortionAmount();
        ({ enabled: tranceGateEnabled, rhythm: tranceGateRhythm } = loadTranceGate());
        qualityProfile = loadQualityProfile();
        slidersHost.innerHTML = "";
        const sliderEls = [];
        const energyEls = [];

        EQ_FREQUENCIES.forEach((freq, idx) => {
            const band = document.createElement("div");
            band.className = "eq-band";

            const valueLabel = document.createElement("span");
            valueLabel.className = "eq-band-value";

            const slider = document.createElement("input");
            slider.type = "range";
            slider.min = "-12";
            slider.max = "12";
            slider.step = "0.1";
            slider.value = String(eqSettings.bands[idx]);

            const freqLabel = document.createElement("span");
            freqLabel.className = "eq-band-label";
            freqLabel.textContent = formatEqFreq(freq);

            const energy = document.createElement("span");
            energy.className = "eq-band-energy";
            energy.style.setProperty("--eq-energy", "0%");

            const updateBand = () => {
                const v = Number(slider.value);
                eqSettings.bands[idx] = Number.isFinite(v) ? Math.max(-12, Math.min(12, v)) : 0;
                valueLabel.textContent = `${eqSettings.bands[idx].toFixed(1)}dB`;
                applyEqToAudioGraph();
                saveEqSettings();
            };

            slider.addEventListener("input", updateBand);
            slider.addEventListener("change", updateBand);

            valueLabel.textContent = `${eqSettings.bands[idx].toFixed(1)}dB`;
            band.appendChild(energy);
            band.appendChild(valueLabel);
            band.appendChild(slider);
            band.appendChild(freqLabel);
            slidersHost.appendChild(band);
            sliderEls.push(slider);
            energyEls.push(energy);
        });

        const syncPanel = () => {
            toggle.checked = eqSettings.enabled;
            panel.classList.toggle("is-disabled", !eqSettings.enabled);
        };

        function normalizePlaybackRate(value) {
            const num = Number(value);
            if (!Number.isFinite(num)) return 1;
            return Math.max(0.1, Math.min(5, num));
        }

        function setPlaybackRate(nextRate) {
            playbackRate = normalizePlaybackRate(nextRate);
            audioElement.playbackRate = playbackRate;
            speedRange.value = String(playbackRate);
            speedValue.textContent = `${playbackRate.toFixed(2)}x`;
            speedPresetHost.querySelectorAll(".speed-preset-btn").forEach((btn) => {
                const speed = normalizePlaybackRate(btn.dataset.speed);
                btn.classList.toggle("is-active", Math.abs(speed - playbackRate) < 0.01);
            });
        }

        const applyPreset = (bands) => {
            eqSettings.bands = normalizeEqSettings({ enabled: eqSettings.enabled, bands }).bands;
            sliderEls.forEach((slider, idx) => {
                slider.value = String(eqSettings.bands[idx]);
                const valueLabel = slider.parentElement ? slider.parentElement.querySelector(".eq-band-value") : null;
                if (valueLabel) valueLabel.textContent = `${eqSettings.bands[idx].toFixed(1)}dB`;
            });
            applyEqToAudioGraph();
            saveEqSettings();
        };

        const applyRandomPreset = () => {
            const randomBands = EQ_FREQUENCIES.map(() => {
                const v = (Math.random() * 24) - 12;
                return Number(v.toFixed(1));
            });
            applyPreset(randomBands);
        };

        const setReverbRoom = (value) => {
            const v = Number(value);
            reverbRoomSize = Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0;
            reverbRange.value = String(reverbRoomSize);
            reverbValue.textContent = `${Math.round(reverbRoomSize * 100)}%`;
            applyEqToAudioGraph();
            saveReverbRoomSize();
        };

        const setPan8dDepth = (value) => {
            const v = Number(value);
            pan8dDepth = Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0;
            pan8dDepthRange.value = String(pan8dDepth);
            pan8dDepthValue.textContent = `${Math.round(pan8dDepth * 100)}%`;
            applyEqToAudioGraph();
            savePan8d();
        };

        const setPan8dRate = (value) => {
            const v = Number(value);
            pan8dRate = Number.isFinite(v) ? Math.max(0.02, Math.min(1.2, v)) : 0.18;
            pan8dRateRange.value = String(pan8dRate);
            pan8dRateValue.textContent = `${pan8dRate.toFixed(2)}Hz`;
            applyEqToAudioGraph();
            savePan8d();
        };

        const setMufflerEnabled = (next) => {
            mufflerEnabled = Boolean(next);
            mufflerEnabledToggle.checked = mufflerEnabled;
            applyEqToAudioGraph();
            saveMuffler();
        };

        const setMufflerCutoff = (value) => {
            const v = Number(value);
            mufflerCutoff = Number.isFinite(v) ? Math.max(200, Math.min(5000, v)) : 500;
            mufflerCutoffRange.value = String(mufflerCutoff);
            mufflerCutoffValue.textContent = `${Math.round(mufflerCutoff)}Hz`;
            applyEqToAudioGraph();
            saveMuffler();
        };

        const setCompressorAmount = (value) => {
            const v = Number(value);
            compressorAmount = Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0;
            compressorRange.value = String(compressorAmount);
            compressorValue.textContent = `${Math.round(compressorAmount * 100)}%`;
            applyEqToAudioGraph();
            saveCompressorAmount();
        };

        const setDistortionAmount = (value) => {
            const v = Number(value);
            distortionAmount = Number.isFinite(v) ? Math.max(0, Math.min(100, v)) : 0;
            distortionRange.value = String(Math.round(distortionAmount));
            distortionValue.textContent = `${Math.round(distortionAmount)}%`;
            applyEqToAudioGraph();
            saveDistortionAmount();
            const isShake = distortionAmount > 80;
            document.body.classList.toggle("fx-distortion-shake", isShake);
            const amp = isShake ? (0.35 + ((distortionAmount - 80) / 20) * 1.45) : 0;
            document.body.style.setProperty("--dist-shake-amp", `${amp.toFixed(2)}px`);
        };

        const setTranceGateEnabled = (next) => {
            tranceGateEnabled = Boolean(next);
            tranceGateEnabledToggle.checked = tranceGateEnabled;
            applyEqToAudioGraph();
            saveTranceGate();
        };

        const setTranceGateRhythm = (mode) => {
            tranceGateRhythm = ["1/2", "1/4", "1/8", "1/16", "1/32", "1/64", "1/128", "1/256"].includes(mode) ? mode : "1/8";
            tranceGateRhythmHost.querySelectorAll("[data-gate-rhythm]").forEach((btn) => {
                btn.classList.toggle("is-active", btn.dataset.gateRhythm === tranceGateRhythm);
            });
            applyEqToAudioGraph();
            saveTranceGate();
        };

        const syncQualityUi = () => {
            qualityList.querySelectorAll(".sound-quality-item").forEach((item) => {
                const isCurrent = item.dataset.quality === qualityProfile;
                item.classList.toggle("is-active", isCurrent);
                item.setAttribute("aria-checked", isCurrent ? "true" : "false");
            });
        };

        const applyQualityProfile = (profile) => {
            qualityProfile = normalizeQuality(profile);
            if (qualityProfile === "excellent") {
                setMufflerEnabled(false);
                setMufflerCutoff(5000);
                setCompressorAmount(0.08);
                setDistortionAmount(8);
                setTranceGateEnabled(false);
                setTranceGateRhythm("1/8");
                setPan8dDepth(0.25);
                setPan8dRate(0.24);
                setReverbRoom(0.16);
            } else if (qualityProfile === "economy") {
                setMufflerEnabled(true);
                setMufflerCutoff(1200);
                setCompressorAmount(0.2);
                setDistortionAmount(4);
                setTranceGateEnabled(false);
                setTranceGateRhythm("1/8");
                setPan8dDepth(0.05);
                setPan8dRate(0.1);
                setReverbRoom(0);
            } else {
                setMufflerEnabled(false);
                setMufflerCutoff(500);
                setCompressorAmount(0.04);
                setDistortionAmount(0);
                setTranceGateEnabled(false);
                setTranceGateRhythm("1/8");
                setPan8dDepth(0.12);
                setPan8dRate(0.18);
                setReverbRoom(0.04);
            }
            syncQualityUi();
            saveQualityProfile();
        };

        const resetAll = () => {
            eqSettings.enabled = false;
            syncPanel();
            applyPreset(EQ_PRESETS.reset);
            setPlaybackRate(1);
            applyQualityProfile("optimal");
        };

        toggle.addEventListener("change", () => {
            eqSettings.enabled = toggle.checked;
            syncPanel();
            applyEqToAudioGraph();
            saveEqSettings();
        });
        resetBtn.addEventListener("click", () => applyPreset(EQ_PRESETS.reset));
        bassBtn.addEventListener("click", () => applyPreset(EQ_PRESETS.bassBoost));
        crystalBtn.addEventListener("click", () => applyPreset(EQ_PRESETS.crystal));
        randomBtn.addEventListener("click", applyRandomPreset);
        resetAllBtn.addEventListener("click", resetAll);
        speedRange.addEventListener("input", () => setPlaybackRate(speedRange.value));
        pan8dDepthRange.addEventListener("input", () => setPan8dDepth(pan8dDepthRange.value));
        pan8dRateRange.addEventListener("input", () => setPan8dRate(pan8dRateRange.value));
        mufflerEnabledToggle.addEventListener("change", () => setMufflerEnabled(mufflerEnabledToggle.checked));
        mufflerCutoffRange.addEventListener("input", () => setMufflerCutoff(mufflerCutoffRange.value));
        compressorRange.addEventListener("input", () => setCompressorAmount(compressorRange.value));
        distortionRange.addEventListener("input", () => setDistortionAmount(distortionRange.value));
        tranceGateEnabledToggle.addEventListener("change", () => setTranceGateEnabled(tranceGateEnabledToggle.checked));
        reverbRange.addEventListener("input", () => setReverbRoom(reverbRange.value));
        speedPresetHost.addEventListener("click", (event) => {
            const btn = event.target.closest(".speed-preset-btn");
            if (!btn) return;
            setPlaybackRate(btn.dataset.speed);
        });
        qualityList.addEventListener("click", (event) => {
            const item = event.target.closest(".sound-quality-item");
            if (!item) return;
            applyQualityProfile(item.dataset.quality);
        });
        tranceGateRhythmHost.addEventListener("click", (event) => {
            const btn = event.target.closest("[data-gate-rhythm]");
            if (!btn) return;
            setTranceGateRhythm(btn.dataset.gateRhythm);
        });

        const openModal = () => {
            modal.classList.add("is-open");
            modal.setAttribute("aria-hidden", "false");
        };
        const closeModal = () => {
            modal.classList.remove("is-open");
            modal.setAttribute("aria-hidden", "true");
        };
        openBtn.addEventListener("click", openModal);
        if (closeBtn) closeBtn.addEventListener("click", closeModal);
        if (closeOverlay) closeOverlay.addEventListener("click", closeModal);
        document.addEventListener("keydown", (event) => {
            if (event.key === "Escape" && modal.classList.contains("is-open")) closeModal();
        });

        syncPanel();
        applyEqToAudioGraph();
        setPlaybackRate(1);
        setReverbRoom(reverbRoomSize);
        setPan8dDepth(pan8dDepth);
        setPan8dRate(pan8dRate);
        setMufflerEnabled(mufflerEnabled);
        setMufflerCutoff(mufflerCutoff);
        setCompressorAmount(compressorAmount);
        setDistortionAmount(distortionAmount);
        setTranceGateEnabled(tranceGateEnabled);
        setTranceGateRhythm(tranceGateRhythm);
        applyQualityProfile(qualityProfile);

        window.addEventListener("aindex:audio-spectrum", (event) => {
            const detail = event.detail || {};
            const peak = Number(detail.peak || 0);
            const pct = Math.round(Math.max(0, Math.min(1, peak)) * 100);
            peakFill.style.width = `${pct}%`;
            peakClip.classList.toggle("is-hot", peak > 0.94);
            const bands = Array.isArray(detail.eqBands) ? detail.eqBands : [];
            energyEls.forEach((el, idx) => {
                const v = Number(bands[idx] || 0);
                const val = Math.max(0, Math.min(1, v));
                el.style.setProperty("--eq-energy", `${Math.round(val * 100)}%`);
            });
        });
        window.addEventListener("aindex:trance-gate-pulse", () => {
            if (!tranceGateEnabled) return;
            tranceGateSection.classList.remove("gate-pulse");
            void tranceGateSection.offsetWidth;
            tranceGateSection.classList.add("gate-pulse");
            setTimeout(() => tranceGateSection.classList.remove("gate-pulse"), 120);
        });
    }

    async function registerListen(trackId) {
        if (!Number.isFinite(trackId)) return;
        try {
            const response = await fetch(`/music/listen/${trackId}`, { method: "POST", headers: { "X-Requested-With": "XMLHttpRequest" } });
            if (!response.ok) return;
            const data = await response.json();
            const listenLabels = Array.from(document.querySelectorAll(`[data-listens-for="${trackId}"]`));
            const listensText = window.aindexI18n
                ? window.aindexI18n.t("track.listens", { count: data.listens })
                : `${data.listens} прослушиваний`;
            listenLabels.forEach((label) => {
                label.textContent = listensText;
            });
        } catch (error) {
            console.error("Ошибка учета прослушивания:", error);
        }
    }

    // Синхронизирует иконку центральной кнопки play/pause с текущим состоянием.
    function updatePlayButton() {
        playButton.innerHTML = state.isPlaying
            ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5A1.5 1.5 0 0 1 8.5 6v12A1.5 1.5 0 0 1 7 19.5 1.5 1.5 0 0 1 5.5 18V6A1.5 1.5 0 0 1 7 4.5zm10 0A1.5 1.5 0 0 1 18.5 6v12A1.5 1.5 0 0 1 17 19.5 1.5 1.5 0 0 1 15.5 18V6A1.5 1.5 0 0 1 17 4.5z"/></svg>'
            : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.2a1 1 0 0 1 1.52-.85l10.33 6.8a1 1 0 0 1 0 1.7l-10.33 6.8A1 1 0 0 1 8 18.8z"/></svg>';
        syncTrackPlayButtons();
    }

    function updateRepeatButton() {
        if (!repeatTrackButton) return;
        repeatTrackButton.classList.toggle("is-active", repeatOne);
        repeatTrackButton.setAttribute("aria-pressed", repeatOne ? "true" : "false");
        const tOn = window.aindexI18n ? window.aindexI18n.t("player.repeatOn") : "Повтор: включен";
        const tOff = window.aindexI18n ? window.aindexI18n.t("player.repeatOff") : "Повтор: выключен";
        repeatTrackButton.title = repeatOne ? tOn : tOff;
        const tRep = window.aindexI18n ? window.aindexI18n.t("player.repeat") : "Повтор трека";
        repeatTrackButton.setAttribute("aria-label", tRep);
    }

    function syncTrackPlayButtons() {
        const playingTrackId = resyncCurrentIndexFromAudioSrc();
        const loadedUrl = String(audioElement.currentSrc || audioElement.src || "").trim();
        const audioIsAudible = Boolean(loadedUrl) && !audioElement.paused;
        const trackButtons = Array.from(document.querySelectorAll(".play-track-btn"));
        trackButtons.forEach((button) => {
            const buttonTrackId = Number(button.dataset.trackId);
            const label = button.querySelector(".track-play-label");
            const isCurrent =
                Number.isFinite(playingTrackId) &&
                playingTrackId > 0 &&
                Number.isFinite(buttonTrackId) &&
                buttonTrackId === playingTrackId;
            /* Нельзя брать state.isPlaying: это «звук идёт», а не «эта кнопка = тот же src» — иначе пауза на чужой странице трека. */
            const shouldPause = isCurrent && audioIsAudible;
            const tPause = window.aindexI18n ? window.aindexI18n.t("track.pause") : "Пауза";
            const tListen = window.aindexI18n ? window.aindexI18n.t("track.listen") : "Слушать";
            const text = shouldPause ? tPause : tListen;
            if (label) label.textContent = text;
            else button.textContent = text;
            button.classList.toggle("is-playing", shouldPause);
        });
    }

    function updateVolumeIcon(volumeValue) {
        if (!volumeHighIcon || !volumeLowIcon || !volumeMuteIcon) return;
        volumeHighIcon.hidden = true;
        volumeLowIcon.hidden = true;
        volumeMuteIcon.hidden = true;

        if (volumeValue <= 0.001) {
            volumeMuteIcon.hidden = false;
        } else if (volumeValue <= 0.45) {
            volumeLowIcon.hidden = false;
        } else {
            volumeHighIcon.hidden = false;
        }
    }

    // Загружает и запускает текущий трек из очереди state.queue.
    // Если трек уже выбран, src не переназначается повторно.
    function playCurrentTrack(options) {
        const opts = options && typeof options === "object" ? options : {};
        const track = state.queue[state.currentIndex];
        if (!track) return;

        if (audioElement.src !== track.streamUrl) audioElement.src = track.streamUrl;
        updatePlayerMeta(track);
        if (!opts.skipRegisterListen) registerListen(track.id);

        audioElement.play().then(() => {
            state.isPlaying = true;
            updatePlayButton();
            emitTrackStarted(track);
            emitPlayerState();
        }).catch((error) => {
            console.error("Ошибка воспроизведения:", error);
            state.isPlaying = false;
            updatePlayButton();
            emitPlayerState();
        });
    }

    // Переключает воспроизведение: запускает/ставит на паузу.
    // Если еще ничего не выбрано, стартует первый трек из очереди.
    function togglePlay() {
        if (state.currentIndex < 0 && state.queue.length > 0) {
            state.currentIndex = 0;
            playCurrentTrack();
            return;
        }
        if (audioElement.paused) {
            audioElement
                .play()
                .then(() => {
                    resyncCurrentIndexFromAudioSrc();
                    state.isPlaying = true;
                    const t = state.currentIndex >= 0 ? state.queue[state.currentIndex] : null;
                    if (t) emitTrackStarted(t);
                    updatePlayButton();
                    emitPlayerState();
                })
                .catch((error) => {
                    console.error("Ошибка воспроизведения (toggle):", error);
                    state.isPlaying = false;
                    updatePlayButton();
                    emitPlayerState();
                });
            return;
        }
        audioElement.pause();
        state.isPlaying = false;
        updatePlayButton();
        emitPlayerState();
    }

    function queueAdvanceToNextTrack() {
        if (repeatOne || audioElement.loop) return;
        if (!state.queue.length) return;
        if (trackEndAdvanceQueued) return;
        trackEndAdvanceQueued = true;
        queueMicrotask(() => {
            trackEndAdvanceQueued = false;
            nextTrack();
        });
    }

    // Переходит на следующий трек по кругу.
    function nextTrack() {
        if (!state.queue.length) return;
        const atLast = state.currentIndex >= state.queue.length - 1;
        if (atLast && !queueLoopEnabled) {
            state.isPlaying = false;
            updatePlayButton();
            emitPlayerState();
            syncTrackPlayButtons();
            return;
        }
        state.currentIndex = atLast ? 0 : (state.currentIndex + 1);
        playCurrentTrack();
    }

    // Переходит на предыдущий трек по кругу.
    function prevTrack() {
        if (!state.queue.length) return;
        state.currentIndex = (state.currentIndex - 1 + state.queue.length) % state.queue.length;
        playCurrentTrack();
    }

    // Находит все кнопки запуска треков, строит очередь и вешает обработчики.
    function bindTrackButtons() {
        const buttons = Array.from(document.querySelectorAll(".play-track-btn"));
        if (!buttons.length) {
            syncTrackPlayButtons();
            return;
        }

        const hasSrc = Boolean(String(audioElement.src || "").trim());
        const hasSession =
            state.currentIndex >= 0 &&
            state.queue.length > 0 &&
            hasSrc;
        const ct = Number(audioElement.currentTime || 0);
        /* Не опираться только на paused; при «Назад» в первые доли секунды currentTime может быть очень мал. */
        const preserveQueue =
            hasSession &&
            (!audioElement.paused ||
                (Number.isFinite(ct) && ct > 0) ||
                Boolean(state.isPlaying));

        if (!preserveQueue) {
            state.queue = buttons.map(readTrack);
            state.currentIndex = -1;
        }

        resyncCurrentIndexFromAudioSrc();

        buttons.forEach((button) => {
            if (button.dataset.aindexPlayBound === "1") return;
            button.dataset.aindexPlayBound = "1";
            button.addEventListener("click", () => {
                const tid = Number(button.dataset.trackId);
                let idx = state.queue.findIndex((t) => Number(t.id) === tid);
                if (idx < 0) {
                    const fresh = readTrack(button);
                    state.queue = [fresh, ...state.queue.filter((t) => Number(t.id) !== tid)];
                    idx = 0;
                }
                const selectedTrack = state.queue[idx];
                const selectedTrackId = selectedTrack ? Number(selectedTrack.id) : null;
                const currentTrack = state.currentIndex >= 0 ? state.queue[state.currentIndex] : null;
                const currentTrackId = currentTrack ? Number(currentTrack.id) : null;
                if (currentTrackId && selectedTrackId === currentTrackId) {
                    togglePlay();
                    return;
                }
                state.currentIndex = idx;
                playCurrentTrack();
            });
        });
        syncTrackPlayButtons();
    }

    async function playWaveTrack() {
        const waveButton = document.getElementById("wave-play-button");
        const waveLabel = document.getElementById("wave-track-label");
        if (!waveButton) return;
        if (waveButton.dataset.aindexWaveBound === "1") return;
        waveButton.dataset.aindexWaveBound = "1";

        waveButton.addEventListener("click", async () => {
            try {
                waveButton.disabled = true;
                if (waveLabel) {
                    waveLabel.removeAttribute("data-i18n");
                    waveLabel.textContent = window.aindexI18n ? window.aindexI18n.t("wave.searching") : "Ищем случайный трек...";
                }
                const response = await fetch("/music/random");
                const data = await response.json();
                if (!response.ok) {
                    throw new Error(data.error || "Случайный трек недоступен");
                }

                const tUn = window.aindexI18n ? window.aindexI18n.t("track.untitled") : "Без названия";
                const tArt = window.aindexI18n ? window.aindexI18n.t("track.unknownArtist") : "Неизвестный исполнитель";
                const track = {
                    id: Number(data.id),
                    title: data.title || tUn,
                    artist: data.artist || tArt,
                    streamUrl: data.stream_url,
                    coverUrl: data.cover_url,
                };
                state.queue = [track, ...state.queue.filter((item) => item.id !== track.id)];
                state.currentIndex = 0;
                playCurrentTrack();
                if (waveLabel) {
                    waveLabel.removeAttribute("data-i18n");
                    waveLabel.dataset.waveDynamic = "1";
                    waveLabel.textContent = `${track.artist} — ${track.title}`;
                }
            } catch (error) {
                console.error(error);
                if (waveLabel) {
                    waveLabel.textContent = window.aindexI18n ? window.aindexI18n.t("wave.error") : "Не удалось загрузить случайный трек.";
                    delete waveLabel.dataset.waveDynamic;
                    waveLabel.setAttribute("data-i18n", "wave.subtitle");
                }
                setTimeout(() => {
                    if (waveLabel) {
                        waveLabel.removeAttribute("data-i18n");
                        waveLabel.textContent = window.aindexI18n ? window.aindexI18n.t("wave.subtitle") : "Запусти персональный случайный трек из базы.";
                        waveLabel.setAttribute("data-i18n", "wave.subtitle");
                    }
                }, 2200);
            } finally {
                waveButton.disabled = false;
            }
        });
    }

    /** Всплеск «частиц» при постановке лайка (dreamcore). */
    function spawnLikeBurst(button) {
        if (!button || document.body.classList.contains("reduced-motion-ui")) return;
        const host = button.closest(".track-card") || button.closest(".track-stage") || button.closest("main") || document.body;
        const br = button.getBoundingClientRect();
        const cr = host.getBoundingClientRect();
        const burst = document.createElement("div");
        burst.className = "like-burst";
        burst.setAttribute("aria-hidden", "true");
        burst.style.left = `${br.left - cr.left + br.width / 2}px`;
        burst.style.top = `${br.top - cr.top + br.height / 2}px`;
        const count = 14;
        for (let i = 0; i < count; i += 1) {
            const s = document.createElement("span");
            const angle = (Math.PI * 2 * i) / count + Math.random() * 0.45;
            const dist = 28 + Math.random() * 40;
            s.style.setProperty("--dx", `${Math.cos(angle) * dist}px`);
            s.style.setProperty("--dy", `${Math.sin(angle) * dist}px`);
            s.style.animationDelay = `${i * 0.015}s`;
            burst.appendChild(s);
        }
        if (host === document.body) {
            burst.style.position = "fixed";
            burst.style.left = `${br.left + br.width / 2}px`;
            burst.style.top = `${br.top + br.height / 2}px`;
        }
        host.appendChild(burst);
        setTimeout(() => burst.remove(), 780);
    }

    // Подключает обработчики лайков с AJAX-запросом без перезагрузки страницы.
    // UI-кнопки и счетчик лайков обновляются сразу после ответа сервера.
    function bindLikeButtons() {
        const likeButtons = Array.from(document.querySelectorAll(".like-btn"));
        function applyLikeState(trackId, liked, likesCount) {
            const scopedButtons = Array.from(document.querySelectorAll(`.like-btn[data-track-id="${trackId}"]`));
            scopedButtons.forEach((item) => {
                item.dataset.liked = liked ? "true" : "false";
                item.classList.toggle("btn-danger", liked);
                item.classList.toggle("btn-outline-danger", !liked);
                const icon = item.querySelector(".like-btn-icon");
                const text = item.querySelector(".like-btn-text");
                const likeIconOn = item.querySelector(".like-icon-on");
                const likeIconOff = item.querySelector(".like-icon-off");
                if (likeIconOn) likeIconOn.hidden = liked;
                if (likeIconOff) likeIconOff.hidden = !liked;
                if (icon && !likeIconOn && !likeIconOff) icon.textContent = liked ? "💔" : "❤";
                if (text) text.textContent = liked ? "Дизлайк" : "Лайк";
                if (!icon && !text) item.textContent = liked ? "Дизлайк" : "Лайк";
            });

            if (Number.isFinite(likesCount)) {
                const likeCounters = Array.from(document.querySelectorAll(`[data-likes-count-for="${trackId}"]`));
                likeCounters.forEach((counter) => {
                    counter.textContent = String(likesCount);
                });
            }
        }

        likeButtons.forEach((button) => {
            if (button.dataset.aindexLikeBound === "1") return;
            button.dataset.aindexLikeBound = "1";
            button.addEventListener("click", async () => {
                const trackId = button.dataset.trackId;
                const wasLiked = button.dataset.liked === "true";
                try {
                    const response = await fetch(`/music/like/${trackId}`, { method: "POST", headers: { "X-Requested-With": "XMLHttpRequest" } });
                    if (!response.ok) throw new Error("Like request failed");
                    const data = await response.json();
                    const nowLiked = Boolean(data.liked);
                    applyLikeState(trackId, nowLiked, Number(data.likes_count));
                    if (nowLiked && !wasLiked) spawnLikeBurst(button);
                } catch (error) {
                    console.error(error);
                }
            });
        });
    }

    // Подключает базовые элементы управления плеером:
    // кнопки, громкость, прогресс-бар и события самого audio.
    function bindControls() {
        if (!playButton || playButton.dataset.aindexControlsBound === "1") return;
        playButton.dataset.aindexControlsBound = "1";
        playButton.addEventListener("click", togglePlay);
        nextButton.addEventListener("click", nextTrack);
        prevButton.addEventListener("click", prevTrack);
        if (repeatTrackButton) {
            repeatTrackButton.addEventListener("click", () => {
                repeatOne = !repeatOne;
                audioElement.loop = repeatOne;
                updateRepeatButton();
            });
        }

        volumeSlider.addEventListener("input", (event) => {
            audioElement.volume = Number(event.target.value);
            updateVolumeIcon(audioElement.volume);
            emitPlayerState();
        });

        if (volumeToggleButton) {
            volumeToggleButton.addEventListener("click", () => {
                if (audioElement.volume > 0.001) {
                    volumeSlider.dataset.lastVolume = String(audioElement.volume);
                    audioElement.volume = 0;
                    volumeSlider.value = "0";
                } else {
                    const lastVolume = Number(volumeSlider.dataset.lastVolume || "0.7");
                    const restoredVolume = Number.isFinite(lastVolume) && lastVolume > 0 ? lastVolume : 0.7;
                    audioElement.volume = restoredVolume;
                    volumeSlider.value = String(restoredVolume);
                }
                updateVolumeIcon(audioElement.volume);
                emitPlayerState();
            });
        }

        progressBar.addEventListener("input", (event) => {
            if (!audioElement.duration) return;
            audioElement.currentTime = (Number(event.target.value) / 100) * audioElement.duration;
        });

        audioElement.addEventListener("timeupdate", () => {
            const dur = audioElement.duration;
            const percent = dur ? (audioElement.currentTime / dur) * 100 : 0;
            progressBar.value = String(percent || 0);
            currentTimeLabel.textContent = formatTime(audioElement.currentTime);
            emitPlayerState();
            if (document.activeElement === progressBar) return;
            if (
                !repeatOne &&
                !audioElement.loop &&
                Number.isFinite(dur) &&
                dur > 0.8 &&
                audioElement.currentTime > 0.4 &&
                audioElement.currentTime >= dur - NEAR_END_EPS_SEC
            ) {
                queueAdvanceToNextTrack();
            }
        });

        audioElement.addEventListener("loadedmetadata", () => {
            durationTimeLabel.textContent = formatTime(audioElement.duration);
            emitPlayerState();
        });

        audioElement.addEventListener("play", () => {
            state.isPlaying = true;
            updatePlayButton();
            emitPlayerState();
        });

        audioElement.addEventListener("pause", () => {
            state.isPlaying = false;
            updatePlayButton();
            emitPlayerState();
        });

        audioElement.addEventListener("ended", () => {
            queueAdvanceToNextTrack();
            emitPlayerState();
        });
    }

    /** Синхронизирует подписи и кнопки футера с реальным состоянием audio (после Turbo / смены языка). */
    function syncPlayerChromeFromAudio() {
        const playingId = resyncCurrentIndexFromAudioSrc();
        const hasSrc = Boolean(String(audioElement.currentSrc || audioElement.src || "").trim());
        let cur = null;
        if (playingId != null && state.currentIndex >= 0 && state.queue[state.currentIndex]) {
            const row = state.queue[state.currentIndex];
            if (Number(row.id) === playingId) cur = row;
        }
        if (cur && hasSrc) {
            updatePlayerMeta(cur);
        } else if (!hasSrc) {
            setPlayerIdleMeta();
        } else if (audioElement.paused && state.currentIndex < 0) {
            setPlayerIdleMeta();
        }
        /* Реальное воспроизведение: не привязываем к cur — трек может не попасть в DOM-очередь, но звук идёт. */
        state.isPlaying = Boolean(hasSrc && !audioElement.paused);
        if (currentTimeLabel) currentTimeLabel.textContent = formatTime(audioElement.currentTime || 0);
        const dur = audioElement.duration;
        if (durationTimeLabel && Number.isFinite(dur) && dur > 0) {
            durationTimeLabel.textContent = formatTime(dur);
        }
        if (progressBar && Number.isFinite(dur) && dur > 0) {
            const pct = Math.min(100, Math.max(0, ((audioElement.currentTime || 0) / dur) * 100));
            progressBar.value = String(pct);
        }
        updatePlayButton();
        emitPlayerState();
        syncTrackPlayButtons();
    }

    /** Привязка к DOM новой страницы (Turbo Drive) + один раз восстановление из sessionStorage после полной перезагрузки. */
    function attachTurboPage() {
        bindTrackButtons();
        if (!window.__AINX_RESUME_APPLIED__) {
            window.__AINX_RESUME_APPLIED__ = true;
            tryRestorePlayerResumeFromSession();
        }
        playWaveTrack();
        bindLikeButtons();
        document.body.classList.toggle("track-page-active", Boolean(document.querySelector(".track-page-root")));
        document.body.classList.toggle("playlist-page-active", Boolean(document.querySelector(".playlist-page-root")));
        initEqualizerUI();
        syncPlayerChromeFromAudio();
        if (typeof window.__AINX_ULTRA_EFFECTS_RESYNC === "function") {
            window.__AINX_ULTRA_EFFECTS_RESYNC();
        }
    }

    // Начальная инициализация плеера: постоянный футер + Turbo — аудио не пересоздаётся между страницами.
    const savedDefaultVolume = (window.aindexSettings && window.aindexSettings.read)
        ? Number(window.aindexSettings.read().defaultVolume)
        : Number(volumeSlider.value || 0.7);
    const startVolume = Number.isFinite(savedDefaultVolume) ? Math.min(1, Math.max(0, savedDefaultVolume)) : 0.7;
    eqSettings = loadEqSettings();
    applyEqToAudioGraph();
    audioElement.volume = startVolume;
    volumeSlider.value = String(startVolume);
    updateVolumeIcon(audioElement.volume);
    updateRepeatButton();
    bindControls();
    document.addEventListener("turbo:load", attachTurboPage);
    /* BFCache: браузерный «Назад» может не дать turbo:load — перепривязываем DOM к тому же audio. */
    window.addEventListener("pageshow", (ev) => {
        if (ev.persisted) attachTurboPage();
    });
    attachTurboPage();

    window.addEventListener("aindex:audio-graph-ready", () => {
        if (eqSyncPending) applyEqToAudioGraph();
    });

    window.addEventListener("aindex:language", () => {
        resyncCurrentIndexFromAudioSrc();
        if (state.currentIndex >= 0) {
            const cur = state.queue[state.currentIndex];
            if (cur) {
                syncPlayerTrackPageLink(cur);
                if (coverImage) {
                    const tCover = window.aindexI18n ? window.aindexI18n.t("player.coverArtAlt") : "Обложка";
                    const safeTitle = (cur.title || "").trim();
                    coverImage.alt = safeTitle ? `${safeTitle} — ${tCover}` : tCover;
                }
            }
        }
        syncTrackPlayButtons();
        updateRepeatButton();
        document.querySelectorAll(".like-btn .like-btn-text").forEach((text) => {
            const btn = text.closest(".like-btn");
            if (!btn) return;
            const liked = btn.dataset.liked === "true";
            text.textContent = liked
                ? (window.aindexI18n ? window.aindexI18n.t("track.dislike") : "Дизлайк")
                : (window.aindexI18n ? window.aindexI18n.t("track.like") : "Лайк");
        });
        const waveLabel = document.getElementById("wave-track-label");
        const waveBtn = document.getElementById("wave-play-button");
        if (waveLabel && waveLabel.dataset.waveDynamic !== "1" && (!waveBtn || !waveBtn.disabled)) {
            waveLabel.setAttribute("data-i18n", "wave.subtitle");
        }
        syncPlayerChromeFromAudio();
    });
    window.addEventListener("aindex:settings-applied", (event) => {
        const settings = event.detail || {};
        if (settings.adaptivePalette !== false && state.currentIndex >= 0 && state.queue[state.currentIndex]) {
            applyAdaptiveAccentFromCover(state.queue[state.currentIndex].coverUrl);
        }
    });

    window.aindexPlayer = {
        loadQueue(tracks, startIndex = 0, options = {}) {
            if (!Array.isArray(tracks) || !tracks.length) return;
            const normalized = tracks
                .map((item) => ({
                    id: Number(item.id),
                    title: item.title || "",
                    artist: item.artist || "",
                    streamUrl: item.stream_url || item.streamUrl || "",
                    coverUrl: item.cover_url || item.coverUrl || "https://placehold.co/64x64/181818/ffffff?text=%E2%99%AB",
                }))
                .filter((item) => item.streamUrl);
            if (!normalized.length) return;
            state.queue = normalized;
            state.currentIndex = Math.min(Math.max(0, startIndex), normalized.length - 1);
            if (Object.prototype.hasOwnProperty.call(options, "loopQueue")) {
                queueLoopEnabled = Boolean(options.loopQueue);
                emitQueueLoopState();
            }
            playCurrentTrack();
            syncTrackPlayButtons();
            updatePlayButton();
        },
        setQueueLoop(enabled) {
            queueLoopEnabled = Boolean(enabled);
            emitQueueLoopState();
        },
        getQueueLoop() {
            return Boolean(queueLoopEnabled);
        },
    };
})();

