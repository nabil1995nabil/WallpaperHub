// WallpaperHub — Categories (fixed)
// Uses the same /api/wallpapers endpoint already used by the home page.
// This avoids depending on a separate /api/categories route.

let HOME_CATEGORY_DEFINITIONS = [];
let CATEGORY_ALIASES = {};
let homeCategoryCatalogPromise = window.WallpaperHubHomeCategoryCatalogPromise || null;

async function ensureHomeCategoryCatalog() {
    let request = window.WallpaperHubHomeCategoryCatalogPromise || homeCategoryCatalogPromise;

    if (!request) {
        request = fetch("/data/categories.json?v=20261210-home-stability-1", {
            cache: "default",
            headers: { Accept: "application/json" }
        }).then(response => {
            if (!response.ok) throw new Error("تعذر تحميل الأقسام الموحدة");
            return response.json();
        });
        window.WallpaperHubHomeCategoryCatalogPromise = request;
    }

    homeCategoryCatalogPromise = request;

    try {
        const data = await request;
        if (!Array.isArray(data.categories) || !data.categories.length) {
            throw new Error("دليل الأقسام فارغ");
        }

        HOME_CATEGORY_DEFINITIONS = data.categories.map(item => ({
            key: item.id,
            title: item.name,
            emoji: item.emoji || "",
            aliases: Array.isArray(item.aliases) ? item.aliases : []
        }));
        CATEGORY_ALIASES = Object.fromEntries(HOME_CATEGORY_DEFINITIONS.map(item => [item.key, item.aliases]));
        return data;
    } catch (error) {
        if (homeCategoryCatalogPromise === request) homeCategoryCatalogPromise = null;
        if (window.WallpaperHubHomeCategoryCatalogPromise === request) {
            window.WallpaperHubHomeCategoryCatalogPromise = null;
        }
        throw error;
    }
}

function normalizeCategory(value) {
    return String(value ?? "").trim().toLowerCase()
        .replace(/[أإآ]/g,"ا").replace(/ة/g,"ه").replace(/ى/g,"ي");
}

function categoryMatches(key, value) {
    const normalized = normalizeCategory(value);
    return normalized === normalizeCategory(key) ||
        (CATEGORY_ALIASES[key] || []).some(alias => normalizeCategory(alias) === normalized);
}

function formatCategoryCount(value) {
    const count = Number(value);
    return Number.isFinite(count)
        ? new Intl.NumberFormat("en-US").format(Math.max(0, count))
        : "0";
}

