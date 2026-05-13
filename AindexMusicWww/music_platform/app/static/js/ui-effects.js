/* Легкие интерактивные эффекты: ripple по клику для UI-элементов. */
(function initUiEffects() {
    const interactiveSelector = ".btn:not(.btn-close), .pill-link, .wave-play-btn";
    const elements = Array.from(document.querySelectorAll(interactiveSelector));
    if (!elements.length) return;

    elements.forEach((element) => {
        element.addEventListener("click", (event) => {
            const rect = element.getBoundingClientRect();
            const size = Math.max(rect.width, rect.height);
            const ripple = document.createElement("span");
            ripple.className = "ripple";
            ripple.style.width = `${size}px`;
            ripple.style.height = `${size}px`;
            ripple.style.left = `${event.clientX - rect.left - size / 2}px`;
            ripple.style.top = `${event.clientY - rect.top - size / 2}px`;

            const previousRipple = element.querySelector(".ripple");
            if (previousRipple) previousRipple.remove();

            element.appendChild(ripple);
            ripple.addEventListener("animationend", () => ripple.remove());
        });
    });
})();
