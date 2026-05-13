/* Синхронизирует URL страницы трека с тем, что реально играет в плеере (следующий в очереди и т.д.). */
(function syncTrackPageWithPlayer() {
    const STORAGE_KEY = "aindexAutoplayAfterNav";

    function getTrackPageRoot() {
        return document.querySelector(".track-page-root[data-track-id]");
    }

    function tryResumeAutoplayAfterNavigation() {
        const root = getTrackPageRoot();
        if (!root) return;
        const pageId = Number(root.dataset.trackId);
        if (!Number.isFinite(pageId) || pageId < 1) return;

        let pending = null;
        try {
            pending = sessionStorage.getItem(STORAGE_KEY);
        } catch {
            return;
        }
        if (!pending || Number(pending) !== pageId) return;
        try {
            sessionStorage.removeItem(STORAGE_KEY);
        } catch {
            /* ignore */
        }
        const btn = root.querySelector(".track-page-play-btn.play-track-btn") || root.querySelector(".play-track-btn");
        if (!btn) return;
        window.requestAnimationFrame(() => {
            btn.click();
        });
    }

    tryResumeAutoplayAfterNavigation();

    if (!window.__aindexTrackPagePlayerSyncBound) {
        window.__aindexTrackPagePlayerSyncBound = true;
        window.addEventListener("aindex:track-started", (event) => {
            const root = getTrackPageRoot();
            if (!root) return;
            const pageId = Number(root.dataset.trackId);
            if (!Number.isFinite(pageId) || pageId < 1) return;

            const detail = event.detail || {};
            const id = Number(detail.id);
            if (!Number.isFinite(id) || id < 1 || id === pageId) return;
            try {
                sessionStorage.setItem(STORAGE_KEY, String(id));
            } catch {
                /* private mode / quota */
            }
            window.location.assign(`/track/${id}`);
        });
    }
})();
