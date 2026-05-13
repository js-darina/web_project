(() => {
    "use strict";

    const countNodes = Array.from(document.querySelectorAll("[data-count-up]"));

    function animateCount(node) {
        const target = Number(node.dataset.countUp || "0");
        if (!Number.isFinite(target)) {
            return;
        }
        const startTime = performance.now();
        const duration = 820;
        const from = 0;
        const to = Math.max(0, Math.round(target));

        function frame(now) {
            const t = Math.min(1, (now - startTime) / duration);
            const eased = 1 - Math.pow(1 - t, 3);
            const value = Math.round(from + (to - from) * eased);
            node.textContent = String(value);
            if (t < 1) {
                requestAnimationFrame(frame);
            } else {
                node.textContent = String(to);
            }
        }

        requestAnimationFrame(frame);
    }

    function renderNowPlaying(meta) {
        const nowPlayingHost = document.getElementById("sidebar-now-playing");
        const nowPlayingTitle = document.getElementById("sidebar-now-playing-title");
        if (!nowPlayingHost || !nowPlayingTitle) {
            return;
        }
        const title = (meta && meta.title ? String(meta.title) : "").trim();
        const artist = (meta && meta.artist ? String(meta.artist) : "").trim();
        if (!title) {
            nowPlayingHost.hidden = true;
            return;
        }
        nowPlayingTitle.textContent = artist ? `${title} - ${artist}` : title;
        nowPlayingHost.hidden = false;
    }

    countNodes.forEach((node) => animateCount(node));
    renderNowPlaying(null);

    if (!window.__aindexIndexEnhancementsListeners) {
        window.__aindexIndexEnhancementsListeners = true;
        window.addEventListener("aindex:track-started", (event) => {
            renderNowPlaying((event && event.detail) || null);
        });

        window.addEventListener("aindex:player-state", (event) => {
            const detail = (event && event.detail) || {};
            const nowPlayingHost = document.getElementById("sidebar-now-playing");
            if (detail.isPlaying === false && nowPlayingHost) {
                nowPlayingHost.hidden = true;
            }
        });
    }
})();
