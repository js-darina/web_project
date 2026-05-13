(function initSettingsPage() {
    const compact = document.getElementById("setting-compact-ui");
    const reduced = document.getElementById("setting-reduced-motion");
    const orbit = document.getElementById("setting-track-orbit");
    const strip = document.getElementById("setting-track-strip");
    const oscilloscope = document.getElementById("setting-track-oscilloscope");
    const toasts = document.getElementById("setting-track-toasts");
    const smoothFx = document.getElementById("setting-smooth-fx");
    const accentTheme = document.getElementById("setting-accent-theme");
    const customAccentColor = document.getElementById("setting-custom-accent-color");
    const customAccentStatus = document.getElementById("custom-accent-status");
    const panelOpacity = document.getElementById("setting-panel-opacity");
    const panelOpacityLabel = document.getElementById("setting-panel-opacity-label");
    const volume = document.getElementById("setting-default-volume");
    const volumeLabel = document.getElementById("setting-volume-label");
    const dynamicParticles = document.getElementById("setting-dynamic-particles");
    const adaptivePalette = document.getElementById("setting-adaptive-palette");
    const saveBtn = document.getElementById("settings-save-btn");
    const resetBtn = document.getElementById("settings-reset-btn");
    const langHost = document.getElementById("settings-lang-switch");
    if (!compact || !reduced || !orbit || !strip || !oscilloscope || !toasts || !smoothFx || !accentTheme || !customAccentColor || !panelOpacity || !volume || !dynamicParticles || !adaptivePalette || !saveBtn || !resetBtn || !window.aindexSettings) return;

    function isCustomMode() {
        return accentTheme.value === "custom";
    }

    function syncLangButtons(lang) {
        if (!langHost) return;
        const code = window.aindexSettings.normalizeLanguage(lang);
        langHost.querySelectorAll(".settings-lang-btn").forEach((b) => {
            b.setAttribute("aria-pressed", b.dataset.lang === code ? "true" : "false");
        });
    }

    function getSelectedLang() {
        if (!langHost) return window.aindexSettings.read().language;
        const on = langHost.querySelector('.settings-lang-btn[aria-pressed="true"]');
        return on && on.dataset.lang ? on.dataset.lang : "ru";
    }

    function syncCustomControls() {
        const on = isCustomMode();
        customAccentColor.disabled = !on;
        customAccentColor.setAttribute("aria-disabled", on ? "false" : "true");
        if (customAccentStatus) {
            const tOn = window.aindexI18n ? window.aindexI18n.t("settings.customAccentOn") : "Палитра активна — цвет применяется к акцентам и FX.";
            const tOff = window.aindexI18n ? window.aindexI18n.t("settings.customAccentOff") : "Выберите «Свой цвет (Custom)» в пресетах, чтобы открыть палитру.";
            customAccentStatus.textContent = on ? tOn : tOff;
        }
    }

    /** Превью квадрата палитры совпадает с акцентом пресета (не сохраняет HEX как активную тему). */
    function syncPickerPreviewFromBodyAccent() {
        if (isCustomMode()) return;
        const raw = getComputedStyle(document.body).getPropertyValue("--accent").trim();
        const n = window.aindexSettings.computedAccentToHex(raw);
        if (n) customAccentColor.value = n;
    }

    function fillFromSettings(settings) {
        compact.checked = Boolean(settings.compactUi);
        reduced.checked = Boolean(settings.reducedMotion);
        orbit.checked = settings.trackOrbit !== false;
        strip.checked = settings.trackStrip !== false;
        oscilloscope.checked = settings.trackOscilloscope === true;
        toasts.checked = settings.trackToasts !== false;
        smoothFx.checked = settings.smoothFxTransitions !== false;
        dynamicParticles.checked = settings.dynamicParticles !== false;
        adaptivePalette.checked = settings.adaptivePalette !== false;
        accentTheme.value = settings.accentTheme || "yandex-wave";
        const hex = window.aindexSettings.normalizeHex(settings.customAccentHex) || window.aindexSettings.defaults.customAccentHex;
        customAccentColor.value = hex;
        panelOpacity.value = String(Number(settings.panelOpacity ?? 0.82));
        if (panelOpacityLabel) panelOpacityLabel.textContent = `${Math.round(Number(panelOpacity.value) * 100)}%`;
        volume.value = String(Number(settings.defaultVolume ?? 0.7));
        if (volumeLabel) volumeLabel.textContent = `${Math.round(Number(volume.value) * 100)}%`;
        syncLangButtons(settings.language);
        syncCustomControls();
    }

    function collectFormSettings() {
        return {
            compactUi: compact.checked,
            reducedMotion: reduced.checked,
            trackOrbit: orbit.checked,
            trackStrip: strip.checked,
            trackOscilloscope: oscilloscope.checked,
            trackToasts: toasts.checked,
            smoothFxTransitions: smoothFx.checked,
            dynamicParticles: dynamicParticles.checked,
            adaptivePalette: adaptivePalette.checked,
            accentTheme: accentTheme.value,
            customAccentHex: customAccentColor.value,
            panelOpacity: Number(panelOpacity.value),
            defaultVolume: Number(volume.value),
            language: window.aindexSettings.normalizeLanguage(getSelectedLang()),
        };
    }

    function liveApply() {
        window.aindexSettings.apply(collectFormSettings());
    }

    fillFromSettings(window.aindexSettings.read());

    volume.addEventListener("input", () => {
        if (volumeLabel) volumeLabel.textContent = `${Math.round(Number(volume.value) * 100)}%`;
    });
    panelOpacity.addEventListener("input", () => {
        if (panelOpacityLabel) panelOpacityLabel.textContent = `${Math.round(Number(panelOpacity.value) * 100)}%`;
    });

    accentTheme.addEventListener("change", () => {
        if (isCustomMode()) {
            const raw = getComputedStyle(document.body).getPropertyValue("--accent").trim();
            const n = window.aindexSettings.computedAccentToHex(raw);
            if (n) customAccentColor.value = n;
        }
        syncCustomControls();
        liveApply();
        queueMicrotask(() => syncPickerPreviewFromBodyAccent());
    });

    if (langHost) {
        langHost.addEventListener("click", (event) => {
            const btn = event.target.closest(".settings-lang-btn");
            if (!btn || !langHost.contains(btn)) return;
            langHost.querySelectorAll(".settings-lang-btn").forEach((b) => b.setAttribute("aria-pressed", "false"));
            btn.setAttribute("aria-pressed", "true");
            liveApply();
            queueMicrotask(() => syncCustomControls());
        });
    }

    function onCustomColorLive() {
        if (!isCustomMode()) return;
        liveApply();
    }
    customAccentColor.addEventListener("input", onCustomColorLive);
    customAccentColor.addEventListener("change", onCustomColorLive);
    dynamicParticles.addEventListener("change", liveApply);
    adaptivePalette.addEventListener("change", liveApply);
    oscilloscope.addEventListener("change", liveApply);

    saveBtn.addEventListener("click", () => {
        window.aindexSettings.save(collectFormSettings());
        queueMicrotask(() => syncPickerPreviewFromBodyAccent());
    });

    resetBtn.addEventListener("click", () => {
        const restored = window.aindexSettings.reset();
        fillFromSettings(restored);
    });

    queueMicrotask(() => {
        liveApply();
        syncPickerPreviewFromBodyAccent();
    });
})();
