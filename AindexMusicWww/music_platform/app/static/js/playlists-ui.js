/* Плейлисты: создание, выпадающее меню «в плейлист», воспроизведение всего плейлиста. */
(function initPlaylistsUi() {
    "use strict";

    const t = (key, fallback) => (window.aindexI18n && window.aindexI18n.t(key)) || fallback;

    let playlistsCache = null;
    let playlistsCacheAt = 0;
    const CACHE_MS = 8000;

    async function fetchPlaylists(force) {
        const now = Date.now();
        if (!force && playlistsCache && now - playlistsCacheAt < CACHE_MS) {
            return playlistsCache;
        }
        const response = await fetch("/music/api/playlists", { credentials: "same-origin" });
        if (!response.ok) throw new Error("playlists");
        const data = await response.json();
        playlistsCache = Array.isArray(data) ? data : [];
        playlistsCacheAt = now;
        return playlistsCache;
    }

    function invalidatePlaylistsCache() {
        playlistsCache = null;
        playlistsCacheAt = 0;
    }

    function trackTitleForId(trackId) {
        const playBtn = document.querySelector(`.play-track-btn[data-track-id="${trackId}"]`);
        return (playBtn && playBtn.dataset.title) ? playBtn.dataset.title.trim() : "";
    }

    function toastPlaylistBody(playlistName, trackTitle) {
        if (window.aindexI18n && typeof window.aindexI18n.t === "function") {
            return window.aindexI18n.t("toast.playlistAddedBody", {
                playlist: playlistName || "—",
                track: trackTitle || "—",
            });
        }
        return `${playlistName || "—"} · ${trackTitle || "—"}`;
    }

    function hidePlaylistDropdown(menuEl) {
        const toggleEl = menuEl.closest(".dropdown, .dropup")?.querySelector("[data-bs-toggle='dropdown']");
        const Dropdown = window.bootstrap && window.bootstrap.Dropdown;
        if (toggleEl && Dropdown) Dropdown.getInstance(toggleEl)?.hide();
    }

    function setCardDropdownOpenState(btn, open) {
        const card = btn && btn.closest(".track-card");
        if (!card) return;
        card.classList.toggle("playlist-menu-open", Boolean(open));
    }

    function renderPlaylistMenu(menuEl, trackId, playlists) {
        menuEl.innerHTML = "";
        if (!playlists.length) {
            const li = document.createElement("li");
            li.className = "playlist-dropdown-hint";
            li.textContent = t("playlist.noneYet", "Плейлистов пока нет — создай на главной.");
            menuEl.appendChild(li);
            return;
        }
        const title = trackTitleForId(trackId);
        playlists.forEach((pl) => {
            const li = document.createElement("li");
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "dropdown-item playlist-dropdown-item";
            const nameSpan = document.createElement("span");
            nameSpan.className = "playlist-dropdown-item-name";
            nameSpan.textContent = pl.name;
            const countSpan = document.createElement("span");
            countSpan.className = "playlist-dropdown-item-count";
            countSpan.textContent = String(pl.track_count);
            btn.appendChild(nameSpan);
            btn.appendChild(countSpan);
            btn.addEventListener("click", async (e) => {
                e.preventDefault();
                e.stopPropagation();
                try {
                    const r = await fetch(`/music/api/playlists/${pl.id}/tracks`, {
                        method: "POST",
                        credentials: "same-origin",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ track_id: Number(trackId) }),
                    });
                    const payload = await r.json().catch(() => ({}));
                    if (!r.ok) throw new Error(payload.error || "add failed");
                    invalidatePlaylistsCache();
                    const already = Boolean(payload.already);
                    btn.classList.remove("playlist-dropdown-item--success", "playlist-dropdown-item--was");
                    void btn.offsetWidth;
                    btn.classList.add(already ? "playlist-dropdown-item--was" : "playlist-dropdown-item--success");
                    if (window.aindexSettings && typeof window.aindexSettings.pushToast === "function") {
                        if (already) {
                            const bodyAlready = window.aindexI18n && typeof window.aindexI18n.t === "function"
                                ? window.aindexI18n.t("toast.playlistAlreadyBody", { playlist: pl.name })
                                : pl.name;
                            window.aindexSettings.pushToast(
                                t("toast.playlistAlreadyTitle", "Уже в плейлисте"),
                                bodyAlready,
                                { duration: 2400, className: "aindex-toast--playlist aindex-toast--playlist-muted" },
                            );
                        } else {
                            window.aindexSettings.pushToast(
                                t("toast.playlistAdded", "В коллекции"),
                                toastPlaylistBody(pl.name, title),
                                { duration: 3000, className: "aindex-toast--playlist" },
                            );
                        }
                    }
                    setTimeout(() => {
                        btn.classList.remove("playlist-dropdown-item--success", "playlist-dropdown-item--was");
                        hidePlaylistDropdown(menuEl);
                    }, already ? 650 : 1000);
                } catch (err) {
                    console.error(err);
                    if (window.aindexSettings && typeof window.aindexSettings.pushToast === "function") {
                        window.aindexSettings.pushToast(
                            t("playlist.loadError", "Ошибка"),
                            t("playlist.addFailed", "Не удалось добавить в плейлист."),
                            { duration: 2600, className: "aindex-toast--playlist aindex-toast--playlist-error" },
                        );
                    }
                }
            });
            li.appendChild(btn);
            menuEl.appendChild(li);
        });
    }

    function bindPlaylistDropdowns() {
        document.querySelectorAll(".track-add-playlist-btn").forEach((btn) => {
            if (btn.dataset.playlistBoundV2 === "1") return;
            btn.dataset.playlistBoundV2 = "1";
            const host = btn.closest(".dropdown, .dropup");
            if (!host) return;
            host.addEventListener("show.bs.dropdown", async () => {
                const trackId = btn.dataset.trackId;
                const menu = document.querySelector(`[data-playlist-menu-for="${trackId}"]`);
                if (!menu) return;
                setCardDropdownOpenState(btn, true);
                menu.innerHTML = `<li class="playlist-dropdown-hint">${t("playlist.loading", "Загрузка…")}</li>`;
                try {
                    const list = await fetchPlaylists(false);
                    renderPlaylistMenu(menu, trackId, list);
                } catch (e) {
                    menu.innerHTML = `<li class="playlist-dropdown-hint playlist-dropdown-hint--error">${t("playlist.loadError", "Не удалось загрузить")}</li>`;
                }
            });
            host.addEventListener("hide.bs.dropdown", () => {
                setCardDropdownOpenState(btn, false);
            });
        });
    }

    const createForm = document.getElementById("create-playlist-form");
    if (createForm) {
        createForm.addEventListener("submit", async (e) => {
            e.preventDefault();
            const status = document.getElementById("create-playlist-status");
            const nameInput = createForm.querySelector('input[name="name"]');
            const name = (nameInput && nameInput.value) ? nameInput.value.trim() : "";
            if (!name) return;
            if (status) {
                status.classList.remove("d-none");
                status.textContent = t("playlist.creating", "Создаём…");
            }
            try {
                const r = await fetch("/music/api/playlists", {
                    method: "POST",
                    credentials: "same-origin",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ name }),
                });
                const data = await r.json().catch(() => ({}));
                if (!r.ok) throw new Error(data.error || "fail");
                invalidatePlaylistsCache();
                if (nameInput) nameInput.value = "";
                if (status) {
                    status.textContent = t("playlist.created", "Готово — обновляем страницу…");
                }
                window.location.reload();
            } catch (err) {
                console.error(err);
                if (status) {
                    status.textContent = t("playlist.createError", "Не удалось создать плейлист.");
                }
            }
        });
    }

    const newTileBtn = document.getElementById("playlist-tile-new");
    if (newTileBtn) {
        newTileBtn.addEventListener("click", () => {
            const input = document.querySelector("#create-playlist-form input[name='name']");
            if (input) {
                input.focus();
                input.scrollIntoView({ behavior: "smooth", block: "center" });
            }
        });
    }

    const playAllBtn = document.getElementById("playlist-play-all");
    const loopToggleBtn = document.getElementById("playlist-loop-toggle");

    function readQueueLoopFlag() {
        if (!window.aindexPlayer || typeof window.aindexPlayer.getQueueLoop !== "function") return false;
        return Boolean(window.aindexPlayer.getQueueLoop());
    }

    function updateLoopToggleUi() {
        if (!loopToggleBtn) return;
        const on = readQueueLoopFlag();
        loopToggleBtn.setAttribute("aria-pressed", on ? "true" : "false");
        loopToggleBtn.classList.toggle("btn-warning", on);
        loopToggleBtn.classList.toggle("btn-outline-light", !on);
        loopToggleBtn.classList.toggle("is-active", on);
        loopToggleBtn.textContent = on ? "Повтор плейлиста: вкл" : "Повтор плейлиста: выкл";
    }

    if (loopToggleBtn) {
        loopToggleBtn.addEventListener("click", () => {
            if (!window.aindexPlayer || typeof window.aindexPlayer.setQueueLoop !== "function") return;
            window.aindexPlayer.setQueueLoop(!readQueueLoopFlag());
            updateLoopToggleUi();
        });
        updateLoopToggleUi();
        if (!window.__aindexPlaylistLoopStateBound) {
            window.__aindexPlaylistLoopStateBound = true;
            window.addEventListener("aindex:queue-loop", updateLoopToggleUi);
        }
    }

    if (playAllBtn) {
        playAllBtn.addEventListener("click", async () => {
            const id = playAllBtn.dataset.playlistId;
            if (!id) return;
            try {
                const r = await fetch(`/music/api/playlists/${id}/queue`, { credentials: "same-origin" });
                const data = await r.json();
                if (!r.ok || !data.tracks) throw new Error("queue");
                if (window.aindexPlayer && typeof window.aindexPlayer.loadQueue === "function") {
                    window.aindexPlayer.loadQueue(data.tracks, 0, { loopQueue: readQueueLoopFlag() });
                }
            } catch (e) {
                console.error(e);
            }
        });
    }

    document.querySelectorAll(".playlist-remove-track-btn").forEach((btn) => {
        btn.addEventListener("click", async () => {
            const playlistId = btn.dataset.playlistId;
            const trackId = btn.dataset.trackId;
            if (!playlistId || !trackId) return;
            try {
                const r = await fetch(`/music/api/playlists/${playlistId}/tracks/${trackId}`, {
                    method: "DELETE",
                    credentials: "same-origin",
                });
                if (!r.ok) throw new Error("remove");
                window.location.reload();
            } catch (e) {
                console.error(e);
            }
        });
    });

    bindPlaylistDropdowns();

    // Turbo Drive replaces <body>: new dropdown buttons need binding.
    if (!window.__aindexPlaylistsUiTurboBound) {
        window.__aindexPlaylistsUiTurboBound = true;
        document.addEventListener("turbo:load", () => {
            document.querySelectorAll(".track-add-playlist-btn").forEach((btn) => {
                delete btn.dataset.playlistBoundV2;
            });
            bindPlaylistDropdowns();
        });
    }

    if (!window.__aindexPlaylistsUiLangBound) {
        window.__aindexPlaylistsUiLangBound = true;
        window.addEventListener("aindex:language", () => {
            invalidatePlaylistsCache();
            bindPlaylistDropdowns();
        });
    }
})();
