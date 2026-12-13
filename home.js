console.log("HOME JS LOADED");

// =======================================
// WallpaperHub Home
// =======================================

function optimizeHomeThumbnailUrl(value) {
    const original = String(value || "").trim();
    if (!original) return original;
    try {
        const url = new URL(original);
        const host = url.hostname.toLowerCase();
        const signedKeys = ["sig","signature","token","expires","x-amz-signature","ik-s","ik-t"];
        if (signedKeys.some(key => url.searchParams.has(key))) return original;

        if (host === "ik.imagekit.io") {
            if (url.searchParams.has("tr") || url.pathname.includes("/tr:")) return original;
            const parts = url.pathname.split("/").filter(Boolean);
            if (parts.length < 2) return original;
            parts.splice(1, 0, "tr:w-520,q-78,f-auto");
            url.pathname = "/" + parts.join("/");
            return url.href;
        }

        if (host === "cdn.dbbyte.com") {
            url.searchParams.set("w", String(520));
            url.searchParams.set("f", "webp");
            url.searchParams.set("q", "78");
            return url.href;
        }

        return original;
    } catch (_) {
        return original;
    }
}
function getImageUrl(image) {
    if(!image) return "/assets/logo/no-image.png";
    const value=String(image).trim();
    if (/^https?:\/\//i.test(value)) {
        const optimized = optimizeHomeThumbnailUrl(value);
        return window.WallpaperHubSettings?.optimizeImageUrl(optimized) || optimized;
    }
    if(/^(data:|blob:|\/\/)/i.test(value) || value.startsWith("/")) return value;
    if(value.startsWith("assets/")) return value;
    return "assets/wallpapers/" + value;
}

function escapeHomeHtml(value){
    return String(value ?? "").replace(/[&<>"']/g,character=>({
        "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
    }[character]));
}

// =======================================
// Detect Video Wallpaper// =======================================
// Detect Video Wallpaper
// =======================================

function isVideoMedia(wallpaper){

    if(!wallpaper)
        return false;


    if(wallpaper.type === "video")
        return true;


    const url =
    String(wallpaper.image || "")
    .toLowerCase();


    return [
        ".mp4",
        ".webm",
        ".mov",
        ".m3u8"
    ].some(ext =>
        url.includes(ext)
    );

}




function isGifMedia(wallpaper){
    if(!wallpaper) return false;
    const type = String(wallpaper.type || "").toLowerCase();
    if(type === "gif") return true;
    return String(wallpaper.image || "").toLowerCase().includes(".gif");
}



let wallpapers = [];
let wallpaperLoadPromise = null;
let otherWallpapersLoading = false;
let otherWallpapersLoaded = false;
let otherWallpapersObserver = null;
let homeCategoryObserver = null;
let recommendationObserver = null;
let personalizedRecommendations = [];
let recommendationsLoaded = false;
let recommendationState = {ready:false, viewedCount:0, minimumViews:5, remainingViews:5, topCategories:[], error:false};
let popularWallpaperCache = [];
let likedWallpaperCache = [];

// Progressive homepage feed: only the first page is needed for first paint.
// Further pages are fetched as category sections or the bottom feed are reached.
const HOME_WALLPAPER_PAGE_SIZE = 60;
const HOME_MORE_BATCH_SIZE = 12;
let homeNextOffset = 0;
let homeHasMore = true;
let homePagePromise = null;
let homeInitialLoaded = false;
let homeMoreLoadInProgress = false;
let homeMoreLoadError = false;
let homeMoreObserver = null;
let homeTopDownloadsPromise = null;
let homeOfficialPicksPromise = null;
let homeOfficialPicks = [];

const homeMoreSection = document.getElementById("homeMoreWallpapersSection");
const homeMoreGrid = document.getElementById("homeMoreWallpapers");
const homeMoreSentinel = document.getElementById("homeLoadMoreSentinel");
const homeMoreText = document.getElementById("homeLoadMoreText");
const homeMoreSpinner = document.getElementById("homeLoadMoreSpinner");
const homeMoreButton = document.getElementById("homeLoadMoreButton");

function getSupabaseAccessTokenFromBrowser(){
    try{
        // Supabase JS يخزن جلسة المصادقة في localStorage بمفتاح يبدأ بـ sb-.
        for(let i=0; i<localStorage.length; i++){
            const key = localStorage.key(i) || "";
            if(!key.startsWith("sb-") || !key.endsWith("-auth-token")) continue;

            const raw = localStorage.getItem(key);
            if(!raw) continue;

            const session = JSON.parse(raw);
            const token = String(
                session?.access_token ||
                session?.currentSession?.access_token ||
                ""
            ).trim();

            if(token) return token;
        }
    }catch(error){
        console.warn("AUTH TOKEN READ ERROR:", error);
    }
    return "";
}

function getLocalActivityIdsForRecommendations(storageKey, limit=180){
    if(["views","downloads"].includes(String(storageKey)) &&
       window.WallpaperHubSettings?.keepLocalActivity?.() === false){
        return [];
    }
    try{
        const values = JSON.parse(localStorage.getItem(storageKey) || "[]");
        if(!Array.isArray(values)) return [];
        return [...new Set(values.map(value=>String(value)).filter(Boolean))].slice(-limit);
    }catch(_error){
        return [];
    }
}

let recommendationLoadPromise = null;

function loadPersonalizedRecommendations() {
    if (recommendationLoadPromise) return recommendationLoadPromise;

    const request = (async () => {
        recommendationsLoaded = false;
        recommendationState = {
            ready: false,
            viewedCount: 0,
            minimumViews: 5,
            remainingViews: 5,
            topCategories: [],
            error: false
        };

        if (!recommendedContainer) return;
        renderRecommended();

        const token = getSupabaseAccessTokenFromBrowser();
        const views = getLocalActivityIdsForRecommendations("views", 180);
        const favorites = getLocalActivityIdsForRecommendations("favorites", 180);
        const downloads = getLocalActivityIdsForRecommendations("downloads", 180);
        const params = new URLSearchParams();
        params.set("limit", "8");
        if (views.length) params.set("views", views.join(","));
        if (favorites.length) params.set("favorites", favorites.join(","));
        if (downloads.length) params.set("downloads", downloads.join(","));

        try {
            const headers = { Accept: "application/json" };
            if (token) headers.Authorization = "Bearer " + token;

            const response = await fetch(
                "/api/recommendations?" + params.toString(),
                { headers, cache: "no-store" }
            );

            if (!response.ok) throw new Error("Recommendations API " + response.status);

            const data = await response.json();
            personalizedRecommendations = Array.isArray(data?.recommendations)
                ? data.recommendations
                : [];

            const signals = data?.signals || {};
            recommendationState = {
                ready: data?.ready === true,
                viewedCount: Number(signals.viewed || 0),
                minimumViews: Number(data?.minimumViews || 5),
                remainingViews: Number(data?.remainingViews || 0),
                recommendationLimit: Number(data?.recommendationLimit || 0),
                recommendationsToAdd: Number(data?.recommendationsToAdd || 0),
                topCategories: Array.isArray(data?.topCategories) ? data.topCategories : [],
                error: false
            };

            recommendationsLoaded = true;
            renderRecommended();
        } catch (error) {
            console.warn("PERSONALIZED RECOMMENDATIONS ERROR:", error);
            personalizedRecommendations = [];
            recommendationState.error = true;
            recommendationsLoaded = true;
            renderRecommended();
        }
    })();

    recommendationLoadPromise = request;
    const clearInFlight = () => {
        if (recommendationLoadPromise === request) recommendationLoadPromise = null;
    };
    request.then(clearInFlight, clearInFlight);

    return request;
}

