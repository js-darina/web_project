/* Живой поиск в шапке: debounce 300 ms, подсказки из /search_hints.
   Слушатели на document — работает с Turbo Drive (шапка перерисовывается). */
(function initNavSearchHints() {
    if (window.__aindexNavSearchHintsDelegated) return;
    window.__aindexNavSearchHintsDelegated = true;

    const DEBOUNCE_MS = 300;
    let debounceTimer = null;
    let fetchController = null;

    function getEls() {
        const form = document.querySelector("form.navbar-search-form[data-hints-url]");
        const input = form ? form.querySelector("input.navbar-search-input") : null;
        const panel = document.getElementById("navbar-search-hints");
        return { form, input, panel };
    }

    function t(key, fallback) {
        return window.aindexI18n && typeof window.aindexI18n.t === "function" ? window.aindexI18n.t(key) : fallback;
    }

    function hideHints() {
        const { panel } = getEls();
        if (!panel) return;
        panel.hidden = true;
        panel.innerHTML = "";
        panel.removeAttribute("aria-activedescendant");
    }

    function renderEmpty(panel) {
        panel.innerHTML = "";
        const p = document.createElement("p");
        p.className = "navbar-search-hints-empty mb-0";
        p.setAttribute("data-i18n", "nav.search.empty");
        p.textContent = t("nav.search.empty", "Ничего не найдено");
        panel.appendChild(p);
        panel.hidden = false;
    }

    function renderItems(panel, items) {
        panel.innerHTML = "";
        if (!items.length) {
            renderEmpty(panel);
            return;
        }
        items.forEach((row) => {
            const title = String(row.title || "").trim();
            const artist = String(row.artist || "").trim();
            const label = artist ? `${artist} — ${title}` : title;
            const trackUrl =
                (row.track_url && String(row.track_url).trim()) ||
                (row.id != null && row.id !== "" ? `/track/${encodeURIComponent(String(row.id))}` : "");

            const el = document.createElement(trackUrl ? "a" : "button");
            if (trackUrl) {
                el.href = trackUrl;
            } else {
                el.type = "button";
            }
            el.className = "navbar-search-hint-item";
            el.setAttribute("role", "option");
            el.dataset.fill = label;

            const img = document.createElement("img");
            img.className = "navbar-search-hint-cover";
            img.src = row.cover_url || "https://placehold.co/64x64/181818/ffffff?text=%E2%99%AB";
            img.alt = "";
            img.loading = "lazy";

            const text = document.createElement("div");
            text.className = "navbar-search-hint-text";
            const tEl = document.createElement("span");
            tEl.className = "navbar-search-hint-title";
            tEl.textContent = title || "—";
            const aEl = document.createElement("span");
            aEl.className = "navbar-search-hint-artist";
            aEl.textContent = artist || "—";
            text.appendChild(tEl);
            text.appendChild(aEl);
            el.appendChild(img);
            el.appendChild(text);

            if (trackUrl) {
                el.addEventListener("click", () => {
                    hideHints();
                });
            } else {
                el.addEventListener("mousedown", (ev) => {
                    ev.preventDefault();
                    const { input: inp, form: frm } = getEls();
                    if (inp) inp.value = el.dataset.fill || title;
                    hideHints();
                    if (frm) frm.submit();
                });
            }
            panel.appendChild(el);
        });
        panel.hidden = false;
    }

    async function runQuery(raw) {
        const { form, input, panel } = getEls();
        if (!form || !input || !panel) return;
        const hintsUrl = form.getAttribute("data-hints-url") || "/search_hints";
        const q = raw.trim();
        if (q.length < 1) {
            hideHints();
            return;
        }
        if (fetchController) fetchController.abort();
        fetchController = new AbortController();
        try {
            const res = await fetch(`${hintsUrl}?q=${encodeURIComponent(q)}`, {
                signal: fetchController.signal,
                headers: { Accept: "application/json" },
            });
            if (!res.ok) throw new Error(String(res.status));
            const data = await res.json();
            if (!Array.isArray(data)) {
                hideHints();
                return;
            }
            const els = getEls();
            if (!els.panel) return;
            renderItems(els.panel, data);
        } catch (err) {
            if (err.name === "AbortError") return;
            hideHints();
        }
    }

    function scheduleQueryFromInput(input) {
        const v = input.value;
        if (debounceTimer) window.clearTimeout(debounceTimer);
        debounceTimer = window.setTimeout(() => {
            debounceTimer = null;
            runQuery(v);
        }, DEBOUNCE_MS);
    }

    document.addEventListener(
        "input",
        (ev) => {
            const input = ev.target.closest("input.navbar-search-input");
            if (!input || !input.closest("form.navbar-search-form[data-hints-url]")) return;
            scheduleQueryFromInput(input);
        },
        true,
    );

    document.addEventListener(
        "focusin",
        (ev) => {
            const input = ev.target.closest("input.navbar-search-input");
            if (!input || !input.closest("form.navbar-search-form[data-hints-url]")) return;
            if (input.value.trim().length >= 1) scheduleQueryFromInput(input);
        },
        true,
    );

    document.addEventListener(
        "keydown",
        (ev) => {
            if (ev.key !== "Escape") return;
            const input = ev.target.closest("input.navbar-search-input");
            if (!input || !input.closest("form.navbar-search-form[data-hints-url]")) return;
            hideHints();
        },
        true,
    );

    document.addEventListener("mousedown", (ev) => {
        const { form, panel } = getEls();
        if (!form || !panel || panel.hidden) return;
        if (!panel.hidden && !form.contains(ev.target)) hideHints();
    });

    if (!window.__aindexNavSearchHintsLangBound) {
        window.__aindexNavSearchHintsLangBound = true;
        window.addEventListener("aindex:language", () => {
            const { panel } = getEls();
            if (!panel) return;
            const aria = t("nav.search.hintsAria", "Подсказки поиска");
            panel.setAttribute("aria-label", aria);
            panel.querySelectorAll("[data-i18n]").forEach((el) => {
                const key = el.getAttribute("data-i18n");
                if (key && window.aindexI18n) el.textContent = window.aindexI18n.t(key);
            });
        });
    }

    const { panel } = getEls();
    if (panel) {
        panel.setAttribute("aria-label", t("nav.search.hintsAria", "Подсказки поиска"));
    }
})();
