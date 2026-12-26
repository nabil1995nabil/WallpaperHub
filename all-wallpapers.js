// =========================================================
// WallpaperHub — All Wallpapers / Premium UI
// =========================================================

const API_URL = "/api/wallpapers";

function optimizeGalleryThumbnailUrl(value, width = 360) {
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
            parts.splice(1, 0, "tr:w-360,q-75,f-auto");
            url.pathname = "/" + parts.join("/");
            return url.href;
        }

        if (host === "cdn.dbbyte.com") {
            url.searchParams.set("w", String(width));
            url.searchParams.set("f", "webp");
            url.searchParams.set("q", "75");
            return url.href;
        }

        return original;
    } catch (_) {
        return original;
    }
}
function getImageUrl(imagePath){
    if(!imagePath) return "/assets/logo/wallpaperhub-w-logo.svg";
    const value=String(imagePath).trim();
    if(/^https?:\/\//i.test(value)) return optimizeGalleryThumbnailUrl(value);
    if(value.startsWith("/")) return value;
    if(value.startsWith("assets/")) return "/"+value;
    return "/assets/wallpapers/"+value.replace(/^\/+/, "");
}
function isGifMedia(wallpaper){
    if(!wallpaper) return false;
    const type = String(wallpaper.type || "").toLowerCase();
    if(type === "gif") return true;
    return String(wallpaper.image || "").toLowerCase().includes(".gif");
}


const wallpapersGrid = document.getElementById("wallpapersGrid");
const pageTitle = document.getElementById("pageTitle");
const wallpaperCount = document.getElementById("wallpaperCount");
const loading = document.getElementById("loading");
const emptyState = document.getElementById("emptyState");
const searchInput = document.getElementById("searchInput");
const searchBtn = document.getElementById("searchBtn");
const searchBox = document.getElementById("searchBox");
const backBtn = document.getElementById("backBtn");
const scrollTopBtn = document.getElementById("scrollTop");
const advancedFilterBtn = document.getElementById("advancedFilterBtn");
const sortSelect = document.getElementById("sortSelect");
const gridViewBtn = document.getElementById("gridViewBtn");
const compactViewBtn = document.getElementById("compactViewBtn");
const filterButtons = document.querySelectorAll(".filter-btn:not(.categories-trigger)");
const allCategoriesBtn = document.getElementById("allCategoriesBtn");
const categoriesPanel = document.getElementById("categoriesPanel");
const categoriesContent = document.getElementById("categoriesContent");
const closeCategoriesBtn = document.getElementById("closeCategoriesBtn");



const params = new URLSearchParams(location.search);
const type = params.get("type");
const category = params.get("category");

let allWallpapers = [];
let pageWallpapers = [];
let visibleWallpapers = [];
let currentFilter = "all";
let currentView = "grid";

let categoryCatalog = [];
let categoryNames = { all:"جميع الخلفيات" };
let categoryCatalogPromise = null;

const WALLPAPER_DATA_PAGE_SIZE = 60;
const WALLPAPER_RENDER_BATCH_SIZE = 24;
let wallpaperNextOffset = 0;
let wallpaperHasMore = true;
let wallpaperPagePromise = null;
let wallpaperRenderedCount = 0;
let wallpaperLoadInProgress = false;
let wallpaperLoadError = false;
let wallpaperLoadObserver = null;
let wallpaperSearchTimer = null;

const loadMoreSentinel = document.getElementById("loadMoreSentinel");
const loadMoreText = document.getElementById("loadMoreText");
const loadMoreSpinner = document.getElementById("loadMoreSpinner");
const loadMoreButton = document.getElementById("loadMoreBtn");

function ensureCategoryCatalog(){
    if(categoryCatalogPromise) return categoryCatalogPromise;
    categoryCatalogPromise = (async()=>{
        const response = await fetch("/data/categories.json?v=20261209-daily-whispers-1",{cache:"no-store",headers:{Accept:"application/json"}});
        if(!response.ok) throw new Error("تعذر تحميل دليل الأقسام ("+response.status+")");
        const data = await response.json();
        if(!Array.isArray(data.categories) || !data.categories.length) throw new Error("دليل الأقسام فارغ");
        categoryCatalog = data.categories;
        window.WallpaperHubCategoryGroups = data.groups || [];
        categoryNames = {all:"جميع الخلفيات"};
        categoryCatalog.forEach(item=>{
            categoryNames[item.id] = (item.emoji ? item.emoji+" " : "") + item.name;
        });
        return data;
    })();
    return categoryCatalogPromise;
}

const typeNames = {
    popular:"🔥 الأكثر شعبية",
    latest:"🆕 أحدث الخلفيات",
    downloaded:"🔥 الأكثر تحميلاً",
    liked:"❤️ الأكثر إعجاباً",
    recommended:"⭐ المقترحة لك"
};

function normalizeText(value){
    return String(value ?? "")
        .trim()
        .toLowerCase()
        .replace(/[أإآ]/g,"ا")
        .replace(/ة/g,"ه")
        .replace(/ى/g,"ي");
}

function getCategory(wallpaper){
    return normalizeText(wallpaper?.category);
}

function categoryMatches(wallpaper,target){
    const value = normalizeText(wallpaper?.category);
    const wanted = String(target || "").trim();
    if(!wanted) return false;
    if(value === normalizeText(wanted)) return true;
    const definition = categoryCatalog.find(item => item.id === wanted);
    if(!definition) return false;
    return (definition.aliases || []).some(alias => value === normalizeText(alias));
}

function getQuality(resolution){
    if(!resolution) return "HD";

    const numbers = String(resolution).match(/\d+/g);
    if(!numbers || numbers.length < 2) return "HD";

    const width = Number(numbers[0]);
    const height = Number(numbers[1]);
    const maxSide = Math.max(width,height);
    const minSide = Math.min(width,height);

    if(maxSide >= 3840 || minSide >= 2160) return "4K";
    if(maxSide >= 2560 || minSide >= 1440) return "2K";
    if(maxSide >= 1920 || minSide >= 1080) return "FHD";
    return "HD";
}

function formatNumber(value){
    const number = Number(value || 0);
    if(!Number.isFinite(number)) return "0";
    if(number >= 1000000) return `${(number / 1000000).toFixed(number >= 10000000 ? 0 : 1)}M`;
    if(number >= 1000) return `${(number / 1000).toFixed(number >= 100000 ? 0 : 1)}K`;
    return number.toLocaleString("ar-MA");
}

function escapeHTML(value){
    return String(value ?? "")
        .replace(/&/g,"&amp;")
        .replace(/</g,"&lt;")
        .replace(/>/g,"&gt;")
        .replace(/"/g,"&quot;")
        .replace(/'/g,"&#039;");
}


function mapDirectWallpaperRow(row){
    return {
        id:Number(row.id),title:row.title??"",category:row.category??"other",
        thumbnail:row.thumbnail??row.image??"",image:row.image??row.thumbnail??"",
        resolution:row.resolution??"",size:row.size??"",
        downloads:Number(row.downloads??0),likes:Number(row.likes??0),views:Number(row.views??0),
        rating:Number(row.rating??0),ratingCount:Number(row.rating_count??row.ratingCount??0),
        ratingSum:Number(row.rating_sum??row.ratingSum??0),author:row.author??"WallpaperHub",
        date:row.date??"",colors:Array.isArray(row.colors)?row.colors:[],
        tags:Array.isArray(row.tags)?row.tags:[],featured:Boolean(row.featured),
        todayWallpaper:Boolean(row.today_wallpaper??row.todayWallpaper),popular:Boolean(row.popular),
        type:row.type??"image",animated:Boolean(row.animated),source:row.source??"",device:row.device??"all"
    };
}

async function fetchWallpaperPage(offset){
    let controller=null;
    let timeoutId=null;
    try{
        controller=new AbortController();
        timeoutId=window.setTimeout(()=>controller.abort(),12000);
        const response=await fetch(
            `${API_URL}?limit=${WALLPAPER_DATA_PAGE_SIZE}&offset=${offset}`,
            {headers:{Accept:"application/json"},cache:"default",signal:controller.signal}
        );
        if(!response.ok) throw new Error("Wallpaper API HTTP "+response.status);
        const data=await response.json();
        if(!Array.isArray(data)) throw new Error("Wallpaper API returned an invalid page");
        const nextHeader=Number(response.headers.get("X-Next-Offset"));
        const moreHeader=response.headers.get("X-Has-More");
        return {
            items:data,
            nextOffset:Number.isFinite(nextHeader)&&nextHeader>offset?nextHeader:offset+data.length,
            hasMore:moreHeader==="1"||(moreHeader===null&&data.length>=WALLPAPER_DATA_PAGE_SIZE)
        };
    }catch(apiError){
        console.warn("WALLPAPERS API PAGE FAILED — USING PAGED SUPABASE FALLBACK:",apiError?.message||apiError);
        const {supabase}=await import("./supabase.js");
        const {data,error}=await supabase.from("wallpapers").select("*")
            .order("id",{ascending:false})
            .range(offset,offset+WALLPAPER_DATA_PAGE_SIZE);
        if(error) throw error;
        const rows=Array.isArray(data)?data:[];
        const hasMore=rows.length>WALLPAPER_DATA_PAGE_SIZE;
        const pageRows=hasMore?rows.slice(0,WALLPAPER_DATA_PAGE_SIZE):rows;
        return {items:pageRows.map(mapDirectWallpaperRow),nextOffset:offset+pageRows.length,hasMore};
    }finally{
        if(timeoutId!==null) window.clearTimeout(timeoutId);
    }
}

async function loadNextWallpaperDataPage(){
    if(!wallpaperHasMore) return [];
    if(wallpaperPagePromise) return wallpaperPagePromise;
    wallpaperPagePromise=(async()=>{
        const page=await fetchWallpaperPage(wallpaperNextOffset);
        const known=new Set(allWallpapers.map(item=>String(item.id)));
        const fresh=page.items.filter(item=>{
            const id=String(item?.id??"").trim();
            if(!id||known.has(id)) return false;
            known.add(id);
            return true;
        });
        allWallpapers.push(...fresh);
        wallpaperNextOffset=page.nextOffset;
        wallpaperHasMore=page.hasMore&&page.nextOffset>0&&page.items.length>0;
        return fresh;
    })();
    try{return await wallpaperPagePromise;}
    finally{wallpaperPagePromise=null;}
}

async function ensureAllWallpapersLoaded(){
    while(wallpaperHasMore){
        const added=await loadNextWallpaperDataPage();
        if(!added.length&&wallpaperHasMore) break;
    }
    preparePage();
}

async function loadWallpapers(){
    loading.style.display="flex";
    emptyState.style.display="none";
    wallpapersGrid.replaceChildren();
    allWallpapers=[];
    pageWallpapers=[];
    visibleWallpapers=[];
    wallpaperNextOffset=0;
    wallpaperHasMore=true;
    wallpaperRenderedCount=0;

    try{
        await loadNextWallpaperDataPage();
        await ensureCategoryCatalog();
        preparePage();
        if(["downloaded","liked","recommended"].includes(type) ||
           ["downloads","rating","likes"].includes(sortSelect?.value)){
            await ensureAllWallpapersLoaded();
            preparePage();
        }
        applyFilters();
        setupWallpaperLoadObserver();
        syncFavoritesOnLogin().catch(()=>{});
    }catch(error){
        console.error("Wallpaper load error:",error);
        loading.style.display="none";
        wallpapersGrid.replaceChildren();
        emptyState.style.display="block";
        const title=emptyState.querySelector("h3");
        const message=emptyState.querySelector("p");
        if(title) title.textContent="تعذر تحميل الخلفيات";
        if(message) message.textContent="تعذر الاتصال بالخادم أو قاعدة البيانات. اضغط إعادة المحاولة بعد لحظات.";
        wallpaperHasMore=false;
        syncWallpaperLoadMoreUi();
    }
}

function preparePage(){
    pageWallpapers = [...allWallpapers];

    if(type === "pixabay"){
        currentFilter = "pixabay";
        pageTitle.textContent = "صور من Pixabay";
        return;
    }

    if(type === "other"){
        pageWallpapers = pageWallpapers.filter(wallpaper => categoryMatches(wallpaper,"other"));
        pageTitle.textContent = categoryNames.other || "خلفيات أخرى";
        return;
    }


    pageWallpapers = [...allWallpapers];

    if(category){
        if(normalizeText(category) !== "all"){
            pageWallpapers = pageWallpapers.filter(wallpaper => categoryMatches(wallpaper,category));
        }
        pageTitle.textContent = categoryNames[category] || "الخلفيات";
        return;
    }

    if(type === "latest"){
        pageTitle.textContent = typeNames.latest;
        pageWallpapers.sort((a,b) => Number(b.id || 0) - Number(a.id || 0));
        return;
    }

    if(type === "popular"){
        pageTitle.textContent = typeNames.popular;
        pageWallpapers = pageWallpapers.filter(wallpaper => wallpaper.popular === true || wallpaper.popular === "true");
        return;
    }

    if(type === "downloaded"){
        pageTitle.textContent = typeNames.downloaded;
        pageWallpapers = pageWallpapers.filter(wallpaper => Number(wallpaper.downloads || 0) > 0);
        pageWallpapers.sort((a,b) => Number(b.downloads || 0) - Number(a.downloads || 0));
        return;
    }

    if(type === "liked"){
        pageTitle.textContent = typeNames.liked;
        pageWallpapers = pageWallpapers.filter(wallpaper => Number(wallpaper.likes || 0) > 0);
        pageWallpapers.sort((a,b) => Number(b.likes || 0) - Number(a.likes || 0));
        return;
    }

    if(type === "recommended"){
        pageTitle.textContent = typeNames.recommended;
        pageWallpapers.sort((a,b) => {
            const scoreA = Number(a.rating || 0) * 10 + Number(a.downloads || 0) + (a.popular ? 50 : 0);
            const scoreB = Number(b.rating || 0) * 10 + Number(b.downloads || 0) + (b.popular ? 50 : 0);
            return scoreB - scoreA;
        });
        return;
    }

    pageTitle.textContent = "جميع الخلفيات";
}

function applySort(list){
    const sort = sortSelect?.value || "default";
    if(sort === "latest") list.sort((a,b) => Number(b.id || 0) - Number(a.id || 0));
    if(sort === "downloads") list.sort((a,b) => Number(b.downloads || 0) - Number(a.downloads || 0));
    if(sort === "rating") list.sort((a,b) => Number(b.rating || 0) - Number(a.rating || 0));
    if(sort === "likes") list.sort((a,b) => Number(b.likes || 0) - Number(a.likes || 0));
}

let pixabayWallpapers = [];
let pixabayRequestId = 0;

async function loadPixabayWallpapers(){
    const requestId = ++pixabayRequestId;
    wallpaperHasMore=false;
    wallpaperRenderedCount=0;
    loading.style.display = "flex";
    emptyState.style.display = "none";
    wallpapersGrid.innerHTML = "";
    pageTitle.textContent = "✨ خلفيات أخرى";

    try{
        const response = await fetch(
            "/api/pixabay-wallpapers?q=wallpaper%20backgrounds&per_page=24",
            {cache:"no-store"}
        );
        if(!response.ok) throw new Error("Pixabay API " + response.status);

        const data = await response.json();
        if(requestId !== pixabayRequestId) return;

        pixabayWallpapers = Array.isArray(data?.wallpapers) ? data.wallpapers : [];
        visibleWallpapers = pixabayWallpapers.map((wall,index)=>({
            ...wall,
            id: wall.id || ("pixabay-" + index),
            source: "pixabay"
        }));

        loading.style.display = "none";
        wallpaperCount.textContent = `${visibleWallpapers.length.toLocaleString("ar-MA")} خلفية`;
        renderWallpapers();
    }catch(error){
        if(requestId !== pixabayRequestId) return;
        console.warn("PIXABAY ALL-WALLPAPERS ERROR:",error);
        loading.style.display = "none";
        wallpapersGrid.innerHTML = "";
        emptyState.style.display = "block";
        const title = emptyState.querySelector("h3");
        const message = emptyState.querySelector("p");
        if(title) title.textContent = "تعذر تحميل خلفيات أخرى";
        if(message) message.textContent = "تحقق من إعداد PIXABAY_API_KEY في Vercel ثم أعد المحاولة.";
        wallpaperCount.textContent = "0 خلفية";
    }
}

const weatherKeywords = {
    sunny:["sunny","sun","sunshine","clear sky","clear","مشمس","شمس","صحو","سماء صافية"],
    cloudy:["cloudy","cloud","overcast","grey sky","غائم","غيوم","سحب","سحابي"],
    rainy:["rain","rainy","rainfall","wet","مطر","ممطر","ممطرة","قطرات"],
    snowy:["snow","snowy","winter","ice","frost","ثلج","ثلجي","جليد","شتاء"],
    stormy:["storm","thunder","lightning","thunderstorm","عاصفة","رعد","برق","عاصف"],
    sunset:["sunset","sunrise","dusk","dawn","golden hour","غروب","شروق"]
};
function wallpaperMatchesWeather(wallpaper,weatherType){
    const fields = [wallpaper?.weather,wallpaper?.weather_type,wallpaper?.timeOfDay,wallpaper?.time_of_day,wallpaper?.title,wallpaper?.description,wallpaper?.category,wallpaper?.tags,wallpaper?.colors];
    const text = normalizeText(fields.map(value => Array.isArray(value) ? value.join(" ") : String(value ?? "")).join(" "));
    return (weatherKeywords[weatherType] || []).map(normalizeText).some(keyword => keyword && text.includes(keyword));
}
const WEATHER_SYSTEM_STORAGE_KEY = "wallpaperhub_weather_system_enabled";
const weatherSystemToggle = document.getElementById("weatherSystemToggle");
const weatherToggleLabel = document.getElementById("weatherToggleLabel");
const weatherSection = document.getElementById("weather-section");

function isWeatherSystemEnabled(){
    return weatherSystemToggle ? weatherSystemToggle.checked : true;
}
function syncWeatherSystemState(){
    const enabled = isWeatherSystemEnabled();
    if(weatherSection){
        weatherSection.classList.toggle("weather-disabled", !enabled);
        weatherSection.setAttribute("aria-disabled", String(!enabled));
    }
    if(weatherToggleLabel) weatherToggleLabel.textContent = enabled ? "مفعّل" : "متوقف";
    if(weatherSystemToggle){
        weatherSystemToggle.setAttribute("aria-label", enabled ? "إيقاف نظام حسب الطقس" : "تفعيل نظام حسب الطقس");
    }
    document.querySelectorAll(".weather-chip").forEach(button => {
        button.disabled = !enabled;
    });
    const locationButton = document.getElementById("weatherLocationBtn");
    if(locationButton) locationButton.disabled = !enabled;
}
function initializeWeatherSystemToggle(){
    if(!weatherSystemToggle) return;
    try{
        const saved = localStorage.getItem(WEATHER_SYSTEM_STORAGE_KEY);
        weatherSystemToggle.checked = saved === null ? true : saved === "true";
    }catch(error){
        weatherSystemToggle.checked = true;
    }
    syncWeatherSystemState();
    weatherSystemToggle.addEventListener("change", () => {
        const enabled = weatherSystemToggle.checked;
        try{ localStorage.setItem(WEATHER_SYSTEM_STORAGE_KEY, String(enabled)); }catch(error){}
        syncWeatherSystemState();
        // إذا أُوقف النظام أثناء اختيار حالة طقس، نرجع إلى الكل حتى لا تبقى
        // تصفية الطقس مخفية وتؤثر في نتائج بقية الفلاتر.
        if(!enabled && currentFilter.startsWith("weather-")){
            currentFilter = "all";
            document.querySelectorAll(".weather-chip").forEach(button => button.classList.toggle("active", button.dataset.weather === "all"));
            filterButtons.forEach(button => button.classList.toggle("active", button.dataset.filter === "all"));
            pageTitle.textContent = "جميع الخلفيات";
            const status = document.getElementById("weatherStatus");
            if(status) status.textContent = "نظام الطقس متوقف. الفلاتر والأقسام الأخرى تعمل بشكل مستقل.";
            applyFilters();
        }else{
            const status = document.getElementById("weatherStatus");
            if(status) status.textContent = enabled
                ? "نظام الطقس مفعّل. يمكنك اختيار حالة الطقس."
                : "نظام الطقس متوقف. الفلاتر والأقسام الأخرى تعمل بشكل مستقل.";
        }
    });
}

function setWeatherFilter(weatherType,label){
    if(!isWeatherSystemEnabled()) return;
    currentFilter = weatherType === "all" ? "all" : `weather-${weatherType}`;
    document.querySelectorAll(".weather-chip").forEach(button => button.classList.toggle("active",button.dataset.weather === weatherType));
    filterButtons.forEach(button => button.classList.toggle("active",weatherType === "all" && button.dataset.filter === "all"));
    document.querySelectorAll(".category-item").forEach(button => button.classList.remove("active"));
    pageTitle.textContent = weatherType === "all" ? "جميع الخلفيات" : `خلفيات ${label}`;
    const status = document.getElementById("weatherStatus");
    if(status) status.textContent = weatherType === "all" ? "كتظهر جميع الخلفيات." : "تصفية حسب الكلمات والتاغات المتوفرة في بيانات الخلفيات.";
    applyFilters();
}
async function filterByCurrentWeather(){
    if(!isWeatherSystemEnabled()) return;
    const button = document.getElementById("weatherLocationBtn");
    const status = document.getElementById("weatherStatus");
    if(!navigator.geolocation){if(status) status.textContent="المتصفح لا يدعم تحديد الموقع. اختار حالة الطقس يدويًا.";return;}
    if(button) button.disabled=true;
    if(status) status.textContent="كنحاولو نحددو الطقس الحالي...";
    try{
        const position = await new Promise((resolve,reject)=>navigator.geolocation.getCurrentPosition(resolve,reject,{enableHighAccuracy:false,timeout:9000,maximumAge:600000}));
        const {latitude,longitude}=position.coords;
        const response=await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(latitude)}&longitude=${encodeURIComponent(longitude)}&current=weather_code&timezone=auto`,{cache:"no-store"});
        if(!response.ok) throw new Error("Weather service unavailable");
        const data=await response.json(), code=Number(data?.current?.weather_code);
        let weatherType="sunny";
        if([0,1].includes(code)) weatherType="sunny";
        else if([2,3,45,48].includes(code)) weatherType="cloudy";
        else if([51,53,55,56,57,61,63,65,66,67,80,81,82].includes(code)) weatherType="rainy";
        else if([71,73,75,77,85,86].includes(code)) weatherType="snowy";
        else if([95,96,99].includes(code)) weatherType="stormy";
        const labels={sunny:"مشمس",cloudy:"غائم",rainy:"ممطر",snowy:"ثلجي",stormy:"عاصف"};
        setWeatherFilter(weatherType,labels[weatherType]);
        if(status) status.textContent=`الطقس الحالي: ${labels[weatherType]}. تمت تصفية الخلفيات الموسومة به.`;
    }catch(error){
        console.warn("CURRENT WEATHER FILTER ERROR:",error);
        if(status) status.textContent="ما قدرناش نجيبو الطقس. سمح بتحديد الموقع أو اختار حالة الطقس يدويًا.";
    }finally{if(button) button.disabled=false;}
}


// ============================
// البحث بالألوان
// ============================
let currentColor = "all";
const COLOR_LABELS = {red:"أحمر",orange:"برتقالي",yellow:"أصفر",green:"أخضر",teal:"سماوي",blue:"أزرق",purple:"بنفسجي",pink:"وردي",brown:"بني",black:"أسود",white:"أبيض",gray:"رمادي"};

function colorBucket(hex){
    const m=/^#?([0-9a-f]{6})$/i.exec(String(hex||"").trim());
    if(!m) return null;
    const n=parseInt(m[1],16);
    const r=(n>>16)/255, g=((n>>8)&255)/255, b=(n&255)/255;
    const max=Math.max(r,g,b), min=Math.min(r,g,b), l=(max+min)/2;
    if(l<=0.07) return "black";
    if(l>=0.93) return "white";
    const d=max-min;
    const sat=d===0?0:d/(1-Math.abs(2*l-1));
    if(sat<0.12) return l<0.18?"black":(l>0.85?"white":"gray");
    let h;
    if(max===r) h=((g-b)/d)%6;
    else if(max===g) h=(b-r)/d+2;
    else h=(r-g)/d+4;
    h*=60; if(h<0) h+=360;
    if(h<15||h>=345) return (l<0.32&&sat<0.55)?"brown":"red";
    if(h<45) return (l<0.35&&sat<0.6)?"brown":"orange";
    if(h<70) return "yellow";
    if(h<160) return "green";
    if(h<195) return "teal";
    if(h<255) return "blue";
    if(h<290) return "purple";
    return "pink";
}
function wallpaperMatchesColor(wallpaper,color){
    const colors=Array.isArray(wallpaper?.colors)?wallpaper.colors:[];
    return colors.slice(0,4).some(hex=>colorBucket(hex)===color);
}
async function ensureWallpaperColors(onProgress){
    const missing=allWallpapers.filter(w=>!(Array.isArray(w.colors)&&w.colors.length));
    for(let i=0;i<missing.length;i+=60){
        const batch=missing.slice(i,i+60);
        try{
            const response=await fetch("/api/wallpaper-colors",{
                method:"POST",
                headers:{"Content-Type":"application/json",Accept:"application/json"},
                body:JSON.stringify({ids:batch.map(w=>w.id)})
            });
            if(response.ok){
                const data=await response.json();
                const map=data?.colors||{};
                batch.forEach(w=>{ if(Array.isArray(map[w.id])) w.colors=map[w.id]; });
            }
        }catch(_e){ /* keep going; uncolored items just won't match */ }
        onProgress?.(Math.min(i+60,missing.length),missing.length);
    }
}
async function selectColor(color){
    currentColor=color;
    document.querySelectorAll(".color-dot").forEach(btn=>
        btn.classList.toggle("active",btn.dataset.color===color));
    const status=document.getElementById("colorStatus");
    if(color==="all"){
        if(status) status.textContent="";
        applyFilters();
        return;
    }
    if(status) status.textContent="كنجهزو الألوان…";
    try{
        if(wallpaperHasMore){ await ensureAllWallpapersLoaded(); preparePage(); }
        await ensureWallpaperColors((done,total)=>{
            if(status&&total) status.textContent=`كنحللو ألوان الخلفيات… ${done}/${total}`;
        });
    }catch(error){
        console.warn("COLOR SEARCH ERROR:",error?.message||error);
    }
    if(status) status.textContent="";
    pageTitle.textContent=`خلفيات باللون ${COLOR_LABELS[color]||""}`;
    applyFilters();
}
document.querySelectorAll(".color-dot").forEach(btn=>
    btn.addEventListener("click",()=>void selectColor(btn.dataset.color||"all")));

function buildFilteredWallpaperList(source=pageWallpapers){
    let results=[...source];
    const search=normalizeText(searchInput?.value||"");
    if(search){
        results=results.filter(wallpaper=>{
            const title=normalizeText(wallpaper.title);
            const tags=Array.isArray(wallpaper.tags)?normalizeText(wallpaper.tags.join(" ")):normalizeText(wallpaper.tags);
            const wallCategory=normalizeText(wallpaper.category);
            return title.includes(search)||tags.includes(search)||wallCategory.includes(search);
        });
    }
    if(currentFilter==="quality-4k"){
        results=results.filter(wallpaper=>getQuality(wallpaper.resolution)==="4K");
    }else if(currentFilter==="device-phone"||currentFilter==="device-desktop"||currentFilter==="device-tablet"){
        const device=currentFilter.slice("device-".length);
        results=results.filter(wallpaper=>{
            const storedDevice=normalizeText(wallpaper.device||"all");
            return storedDevice==="all"||storedDevice===device;
        });
    }else if(currentFilter==="downloads"||currentFilter==="downloaded"){
        results=results.filter(wallpaper=>Number(wallpaper.downloads||0)>0);
        results.sort((a,b)=>Number(b.downloads||0)-Number(a.downloads||0));
    }else if(currentFilter==="rating"){
        results.sort((a,b)=>Number(b.rating||0)-Number(a.rating||0));
    }else if(currentFilter==="likes"||currentFilter==="liked"){
        results=results.filter(wallpaper=>Number(wallpaper.likes||0)>0);
        results.sort((a,b)=>Number(b.likes||0)-Number(a.likes||0));
    }else if(currentFilter==="latest"){
        results.sort((a,b)=>Number(b.id||0)-Number(a.id||0));
    }else if(currentFilter==="popular"){
        results=results.filter(wallpaper=>wallpaper.popular===true||wallpaper.popular==="true");
    }else if(currentFilter==="recommended"){
        results.sort((a,b)=>{
            const scoreA=Number(a.rating||0)*10+Number(a.downloads||0)+(a.popular?50:0);
            const scoreB=Number(b.rating||0)*10+Number(b.downloads||0)+(b.popular?50:0);
            return scoreB-scoreA;
        });
    }else if(currentFilter==="featured"){
        results=results.filter(wallpaper=>wallpaper.featured===true);
    }else if(currentFilter==="wallhaven"){
        results=results.filter(wallpaper=>normalizeText(wallpaper.source)==="wallhaven");
    }else if(currentFilter.startsWith("weather-")){
        const weatherType=currentFilter.slice("weather-".length);
        results=results.filter(wallpaper=>wallpaperMatchesWeather(wallpaper,weatherType));
    }else if(currentFilter!=="all"){
        results=results.filter(wallpaper=>categoryMatches(wallpaper,currentFilter));
    }
    if(currentColor!=="all"){
        results=results.filter(wallpaper=>wallpaperMatchesColor(wallpaper,currentColor));
    }
    applySort(results);
    return results;
}

function applyFilters(options={}){
    if(currentFilter==="pixabay"){
        loadPixabayWallpapers();
        return;
    }

    const appendOnly=options.appendOnly===true;
    const previousRenderedIds=appendOnly
        ? visibleWallpapers.slice(0,wallpaperRenderedCount).map(item=>String(item.id))
        : [];
    const nextVisible=buildFilteredWallpaperList();
    const keepsRenderedPrefix=appendOnly&&previousRenderedIds.every((id,index)=>
        String(nextVisible[index]?.id??"")===id
    );

    visibleWallpapers=nextVisible;
    wallpaperCount.textContent=`${visibleWallpapers.length.toLocaleString("ar-MA")}${wallpaperHasMore?"+":""} خلفية`;
    loading.style.display="none";
    emptyState.style.display=!visibleWallpapers.length&&!wallpaperHasMore?"block":"none";

    if(!keepsRenderedPrefix){
        renderWallpapers();
        return;
    }
    syncWallpaperLoadMoreUi();
    renderNextWallpaperBatch();
}

const specialFilterGroups = [
    {
        title:"🔥 الترتيب والتفاعل",
        icon:"local_fire_department",
        items:[
            ["popular","الأكثر شعبية","local_fire_department"],
            ["latest","الأحدث","new_releases"],
            ["downloads","الأكثر تحميلاً","file_download"],
            ["rating","الأعلى تقييماً","star"],
            ["likes","الأكثر إعجاباً","favorite"],
            ["recommended","المقترحة لك","auto_awesome"],
            ["featured","الخلفيات المميزة","verified"]
        ]
    },
    {
        title:"📐 الجودة والأجهزة",
        icon:"tune",
        items:[
            ["quality-4k","دقة 4K","4k"],
            ["device-phone","خلفيات الهاتف","smartphone"],
            ["device-desktop","خلفيات الكمبيوتر","desktop_windows"],
            ["device-tablet","خلفيات الأجهزة اللوحية","tablet"]
        ]
    },
    {
        title:"🌐 مصادر ومكتبات خارجية",
        icon:"collections",
        items:[
            ["wallhaven","Wallhaven","wallpaper"],
            ["pixabay","استكشاف صور إضافية","photo_library"]
        ]
    }
];

function buildCategoryGroups(){
    const categoryGroups = (window.WallpaperHubCategoryGroups || []).map(group => ({
        title:group.title || "التصنيفات",
        icon:group.icon || "category",
        items:categoryCatalog
            .filter(category => category.group === group.id)
            .map(category => [
                category.id,
                (category.emoji ? category.emoji + " " : "") + category.name,
                category.icon || "category"
            ])
    })).filter(group => group.items.length);
    return [...specialFilterGroups, ...categoryGroups];
}

function renderCategoriesPanel(){
    if(!categoriesContent) return;
    categoriesContent.innerHTML = "";
    buildCategoryGroups().forEach(group => {
        const section = document.createElement("section");
        const title = document.createElement("div");
        title.className = "category-group-title";
        title.append(createIcon(group.icon),document.createTextNode(group.title));
        const items = document.createElement("div");
        items.className = "category-items";
        group.items.forEach(([value,label,icon]) => {
            const button = document.createElement("button");
            button.type = "button";
            button.className = "category-item";
            button.dataset.filter = value;
            button.append(createIcon(icon),document.createTextNode(label));
            button.addEventListener("click",()=>selectFilter(value,label));
            items.appendChild(button);
        });
        section.append(title,items);
        categoriesContent.appendChild(section);
    });
}

async function selectFilter(value,label){
    currentFilter = value;
    filterButtons.forEach(btn => btn.classList.toggle("active",btn.dataset.filter === value));
    document.querySelectorAll(".category-item").forEach(btn => btn.classList.toggle("active",btn.dataset.filter === value));

    if(value === "all") pageTitle.textContent = "جميع الخلفيات";
    else pageTitle.textContent = ({
        "quality-4k":"خلفيات بدقة 4K",
        "device-phone":"خلفيات الهاتف",
        "device-desktop":"خلفيات الكمبيوتر",
        "device-tablet":"خلفيات الأجهزة اللوحية",
        downloads:"الأكثر تحميلاً",
        rating:"الأعلى تقييماً",
        likes:"الأكثر إعجاباً",
        popular:"الأكثر شعبية",
        latest:"الأحدث",
        recommended:"المقترحة لك",
        featured:"الخلفيات المميزة",
        wallhaven:"Wallhaven",
        pixabay:"استكشاف صور إضافية"
    })[value] || categoryNames[value] || label || "الخلفيات";

    closeCategoriesPanel();
    if(["downloads","rating","likes","recommended"].includes(value)&&wallpaperHasMore){
        wallpaperLoadInProgress=true;
        syncWallpaperLoadMoreUi();
        try{
            await ensureAllWallpapersLoaded();
            preparePage();
        }catch(error){
            console.warn("FILTER DATA LOAD ERROR:",error?.message||error);
        }finally{
            wallpaperLoadInProgress=false;
            syncWallpaperLoadMoreUi();
        }
    }
    applyFilters();
}

function openCategoriesPanel(){
    if(!categoriesPanel) return;
    renderCategoriesPanel();
    categoriesPanel.classList.add("is-open");
    categoriesPanel.setAttribute("aria-hidden","false");
    allCategoriesBtn?.setAttribute("aria-expanded","true");
    document.body.classList.add("categories-open");
}

function closeCategoriesPanel(){
    if(!categoriesPanel) return;
    categoriesPanel.classList.remove("is-open");
    categoriesPanel.setAttribute("aria-hidden","true");
    allCategoriesBtn?.setAttribute("aria-expanded","false");
    document.body.classList.remove("categories-open");
}

function createIcon(name,className=""){
    const span = document.createElement("span");
    span.className = `material-icons ${className}`.trim();
    span.textContent = name;
    return span;
}

function createWallpaperCard(wallpaper,index){
    const card=document.createElement("article");
    card.className="wallpaper-card";
    card.dataset.id=String(wallpaper.id??"");

    const quality=getQuality(wallpaper.resolution);
    const image=document.createElement("img");
    image.src=getImageUrl(wallpaper.thumbnail||wallpaper.image||"");
    image.alt=String(wallpaper.title||"Wallpaper");
    image.loading=index<4?"eager":"lazy";
    image.decoding="async";
    image.sizes="(max-width: 600px) 48vw, (max-width: 900px) 31vw, 22vw";
    if("fetchPriority" in image) image.fetchPriority=index===0?"high":(index<4?"auto":"low");
    image.addEventListener("error",()=>{
        // A wallpaper whose file is gone should disappear, not sit
        // in the grid as a broken/logo card.
        card.remove();
    },{once:true});

    const qualityBadge=document.createElement("span");
    qualityBadge.className="quality-badge";
    qualityBadge.textContent=quality;

    const favoriteButton=document.createElement("button");
    favoriteButton.type="button";
    favoriteButton.className="card-favorite";
    favoriteButton.setAttribute("aria-label",isFavorite(wallpaper.id)?"إزالة من المفضلة":"إضافة إلى المفضلة");
    updateFavoriteButton(favoriteButton,wallpaper.id);
    favoriteButton.addEventListener("click",event=>{
        event.stopPropagation();
        toggleFavorite(wallpaper.id,favoriteButton);
    });

    const overlay=document.createElement("div");
    overlay.className="wallpaper-overlay";
    const title=document.createElement("div");
    title.className="wallpaper-title";
    title.textContent=wallpaper.title||"Wallpaper";

    const meta=document.createElement("div");
    meta.className="wallpaper-meta";
    const resolution=document.createElement("span");
    resolution.className="wallpaper-resolution";
    resolution.textContent=wallpaper.resolution||quality;

    const stats=document.createElement("div");
    stats.className="wallpaper-stats";
    const downloads=document.createElement("span");
    downloads.className="wallpaper-stat";
    downloads.append(createIcon("file_download"),document.createTextNode(formatNumber(wallpaper.downloads)));
    const likes=document.createElement("span");
    likes.className="wallpaper-stat";
    likes.append(createIcon("favorite"),document.createTextNode(formatNumber(wallpaper.likes)));
    stats.append(downloads,likes);
    meta.append(resolution,stats);
    overlay.append(title,meta);
    card.append(image,qualityBadge,favoriteButton,overlay);

    card.addEventListener("click",()=>{
        if(wallpaper.source==="pixabay"){
            const galleryItem={
                id:String(wallpaper.id??""),
                title:String(wallpaper.title||"خلفية"),
                image:String(wallpaper.image||wallpaper.thumbnail||""),
                thumbnail:String(wallpaper.thumbnail||wallpaper.image||""),
                resolution:String(wallpaper.resolution||""),
                category:String(wallpaper.category||"other"),
                source:"pixabay",
                pageURL:String(wallpaper.pageURL||""),
                downloads:Number(wallpaper.downloads||0),
                likes:Number(wallpaper.likes||0)
            };
            sessionStorage.setItem("selectedExternalWallpaper",JSON.stringify(galleryItem));
            location.href=`wallpaper.html?source=pixabay&id=${encodeURIComponent(galleryItem.id)}`;
            return;
        }
        localStorage.setItem("selectedWallpaper",String(wallpaper.id??""));
        location.href=`wallpaper.html?id=${encodeURIComponent(wallpaper.id)}`;
    });
    return card;
}

function renderNextWallpaperBatch(){
    if(wallpaperRenderedCount>=visibleWallpapers.length){
        syncWallpaperLoadMoreUi();
        return;
    }
    const fragment=document.createDocumentFragment();
    const end=Math.min(wallpaperRenderedCount+WALLPAPER_RENDER_BATCH_SIZE,visibleWallpapers.length);
    for(let index=wallpaperRenderedCount;index<end;index++){
        fragment.appendChild(createWallpaperCard(visibleWallpapers[index],index));
    }
    wallpapersGrid.appendChild(fragment);
    wallpaperRenderedCount=end;
    syncWallpaperLoadMoreUi();
    recheckWallpaperLoadObserver();
}

function renderWallpapers(){
    loading.style.display="none";
    wallpapersGrid.replaceChildren();
    wallpaperRenderedCount=0;
    wallpaperCount.textContent=`${visibleWallpapers.length.toLocaleString("ar-MA")}${wallpaperHasMore?"+":""} خلفية`;
    if(!visibleWallpapers.length&&!wallpaperHasMore){
        emptyState.style.display="block";
        syncWallpaperLoadMoreUi();
        return;
    }
    emptyState.style.display="none";
    renderNextWallpaperBatch();
    syncWallpaperLoadMoreUi();
}

function syncWallpaperLoadMoreUi(){
    if(!loadMoreSentinel) return;
    const needsMore=wallpaperHasMore||wallpaperRenderedCount<visibleWallpapers.length;
    loadMoreSentinel.hidden=!needsMore;
    loadMoreSentinel.setAttribute("aria-busy",wallpaperLoadInProgress?"true":"false");
    if(loadMoreSpinner) loadMoreSpinner.hidden=!wallpaperLoadInProgress;
    if(loadMoreText){
        if(wallpaperLoadInProgress) loadMoreText.textContent="جارٍ تحميل دفعة جديدة من الخلفيات…";
        else if(wallpaperLoadError) loadMoreText.textContent="تعذر التحميل. اضغط لإعادة المحاولة.";
        else if(wallpaperRenderedCount<visibleWallpapers.length) loadMoreText.textContent="مرّر للأسفل لعرض بقية هذه الدفعة";
        else if(wallpaperHasMore) loadMoreText.textContent="اقتربت من نهاية الصور المعروضة — سنحمّل المزيد تلقائياً";
        else loadMoreText.textContent="";
    }
    if(loadMoreButton){
        loadMoreButton.disabled=wallpaperLoadInProgress||!needsMore;
        loadMoreButton.textContent=wallpaperLoadInProgress?"جارٍ التحميل…":
            (wallpaperLoadError?"إعادة المحاولة":(wallpaperRenderedCount<visibleWallpapers.length?"عرض المزيد":"تحميل خلفيات إضافية"));
    }
}

function recheckWallpaperLoadObserver(){
    if(!wallpaperLoadObserver||!loadMoreSentinel||loadMoreSentinel.hidden) return;
    wallpaperLoadObserver.unobserve(loadMoreSentinel);
    requestAnimationFrame(()=>{
        if(!loadMoreSentinel.hidden) wallpaperLoadObserver.observe(loadMoreSentinel);
    });
}

function setupWallpaperLoadObserver(){
    if(!loadMoreSentinel) return;
    if(wallpaperLoadObserver) wallpaperLoadObserver.disconnect();
    if("IntersectionObserver" in window){
        wallpaperLoadObserver=new IntersectionObserver(entries=>{
            if(entries.some(entry=>entry.isIntersecting)) void loadMoreWallpaperContent();
        },{root:null,rootMargin:"700px 0px",threshold:0});
        if(!loadMoreSentinel.hidden) wallpaperLoadObserver.observe(loadMoreSentinel);
    }else{
        window.addEventListener("scroll",checkWallpaperLoadPosition,{passive:true});
    }
}

let wallpaperScrollCheckPending=false;
function checkWallpaperLoadPosition(){
    if(wallpaperScrollCheckPending) return;
    wallpaperScrollCheckPending=true;
    requestAnimationFrame(()=>{
        wallpaperScrollCheckPending=false;
        if(loadMoreSentinel&&!loadMoreSentinel.hidden&&
           loadMoreSentinel.getBoundingClientRect().top<window.innerHeight+700){
            void loadMoreWallpaperContent();
        }
    });
}

async function loadMoreWallpaperContent(){
    if(wallpaperLoadInProgress) return;
    wallpaperLoadInProgress=true;
    wallpaperLoadError=false;
    syncWallpaperLoadMoreUi();
    try{
        if(wallpaperRenderedCount<visibleWallpapers.length){
            renderNextWallpaperBatch();
            return;
        }
        if(wallpaperHasMore){
            await loadNextWallpaperDataPage();
            preparePage();
            applyFilters({appendOnly:true});
        }
    }catch(error){
        console.warn("LOAD MORE WALLPAPERS ERROR:",error?.message||error);
        wallpaperLoadError=true;
    }finally{
        wallpaperLoadInProgress=false;
        syncWallpaperLoadMoreUi();
        recheckWallpaperLoadObserver();
    }
}

// ============================
// المفضلة
// ============================

async function getCloudFavorites(){
    try{
        const {supabase} = await import("./supabase.js");
        const {data:sessionData} = await supabase.auth.getSession();
        const user = sessionData?.session?.user;
        if(!user?.id) return null;

        const local = JSON.parse(localStorage.getItem("favorites") || "[]").map(String);
        const rows = local
            .map(id => ({user_id:user.id,wallpaper_id:Number(id)}))
            .filter(row => Number.isFinite(row.wallpaper_id));

        if(rows.length){
            await supabase.from("favorites").upsert(rows,{onConflict:"user_id,wallpaper_id",ignoreDuplicates:true});
        }

        const {data,error} = await supabase
            .from("favorites")
            .select("wallpaper_id")
            .eq("user_id",user.id);

        if(error) throw error;

        const ids = [...new Set((data || []).map(row => String(row.wallpaper_id)))];
        localStorage.setItem("favorites",JSON.stringify(ids));
        return ids;
    }catch(error){
        console.warn("CLOUD FAVORITES LOAD ERROR:",error);
        return null;
    }
}

async function saveFavoriteToCloud(id){
    const {supabase} = await import("./supabase.js");
    const {data:sessionData} = await supabase.auth.getSession();
    const user = sessionData?.session?.user;
    if(!user?.id) return false;

    const {error} = await supabase.from("favorites").upsert(
        [{user_id:user.id,wallpaper_id:Number(id)}],
        {onConflict:"user_id,wallpaper_id",ignoreDuplicates:true}
    );
    if(error) throw error;
    return true;
}

async function removeFavoriteFromCloud(id){
    const {supabase} = await import("./supabase.js");
    const {data:sessionData} = await supabase.auth.getSession();
    const user = sessionData?.session?.user;
    if(!user?.id) return false;

    const {error} = await supabase.from("favorites")
        .delete()
        .eq("user_id",user.id)
        .eq("wallpaper_id",Number(id));
    if(error) throw error;
    return true;
}

async function syncFavoritesOnLogin(){
    const cloud = await getCloudFavorites();
    if(cloud !== null) applyFavoriteIcons();
}

function isFavorite(id){
    try{
        return JSON.parse(localStorage.getItem("favorites") || "[]")
            .map(String)
            .includes(String(id));
    }catch(_error){
        return false;
    }
}

function updateFavoriteButton(button,id){
    const active = isFavorite(id);
    button.innerHTML = "";
    button.append(createIcon(active ? "favorite" : "favorite_border"));
    button.classList.toggle("is-favorite",active);
    button.setAttribute("aria-label",active ? "إزالة من المفضلة" : "إضافة إلى المفضلة");
}

function applyFavoriteIcons(){
    document.querySelectorAll(".card-favorite").forEach(button => {
        const card = button.closest(".wallpaper-card");
        const id = card?.dataset.id;
        if(id) updateFavoriteButton(button,id);
    });
}

async function toggleFavorite(id,button){
    const key = String(id);
    let favorites;

    try{
        favorites = JSON.parse(localStorage.getItem("favorites") || "[]").map(String);
    }catch(_error){
        favorites = [];
    }

    const wasFavorite = favorites.includes(key);

    // تحديث الواجهة فورًا حتى لا يشعر المستخدم بتأخير الشبكة.
    favorites = wasFavorite
        ? favorites.filter(item => item !== key)
        : [...favorites,key];

    localStorage.setItem("favorites",JSON.stringify([...new Set(favorites)]));
    updateFavoriteButton(button,key);

    try{
        const {supabase} = await import("./supabase.js");
        const {data:sessionData} = await supabase.auth.getSession();
        const user = sessionData?.session?.user;

        if(user?.id && wasFavorite){
            await removeFavoriteFromCloud(key);
        }else if(!wasFavorite){
            if(user?.id) await saveFavoriteToCloud(key);
            window.WallpaperHubAnalytics?.trackFavorite?.(key);
        }
    }catch(error){
        // نعيد الحالة المحلية إذا فشلت المزامنة السحابية.
        const current = JSON.parse(localStorage.getItem("favorites") || "[]").map(String);
        const restored = wasFavorite
            ? [...new Set([...current,key])]
            : current.filter(item => item !== key);
        localStorage.setItem("favorites",JSON.stringify(restored));
        updateFavoriteButton(button,key);
        console.warn("FAVORITE SYNC ERROR:",error);
    }
}

// ============================
// البحث والفلاتر
// ============================

initializeWeatherSystemToggle();
searchInput.addEventListener("input",()=>{
    window.clearTimeout(wallpaperSearchTimer);
    wallpaperSearchTimer=window.setTimeout(async()=>{
        try{
            if(String(searchInput.value||"").trim()&&wallpaperHasMore){
                wallpaperLoadInProgress=true;
                syncWallpaperLoadMoreUi();
                await ensureAllWallpapersLoaded();
                preparePage();
            }
            applyFilters();
        }catch(error){
            console.warn("WALLPAPER SEARCH LOAD ERROR:",error?.message||error);
            applyFilters();
        }finally{
            wallpaperLoadInProgress=false;
            syncWallpaperLoadMoreUi();
        }
    },220);
});
document.querySelectorAll(".weather-chip").forEach(button => button.addEventListener("click",()=>{
    const value=button.dataset.weather||"all";
    const labels={all:"الكل",sunny:"مشمس",cloudy:"غائم",rainy:"ممطر",snowy:"ثلجي",stormy:"عاصف",sunset:"غروب"};
    setWeatherFilter(value,labels[value]||"حسب الطقس");
}));
document.getElementById("weatherLocationBtn")?.addEventListener("click",filterByCurrentWeather);

const initialSearch = String(params.get("search") || "").trim();
if(initialSearch && searchInput){
    searchInput.value = initialSearch;
    searchInput.dispatchEvent(new Event("input",{bubbles:true}));
}

searchBtn.addEventListener("click",() => {
    searchInput.focus();
    searchBox.scrollIntoView({behavior:"smooth",block:"center"});
});

advancedFilterBtn?.addEventListener("click",() => {
    if(categoriesPanel) openCategoriesPanel();
    else document.getElementById("filters")?.scrollIntoView({behavior:"smooth",block:"center"});
});

filterButtons.forEach(button => {
    button.addEventListener("click",() => {
        selectFilter(button.dataset.filter || "all",button.textContent.trim());
    });
});

allCategoriesBtn?.addEventListener("click",openCategoriesPanel);
closeCategoriesBtn?.addEventListener("click",closeCategoriesPanel);
document.querySelector("[data-close-categories]")?.addEventListener("click",closeCategoriesPanel);
document.addEventListener("keydown",event => {
    if(event.key === "Escape") closeCategoriesPanel();
});

loadMoreButton?.addEventListener("click",()=>void loadMoreWallpaperContent());

sortSelect?.addEventListener("change",async()=>{
    try{
        if(["downloads","rating","likes"].includes(sortSelect.value)&&wallpaperHasMore){
            wallpaperLoadInProgress=true;
            syncWallpaperLoadMoreUi();
            await ensureAllWallpapersLoaded();
            preparePage();
        }
    }catch(error){
        console.warn("WALLPAPER SORT LOAD ERROR:",error?.message||error);
    }finally{
        wallpaperLoadInProgress=false;
        syncWallpaperLoadMoreUi();
    }
    applyFilters();
});

function setView(mode){
    currentView = mode;
    wallpapersGrid.classList.toggle("compact-grid",mode === "compact");
    gridViewBtn?.classList.toggle("active",mode === "grid");
    compactViewBtn?.classList.toggle("active",mode === "compact");
}

gridViewBtn?.addEventListener("click",() => setView("grid"));
compactViewBtn?.addEventListener("click",() => setView("compact"));

backBtn.addEventListener("click",() => history.back());

let scrollTopFramePending=false;
window.addEventListener("scroll",()=>{
    if(scrollTopFramePending) return;
    scrollTopFramePending=true;
    requestAnimationFrame(()=>{
        scrollTopFramePending=false;
        scrollTopBtn.style.display=window.scrollY>500?"flex":"none";
    });
},{passive:true});

scrollTopBtn.addEventListener("click",() => {
    window.scrollTo({top:0,behavior:"smooth"});
});

setView("grid");
window.addEventListener("wallpaperhub:refresh-content",()=>{
    if(document.visibilityState==="visible") void loadWallpapers();
});
window.addEventListener("wallpaperhub:settings-loaded",()=>{
    if(document.visibilityState==="visible") void loadWallpapers();
});
loadWallpapers();