const latestContainer =
document.getElementById("latestWallpapers");

const weatherTimeContainer =
document.getElementById("weatherTimeWallpapers");

const recommendedContainer =
document.getElementById("recommendedWallpapers");

const wallpaperHubPicksSection =
document.getElementById("wallpaperHubPicksSection");

const wallpaperHubPicksContainer =
document.getElementById("wallpaperHubPicks");

const dynamicSections =
document.getElementById("dynamicSections");

const popularContainer =
document.getElementById("popularWallpapers");

const likedContainer =
document.getElementById("likedWallpapers");

const downloadedContainer =
document.getElementById("downloadedWallpapers");

const otherWallpapersContainer =
document.getElementById("otherWallpapers");

function schedulePersonalizedRecommendations() {
    if (!recommendedContainer) return;

    const target = recommendedContainer.closest(".wall-section") || recommendedContainer;
    if (!("IntersectionObserver" in window)) {
        void loadPersonalizedRecommendations().catch(error => {
            console.warn("HOME RECOMMENDATIONS:", error);
        });
        return;
    }

    if (recommendationObserver) {
        recommendationObserver.disconnect();
        recommendationObserver = null;
    }

    const observer = new IntersectionObserver(entries => {
        if (!entries.some(entry => entry.isIntersecting)) return;
        observer.disconnect();
        if (recommendationObserver === observer) recommendationObserver = null;
        void loadPersonalizedRecommendations().catch(error => {
            console.warn("HOME RECOMMENDATIONS:", error);
        });
    }, { rootMargin: "650px 0px", threshold: 0.01 });

    recommendationObserver = observer;
    observer.observe(target);
}

// =======================================
// تحميل البيانات — طلب واحد في الوقت نفسه
// =======================================
function runHomeTask(name, callback) {
    try {
        callback();
    } catch (error) {
        console.error("HOME " + name + " INIT ERROR:", error);
    }
}

async function fetchHomeWallpaperPage(offset) {
    const params = new URLSearchParams({
        limit: String(HOME_WALLPAPER_PAGE_SIZE),
        offset: String(offset),
        sort: "latest"
    });
    const response = await fetch("/api/wallpapers?" + params.toString(), {
        method: "GET",
        headers: { Accept: "application/json" },
        cache: "default"
    });
    if (!response.ok) throw new Error("Wallpapers API " + response.status);

    const data = await response.json();
    if (!Array.isArray(data)) throw new Error("Wallpapers API returned an invalid page");

    const nextHeader = Number(response.headers.get("X-Next-Offset"));
    const moreHeader = response.headers.get("X-Has-More");
    return {
        items: data,
        nextOffset: Number.isFinite(nextHeader) && nextHeader > offset
            ? nextHeader
            : offset + data.length,
        hasMore: moreHeader === "1" ||
            (moreHeader === null && data.length >= HOME_WALLPAPER_PAGE_SIZE)
    };
}

function publishHomeWallpaperData(eventName = "wallpaperhub:home-wallpapers-updated") {
    window.WallpaperHubHomeWallpapers = wallpapers;
    window.WallpaperHubHomeHasMore = homeHasMore;
    window.dispatchEvent(new CustomEvent(eventName, {
        detail: { wallpapers, hasMore: homeHasMore, nextOffset: homeNextOffset }
    }));
}

async function loadNextHomeWallpaperPage() {
    if (!homeHasMore) return [];
    if (homePagePromise) return homePagePromise;

    const offset = homeNextOffset;
    const request = (async () => {
        const page = await fetchHomeWallpaperPage(offset);
        const known = new Set(wallpapers.map(item => String(item?.id ?? "")));
        const fresh = page.items.filter(item => {
            const id = String(item?.id ?? "").trim();
            if (!id || known.has(id)) return false;
            known.add(id);
            return true;
        });

        wallpapers.push(...fresh);
        homeNextOffset = page.nextOffset;
        homeHasMore = page.hasMore && page.nextOffset > offset && page.items.length > 0;
        publishHomeWallpaperData();
        return fresh;
    })();

    homePagePromise = request;
    try {
        return await request;
    } finally {
        if (homePagePromise === request) homePagePromise = null;
    }
}

async function fetchHomeWallpaperList({ limit = 12, sort = "latest", filter = "" } = {}) {
    const params = new URLSearchParams({
        limit: String(limit),
        offset: "0",
        sort
    });
    if (filter) params.set("filter", filter);

    const response = await fetch("/api/wallpapers?" + params.toString(), {
        headers: { Accept: "application/json" },
        cache: "default"
    });
    if (!response.ok) throw new Error("Wallpaper list API " + response.status);
    const data = await response.json();
    if (!Array.isArray(data)) throw new Error("Wallpaper list API returned invalid data");
    return data;
}

async function loadHomeRankedDownloads() {
    if (homeTopDownloadsPromise) return homeTopDownloadsPromise;
    const request = fetchHomeWallpaperList({ limit: 8, sort: "downloads" })
        .then(items => {
            popularWallpaperCache = items;
            runHomeTask("popular wallpapers", renderPopular);
            runHomeTask("downloaded wallpapers", renderDownloaded);
            return items;
        })
        .catch(error => {
            console.warn("HOME TOP DOWNLOADS:", error?.message || error);
            return popularWallpaperCache;
        });
    homeTopDownloadsPromise = request;
    return request;
}

async function loadHomeOfficialPicks() {
    if (homeOfficialPicksPromise) return homeOfficialPicksPromise;
    const request = fetchHomeWallpaperList({
        limit: 12,
        sort: "latest",
        filter: "picks"
    }).then(items => {
        homeOfficialPicks = items;
        renderWallpaperHubPicks();
        return items;
    }).catch(error => {
        console.warn("HOME OFFICIAL PICKS:", error?.message || error);
        return [];
    });
    homeOfficialPicksPromise = request;
    return request;
}

function scheduleHomeIdleTask(callback) {
    if (typeof window.requestIdleCallback === "function") {
        window.requestIdleCallback(() => callback(), { timeout: 2500 });
    } else {
        window.setTimeout(callback, 900);
    }
}

function scheduleHomeRankedHighlights() {
    const target = document.getElementById("homePopularSection");
    if (!target) {
        void loadHomeRankedDownloads();
        return;
    }
    if (!("IntersectionObserver" in window)) {
        void loadHomeRankedDownloads();
        return;
    }

    const observer = new IntersectionObserver(entries => {
        if (!entries.some(entry => entry.isIntersecting)) return;
        observer.disconnect();
        void loadHomeRankedDownloads();
    }, { rootMargin: "500px 0px", threshold: 0.01 });
    observer.observe(target);
    window.addEventListener("pagehide", () => observer.disconnect(), { once: true });
}

