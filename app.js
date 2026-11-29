/* ==================================
   WallpaperHub - app.js
================================== */

const SERVER_URL = window.location.origin;

const API_URL =
SERVER_URL + "/api/wallpapers";

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
        "&":"&amp;",
        "<":"&lt;",
        ">":"&gt;",
        '"':"&quot;",
        "'":"&#039;"
    }[character]));
}

function getImageUrl(imagePath) {
    const raw = String(imagePath ?? "").trim();
    if (!raw) return "";

    try {
        const resolved = new URL(raw, SERVER_URL);
        if (!["http:", "https:"].includes(resolved.protocol)) return "";
        return resolved.href;
    } catch (_error) {
        return "";
    }
}

let wallpapers = [];
let currentCategory = "all";

/* ==========================
   تحميل الخلفيات
========================== */

async function loadWallpapers() {

    try {

        const response = await fetch(API_URL);

        wallpapers = await response.json();

        // عند القدوم من صفحة الأقسام
        const selectedCategory = localStorage.getItem("selectedCategory");

        if (selectedCategory) {

            if (selectedCategory === "all") {

                renderWallpapers(wallpapers);

            } else {

                const filtered = wallpapers.filter(w =>
                    w.category === selectedCategory
                );

                renderWallpapers(filtered);

            }

            localStorage.removeItem("selectedCategory");

        } else {

            renderWallpapers(wallpapers);

        }

        loadTodayWallpaper();

    } catch (err) {

        console.error("Error:", err);

    }

}

/* ==========================
   عرض الخلفيات
========================== */

function renderWallpapers(list) {

    const popular = document.getElementById("popularWallpapers");
    const newest = document.getElementById("newWallpapers");

    if (!popular || !newest) return;

    popular.innerHTML = "";
    newest.innerHTML = "";

    list.forEach((wallpaper, index) => {

        const card = createCard(wallpaper);

        if (index < 6)
            popular.appendChild(card);

        if (index < 4)
            newest.appendChild(card.cloneNode(true));

    });

    addCardEvents();

}

/* ==========================
   إنشاء البطاقة
========================== */

function createCard(wallpaper) {
    const card = document.createElement("div");
    card.className = "wall-card";
    card.dataset.id = String(wallpaper?.id ?? "");

    const imageUrl = escapeHTML(getImageUrl(wallpaper?.thumbnail || wallpaper?.image));
    const title = escapeHTML(wallpaper?.title || "خلفية");
    const category = escapeHTML(wallpaper?.category || "");

    card.innerHTML = `
        <div class="favorite-btn">❤</div>
        <img src="${imageUrl}" alt="${title}" loading="lazy" decoding="async">
        <div class="wall-info">
            <h4>${title}</h4>
            <p>${category}</p>
        </div>
    `;

    return card;
}

/* ==========================
   الضغط على البطاقة
========================== */

function addCardEvents() {

    document.querySelectorAll(".wall-card").forEach(card => {

        card.onclick = () => {

            location.href =
            "wallpaper.html?id=" + card.dataset.id;

        };

    });

}

/* ==========================
   المفضلة
========================== */

document.addEventListener("click", e => {

    if (e.target.classList.contains("favorite-btn")) {

        e.stopPropagation();

        const card = e.target.closest(".wall-card");

        const id = Number(card.dataset.id);

        let favorites = JSON.parse(
            localStorage.getItem("favorites") || "[]"
        );

        if (favorites.includes(id)) {

            favorites = favorites.filter(item => item !== id);

            e.target.classList.remove("active");

        } else {

            favorites.push(id);

            e.target.classList.add("active");

        }

        localStorage.setItem(
            "favorites",
            JSON.stringify(favorites)
        );

    }

});

/* ==========================
   البحث
========================== */

const searchInput = document.getElementById("searchInput");

if (searchInput) {

    searchInput.addEventListener("input", () => {

        const text = searchInput.value.toLowerCase().trim();

        if (text === "") {

            renderWallpapers(wallpapers);

            return;

        }

        const result = wallpapers.filter(w =>

            w.title.toLowerCase().includes(text) ||

            w.category.toLowerCase().includes(text) ||

            (w.tags && w.tags.join(" ").toLowerCase().includes(text))

        );

        renderWallpapers(result);

    });

}

/* ==========================
   الأقسام
========================== */

document.querySelectorAll(".category").forEach(category => {

    category.onclick = () => {

        document.querySelectorAll(".category")
        .forEach(c => c.classList.remove("active"));

        category.classList.add("active");

        currentCategory = category.dataset.category;

        if (currentCategory === "all") {

            renderWallpapers(wallpapers);

        } else {

            renderWallpapers(

                wallpapers.filter(w =>
                    w.category === currentCategory
                )

            );

        }

    };

});

/* ==========================
   السلايدر
========================== */

const slides = document.querySelectorAll(".slide");

let currentSlide = 0;

if (slides.length > 0) {

    setInterval(() => {

        slides[currentSlide].classList.remove("active");

        currentSlide++;

        if (currentSlide >= slides.length)
            currentSlide = 0;

        slides[currentSlide].classList.add("active");

    }, 4000);

}

/* ==========================
   خلفية اليوم
========================== */

function loadTodayWallpaper() {

    const today = wallpapers.find(w => w.featured);

    if (!today) return;

    const image = document.getElementById("todayImage");
    const title = document.getElementById("todayTitle");
    const view = document.getElementById("todayView");
    const download = document.getElementById("todayDownload");

    if (image)
        image.src = getImageUrl(today.image);

    if (title)
        title.textContent = today.title;

    if (view) {

        view.onclick = () => {

            location.href =
            "wallpaper.html?id=" + today.id;

        };

    }

    if (download) {

        download.onclick = () => {

            const a = document.createElement("a");

            a.href = getImageUrl(today.image);

            a.download = today.title + ".jpg";

            a.click();

        };

    }

}

// ================================
// Global Dark Mode Sync
// ================================

const dark =
document.getElementById("darkMode");


if(dark){

    dark.checked = settings.darkMode;


    dark.addEventListener("change",()=>{


        settings.darkMode =
        dark.checked;


        saveSettings();


        applySetting("darkMode");


    });


}

function loadTheme(){

    const saved =
    JSON.parse(
        localStorage.getItem("wallpaperSettings")
    );


    if(saved && saved.darkMode){

        document.body.classList.add("dark");

    }

}


loadTheme();

/* ==========================
   Dark Mode Global
========================== */

function applyGlobalTheme(){

    const darkMode =
    localStorage.getItem("darkMode");


    if(darkMode === "true"){

        document.body.classList.add("dark");

    }else{

        document.body.classList.remove("dark");

    }

}


applyGlobalTheme();

/* ==========================
   تشغيل التطبيق
========================== */

loadWallpapers();