function optimizeCategoryImageUrl(value, width = 360) {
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
            parts.splice(1, 0, "tr:w-360,q-78,f-auto");
            url.pathname = "/" + parts.join("/");
            return url.href;
        }

        if (host === "cdn.dbbyte.com") {
            url.searchParams.set("w", String(width));
            url.searchParams.set("f", "webp");
            url.searchParams.set("q", "78");
            return url.href;
        }

        return original;
    } catch (_) {
        return original;
    }
}
function getImageUrl(value) {
    if (!value) return "";
    const image = String(value);
    if (/^https?:\/\//i.test(image) || image.startsWith("//")) return optimizeCategoryImageUrl(image);
    if (image.startsWith("/")) return image;
    if (image.startsWith("assets/")) return image;
    return "assets/wallpapers/" + image;
}
function categoryIsGifMedia(wallpaper){
    if(!wallpaper) return false;
    const type = String(wallpaper.type || "").toLowerCase();
    if(type === "gif") return true;
    return String(wallpaper.image || "").toLowerCase().includes(".gif");
}


function escapeHtml(value) {
    return String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

function buildCategoryData(wallpapers) {
    const list = Array.isArray(wallpapers) ? wallpapers.filter(Boolean) : [];

    return [{key:"all",title:"جميع الخلفيات",emoji:"🌍",aliases:[]}, ...HOME_CATEGORY_DEFINITIONS].map(definition => {
        if (definition.key === "all") {
            return {
                ...definition,
                count: list.length,
                preview: list[0] ? getImageUrl(categoryIsGifMedia(list[0]) ? list[0].image : (list[0].thumbnail || list[0].image)) : ""
            };
        }

        const matches = list.filter(wallpaper =>
            categoryMatches(definition.key, wallpaper.category)
        );

        return {
            ...definition,
            count: matches.length,
            preview: matches[0] ? getImageUrl(categoryIsGifMedia(matches[0]) ? matches[0].image : (matches[0].thumbnail || matches[0].image)) : ""
        };
    });
}

const CATEGORY_INLINE_SVGS = {
    religious: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15.5 3.5A8.5 8.5 0 1 0 20.5 17A7 7 0 0 1 15.5 3.5Z"/><path d="m18.5 3 .6 1.3 1.4.2-1 .9.2 1.4-1.2-.7-1.2.7.2-1.4-1-.9 1.4-.2Z"/></svg>',
    all: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>',
    nature: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21V11"/><path d="M12 15C5 15 3 10 4 5c5 0 9 2 8 10Z"/><path d="M12 17c0-6 4-9 8-9 1 5-2 9-8 9Z"/></svg>',
    cars: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 11 2-5h10l2 5 2 2v5h-2"/><path d="M5 18H3v-5l2-2"/><path d="M5 11h14"/><path d="M7 18h10"/><circle cx="7" cy="17" r="1.5"/><circle cx="17" cy="17" r="1.5"/></svg>',
    anime: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 14 8l5-2-2 5 4 3-6 1-3 5-3-5-6-1 4-3-2-5 5 2Z"/></svg>',
    space: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M3 12c2-7 16-10 18-3s-11 13-16 9c-2-1-3-3-2-6Z"/><circle cx="18.5" cy="5" r="1"/></svg>',
    ai: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="6" width="14" height="13" rx="3"/><path d="M9 3v3m6-3v3M9 12h.01M15 12h.01M9 16h6M2 10h3m14 0h3M9 19v2m6-2v2"/></svg>',
    animals: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 13c-3-1-5 1-4 4 1 2 4 2 6 1h4c2 1 5 1 6-1 1-3-1-5-4-4l-4 2Z"/><circle cx="6" cy="8" r="2"/><circle cx="11" cy="6" r="2"/><circle cx="16" cy="6" r="2"/><circle cx="20" cy="9" r="2"/></svg>',
    city: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 21V9h6v12M9 21V4h7v17M16 21v-9h5v9"/><path d="M5 12h2m-2 3h2m5-8h2m-2 4h2m-2 4h2m5 0h1m-1 3h1"/></svg>',
    amoled: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 1v2m0 18v2M1 12h2m18 0h2"/></svg>',
    minimal: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="7"/><path d="M12 5v14M5 12h14"/></svg>',
    games: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 8h10a4 4 0 0 1 4 4l1 5a2 2 0 0 1-3 2l-4-3H9l-4 3a2 2 0 0 1-3-2l1-5a4 4 0 0 1 4-4Z"/><path d="M8 11v4m-2-2h4m6-1h.01M18 14h.01"/></svg>',
    dark: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 15.5A8.5 8.5 0 0 1 8.5 4 8.5 8.5 0 1 0 20 15.5Z"/></svg>',
    "4k": '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z"/></svg>',
    sports: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m12 7 4 3-2 5h-5l-2-5 5-3Zm-5 3-3-1m10 6 2 4m-7-4-2 4m7-9 3-2"/></svg>',
    snow: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2v20M3.34 7l17.32 10M3.34 17 20.66 7M8 4l4 3 4-3M8 20l4-3 4 3M3 11l4-1 1-4M20 13l-4 1-1 4M3 13l4 1 1 4M20 11l-4-1-1-4"/></svg>',
    aurora: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 18c3-7 4-12 7-12s4 9 7 9 4-6 6-8"/><path d="M2 21h20M3 18l5-4 4 3 4-5 5 3"/><path d="M6 4h.01M17 3h.01"/></svg>',
    cyberpunk: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 21V9h5v12M8 21V4h7v17M15 21v-9h6v9"/><path d="M10 7h3m-3 4h3m-3 4h3M5 12h1m13 3h1"/><path d="m2 5 3-2 3 2M16 3l2-2 2 2"/></svg>',
    gradients: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="8" cy="8" r="5"/><circle cx="16" cy="8" r="5"/><circle cx="8" cy="16" r="5"/><circle cx="16" cy="16" r="5"/></svg>'
};

function applyCategoryIcon(card, key) {
    const icon = card.querySelector(".home-category-icon");
    if (!icon) return;
    const customSvg = CATEGORY_INLINE_SVGS[key];
    if (customSvg) {
        icon.innerHTML = customSvg;
        return;
    }
    const definition = HOME_CATEGORY_DEFINITIONS.find(item => item.key === key);
    icon.textContent = definition?.emoji || "🖼️";
}

function createCategoryCard(item) {
    const card = document.createElement("div");
    card.className = "home-category";
    card.dataset.category = item.key;
    card.setAttribute("role", "listitem");
    card.setAttribute("tabindex", "0");

    const isPartial = window.WallpaperHubHomeHasMore === true;
    const countLabel = isPartial
        ? (Number(item.count) > 0 ? formatCategoryCount(item.count) + "+" : "—")
        : formatCategoryCount(item.count);

    card.setAttribute("aria-label",
        `${item.emoji ? item.emoji + " " : ""}${item.title}: ${isPartial ? "at least " : ""}${formatCategoryCount(item.count)} wallpapers`);

    card.innerHTML = `
        <div class="home-category-media">
            <div class="home-category-fallback" aria-hidden="true"></div>
            <div class="home-category-overlay" aria-hidden="true"></div>
            <span class="home-category-icon" aria-hidden="true"></span>
        </div>
        <div class="home-category-bottom">
            <p class="home-cat-title">${escapeHtml((item.emoji ? item.emoji + " " : "") + item.title)}</p>
            <span class="home-cat-count" data-count>${countLabel}</span>
        </div>
    `;
    applyCategoryIcon(card, item.key);

    const openCategory = () => {
        window.location.href = item.key === "all"
            ? "all-wallpapers.html"
            : "all-wallpapers.html?category=" + encodeURIComponent(item.key);
    };

    card.addEventListener("click", openCategory);
    card.addEventListener("keydown", event => {
        if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            openCategory();
        }
    });

    return card;
}
function getCategoryGrid() {
    // components.js may place this component inside an outer #homeCategories.
    // Always render into the internal horizontal grid, never into the wrapper.
    return document.querySelector("#homeCategories .home-category-grid") ||
        document.querySelector(".home-category-grid");
}

function createCategoriesDirectoryCard() {
    const card = document.createElement("a");
    card.className = "home-category home-category-directory";
    card.href = "categories.html";
    card.dataset.category = "categories";
    card.setAttribute("role", "listitem");
    card.setAttribute("aria-label", "الأقسام — اكتشف جميع تصنيفات الخلفيات");

    card.innerHTML = `
        <span class="directory-card-art" aria-hidden="true">
            <svg viewBox="0 0 240 300" preserveAspectRatio="xMidYMid slice">
                <defs>
                    <linearGradient id="directoryBg" x1="0" y1="0" x2="1" y2="1">
                        <stop offset="0%" stop-color="#17133f"/>
                        <stop offset="52%" stop-color="#5140a0"/>
                        <stop offset="100%" stop-color="#a34fd0"/>
                    </linearGradient>
                    <radialGradient id="directoryGlow">
                        <stop offset="0%" stop-color="#b9a5ff" stop-opacity=".75"/>
                        <stop offset="100%" stop-color="#b9a5ff" stop-opacity="0"/>
                    </radialGradient>
                    <filter id="directoryBlur"><feGaussianBlur stdDeviation="18"/></filter>
                </defs>
                <rect width="240" height="300" fill="url(#directoryBg)"/>
                <circle cx="190" cy="48" r="95" fill="url(#directoryGlow)" filter="url(#directoryBlur)"/>
                <circle cx="24" cy="270" r="90" fill="#36c9d6" opacity=".16" filter="url(#directoryBlur)"/>
                <g transform="translate(35 54)" fill="none" stroke="#fff" stroke-width="2.5">
                    <rect x="0" y="0" width="72" height="72" rx="14" fill="#fff" fill-opacity=".13" stroke-opacity=".85"/>
                    <rect x="91" y="0" width="72" height="72" rx="14" fill="#fff" fill-opacity=".09" stroke-opacity=".58"/>
                    <rect x="0" y="91" width="72" height="72" rx="14" fill="#fff" fill-opacity=".09" stroke-opacity=".58"/>
                    <rect x="91" y="91" width="72" height="72" rx="14" fill="#fff" fill-opacity=".13" stroke-opacity=".85"/>
                    <path d="M14 48l15-19 13 13 12-15 10 12v18H14Z" fill="#a9f0db" fill-opacity=".8" stroke="none"/>
                    <circle cx="48" cy="20" r="7" fill="#ffd58d" stroke="none"/>
                    <path d="M104 49l16-22 13 15 12-12 9 11v17h-50Z" fill="#b4b8ff" fill-opacity=".85" stroke="none"/>
                    <circle cx="139" cy="19" r="7" fill="#ffd58d" stroke="none"/>
                    <path d="M14 140l15-18 14 14 12-16 9 11v18H14Z" fill="#8fe2ed" fill-opacity=".8" stroke="none"/>
                    <circle cx="48" cy="112" r="7" fill="#ffc0d9" stroke="none"/>
                    <path d="M105 141l14-20 14 13 13-17 8 12v20h-49Z" fill="#d7b7ff" fill-opacity=".9" stroke="none"/>
                    <circle cx="139" cy="111" r="7" fill="#ffd58d" stroke="none"/>
                </g>
                <path d="M-15 248C48 206 98 289 155 237s82-35 112-5" fill="none" stroke="#fff" stroke-opacity=".22" stroke-width="2"/>
                <path d="M-20 269C47 227 99 310 164 258s77-31 110-4" fill="none" stroke="#8de8ec" stroke-opacity=".25" stroke-width="2"/>
                <g fill="#fff" opacity=".8"><circle cx="28" cy="35" r="2"/><circle cx="205" cy="112" r="2"/><circle cx="190" cy="230" r="1.7"/></g>
            </svg>
        </span>
        <span class="home-category-overlay" aria-hidden="true"></span>
        <span class="home-category-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>
        </span>
        <span class="home-category-bottom">
            <span class="home-cat-title">الأقسام</span>
            <span class="home-cat-count">Categories</span>
        </span>
        <span class="directory-card-sparkle" aria-hidden="true">✦</span>
    `;
    return card;
}

function renderHomeCategories(wallpapers) {
    const container = getCategoryGrid();
    if (!container) return;

    container.innerHTML = "";
    // بطاقة دليل الأقسام تظهر أولاً (يمين الشريط في اتجاه RTL)، قبل All.
    container.appendChild(createCategoriesDirectoryCard());
    buildCategoryData(wallpapers).forEach(item => {
        container.appendChild(createCategoryCard(item));
    });

    const allCard = container.querySelector('[data-category="all"]');
    if (allCard) allCard.classList.add("active");
}

let categoryInitPromise = null;

async function initCategories() {
    const container = getCategoryGrid();
    if(!container) return;
    if(categoryInitPromise) return categoryInitPromise;

    container.innerHTML = '<div class="home-categories-state" role="status">Loading categories…</div>';
    categoryInitPromise = (async()=>{
        try{
            await ensureHomeCategoryCatalog();
            let data = window.WallpaperHubHomeWallpapers;
            if(!Array.isArray(data) && window.WallpaperHubHomeWallpapersPromise){
                data = await window.WallpaperHubHomeWallpapersPromise;
            }
            if(!Array.isArray(data)){
                data = await new Promise(resolve=>{
                    window.addEventListener("wallpaperhub:home-wallpapers-ready",event=>resolve(event.detail?.wallpapers || []),{once:true});
                });
            }
            renderHomeCategories(Array.isArray(data) ? data : []);
        }catch(error){
            console.error("CATEGORIES LOAD ERROR:",error);
            renderHomeCategories([]);
        }
    })();
    return categoryInitPromise;
}

window.initHomeCategories = initCategories;
window.renderHomeCategories = renderHomeCategories;
window.addEventListener("wallpaperhub:home-wallpapers-updated", event => {
    const grid = getCategoryGrid();
    if (!grid) return;
    const data = Array.isArray(event.detail?.wallpapers) ? event.detail.wallpapers : [];
    const partial = event.detail?.hasMore === true;
    buildCategoryData(data).forEach(item => {
        const card = Array.from(grid.querySelectorAll(".home-category[data-category]"))
            .find(node => node.dataset.category === item.key);
        if (!card) return;
        const count = card.querySelector("[data-count]");
        if (count) {
            count.textContent = partial
                ? (item.count > 0 ? formatCategoryCount(item.count) + "+" : "—")
                : formatCategoryCount(item.count);
        }
        card.setAttribute("aria-label",
            `${item.emoji ? item.emoji + " " : ""}${item.title}: ${partial ? "at least " : ""}${formatCategoryCount(item.count)} wallpapers`);
    });
});


document.addEventListener("DOMContentLoaded", () => {
    // If the component is already present, initialize it.
    if (getCategoryGrid()) initCategories();
});