function getHomeMoreCandidates() {
    if (!homeMoreGrid) return [];
    const used = new Set(
        Array.from(document.querySelectorAll(".wall-card[data-wallpaper-id]"))
            .map(card => String(card.dataset.wallpaperId || "").trim())
            .filter(Boolean)
    );
    return wallpapers.filter(item => {
        const id = String(item?.id ?? "").trim();
        return id && !used.has(id);
    }).slice(0, HOME_MORE_BATCH_SIZE);
}

function syncHomeMoreUi() {
    if (!homeMoreSentinel) return;
    const needsMore = homeHasMore || getHomeMoreCandidates().length > 0;
    homeMoreSentinel.hidden = !needsMore;
    homeMoreSentinel.setAttribute("aria-busy", homeMoreLoadInProgress ? "true" : "false");
    if (homeMoreSpinner) homeMoreSpinner.hidden = !homeMoreLoadInProgress;
    if (homeMoreText) {
        if (homeMoreLoadInProgress) homeMoreText.textContent = "جارٍ تحميل المزيد من الخلفيات…";
        else if (homeMoreLoadError) homeMoreText.textContent = "تعذر التحميل. اضغط لإعادة المحاولة.";
        else if (homeHasMore) homeMoreText.textContent = "مرّر للأسفل لاكتشاف خلفيات أخرى";
        else homeMoreText.textContent = "وصلت إلى نهاية الخلفيات المتاحة";
    }
    if (homeMoreButton) {
        homeMoreButton.disabled = homeMoreLoadInProgress || !needsMore;
        homeMoreButton.textContent = homeMoreLoadInProgress
            ? "جارٍ التحميل…"
            : (homeMoreLoadError ? "إعادة المحاولة" : (homeHasMore ? "تحميل المزيد" : "نهاية القائمة"));
    }
}

async function loadMoreHomeWallpapers() {
    if (homeMoreLoadInProgress || !homeMoreGrid || !homeHasMore && !getHomeMoreCandidates().length) {
        syncHomeMoreUi();
        return;
    }

    homeMoreLoadInProgress = true;
    homeMoreLoadError = false;
    syncHomeMoreUi();
    try {
        let candidates = getHomeMoreCandidates();
        while (candidates.length < HOME_MORE_BATCH_SIZE && homeHasMore) {
            const previousLength = wallpapers.length;
            await loadNextHomeWallpaperPage();
            candidates = getHomeMoreCandidates();
            if (wallpapers.length === previousLength && homeHasMore) break;
        }

        if (candidates.length) {
            const fragment = document.createDocumentFragment();
            candidates.forEach(item => {
                const template = document.createElement("template");
                template.innerHTML = createWallpaperCard(item).trim();
                const card = template.content.firstElementChild;
                if (card) fragment.appendChild(card);
            });
            homeMoreGrid.appendChild(fragment);
            homeMoreSection.hidden = false;
        }
    } catch (error) {
        console.warn("HOME LOAD MORE:", error?.message || error);
        homeMoreLoadError = true;
    } finally {
        homeMoreLoadInProgress = false;
        syncHomeMoreUi();
    }
}

let homeMoreScrollFramePending = false;

function checkHomeMoreScrollPosition() {
    if (homeMoreScrollFramePending || !homeMoreSentinel || homeMoreSentinel.hidden) return;
    homeMoreScrollFramePending = true;
    requestAnimationFrame(() => {
        homeMoreScrollFramePending = false;
        if (homeMoreSentinel && !homeMoreSentinel.hidden &&
            homeMoreSentinel.getBoundingClientRect().top < window.innerHeight + 650) {
            void loadMoreHomeWallpapers();
        }
    });
}

function setupHomeMoreObserver() {
    if (!homeMoreSentinel) return;
    if (homeMoreObserver) homeMoreObserver.disconnect();

    syncHomeMoreUi();
    if (homeMoreSentinel.hidden) return;

    if ("IntersectionObserver" in window) {
        homeMoreObserver = new IntersectionObserver(entries => {
            if (entries.some(entry => entry.isIntersecting)) {
                void loadMoreHomeWallpapers();
            }
        }, { rootMargin: "650px 0px", threshold: 0.01 });
        homeMoreObserver.observe(homeMoreSentinel);
        window.addEventListener("pagehide", () => homeMoreObserver?.disconnect(), { once: true });
    } else {
        window.addEventListener("scroll", checkHomeMoreScrollPosition, { passive: true });
        checkHomeMoreScrollPosition();
        window.addEventListener("pagehide", () => {
            window.removeEventListener("scroll", checkHomeMoreScrollPosition);
        }, { once: true });
    }
}

homeMoreButton?.addEventListener("click", () => void loadMoreHomeWallpapers());

function renderInitialHomeSections() {
    popularWallpaperCache = wallpapers.slice()
        .sort((a, b) => (Number(b.downloads) || 0) - (Number(a.downloads) || 0));
    likedWallpaperCache = wallpapers.slice()
        .sort((a, b) => (Number(b.likes) || 0) - (Number(a.likes) || 0));

    runHomeTask("categories", () => {
        if (typeof window.renderHomeCategories === "function") window.renderHomeCategories(wallpapers);
    });
    // slider.js reverses the provided list; pass an ascending copy so the
    // newest wallpapers remain first while the main request is descending.
    runHomeTask("slider", () => {
        if (typeof window.initSlider === "function") window.initSlider(wallpapers.slice().reverse());
    });
    runHomeTask("popular wallpapers", renderPopular);
    runHomeTask("official picks", renderWallpaperHubPicks);
    runHomeTask("downloaded wallpapers", renderDownloaded);
    runHomeTask("liked wallpapers", renderLiked);
    runHomeTask("latest wallpapers", renderLatest);
    runHomeTask("weather and time", renderWeatherTime);
    runHomeTask("recommendation placeholder", renderRecommended);

    runHomeTask("dynamic sections", () => {
        void createDynamicSections().catch(error => console.warn("HOME DYNAMIC SECTIONS:", error));
    });
    runHomeTask("other wallpapers observer", scheduleOtherWallpapers);
    runHomeTask("recommendation observer", schedulePersonalizedRecommendations);
    runHomeTask("ranked highlights observer", scheduleHomeRankedHighlights);
    runHomeTask("home progressive feed", () => {
        if (homeMoreSection) homeMoreSection.hidden = !homeHasMore && !getHomeMoreCandidates().length;
        setupHomeMoreObserver();
    });
    scheduleHomeIdleTask(() => { void loadHomeOfficialPicks(); });
}

