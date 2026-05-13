(function initAppSettings() {
    const STORAGE_KEY = "aindex.settings.v1";

    function normalizeAccentHex(hex) {
        let h = String(hex || "").trim();
        if (!h.startsWith("#")) h = `#${h}`;
        if (/^#[0-9a-f]{3}$/i.test(h)) {
            const a = h[1];
            const b = h[2];
            const c = h[3];
            h = `#${a}${a}${b}${b}${c}${c}`;
        }
        if (!/^#[0-9a-f]{6}$/i.test(h)) return null;
        return h.toLowerCase();
    }

    function hexToRgbTuple(hex) {
        const h = normalizeAccentHex(hex);
        if (!h) return null;
        const n = parseInt(h.slice(1), 16);
        return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    }

    /** Значение `getComputedStyle(...).getPropertyValue("--accent")`: `#hex` или `rgb()` / `rgb r g b` */
    function computedAccentToHex(styleValue) {
        const v = String(styleValue || "").trim();
        if (!v) return null;
        if (v.startsWith("#")) return normalizeAccentHex(v);
        let m = v.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
        if (!m) {
            m = v.match(/^rgba?\(\s*(\d+)\s+(\d+)\s+(\d+)(?:\s*\/|\s*\)|\s*,)/i);
        }
        if (!m) return null;
        const r = Number(m[1]);
        const g = Number(m[2]);
        const b = Number(m[3]);
        if ([r, g, b].some((n) => Number.isNaN(n))) return null;
        return `#${[r, g, b].map((x) => Math.max(0, Math.min(255, x)).toString(16).padStart(2, "0")).join("")}`;
    }

    function isCustomAccentEnabled(raw) {
        if (raw === true || raw === 1 || raw === "1") return true;
        if (raw === false || raw === 0 || raw == null || raw === "") return false;
        if (raw === "true") return true;
        if (raw === "false") return false;
        return false;
    }

    function setAccentOnRoots(hexNorm, r, g, b) {
        const rgbStr = `${r}, ${g}, ${b}`;
        document.documentElement.style.setProperty("--accent", hexNorm);
        document.documentElement.style.setProperty("--accent-rgb", rgbStr);
        document.body.style.setProperty("--accent", hexNorm);
        document.body.style.setProperty("--accent-rgb", rgbStr);
    }

    function clearAccentFromRoots() {
        document.documentElement.style.removeProperty("--accent");
        document.documentElement.style.removeProperty("--accent-rgb");
        document.body.style.removeProperty("--accent");
        document.body.style.removeProperty("--accent-rgb");
    }

    function rgbToHsl(r, g, b) {
        r /= 255;
        g /= 255;
        b /= 255;
        const max = Math.max(r, g, b);
        const min = Math.min(r, g, b);
        let h = 0;
        let s = 0;
        const l = (max + min) / 2;
        const d = max - min;
        if (d !== 0) {
            s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
            switch (max) {
                case r:
                    h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
                    break;
                case g:
                    h = ((b - r) / d + 2) / 6;
                    break;
                default:
                    h = ((r - g) / d + 4) / 6;
                    break;
            }
        }
        return { h, s, l };
    }

    function hslToRgb(h, s, l) {
        const hue2rgb = (p, q, t) => {
            let tt = t;
            if (tt < 0) tt += 1;
            if (tt > 1) tt -= 1;
            if (tt < 1 / 6) return p + (q - p) * 6 * tt;
            if (tt < 1 / 2) return q;
            if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
            return p;
        };
        let r;
        let g;
        let b;
        if (s === 0) {
            r = g = b = l;
        } else {
            const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
            const p = 2 * l - q;
            r = hue2rgb(p, q, h + 1 / 3);
            g = hue2rgb(p, q, h);
            b = hue2rgb(p, q, h - 1 / 3);
        }
        return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)];
    }

    function joinRgb(arr) {
        return `${arr[0]}, ${arr[1]}, ${arr[2]}`;
    }

    /** «Яндекс Music Wave» v1: агрессивный неон — магента/фиолет, лимонный жёлтый, электрический синий и cyan (как референс «волны»). */
    function applyYandexWavePalette() {
        const rootEl = document.documentElement;
        rootEl.style.setProperty("--tone-hot-rgb", "255, 244, 92");
        rootEl.style.setProperty("--tone-deep-rgb", "36, 8, 72");
        rootEl.style.setProperty("--tone-ice-rgb", "96, 255, 255");
        rootEl.style.setProperty("--tone-ice-deep-rgb", "48, 110, 255");
        rootEl.style.setProperty("--tone-muted-rgb", "210, 175, 255");
        rootEl.style.setProperty("--tone-mid-rgb", "92, 140, 255");
        rootEl.style.setProperty("--tone-shadow-rgb", "236, 72, 255");
    }

    /** Oppression: жёсткий монохром для частиц/orbs и прочих FX, завязанных на --tone-*. */
    function applyOppressionPalette() {
        const rootEl = document.documentElement;
        rootEl.style.setProperty("--tone-hot-rgb", "255, 255, 255");
        rootEl.style.setProperty("--tone-deep-rgb", "18, 18, 18");
        rootEl.style.setProperty("--tone-ice-rgb", "210, 210, 210");
        rootEl.style.setProperty("--tone-ice-deep-rgb", "120, 120, 120");
        rootEl.style.setProperty("--tone-muted-rgb", "140, 140, 140");
        rootEl.style.setProperty("--tone-mid-rgb", "180, 180, 180");
        rootEl.style.setProperty("--tone-shadow-rgb", "60, 60, 60");
    }

    /** Сопутствующие оттенки — читаем акцент с `body` (классы тем), пишем на `html` для всего документа */
    function applyHarmonyPalette() {
        const raw = getComputedStyle(document.body).getPropertyValue("--accent-rgb").trim();
        const parts = raw.split(",").map((p) => parseInt(p.trim(), 10));
        if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return;
        const [r0, g0, b0] = parts;
        let { h, s, l } = rgbToHsl(r0, g0, b0);
        const sUse = Math.max(s, 0.22);

        const hot = hslToRgb(h, Math.min(1, sUse * 1.08), Math.min(0.9, l * 0.42 + 0.4));
        const deep = hslToRgb(h, Math.min(1, sUse * 0.92), Math.max(0.06, l * 0.26));
        const altHue = (h + 0.05) % 1;
        const ice = hslToRgb(altHue, Math.min(1, sUse * 0.9), Math.min(0.74, l * 0.48 + 0.26));
        const iceDeep = hslToRgb(altHue, Math.min(0.88, sUse * 0.78), Math.max(0.09, l * 0.24));
        const muted = hslToRgb(h, 0.26, 0.58);
        const mid = hslToRgb(h, Math.min(0.52, sUse * 0.52), 0.46);
        const shadow = hslToRgb(h, Math.min(0.9, sUse * 0.96), Math.max(0.07, l * 0.2));

        const rootEl = document.documentElement;
        rootEl.style.setProperty("--tone-hot-rgb", joinRgb(hot));
        rootEl.style.setProperty("--tone-deep-rgb", joinRgb(deep));
        rootEl.style.setProperty("--tone-ice-rgb", joinRgb(ice));
        rootEl.style.setProperty("--tone-ice-deep-rgb", joinRgb(iceDeep));
        rootEl.style.setProperty("--tone-muted-rgb", joinRgb(muted));
        rootEl.style.setProperty("--tone-mid-rgb", joinRgb(mid));
        rootEl.style.setProperty("--tone-shadow-rgb", joinRgb(shadow));
    }

    const PRESET_THEME_IDS = [
        "yandex-wave",
        "illusionary",
        "oppression",
        "custom",
    ];

    const THEME_BODY_CLASSES = PRESET_THEME_IDS.map((id) => `theme-${id}`);

    const ALLOWED_LANGS = ["ru", "en", "es"];

    function normalizeLanguage(raw) {
        let v = String(raw || "").trim().toLowerCase();
        if (v === "sp" || v === "esp") v = "es";
        return ALLOWED_LANGS.includes(v) ? v : "ru";
    }

    const defaults = {
        compactUi: false,
        reducedMotion: false,
        defaultVolume: 0.7,
        trackOrbit: true,
        trackStrip: true,
        trackOscilloscope: false,
        dynamicParticles: true,
        adaptivePalette: true,
        accentTheme: "yandex-wave",
        useCustomAccent: false,
        customAccentHex: "#2ea6ff",
        panelOpacity: 0.82,
        trackToasts: true,
        smoothFxTransitions: true,
        language: "ru",
    };

    function normalizeStoredSettings(obj) {
        const o = { ...defaults, ...obj };
        o.language = normalizeLanguage(o.language);
        if (!PRESET_THEME_IDS.includes(o.accentTheme)) {
            o.accentTheme = "yandex-wave";
        }
        /* Источник истины — поле пресета в форме / JSON. Старый флаг useCustomAccent из старых сохранений
           не должен перебивать явный выбор «Oppression», «Wave» и т.д. при сохранении. */
        o.useCustomAccent = o.accentTheme === "custom";
        return o;
    }

    function readSettings() {
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            if (!raw) return { ...defaults };
            return normalizeStoredSettings(JSON.parse(raw));
        } catch (_) {
            return { ...defaults };
        }
    }

    function apply(settings) {
        const normalized = normalizeStoredSettings(settings);
        document.body.classList.toggle("compact-ui", Boolean(normalized.compactUi));
        document.body.classList.toggle("reduced-motion-ui", Boolean(normalized.reducedMotion));
        document.body.classList.toggle("hide-track-orbit", normalized.trackOrbit === false);
        document.body.classList.toggle("hide-track-strip", normalized.trackStrip === false);
        document.body.classList.toggle("hide-track-oscilloscope", normalized.trackOscilloscope !== true);
        document.body.classList.toggle("no-smooth-fx", normalized.smoothFxTransitions === false);
        document.body.classList.toggle("fx-dynamic-particles-off", normalized.dynamicParticles === false);
        document.body.classList.toggle("adaptive-palette-on", normalized.adaptivePalette !== false);
        const useCustom = normalized.accentTheme === "custom";

        document.body.classList.toggle("accent-custom-active", useCustom);
        THEME_BODY_CLASSES.forEach((cls) => document.body.classList.remove(cls));

        const hexNorm = normalizeAccentHex(normalized.customAccentHex || defaults.customAccentHex);
        const tuple = hexNorm ? hexToRgbTuple(hexNorm) : null;

        if (useCustom && tuple && hexNorm) {
            document.body.classList.add("theme-custom");
            const [r, g, b] = tuple;
            setAccentOnRoots(hexNorm, r, g, b);
        } else {
            clearAccentFromRoots();
            document.body.classList.add(`theme-${normalized.accentTheme}`);
        }

        const panelOpacity = Number(normalized.panelOpacity);
        const normalizedOpacity = Number.isFinite(panelOpacity) ? Math.max(0.4, Math.min(0.96, panelOpacity)) : defaults.panelOpacity;
        document.body.style.setProperty("--panel-opacity", normalizedOpacity.toFixed(2));
        if (normalized.accentTheme === "yandex-wave") {
            applyYandexWavePalette();
        } else if (normalized.accentTheme === "oppression") {
            applyOppressionPalette();
        } else {
            applyHarmonyPalette();
        }

        if (window.aindexI18n && typeof window.aindexI18n.applyLang === "function") {
            window.aindexI18n.applyLang(normalized.language);
        }
        window.dispatchEvent(new CustomEvent("aindex:settings-applied", { detail: normalized }));
    }

    function ensureToastHost() {
        let host = document.getElementById("aindex-toast-host");
        if (host) return host;
        host = document.createElement("div");
        host.id = "aindex-toast-host";
        host.className = "aindex-toast-host";
        document.body.appendChild(host);
        return host;
    }

    /** Универсальный тост (текст через textContent, без HTML). */
    function pushToast(strongText, spanText, options = {}) {
        const duration = Number.isFinite(options.duration) ? options.duration : 2800;
        const extraClass = String(options.className || "").trim();
        const host = ensureToastHost();
        const toast = document.createElement("div");
        toast.className = `aindex-toast${extraClass ? ` ${extraClass}` : ""}`.trim();
        const strongEl = document.createElement("strong");
        strongEl.textContent = strongText || "";
        const spanEl = document.createElement("span");
        spanEl.textContent = spanText || "";
        toast.appendChild(strongEl);
        toast.appendChild(spanEl);
        host.appendChild(toast);
        const hideAfter = Math.max(1400, duration);
        setTimeout(() => {
            toast.classList.add("out");
            setTimeout(() => toast.remove(), 220);
        }, hideAfter);
    }

    function showTrackToast(title, artist) {
        const settings = readSettings();
        if (!settings.trackToasts) return;
        const tNow = window.aindexI18n && window.aindexI18n.t ? window.aindexI18n.t("toast.nowPlaying") : "Сейчас играет";
        const tTit = window.aindexI18n && window.aindexI18n.t ? window.aindexI18n.t("toast.unknownTitle") : "Без названия";
        const tArt = window.aindexI18n && window.aindexI18n.t ? window.aindexI18n.t("toast.unknownArtist") : "Неизвестный артист";
        pushToast(tNow, `${title || tTit} — ${artist || tArt}`, { duration: 2400 });
    }

    window.aindexSettings = {
        key: STORAGE_KEY,
        defaults,
        read: readSettings,
        apply,
        pushToast,
        normalizeHex: normalizeAccentHex,
        computedAccentToHex,
        isCustomAccentOn: isCustomAccentEnabled,
        normalizeLanguage,
        save(nextSettings) {
            const merged = normalizeStoredSettings({ ...readSettings(), ...nextSettings });
            if (merged.accentTheme === "custom") {
                merged.customAccentHex = normalizeAccentHex(merged.customAccentHex) || defaults.customAccentHex;
            }
            localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
            apply(merged);
            return merged;
        },
        reset() {
            localStorage.removeItem(STORAGE_KEY);
            apply({ ...defaults });
            return { ...defaults };
        },
    };

    if (!window.__aindexSettingsTrackToastBound) {
        window.__aindexSettingsTrackToastBound = true;
        window.addEventListener("aindex:track-started", (event) => {
            const detail = event.detail || {};
            showTrackToast(detail.title, detail.artist);
        });
    }

    apply(readSettings());
})();
