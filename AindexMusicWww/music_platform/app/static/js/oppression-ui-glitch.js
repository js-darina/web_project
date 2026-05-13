/**
 * Пресет Oppression: редкий «удар» по интерфейсу (лёгкий сдвиг), 3–5 с.
 * Без MutationObserver на body — смена темы/FX не сбивает цепочку и не шпилит CPU.
 */
(function initOppressionUiGlitch() {
    let chainTimer = null;

    function eligible() {
        return (
            document.body.classList.contains("theme-oppression") &&
            !document.body.classList.contains("reduced-motion-ui") &&
            !document.body.classList.contains("fx-mode-uldm") &&
            !document.hidden
        );
    }

    function clearChain() {
        if (chainTimer) {
            clearTimeout(chainTimer);
            chainTimer = null;
        }
        document.body.classList.remove("fx-opp-ui-hit");
    }

    function glitchOnce() {
        document.body.classList.add("fx-opp-ui-hit");
        window.setTimeout(() => document.body.classList.remove("fx-opp-ui-hit"), 78 + Math.floor(Math.random() * 32));
    }

    function scheduleNext() {
        if (!eligible()) {
            clearChain();
            return;
        }
        if (chainTimer) clearTimeout(chainTimer);
        const delay = 3000 + Math.random() * 2000;
        chainTimer = window.setTimeout(() => {
            chainTimer = null;
            if (!eligible()) return;
            glitchOnce();
            scheduleNext();
        }, delay);
    }

    function poll() {
        if (eligible()) {
            if (!chainTimer) scheduleNext();
        } else {
            clearChain();
        }
    }

    setInterval(poll, 600);
    document.addEventListener("visibilitychange", () => {
        if (document.hidden) clearChain();
        else poll();
    });
    poll();
})();