function loadWallpapers(options = {}) {
    if (wallpaperLoadPromise) return wallpaperLoadPromise;
    if (options.refresh === true && (homePagePromise || homeMoreLoadInProgress)) {
        return Promise.resolve(wallpapers);
    }
    if (homeInitialLoaded && options.refresh !== true) return Promise.resolve(wallpapers);

    if (options.refresh === true && homeInitialLoaded) {
        wallpapers = [];
        homeNextOffset = 0;
        homeHasMore = true;
        homePagePromise = null;
        homeTopDownloadsPromise = null;
        homeOfficialPicksPromise = null;
        homeOfficialPicks = [];
        if (homeMoreGrid) homeMoreGrid.replaceChildren();
        if (homeMoreSection) homeMoreSection.hidden = true;
        document.getElementById("dynamicSections")?.replaceChildren();
        homeInitialLoaded = false;
    }

    const request = (async () => {
        try {
            await loadNextHomeWallpaperPage();
            if (!Array.isArray(wallpapers) || !wallpapers.length) {
                throw new Error("Wallpaper API returned no initial wallpapers");
            }

            homeInitialLoaded = true;
            publishHomeWallpaperData("wallpaperhub:home-wallpapers-ready");
            renderInitialHomeSections();
            return wallpapers;
        } catch (error) {
            console.error("API wallpapers error:", error);
            if (!homeInitialLoaded) {
                wallpapers = [];
                popularWallpaperCache = [];
                likedWallpaperCache = [];
                window.WallpaperHubHomeWallpapers = wallpapers;
                window.WallpaperHubHomeHasMore = false;
                window.dispatchEvent(new CustomEvent("wallpaperhub:home-wallpapers-ready", {
                    detail: { wallpapers: [], hasMore: false, nextOffset: 0 }
                }));
                runHomeTask("categories fallback", () => {
                    if (typeof window.renderHomeCategories === "function") window.renderHomeCategories([]);
                });
                runHomeTask("recommendation fallback", renderRecommended);
                if (homeMoreText) homeMoreText.textContent = "تعذر تحميل الخلفيات. تحقق من اتصالك ثم أعد المحاولة.";
            }
            return wallpapers;
        }
    })();

    wallpaperLoadPromise = request;
    window.WallpaperHubHomeWallpapersPromise = request;
    const clearInFlight = () => {
        if (wallpaperLoadPromise === request) wallpaperLoadPromise = null;
    };
    request.then(clearInFlight, clearInFlight);
    return request;
}
window.addEventListener("wallpaperhub:refresh-content", () => {
    if (document.visibilityState === "visible") {
        void loadWallpapers({ refresh: homeInitialLoaded });
    }
});

// Settings change the way cards are displayed, not the wallpaper dataset.
// Re-render the loaded sections locally instead of repeating the large API request.
window.addEventListener("wallpaperhub:settings-loaded", () => {
    if (!homeInitialLoaded || !Array.isArray(wallpapers)) return;
    runHomeTask("settings refresh latest", renderLatest);
    runHomeTask("settings refresh weather", renderWeatherTime);
    runHomeTask("settings refresh recommendations", renderRecommended);
});

// عند الرجوع من صفحة الخلفية عبر زر الرجوع، حدّث التوصيات من سجل التصفح الجديد.
window.addEventListener("pageshow", event => {
    if(event.persisted && document.visibilityState === "visible"){
        void loadPersonalizedRecommendations();
    }
});

// =======================================
// إنشاء بطاقة الخلفية// =======================================
// إنشاء بطاقة الخلفية
// Image + Video Support
// =======================================

function createWallpaperCard(wall) {
    if(!wall) return "";
    const isVideo = isVideoMedia(wall);
    const videoEnabled = window.WallpaperHubSettings?.videosEnabled?.() !== false;
    const imageSource = isVideo && !videoEnabled ? (wall.thumbnail || wall.preview || "/assets/logo/no-image.png") : (wall.thumbnail || wall.image || "");
    const imageUrl = escapeHomeHtml(getImageUrl(imageSource));
    const alt = escapeHomeHtml(wall.title || "Wallpaper");
    const fallback = "/assets/logo/no-image.png";
    let mediaHTML = "";
    if(isVideo && videoEnabled){
        mediaHTML = '<div class="video-preview"><img src="' + imageUrl + '" alt="' + alt + '" loading="lazy" decoding="async" onerror="this.onerror=null;this.src=\'' + fallback + '\'"><span class="video-icon" aria-hidden="true">▶</span></div>';
    }else{
        mediaHTML = '<img src="' + imageUrl + '" alt="' + alt + '" loading="lazy" decoding="async" onerror="this.onerror=null;this.src=\'' + fallback + '\'">';
    }

    let cardAction;
    if(wall.source === "pixabay"){
        const external = {
            id:String(wall.id || ""),
            title:String(wall.title || "خلفية"),
            image:String(wall.image || wall.thumbnail || ""),
            thumbnail:String(wall.thumbnail || wall.image || ""),
            category:String(wall.category || "other"),
            source:"pixabay",
            pageURL:String(wall.pageURL || ""),
            downloads:Number(wall.downloads || 0),
            likes:Number(wall.likes || 0)
        };
        cardAction = "openExternalWallpaper('" + encodeURIComponent(JSON.stringify(external)) + "')";
    }else{
        cardAction = "openWallpaper('" + String(wall.id ?? "").replace(/'/g,"%27") + "')";
    }
    const wallpaperCardId = escapeHomeHtml(wall.id ?? wall.image ?? "");
    return '<div class="wall-card" data-wallpaper-id="' + wallpaperCardId + '" onclick="' + cardAction + '">' + mediaHTML + '</div>';
}

window.toggleFavorite =
toggleFavorite;

// =======================================
// أحدث الخلفيات
// =======================================

function renderLatest() {

    if (!latestContainer) return;

    latestContainer.innerHTML = wallpapers
        .slice(0, 8)
        .map(createWallpaperCard)
        .join("");

}

// =======================================
// حسب الطقس والوقت — المرحلة الأولى: اختيار حسب وقت اليوم
// يعتمد على بيانات الخلفيات الموجودة، ويتجدد الاختيار مع كل تحميل للرئيسية.
// ربط الطقس وصفحة "عرض الكل" سيضاف في المرحلة التالية.
// =======================================

function getCurrentWallpaperTimePeriod() {
    const hour = new Date().getHours();
    if (hour >= 6 && hour < 12) return "morning";
    if (hour >= 12 && hour < 17) return "day";
    if (hour >= 17 && hour < 20) return "sunset";
    return "night";
}

function getWallpaperSearchText(wall) {
    const values = [
        wall?.title, wall?.description, wall?.category,
        wall?.tags, wall?.keywords, wall?.timeOfDay, wall?.time_of_day,
        wall?.weather, wall?.type
    ];
    return values.flatMap(value => Array.isArray(value) ? value : [value])
        .filter(Boolean).join(" ").toLowerCase();
}

function wallpaperMatchesTimePeriod(wall, period) {
    const text = getWallpaperSearchText(wall);
    const groups = {
        morning: ["sunrise", "sun rise", "morning", "dawn", "sunrise", "شروق", "الصباح", "صباح", "الفجر"],
        day: ["daytime", "sunny day", "day light", "daylight", "noon", "نهار", "النهار", "نهارية", "مشمس"],
        sunset: ["sunset", "sun set", "golden hour", "dusk", "evening", "غروب", "الغروب", "مساء", "الشفق"],
        night: ["night", "nighttime", "moon", "stars", "starry", "dark sky", "ليل", "الليل", "ليلي", "قمر", "نجوم"]
    };
    const tags = groups[period] || [];
    return tags.some(tag => text.includes(tag));
}

function getPeriodFallbackCategories(period) {
    const map = {
        morning: ["sunrise", "nature"],
        day: ["nature"],
        sunset: ["sunset"],
        night: ["dark", "amoled", "space", "deep-space"]
    };
    return map[period] || [];
}

