/* =========================================================
   WallpaperHub — Automatic Daily Wallpaper Hero
   اختيار يومي تلقائي مستقل عن الطقس أو الموقع الجغرافي
========================================================= */

const TODAY_COMPONENT_VERSION = "20261220-today-hero-ai-wave-1";

let todayWallpaperPool = [];
let todayCurrentIndex = -1;
let todayCurrentWallpaper = null;

function todayGetImageUrl(image) {
    const raw = String(image || "").trim();
    if (!raw) return "/assets/logo/wallpaperhub-w-logo.svg";
    if (/^(https?:|data:|blob:)/i.test(raw)) {
        return window.WallpaperHubSettings?.optimizeImageUrl?.(raw) || raw;
    }
    if (raw.startsWith("//")) return "https:" + raw;
    if (raw.startsWith("/")) return raw;
    if (raw.startsWith("assets/")) return "/" + raw;
    return "/assets/wallpapers/" + raw.replace(/^\/+/, "");
}

function todayGetDateLabel(date = new Date()) {
    try {
        return new Intl.DateTimeFormat("ar-MA", {
            weekday: "long",
            day: "numeric",
            month: "long"
        }).format(date);
    } catch (_) {
        return todayGetDateKey(date);
    }
}

function todayStableHash(value) {
    let hash = 2166136261;
    const text = String(value);
    for (let i = 0; i < text.length; i++) {
        hash ^= text.charCodeAt(i);
        hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
}

function todayPopularityScore(wallpaper) {
    const downloads = Math.max(0, Number(wallpaper?.downloads) || 0);
    const likes = Math.max(0, Number(wallpaper?.likes) || 0);
    const views = Math.max(0, Number(wallpaper?.views) || 0);
    return Math.log1p(downloads) * 3 + Math.log1p(likes) * 2.4 + Math.log1p(views);
}

function todaySortWallpapers(list) {
    return [...list].sort((a, b) => {
        const scoreDifference = todayPopularityScore(b) - todayPopularityScore(a);
        if (Math.abs(scoreDifference) > 0.0001) return scoreDifference;

        const aDate = Date.parse(a?.created_at || a?.date || "");
        const bDate = Date.parse(b?.created_at || b?.date || "");
        if (Number.isFinite(aDate) && Number.isFinite(bDate) && aDate !== bDate) {
            return bDate - aDate;
        }
        return String(b?.id ?? "").localeCompare(String(a?.id ?? ""), undefined, { numeric: true });
    });
}

function todayGetDailyIndex(pool, date = new Date()) {
    if (!pool.length) return -1;

    // A stable pool fingerprint makes the first pick reproducible.
    // Advancing the local calendar day also advances the default selection.
    const fingerprint = pool.map(item => String(item.id)).join("|");
    const offset = todayStableHash(fingerprint) % pool.length;
    const dayNumber = Math.floor(Date.UTC(
        date.getFullYear(),
        date.getMonth(),
        date.getDate()
    ) / 86400000);

    return ((dayNumber + offset) % pool.length + pool.length) % pool.length;
}

function todayRenderWallpaper(wallpaper, index) {
    if (!wallpaper) return;

    const image = document.getElementById("todayImage");
    const title = document.getElementById("todayTitle");
    const description = document.getElementById("todayDescription");
    const viewButton = document.getElementById("todayView");
    const dateLabel = document.getElementById("todayDate");
    const card = document.querySelector(".today-card");

    const imageSource = wallpaper.image || wallpaper.thumbnail || wallpaper.preview;
    const displayTitle = String(wallpaper.title || wallpaper.name || "خلفية اليوم");
    const displayDescription = String(
        wallpaper.description ||
        wallpaper.category ||
        "اختيار يومي من مكتبة WallpaperHub"
    );

    if (image) {
        image.onerror = () => {
            image.onerror = null;
            const fallback = todayGetImageUrl(wallpaper.thumbnail || wallpaper.image);
            if (image.src !== new URL(fallback, window.location.href).href) {
                image.src = fallback;
            } else {
                image.src = "/assets/logo/wallpaperhub-w-logo.svg";
            }
        };
        image.src = todayGetImageUrl(imageSource);
        image.alt = displayTitle;
    }

    if (title) title.textContent = displayTitle;
    if (description) description.textContent = displayDescription;
    if (dateLabel) dateLabel.textContent = todayGetDateLabel();
    if (viewButton) {
        viewButton.onclick = () => {
            window.location.href = "wallpaper.html?id=" + encodeURIComponent(wallpaper.id);
        };
    }

    if (card) {
        card.classList.remove("is-changing");
        // Restart the subtle image entrance without changing the page layout.
        void card.offsetWidth;
        card.classList.add("is-changing");
    }

    todayCurrentWallpaper = wallpaper;
    todayCurrentIndex = index;
}

async function todayLoadWallpaperData() {
    let wallpapers = window.WallpaperHubHomeWallpapers;

    if (!Array.isArray(wallpapers) && window.WallpaperHubHomeWallpapersPromise) {
        try {
            wallpapers = await window.WallpaperHubHomeWallpapersPromise;
        } catch (error) {
            console.warn("Today: shared wallpaper data was unavailable:", error);
        }
    }

    // The homepage intentionally starts with only its first 60 records.
    // The Daily Wallpaper card loads only when it approaches the viewport,
    // so obtain a small ranked candidate pool here rather than forcing the
    // homepage to download the entire catalogue during first paint.
    if (window.WallpaperHubHomeHasMore === true) {
        const params = new URLSearchParams({
            limit: "100",
            offset: "0",
            sort: "downloads"
        });
        const response = await fetch("/api/wallpapers?" + params.toString(), {
            method: "GET",
            headers: { Accept: "application/json" },
            cache: "default"
        });
        if (!response.ok) throw new Error("Wallpaper API returned " + response.status);
        const candidates = await response.json();
        if (!Array.isArray(candidates)) throw new Error("Wallpaper API response is invalid");
        wallpapers = candidates;
    }

    if (!Array.isArray(wallpapers)) {
        throw new Error("Wallpaper API response is invalid");
    }

    return wallpapers.filter(item =>
        item &&
        item.id != null &&
        (item.image || item.thumbnail || item.preview)
    );
}

async function loadTodayComponent() {
    const container = document.getElementById("todaySection");
    if (!container) return false;

    try {
        const response = await fetch(
            "/today.html?v=" + encodeURIComponent(TODAY_COMPONENT_VERSION),
            { cache: "default" }
        );
        if (!response.ok) throw new Error("Today component returned " + response.status);

        const html = await response.text();
        if (!html.includes('id="todayImage"') || !html.includes('id="aiCard"')) {
            throw new Error("Today component markup is incomplete");
        }

        container.innerHTML = html;
        return true;
    } catch (error) {
        console.error("Today component load error:", error);
        return false;
    }
}

async function loadTodayWallpaper() {
    try {
        const source = await todayLoadWallpaperData();
        todayWallpaperPool = todaySortWallpapers(source);

        if (!todayWallpaperPool.length) {
            const title = document.getElementById("todayTitle");
            const description = document.getElementById("todayDescription");
            if (title) title.textContent = "ننتظر صوراً جديدة";
            if (description) description.textContent = "ستظهر خلفية اليوم هنا بمجرد توفر صور في المكتبة.";
            const dateLabel = document.getElementById("todayDate");
            if (dateLabel) dateLabel.textContent = todayGetDateLabel();
            return;
        }

        // One automatic, date-based choice. Visitors cannot manually replace today's pick.
        todayCurrentIndex = todayGetDailyIndex(todayWallpaperPool);
        const selected = todayWallpaperPool[todayCurrentIndex];
        todayRenderWallpaper(selected, todayCurrentIndex);
    } catch (error) {
        console.error("Today wallpaper error:", error);
        const title = document.getElementById("todayTitle");
        const description = document.getElementById("todayDescription");
        if (title) title.textContent = "تعذر تحميل خلفية اليوم";
        if (description) description.textContent = "تحقق من الاتصال ثم أعد تحميل الصفحة.";
    }
}

async function startTodayComponent() {
    const loaded = await loadTodayComponent();
    if (!loaded) return;

    await loadTodayWallpaper();
}

document.addEventListener("DOMContentLoaded", () => {
    const container = document.getElementById("todaySection");
    if (!container) return;

    let started = false;
    const startOnce = () => {
        if (started) return;
        started = true;
        void startTodayComponent().catch(error => {
            console.warn("Today component initialization failed:", error);
        });
    };

    if (!("IntersectionObserver" in window)) {
        startOnce();
        return;
    }

    const observer = new IntersectionObserver(entries => {
        if (!entries.some(entry => entry.isIntersecting)) return;
        observer.disconnect();
        startOnce();
    }, { rootMargin: "600px 0px", threshold: 0.01 });

    observer.observe(container);
    window.addEventListener("pagehide", () => observer.disconnect(), { once: true });
}, { once: true });
