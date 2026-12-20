// 5D tilt preview that follows the mouse (desktop only).
const preview = document.querySelector(".wallpaper-preview-wrapper");

if (preview && window.matchMedia("(hover: hover)").matches) {
    preview.addEventListener("mousemove", (event) => {
        const rect = preview.getBoundingClientRect();
        const x = (event.clientX - rect.left) / rect.width - 0.5;
        const y = (event.clientY - rect.top) / rect.height - 0.5;
        preview.style.transform =
            `rotateY(${x * 8}deg) rotateX(${-y * 6}deg) scale(1.01)`;
    });

    preview.addEventListener("mouseleave", () => {
        preview.style.transform = "";
    });
}