function renderWeatherTime() {
    if (!weatherTimeContainer || !Array.isArray(wallpapers)) return;

    const period = getCurrentWallpaperTimePeriod();
    const periodNames = {
        morning: "الصباح والشروق",
        day: "النهار",
        sunset: "الغروب",
        night: "الليل"
    };
    const note = document.getElementById("weatherTimeNote");
    if (note) note.textContent = `خلفيات ${periodNames[period]} — تتجدد مع كل زيارة`;

    const matching = wallpapers.filter(wall => wallpaperMatchesTimePeriod(wall, period));
    const fallbackCategories = getPeriodFallbackCategories(period);
    const fallback = wallpapers.filter(wall => {
        const category = String(wall?.category || "").toLowerCase();
        return fallbackCategories.includes(category);
    });

    // لا نخلط الفترات: إذا لم توجد صور مصنفة بوضوح، نستخدم أقرب فئات احتياطية.
    let pool = matching.length ? matching : fallback;
    const seen = new Set();
    pool = pool.filter(wall => {
        const id = String(wall?.id ?? wall?.image ?? "");
        if (!id || seen.has(id)) return false;
        seen.add(id);
        return true;
    });

    // تبديل ترتيب الاختيار عند كل تحميل، مع تجنب ترتيب ثابت دائمًا.
    for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
    }

    weatherTimeContainer.innerHTML = pool.slice(0,8).map(createWallpaperCard).join("");

    if (!pool.length) {
        weatherTimeContainer.innerHTML =
            '<div class="weather-time-empty">ما لقيناش حالياً خلفيات مصنفة لهاد الفترة. غادي نعرضوها هنا ملي تتوفر بيانات مناسبة.</div>';
    }
}

// رابط "عرض الكل" يبقى رابطاً عادياً حتى يعمل الانتقال إلى صفحة الخلفيات.

// =======================================
// المقترحة
// =======================================

function renderRecommended() {
    if(!recommendedContainer) return;

    const note = document.getElementById("recommendedNote");
    recommendedContainer.replaceChildren();

    if(!recommendationsLoaded){
        if(note){
            note.dataset.state = "learning";
            note.textContent = "نتعرّف على ذوقك من الخلفيات التي تفتحها. لن نعرض صوراً عشوائية قبل أن تتكوّن لدينا فكرة واضحة.";
        }
        return;
    }

    if(recommendationState.error){
        if(note){
            note.dataset.state = "notice";
            note.textContent = "تعذّر تحديث توصياتك الآن. سيحاول الموقع مجدداً عند زيارتك القادمة.";
        }
        return;
    }

    if(!recommendationState.ready){
        const remaining = Math.max(0,Number(recommendationState.remainingViews || 0));
        if(note){
            note.dataset.state = "learning";
            note.textContent = recommendationState.viewedCount > 0
                ? "فتحْتَ " + recommendationState.viewedCount + " خلفيات مختلفة. تصفّح " + remaining + " أخرى على الأقل لنبدأ اختيار خلفيات تشبه ذوقك."
                : "تصفّح بعض الخلفيات وافتح خمس صور مختلفة على الأقل. بعدها سنبدأ اختيار خلفيات من الأقسام التي تفضّلها، دون تكرار ما شاهدته.";
        }
        return;
    }

    const alreadyVisibleIds = new Set(
        Array.from(document.querySelectorAll(".wall-grid .wall-card[data-wallpaper-id]"))
            .filter(card=>!recommendedContainer.contains(card))
            .map(card=>String(card.dataset.wallpaperId || ""))
            .filter(Boolean)
    );
    const source = personalizedRecommendations
        .filter(wall=>!alreadyVisibleIds.has(String(wall?.id ?? "")))
        .slice(0,8);

    if(!source.length){
        if(note){
            note.dataset.state = "notice";
            note.textContent = "تعرّفنا على اهتماماتك، لكن الخلفيات المقترحة ظهرت بالفعل في أقسام أخرى من الرئيسية أو لا توجد خلفيات جديدة كافية الآن. سنجددها مع استمرار التصفح وإضافة خلفيات أخرى.";
        }
        return;
    }

    if(note){
        note.dataset.state = "ready";
        const extra = Math.max(0,Number(recommendationState.recommendationsToAdd || 0));
        note.textContent = "هذه أول " + source.length + " خلفيات مختارة من ذوقك. كلما واصلت تصفّح خلفيات مختلفة سنضيف اقتراحات جديدة (باقي " + extra + ") دون إعادة الصور التي شاهدتها.";
    }

    recommendedContainer.innerHTML = source.map(createWallpaperCard).join("");
}

// =======================================
// ترشيحات WallpaperHub الرسمية
// لا تظهر إلا الخلفيات التي اختارها مالك الموقع من صفحة النشر.
// =======================================
function renderWallpaperHubPicks(){
    if(!wallpaperHubPicksSection || !wallpaperHubPicksContainer) return;

    const source = Array.isArray(homeOfficialPicks) && homeOfficialPicks.length
        ? homeOfficialPicks
        : (Array.isArray(wallpapers) ? wallpapers : []);
    const picks = source
        .filter(wall => wall?.isWallpaperHubPick === true || wall?.wallpaperHubPick === true)
        .sort((a,b)=>Number(b.id || 0)-Number(a.id || 0))
        .slice(0,12);

    wallpaperHubPicksContainer.replaceChildren();
    if(!picks.length){
        wallpaperHubPicksSection.hidden = true;
        return;
    }

    wallpaperHubPicksSection.hidden = false;
    wallpaperHubPicksContainer.innerHTML = picks.map(createWallpaperCard).join("");
    wallpaperHubPicksContainer.querySelectorAll(".wall-card").forEach(card=>{
        const badge = document.createElement("span");
        badge.className = "wallpaperhub-pick-badge";
        badge.textContent = "✦ WallpaperHub";
        card.appendChild(badge);
    });
}

// =======================================
// إنشاء الأقسام تلقائياً
// =======================================

let homeWallpaperCategoryCatalog = [];
let categoryNames = {};
let homeWallpaperCategoryPromise = null;

function ensureHomeWallpaperCategoryCatalog() {
    if (homeWallpaperCategoryPromise) return homeWallpaperCategoryPromise;

    const sharedPromise = window.WallpaperHubHomeCategoryCatalogPromise;
    const request = sharedPromise || fetch("/data/categories.json?v=20261210-home-stability-1", {
        cache: "default",
        headers: { Accept: "application/json" }
    }).then(response => {
        if (!response.ok) throw new Error("تعذر تحميل تصنيفات الصفحة الرئيسية");
        return response.json();
    });

    if (!sharedPromise) window.WallpaperHubHomeCategoryCatalogPromise = request;

    homeWallpaperCategoryPromise = request.then(data => {
        if (!Array.isArray(data.categories) || !data.categories.length) {
            throw new Error("دليل الأقسام فارغ");
        }
        homeWallpaperCategoryCatalog = data.categories;
        categoryNames = Object.fromEntries(homeWallpaperCategoryCatalog.map(item => [
            item.id,
            (item.emoji ? item.emoji + " " : "") + item.name
        ]));
        return data;
    }).catch(error => {
        homeWallpaperCategoryPromise = null;
        if (window.WallpaperHubHomeCategoryCatalogPromise === request) {
            window.WallpaperHubHomeCategoryCatalogPromise = null;
        }
        throw error;
    });

    return homeWallpaperCategoryPromise;
}

// =======================================
// خلفيات أخرى — جلب الصور من Pixabay عبر API الخادم
// =======================================
async function renderOtherWallpapers() {
    if (!otherWallpapersContainer || otherWallpapersLoading || otherWallpapersLoaded) return;

    otherWallpapersLoading = true;
    otherWallpapersContainer.innerHTML =
        '<div class="other-wallpapers-loading" role="status">جاري تحميل خلفيات جديدة…</div>';

    try {
        const response = await fetch(
            "/api/pixabay-wallpapers?q=wallpaper%20backgrounds&per_page=12",
            { cache: "default", headers: { Accept: "application/json" } }
        );
        if (!response.ok) throw new Error("Pixabay API " + response.status);

        const data = await response.json();
        const items = Array.isArray(data?.wallpapers) ? data.wallpapers : [];
        if (!items.length) throw new Error("No Pixabay images returned");

        otherWallpapersContainer.innerHTML = items
            .slice(0, 12)
            .map(createWallpaperCard)
            .join("");
        otherWallpapersLoaded = true;
    } catch (error) {
        console.warn("PIXABAY WALLPAPERS ERROR:", error);
        otherWallpapersContainer.innerHTML =
            '<div class="other-wallpapers-empty" role="status">تعذر تحميل الصور الجديدة حالياً. جرّب مرة أخرى لاحقاً.</div>';
    } finally {
        otherWallpapersLoading = false;
    }
}

// =======================================
// إنشاء أقسام الخلفيات
// الأقسام لا تختفي عند إضافة خلفيات جديدة
// =======================================

async function createDynamicSections() {
    if(!dynamicSections) return;
    try{
        await ensureHomeWallpaperCategoryCatalog();
    }catch(error){
        console.warn("HOME CATEGORY CATALOG:",error);
        return;
    }
    dynamicSections.replaceChildren();
    const categories = homeWallpaperCategoryCatalog.map(item=>item.id);
    if (homeCategoryObserver) {
        homeCategoryObserver.disconnect();
        homeCategoryObserver = null;
    }

    let observer = null;
    if ("IntersectionObserver" in window) {
        observer = new IntersectionObserver(entries => {
            entries.forEach(entry => {
                if (!entry.isIntersecting || !entry.target.isConnected) return;
                const category = entry.target.dataset.homeCategory;
                if (category) renderCategory(category);
                observer.unobserve(entry.target);
            });
        }, { rootMargin: "700px 0px", threshold: 0.01 });
        homeCategoryObserver = observer;
    }
    categories.forEach(category=>{
        const definition=homeWallpaperCategoryCatalog.find(item=>item.id===category);
        if(!definition) return;
        const section=document.createElement("section");
        section.className="wall-section home-dynamic-section";
        section.dataset.homeCategory=category;
        const categoryUrl = "all-wallpapers.html?category=" + encodeURIComponent(category);
        const sectionActions = category === "religious"
            ? '<div class="religious-section-actions">' +
                '<a class="religious-view-all" href="' + categoryUrl + '">عرض الكل</a>' +
                '<a class="religious-general-link" href="/islamic.html" aria-label="فتح الركن الإسلامي العامة">العامة</a>' +
              '</div>'
            : '<a href="' + categoryUrl + '">عرض الكل</a>';
        const safeCategoryName = escapeHomeHtml(categoryNames[category] || definition.name || category);
        const safeCategoryId = escapeHomeHtml(category);
        const safeDefinitionName = escapeHomeHtml(definition.name || category);
        section.innerHTML='<div class="title"><h3>' + safeCategoryName + '</h3>' + sectionActions + '</div>' +
            '<div class="home-category-loading" role="status" hidden><span class="home-mini-spinner" aria-hidden="true"></span><span>جارٍ تحميل الخلفيات…</span></div>' +
            '<div class="wall-grid" id="section-' + safeCategoryId + '" aria-label="' + safeDefinitionName + '"></div>';
        dynamicSections.appendChild(section);
        if(observer) observer.observe(section);
        else renderCategory(category);
    });
}

async function renderCategory(category) {
    const container = document.getElementById("section-" + category);
    if (!container || container.dataset.rendered === "true" || container.dataset.loading === "true") return;

    const section = container.closest(".home-dynamic-section");
    const loadingState = section?.querySelector(".home-category-loading");
    const definition = homeWallpaperCategoryCatalog.find(item => item.id === category);
    const normalize = value => String(value || "").trim().toLowerCase()
        .replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي");
    const targetCat = normalize(category);
    const aliases = (definition?.aliases || []).map(normalize);
    const getMatches = () => {
        const alreadyShown = new Set(
            Array.from(document.querySelectorAll(".wall-card[data-wallpaper-id]"))
                .map(card => String(card.dataset.wallpaperId || ""))
                .filter(Boolean)
        );
        return wallpapers.filter(item => {
            if (!item || !item.category) return false;
            const value = normalize(item.category);
            const id = String(item.id ?? "");
            return (value === targetCat || aliases.includes(value)) && !alreadyShown.has(id);
        });
    };

    container.dataset.loading = "true";
    if (loadingState) loadingState.hidden = false;
    try {
        let matches = getMatches();
        while (matches.length < 6 && homeHasMore) {
            const before = wallpapers.length;
            await loadNextHomeWallpaperPage();
            matches = getMatches();
            if (wallpapers.length === before) break;
        }

        if (!matches.length) {
            container.dataset.rendered = "true";
            section?.classList.add("is-empty");
            return;
        }

        container.innerHTML = matches.slice(0, 6).map(createWallpaperCard).join("");
        container.dataset.rendered = "true";
    } catch (error) {
        console.warn("HOME CATEGORY PAGE LOAD:", category, error?.message || error);
        container.innerHTML = '<div class="home-category-empty" role="status">تعذر تحميل هذا القسم الآن. <button type="button" class="home-category-retry">إعادة المحاولة</button></div>';
        container.querySelector(".home-category-retry")?.addEventListener("click", () => {
            container.dataset.rendered = "false";
            container.innerHTML = "";
            void renderCategory(category);
        }, { once: true });
    } finally {
        container.dataset.loading = "false";
        if (loadingState) loadingState.hidden = true;
    }
}

function scheduleOtherWallpapers() {
    if (!otherWallpapersContainer || otherWallpapersLoaded || otherWallpapersLoading) return;

    if (otherWallpapersObserver) {
        otherWallpapersObserver.disconnect();
        otherWallpapersObserver = null;
    }

    if (!("IntersectionObserver" in window)) {
        void renderOtherWallpapers();
        return;
    }

    const observer = new IntersectionObserver(entries => {
        if (!entries.some(entry => entry.isIntersecting)) return;
        observer.disconnect();
        if (otherWallpapersObserver === observer) otherWallpapersObserver = null;
        void renderOtherWallpapers();
    }, { rootMargin: "600px 0px", threshold: 0.01 });

    otherWallpapersObserver = observer;
    observer.observe(otherWallpapersContainer);
}

// =======================================
// =======================================
// فتح صفحة الخلفية
// =======================================

function openWallpaper(id) {

    window.location.href =
    `wallpaper.html?id=${id}`;

}


window.openWallpaper =
openWallpaper;

// فتح صورة Pixabay داخل معرض WallpaperHub بدلاً من الموقع الخارجي.
function openExternalWallpaper(encodedWallpaper){
    try{
        const wallpaper = JSON.parse(decodeURIComponent(encodedWallpaper));
        sessionStorage.setItem("selectedExternalWallpaper", JSON.stringify(wallpaper));
        window.location.href =
            `wallpaper.html?source=pixabay&id=${encodeURIComponent(wallpaper.id)}`;
    }catch(error){
        console.error("Unable to open external wallpaper in local gallery:", error);
    }
}
window.openExternalWallpaper = openExternalWallpaper;

// =======================================
// المفضلة
// =======================================

function toggleFavorite(id) {

    let favorites =
        JSON.parse(
            localStorage.getItem("favorites") || "[]"
        );

    if (favorites.includes(id)) {

        favorites =
            favorites.filter(item => item !== id);

        } else {

    favorites.push(id);

    const wall = findWallpaper(id);

    if (wall) {
        addNotification(
            "❤️ تمت الإضافة إلى المفضلة",
            `"${wall.title}" أضيفت إلى المفضلة.`
        );
    }

}

    localStorage.setItem(
        "favorites",
        JSON.stringify(favorites)
    );

}

// =======================================
// البحث عن خلفية
// =======================================

function findWallpaper(id) {

    return wallpapers.find(
        wall => wall.id == id
    );

}

// =======================================
// أكثر الخلفيات تحميلاً
// =======================================

function getPopularWallpapers() {
    return popularWallpaperCache.length ? popularWallpaperCache.slice() : wallpapers.slice();
}

// =======================================
// =======================================
// أحدث الخلفيات
// =======================================

function getLatestWallpapers() {

    return wallpapers

        .slice()

        .reverse();

}

// ==============================
// الأكثر تحميلاً
// ==============================

function renderPopular() {
    if(!popularContainer) return;
    popularContainer.innerHTML = popularWallpaperCache.slice(0,8).map(createWallpaperCard).join("");
}

// ==============================
// الأكثر إعجاباً
// ==============================
function renderLiked() {
    if(!likedContainer) return;
    likedContainer.innerHTML = likedWallpaperCache.slice(0,8).map(createWallpaperCard).join("");
}

function renderDownloaded() {
    if(!downloadedContainer) return;
    downloadedContainer.innerHTML = popularWallpaperCache.slice(0,8).map(createWallpaperCard).join("");
}

// ==============================
// ==============================
// فتح الأقسام في صفحة جميع الخلفيات
// =======================================

document.querySelectorAll(".category").forEach(category => {

    category.addEventListener("click", function () {

        const categoryName = this.dataset.category;

        if (!categoryName) return;

        // قسم الكل
        if (categoryName === "all") {

            window.location.href =
                "all-wallpapers.html";

            return;
        }

        // باقي الأقسام
        window.location.href =
            "all-wallpapers.html?category=" +
            encodeURIComponent(categoryName);

    });

});

// ======================
// Bottom Nav Animation
// ======================

const navItems =
document.querySelectorAll(".nav-item");

const indicator =
document.querySelector(".nav-indicator");


if(navItems.length && indicator){

    navItems.forEach((item,index)=>{

        item.onclick = ()=>{


            navItems.forEach(i =>
                i.classList.remove("active")
            );


            item.classList.add("active");


            indicator.style.left =
            `calc(${index * 20}% + 10%)`;

        };

    });

}
// =======================================

// تحميل الصفحة
// =======================================

document.addEventListener("DOMContentLoaded", () => {
    // loadWallpapers is single-flight, so this is safe if settings loaded it first.
    void loadWallpapers();
}, { once: true });


/* =========================================================
   Community Press — published Studio designs
========================================================= */
(function(){
    "use strict";
    const lanes={
        lock:document.getElementById("communityLockCreations"),
        home:document.getElementById("communityHomeCreations"),
        wallpaper:document.getElementById("communityWallpaperCreations")
    };
    if(!lanes.lock||!lanes.home||!lanes.wallpaper)return;

    const editorial={
        lock:{label:"شاشة القفل",kicker:"LOCK SCREEN",mark:"01"},
        home:{label:"الشاشة الرئيسية",kicker:"HOME SCREEN",mark:"02"},
        wallpaper:{label:"الخلفيات",kicker:"WALLPAPER ART",mark:"03"}
    };

    function showState(kind,message){
        const lane=lanes[kind];
        if(!lane)return;
        lane.replaceChildren();
        const state=document.createElement("div");
        state.className="community-paper-state";
        state.textContent=message;
        lane.appendChild(state);
    }

    function creationKind(item){
        const config=item.config||{};
        const mode=String(config.screenMode||"").toLowerCase();
        if(["lock","home","wallpaper"].includes(mode))return mode;
        const tool=String(config.tool||item.category||"").toLowerCase();
        if(tool==="lock")return "lock";
        if(["theme","icons","widget"].includes(tool))return "home";
        return "wallpaper";
    }

    function safeImageUrl(value){
        try{
            const url=new URL(String(value||""),window.location.origin);
            return ["https:","http:"].includes(url.protocol)?url.href:"";
        }catch(_error){return ""}
    }

    function makeCard(item,kind){
        const href=safeImageUrl(item.image_url);
        if(!href)return null;

        const info=editorial[kind]||editorial.wallpaper;
        const link=document.createElement("a");
        link.className="community-paper-story";
        link.href="community-creation.html?id="+encodeURIComponent(item.id);
        link.setAttribute("aria-label",(item.title||"إبداع من المجتمع")+" — عرض تفاصيل الإبداع");

        const imageFrame=document.createElement("span");
        imageFrame.className="community-paper-story-image";

        const img=document.createElement("img");
        img.src=href;
        img.alt=item.title||"إبداع من مجتمع WallpaperHub";
        img.loading="lazy";
        img.decoding="async";
        img.referrerPolicy="no-referrer";
        img.addEventListener("error",()=>link.remove(),{once:true});

        const index=document.createElement("span");
        index.textContent="W.H / "+info.mark;
        imageFrame.append(img,index);

        const copy=document.createElement("span");
        copy.className="community-paper-story-copy";

        const kicker=document.createElement("span");
        kicker.className="community-paper-story-kicker";
        kicker.textContent=info.kicker;

        const title=document.createElement("strong");
        title.textContent=item.title||"إبداع من المجتمع";

        const meta=document.createElement("span");
        meta.className="community-paper-story-meta";

        const date=document.createElement("span");
        const parsed=item.created_at?new Date(item.created_at):null;
        date.textContent=parsed&&!Number.isNaN(parsed.getTime())?parsed.toLocaleDateString("ar-MA"):"WallpaperHub";

        const open=document.createElement("span");
        open.className="community-paper-story-link";
        open.textContent="عرض التفاصيل ←";
        meta.append(date,open);
        copy.append(kicker,title,meta);

        if(item.config?.themeUrl){
            const pack=document.createElement("span");
            pack.className="community-paper-pack";
            pack.textContent="ملف الثيم متاح";
            copy.appendChild(pack);
        }

        link.append(imageFrame,copy);
        return link;
    }

    function renderLane(kind,items){
        const lane=lanes[kind];
        const count=document.querySelector('[data-creation-count="'+kind+'"]');
        const cards=(Array.isArray(items)?items:[])
            .slice(0,4)
            .map(item=>makeCard(item,kind))
            .filter(Boolean);

        lane.replaceChildren();
        if(count){
            const total=Array.isArray(items)?items.length:0;
            count.textContent=total>cards.length
                ?cards.length+" من "+total
                :cards.length+" مواد";
        }

        if(!cards.length){
            showState(kind,"لا توجد إبداعات منشورة في هذا القسم بعد. كن أول من يضيف عملاً إلى صفحات الجريدة.");
            return;
        }
        cards.forEach(card=>lane.appendChild(card));
    }

    async function loadCommunityCreations(){
        try{
            const configResponse=await fetch("/api/supabase/config",{cache:"no-store"});
            if(!configResponse.ok)throw new Error("تعذر الاتصال بإعدادات المعرض");
            const config=await configResponse.json();
            const base=String(config.url||"").replace(/\/+$/,"");
            const anonKey=String(config.anonKey||"");
            if(!base||!anonKey)throw new Error("إعدادات قاعدة البيانات غير مكتملة");

            const query=new URLSearchParams({
                select:"id,title,category,config,image_url,created_at",
                visibility:"eq.published",
                order:"created_at.desc",
                limit:"60"
            });
            const response=await fetch(base+"/rest/v1/studio_designs?"+query.toString(),{
                method:"GET",
                headers:{apikey:anonKey,Authorization:"Bearer "+anonKey,Accept:"application/json"},
                cache:"no-store"
            });
            if(!response.ok)throw new Error("تعذر تحميل إبداعات المجتمع");

            const records=await response.json();
            const groups={lock:[],home:[],wallpaper:[]};
            (Array.isArray(records)?records:[]).forEach(item=>{
                const kind=creationKind(item);
                if(groups[kind])groups[kind].push(item);
            });
            Object.keys(groups).forEach(kind=>renderLane(kind,groups[kind]));
        }catch(error){
            console.warn("COMMUNITY CREATIONS:",error);
            Object.keys(lanes).forEach(kind=>showState(kind,"تعذر تحميل هذا العمود مؤقتاً. حاول تحديث الصفحة لاحقاً."));
        }
    }

    function scheduleCommunityCreations() {
        const section = document.getElementById("communityCreationsShowcase");
        if (!section || !("IntersectionObserver" in window)) {
            void loadCommunityCreations();
            return;
        }

        const observer = new IntersectionObserver(entries => {
            if (!entries.some(entry => entry.isIntersecting)) return;
            observer.disconnect();
            void loadCommunityCreations();
        }, { rootMargin: "650px 0px", threshold: 0.01 });

        observer.observe(section);
        window.addEventListener("pagehide", () => observer.disconnect(), { once: true });
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", scheduleCommunityCreations, { once: true });
    } else {
        scheduleCommunityCreations();
    }
})();

// Home header: hide on downward scroll and reveal on the first small upward movement.
(function initSmartHomeHeader(){
    const header = document.querySelector(".header");
    if(!header) return;

    let lastScrollY = Math.max(0, window.scrollY || 0);
    let downwardDistance = 0;
    let upwardDistance = 0;
    let framePending = false;

    const HIDE_AFTER_PX = 12;
    const SHOW_AFTER_PX = 3;
    const ALWAYS_SHOW_NEAR_TOP_PX = 16;

    function showHeader(){
        header.classList.remove("is-scroll-hidden");
        upwardDistance = 0;
        downwardDistance = 0;
    }

    function updateHeader(){
        const currentY = Math.max(0, window.scrollY || 0);
        const delta = currentY - lastScrollY;
        lastScrollY = currentY;

        if(currentY <= ALWAYS_SHOW_NEAR_TOP_PX){
            showHeader();
            return;
        }

        if(delta > 0){
            downwardDistance += delta;
            upwardDistance = 0;
            if(downwardDistance >= HIDE_AFTER_PX){
                header.classList.add("is-scroll-hidden");
            }
        }else if(delta < 0){
            upwardDistance += Math.abs(delta);
            downwardDistance = 0;
            // Reveal quickly: a few pixels of upward movement are enough.
            if(upwardDistance >= SHOW_AFTER_PX){
                showHeader();
            }
        }
    }

    window.addEventListener("scroll", () => {
        if(framePending) return;
        framePending = true;
        window.requestAnimationFrame(() => {
            framePending = false;
            updateHeader();
        });
    }, {passive:true});

    window.addEventListener("pageshow", () => {
        lastScrollY = Math.max(0, window.scrollY || 0);
        showHeader();
    }, {passive:true});
})();


// Homepage World Events Atlas teaser — public endpoint, no account required.
(() => {
  const count = document.getElementById("homeEventsCount");
  const cities = document.getElementById("homeEventsCities");
  const title = document.getElementById("homeNextTitle");
  const meta = document.getElementById("homeNextMeta");
  if (!count || !cities || !title || !meta) return;
  const fmt = value => {
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) return "";
    return new Intl.DateTimeFormat("ar-MA",{weekday:"short",day:"numeric",month:"long",hour:"2-digit",minute:"2-digit",timeZone:"Africa/Casablanca"}).format(date);
  };
  const loadEvents = () => fetch("/api/events?limit=60", { cache: "default", headers: { Accept: "application/json" } })
    .then(response => { if (!response.ok) throw new Error("تعذر تحميل الفعاليات"); return response.json(); })
    .then(data => {
      const items = Array.isArray(data) ? data : [];
      const now = Date.now();
      const upcoming = items
        .filter(item => Number.isFinite(new Date(item.starts_at).getTime()) && new Date(item.starts_at).getTime() >= now)
        .sort((a, b) => new Date(a.starts_at) - new Date(b.starts_at));
      const uniqueCities = new Set(items.map(item => String(item.city || "").trim()).filter(Boolean));
      count.textContent = items.length.toLocaleString("ar");
      cities.textContent = uniqueCities.size.toLocaleString("ar");
      if (upcoming.length) {
        const next = upcoming[0];
        title.textContent = next.title || "فعالية جديدة";
        meta.textContent = [fmt(next.starts_at), [next.city, next.country].filter(Boolean).join(" · ")].filter(Boolean).join(" — ");
      } else {
        title.textContent = items.length ? "لا توجد مواعيد قادمة حالياً" : "ننتظر نشر فعاليتنا الأولى";
        meta.textContent = "افتح أطلس الفعاليات لمتابعة الإعلانات الجديدة.";
      }
    })
    .catch(error => {
      console.warn("HOME EVENTS:", error);
      count.textContent = "—";
      cities.textContent = "—";
      title.textContent = "اكتشف فعاليات مجتمعنا";
      meta.textContent = "افتح الأطلس لمتابعة اللقاءات القادمة.";
    });

  const section = document.querySelector(".home-events-atlas");
  if (section && "IntersectionObserver" in window) {
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      observer.disconnect();
      void loadEvents();
    }, { rootMargin: "650px 0px", threshold: 0.01 });
    observer.observe(section);
    window.addEventListener("pagehide", () => observer.disconnect(), { once: true });
  } else {
    void loadEvents();
  }
})();
