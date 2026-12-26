// =====================================
// WallpaperHub wallpaper.js
// =====================================
import { supabase } from "./supabase.js";

console.log("WallpaperHub Player Loaded");

// الإعجابات لا تُخزّن محلياً؛ امسح أي بيانات قديمة بأمان.
try {
    localStorage.removeItem("likes");
    localStorage.removeItem("likedWallpapers");
} catch (error) {
    // قد يكون التخزين محجوباً في بعض أوضاع المتصفح؛ لا نوقف تحميل الصفحة.
    console.warn("LEGACY LIKE STORAGE CLEANUP SKIPPED:", error);
}
// ===============================
// URL Helper
// ===============================
function getImageUrl(url){

    if(!url)
        return "/assets/logo/wallpaperhub-w-logo.svg";

    if(
        url.startsWith("http://") ||
        url.startsWith("https://")
    ){
        return window.WallpaperHubSettings?.optimizeImageUrl(url) || url;
    }

    return "/" + url.replace(/^\/+/, "");

}
// HDR / Wide Color Gamut: preserve native browser color management.
 // لا نستخدم فلاتر اصطناعية؛ جودة HDR تعتمد على ملف أصلي يدعمها وعلى الجهاز والمتصفح.
function prepareWallpaperColorRendering(imageElement, wallpaper){
    if(!imageElement || !wallpaper) return;

    const hdrFormat = String(
        wallpaper.hdrFormat || wallpaper.hdr_format || wallpaper.hdrType || wallpaper.hdr_type || ""
    ).trim().toUpperCase();

    const colorSpace = String(
        wallpaper.colorSpace || wallpaper.color_space ||
        wallpaper.colorProfile || wallpaper.color_profile ||
        wallpaper.colorGamut || wallpaper.color_gamut || ""
    ).trim().toUpperCase();

    const isHDR = wallpaper.isHDR === true || wallpaper.is_hdr === true ||
        ["HDR10", "HDR10+", "DOLBY VISION", "HLG"].includes(hdrFormat);

    imageElement.dataset.wallpaperHdr = isHDR ? "true" : "false";
    imageElement.dataset.wallpaperHdrFormat = hdrFormat;
    imageElement.dataset.wallpaperColorSpace = colorSpace;
    imageElement.style.imageRendering = "auto";
}

// ===============================
// Media Detector
// ===============================
function isVideoMedia(wallpaper){
    if(!wallpaper)
        return false;
    if(wallpaper.type === "video")
        return true;
    const url =
    wallpaper.image || "";
    return [
        ".mp4",
        ".webm",
        ".mov",
        ".m3u8"
    ].some(ext =>
        url.toLowerCase().includes(ext)
    );
}

function isGifMedia(wallpaper){
    if(!wallpaper) return false;
    const type = String(wallpaper.type || "").toLowerCase();
    if(type === "gif") return true;
    return String(wallpaper.image || "").toLowerCase().includes(".gif");
}
// ===============================
// API
// ===============================
const API = "/api/wallpapers";

// مكافأة وقت الاستخدام: heartbeat كل 60 ثانية فقط عندما تكون الصفحة ظاهرة وفي الواجهة.
// الخادم هو من يحسب الثواني ويمنح النقاط؛ لا نرسل مدة من المتصفح ولا نعتمد على ساعة الجهاز.
(function startSecureActiveTimeRewards(){
    if(window.__wallpaperHubActiveRewardTrackerStarted) return;
    window.__wallpaperHubActiveRewardTrackerStarted = true;
    let timer = null;
    let requestInProgress = false;
    const HEARTBEAT_MS = 60 * 1000;
    function isActivelyViewing(){
        return document.visibilityState === "visible" && document.hasFocus();
    }
    async function heartbeat(){
        if(requestInProgress || !isActivelyViewing()) return;
        try{
            const {data,error} = await supabase.auth.getSession();
            if(error || !data?.session?.access_token) return;
            requestInProgress = true;
            const response = await fetch("/api/rewards/activity-heartbeat",{
                method:"POST",
                headers:{Authorization:`Bearer ${data.session.access_token}`,"Content-Type":"application/json"},
                body:"{}",
                cache:"no-store"
            });
            const result = await response.json().catch(()=>({}));
            if(response.ok && result.success && Number(result.awarded) > 0){
                window.dispatchEvent(new CustomEvent("wallpaperHubPointsChanged",{detail:{source:"active_time",points:Number(result.points || 0)}}));
                if(typeof window.showToast === "function"){
                    window.showToast(`مبروك! حصلت على ${Number(result.points || 0).toFixed(2)} نقطة مقابل نشاطك.`);
                }
            }
        }catch(error){
            console.warn("ACTIVE TIME HEARTBEAT ERROR:",error?.message || error);
        }finally{
            requestInProgress = false;
        }
    }
    function start(){
        if(timer) clearInterval(timer);
        if(isActivelyViewing()) heartbeat();
        timer = setInterval(heartbeat,HEARTBEAT_MS);
    }
    document.addEventListener("visibilitychange",()=>{ if(document.visibilityState === "visible") heartbeat(); });
    window.addEventListener("focus",heartbeat);
    window.addEventListener("blur",()=>{});
    window.addEventListener("pageshow",start);
    window.addEventListener("pagehide",()=>{if(timer){clearInterval(timer);timer=null;}});
    start();
})();
// ===============================
// Elements
// ===============================

// ===============================
// EXTENDED SIDE BACKGROUND
// يملأ الجانبين بنسخة مموهة من نفس الصورة، مع الحفاظ على الصورة الأصلية كاملة.
function updateWallpaperSideBackground(imageUrl, enabled = true) {
    const wrapper = wallImage?.closest(".wallpaper-preview-wrapper");
    if (!wrapper) return;

    let layer = wrapper.querySelector(":scope > .wallpaper-ambient-background");
    if (!layer) {
        layer = document.createElement("div");
        layer.className = "wallpaper-ambient-background";
        layer.setAttribute("aria-hidden", "true");
        Object.assign(layer.style, {
            position: "absolute",
            inset: "0",
            zIndex: "0",
            pointerEvents: "none",
            backgroundPosition: "center",
            backgroundRepeat: "no-repeat",
            backgroundSize: "cover",
            filter: "blur(18px) brightness(.68) saturate(.9)",
            transform: "scale(1.06)",
            transformOrigin: "center",
            transition: "opacity .2s ease",
            opacity: "0"
        });
        const computed = getComputedStyle(wrapper);
        if (computed.position === "static") wrapper.style.position = "relative";
        wrapper.style.overflow = "hidden";
        wrapper.insertBefore(layer, wrapper.firstChild);
    }

    if (!enabled || !imageUrl) {
        layer.style.opacity = "0";
        layer.style.backgroundImage = "none";
        return;
    }

    // استخدم نفس رابط الصورة الأصلية، ولا نغيّر أبعاد أو قصّ الصورة الأمامية.
    layer.style.backgroundImage = `url("${String(imageUrl).replace(/["\\]/g, "\\$&")}")`;
    layer.style.opacity = "1";

    if (wallImage) {
        const imageStyle = getComputedStyle(wallImage);
        if (imageStyle.position === "static") wallImage.style.position = "relative";
        wallImage.style.zIndex = "1";
    }
}


const wallImage =
document.getElementById("wallImage");
const wallVideo =
document.getElementById("wallVideo");
const panoramaCanvas = document.getElementById("panoramaCanvas");
const prevWallpaperBtn = document.getElementById("prevWallpaperBtn");
const nextWallpaperBtn = document.getElementById("nextWallpaperBtn");

const wallResolution =
document.getElementById("wallResolution");
const wallSize =
document.getElementById("wallSize");
const wallDownloads =
document.getElementById("wallDownloads");
const wallRating =
document.getElementById("wallRating");
const wallAuthor =
document.getElementById("wallAuthor");
const wallDate =
document.getElementById("wallDate");
const qualityBadge =
document.getElementById("qualityBadge");
const tagsContainer =
document.getElementById("tagsContainer");
const colorPalette =
document.getElementById("colorPalette");
const similarContainer =
document.getElementById("similarWallpapers");
const ratingCount =
document.getElementById("ratingCount");
const moreOptionsBtn =
document.getElementById("moreOptionsBtn");
const optionsMenu =
document.getElementById("optionsMenu");
const wallDescription =
document.getElementById("wallDescription");
const captureLocation =
document.getElementById("captureLocation");
const captureDate =
document.getElementById("captureDate");
const captureTime =
document.getElementById("captureTime");
const imageSource =
document.getElementById("imageSource");

const wallImageLink =
document.getElementById("wallImageLink");

const wallDirectImageLink =
document.getElementById("wallDirectImageLink");

const copyWallpaperPageLinkBtn =
document.getElementById("copyWallpaperPageLinkBtn");

const copyWallpaperDirectLinkBtn =
document.getElementById("copyWallpaperDirectLinkBtn");

const wallLikes = document.getElementById("wallLikes");
const wallViews = document.getElementById("wallViews");
const wallQuickRating = document.getElementById("wallQuickRating");
const wallQuickDate = document.getElementById("wallQuickDate");
if(moreOptionsBtn && optionsMenu){
moreOptionsBtn.onclick = ()=>{
optionsMenu.classList.toggle("active");
};
}
// ===============================
// Variables
// ===============================
const params =

new URLSearchParams(location.search);



let wallpaperId =

Number(params.get("id"))

||

Number(localStorage.getItem("selectedWallpaper"))

||

1;
let currentWallpaper = null;
let allWallpapers = [];
let categoryWallpapers = [];
let currentWallpaperIndex = -1;
// ===============================
// User Actions
// ===============================
function saveUserAction(key, id){
    if(["downloads","views"].includes(String(key)) && window.WallpaperHubSettings?.keepLocalActivity?.() === false) return;
    let list = [];
    try {
        const parsed = JSON.parse(localStorage.getItem(key) || "[]");
        list = Array.isArray(parsed) ? parsed : [];
    } catch (error) {
        console.warn("LOCAL ACTION DATA RESET:", key, error);
        list = [];
    }

    id = String(id);
    if(!list.map(String).includes(id)){
        list.push(id);
        try {
            localStorage.setItem(key, JSON.stringify(list));
        } catch (error) {
            console.warn("LOCAL ACTION SAVE ERROR:", key, error);
        }
    }
}


/* ===================================================
   Supabase User Action Sync
   يحفظ تفضيلات المستخدم على الحساب وليس على الجهاز فقط
   =================================================== */
async function syncUserActionToSupabase(type, id){
    if(id === null || id === undefined) return;

    const keyMap = {
        favorites:"favorite_ids",
        favorite:"favorite_ids",
        // الإعجابات لها نظام مستقل في جدول likes ولا تُحفظ داخل favorite_ids.
        likes:null,
        like:null,
        downloads:"download_ids",
        download:"download_ids",
        views:"view_ids",
        view:"view_ids"
    };

    const key = keyMap[String(type).toLowerCase()];
    if(!key) return;

    try{
        const { data: sessionData } = await supabase.auth.getSession();
        const user = sessionData?.session?.user;
        if(!user?.id) return;

        const readLocal = localKey => {
            try{
                const value = JSON.parse(localStorage.getItem(localKey) || "[]");
                return Array.isArray(value) ? value.map(String) : [];
            }catch{
                return [];
            }
        };

        const { data: cloud } = await supabase
            .from("user_profile_sync")
            .select("user_id,full_name,username,avatar_url,cover_url,bio,join_date,favorite_ids,download_ids,view_ids")
            .eq("user_id", user.id)
            .maybeSingle();

        const unique = values => [...new Set((values || [])
            .filter(value => value !== null && value !== undefined && String(value).trim() !== "")
            .map(String))];

        const merged = {
            user_id:user.id,
            full_name:cloud?.full_name || localStorage.getItem("userName") || "",
            username:cloud?.username || localStorage.getItem("username") || "",
            avatar_url:cloud?.avatar_url || localStorage.getItem("userAvatar") || "",
            cover_url:cloud?.cover_url || localStorage.getItem("userCover") || "",
            bio:cloud?.bio || localStorage.getItem("profileBio") || "",
            join_date:cloud?.join_date || localStorage.getItem("joinDate") || "",
            favorite_ids:unique([...(cloud?.favorite_ids || []), ...readLocal("favorites")]),
            download_ids:unique([...(cloud?.download_ids || []), ...readLocal("downloads")]),
            view_ids:unique([...(cloud?.view_ids || []), ...readLocal("views")])
        };

        merged[key] = unique([...(merged[key] || []), String(id)]);
        if(key === "favorite_ids" || window.WallpaperHubSettings?.keepLocalActivity?.() !== false){
            localStorage.setItem(
                key === "favorite_ids" ? "favorites" : key === "download_ids" ? "downloads" : "views",
                JSON.stringify(merged[key])
            );
        }

        // Avatar and cover are server-only fields: preserve them in the local merge,
        // but never include them in a browser-side upsert.
        const {avatar_url:_avatarUrl,cover_url:_coverUrl,...syncPayload}=merged;
        const { error } = await supabase
            .from("user_profile_sync")
            .upsert(syncPayload, { onConflict:"user_id" });

        if(error) throw error;
    }catch(error){
        console.error("SUPABASE USER ACTION SYNC ERROR:", error);
    }
}
/* ===================================================
   Private recommendation engagement tracking
   Records only aggregate active time for the signed-in account.
   =================================================== */
let activeWallpaperInterest = null;

function sendWallpaperInterestSeconds(wallpaperId, activeSeconds, state){
    return (async()=>{
        const {data,error} = await supabase.auth.getSession();
        if(error || !data?.session?.access_token) return;

        const response = await fetch("/api/recommendations/engagement",{
            method:"POST",
            headers:{
                Authorization:"Bearer " + data.session.access_token,
                "Content-Type":"application/json",
                Accept:"application/json"
            },
            body:JSON.stringify({
                wallpaperId:Number(wallpaperId),
                activeSeconds:Number(activeSeconds)
            }),
            cache:"no-store",
            keepalive:true
        });
        if(!response.ok){
            const result = await response.json().catch(()=>({}));
            throw new Error(result?.message || "Recommendation engagement request failed");
        }
    })().catch(error=>{
        console.warn("WALLPAPER INTEREST TRACKING:",error?.message || error);
    });
}

function flushWallpaperInterestTracking(){
    const state = activeWallpaperInterest;
    if(!state) return;

    if(state.segmentStartedAt){
        state.accumulatedMs += Math.max(0,Date.now()-state.segmentStartedAt);
        state.segmentStartedAt = 0;
    }

    if(state.sending) return;
    const seconds = Math.min(180,Math.floor(state.accumulatedMs/1000));
    if(seconds<5) return;

    state.accumulatedMs -= seconds*1000;
    state.sending = true;
    void sendWallpaperInterestSeconds(state.wallpaperId,seconds,state).finally(()=>{
        state.sending = false;
        if(state.accumulatedMs>=5000 && activeWallpaperInterest===state){
            flushWallpaperInterestTracking();
        }
    });
}

function startWallpaperInterestTracking(wallpaperId){
    const id = String(wallpaperId ?? "").trim();
    if(!id) return;

    if(activeWallpaperInterest?.wallpaperId===id){
        if(!activeWallpaperInterest.segmentStartedAt && document.visibilityState==="visible"){
            activeWallpaperInterest.segmentStartedAt = Date.now();
        }
        return;
    }

    flushWallpaperInterestTracking();
    activeWallpaperInterest = {
        wallpaperId:id,
        accumulatedMs:0,
        segmentStartedAt:document.visibilityState==="visible" ? Date.now() : 0,
        sending:false
    };
}

document.addEventListener("visibilitychange",()=>{
    if(!activeWallpaperInterest) return;
    if(document.visibilityState==="hidden"){
        flushWallpaperInterestTracking();
    }else if(!activeWallpaperInterest.segmentStartedAt){
        activeWallpaperInterest.segmentStartedAt = Date.now();
    }
});
window.addEventListener("pagehide",flushWallpaperInterestTracking);
window.addEventListener("pageshow",()=>{
    if(activeWallpaperInterest && !activeWallpaperInterest.segmentStartedAt &&
       document.visibilityState==="visible"){
        activeWallpaperInterest.segmentStartedAt = Date.now();
    }
});

// ===============================
// Normalize + Load Full Wallpaper Details
// ===============================
// التفاصيل تعتمد على سجل Supabase الكامل، وليس فقط mapper في server.js.
function normalizeWallpaperData(base = {}, row = {}) {
    const merged = { ...base, ...row };

    const first = (...values) => {
        for (const value of values) {
            if (value !== undefined && value !== null && String(value).trim() !== "") {
                return value;
            }
        }
        return undefined;
    };

    const numeric = (value, fallback = 0) => {
        const n = Number(value);
        return Number.isFinite(n) ? n : fallback;
    };

    merged.id = numeric(first(row.id, base.id), 0);
    merged.title = first(row.title, base.title) ?? "";
    merged.description = first(
        row.description, row.wallpaper_description, row.desc, base.description
    ) ?? "";

    merged.image = first(row.image, row.image_url, base.image) ?? "";
    merged.thumbnail = first(
        row.thumbnail, row.thumbnail_url, base.thumbnail, merged.image
    ) ?? "";

    merged.category = String(
        first(row.category, base.category) ?? "other"
    ).trim().toLowerCase();

    merged.type = first(row.type, base.type) ?? "image";
    merged.animated = Boolean(
        row.animated ?? base.animated ??
        ["video", "gif"].includes(String(merged.type).toLowerCase())
    );

    merged.resolution = first(
        row.resolution, row.dimensions, row.size_dimensions, base.resolution
    ) ?? "";

    merged.size = first(
        row.size, row.file_size, row.fileSize, base.size
    ) ?? "";

    merged.downloads = numeric(
        first(row.downloads, row.download_count, base.downloads), 0
    );
    merged.views = numeric(
        first(row.views, row.view_count, base.views), 0
    );
    merged.likes = numeric(
        first(row.likes, row.like_count, base.likes), 0
    );
    merged.rating = numeric(first(row.rating, base.rating), 0);
    merged.ratingCount = numeric(
        first(row.rating_count, row.ratingCount, base.ratingCount), 0
    );
    merged.ratingSum = numeric(
        first(row.rating_sum, row.ratingSum, base.ratingSum), 0
    );

    merged.ratingDistribution = normalizeRatingDistribution(
        first(
            row.rating_distribution,
            row.ratingDistribution,
            row.rating_breakdown,
            row.ratingBreakdown,
            base.ratingDistribution
        ) || {
            1: row.rating_1_count ?? base.rating_1_count ?? 0,
            2: row.rating_2_count ?? base.rating_2_count ?? 0,
            3: row.rating_3_count ?? base.rating_3_count ?? 0,
            4: row.rating_4_count ?? base.rating_4_count ?? 0,
            5: row.rating_5_count ?? base.rating_5_count ?? 0
        }
    );

    merged.author = first(
        row.author, row.author_name, row.username, base.author
    ) ?? "WallpaperHub";

    merged.date = first(
        row.date, row.created_at, row.createdAt, base.date
    ) ?? "";

    merged.colors = Array.isArray(row.colors)
        ? row.colors
        : (Array.isArray(base.colors) ? base.colors : []);

    merged.tags = Array.isArray(row.tags)
        ? row.tags
        : (Array.isArray(base.tags) ? base.tags : []);

    merged.location = first(
        row.location, row.capture_location, row.captureLocation, base.location
    ) ?? "";

    merged.captureDate = first(
        row.capture_date, row.captureDate, row.taken_date, base.captureDate
    ) ?? "";

    merged.captureTime = first(
        row.capture_time, row.captureTime, row.taken_time, base.captureTime
    ) ?? "";

    merged.camera = first(
        row.camera, row.camera_model, row.cameraModel, base.camera
    ) ?? "";

    merged.source = first(
        row.source, row.image_source, row.imageSource, base.source
    ) ?? "";

    // HDR / Wide Color Gamut metadata. لا يغيّر هذا التصميم ولا يحوّل الصور العادية إلى HDR.
    merged.hdrFormat = String(first(
        row.hdr_format, row.hdrFormat, row.hdr_type, row.hdrType,
        base.hdrFormat, base.hdr_format
    ) ?? "").trim().toUpperCase();
    merged.colorSpace = String(first(
        row.color_space, row.colorSpace, row.color_profile, row.colorProfile,
        row.color_gamut, row.colorGamut, base.colorSpace, base.color_space
    ) ?? "").trim().toUpperCase();
    merged.isHDR = (
        row.is_hdr === true || row.isHDR === true ||
        String(first(row.is_hdr, row.isHDR, base.isHDR, base.is_hdr) ?? "")
            .trim().toLowerCase() === "true" ||
        ["HDR10", "HDR10+", "DOLBY VISION", "HLG"].includes(merged.hdrFormat)
    );

    // user_id هو المصدر الأساسي لمالك الخلفية.
    merged.ownerUID = String(first(
        row.user_id, row.owner_uid, row.ownerUID, row.userId,
        base.ownerUID, base.userId, base.user_id
    ) ?? "").trim();

    merged.userId = merged.ownerUID;

    merged.authorAvatar = first(
        row.author_avatar, row.authorAvatar, row.avatar_url, row.avatar,
        base.authorAvatar, base.avatar
    ) ?? "";

    merged.authorName = first(
        row.author_name, row.authorName, row.full_name, row.username,
        base.authorName, base.author
    ) ?? "WallpaperHub";

    merged.aiDescription = first(
        row.ai_description, row.aiDescription, base.aiDescription
    ) ?? "";

    const explicit360 = first(
        row.is_360,row.is360,row.panorama_360,row.panorama360,row.panorama,
        row.projection,base.is_360,base.is360,base.panorama_360,
        base.panorama360,base.panorama,base.projection
    );
    merged.is360 =
        explicit360 === true || explicit360 === 1 ||
        ["true","360","equirectangular","spherical","panorama","panoramic"]
        .includes(String(explicit360 ?? "").trim().toLowerCase());

    return merged;
}

async function loadWallpaperDetails(id, fallbackWallpaper) {
    const numericId = Number(id);
    if (!Number.isFinite(numericId)) {
        return normalizeWallpaperData(fallbackWallpaper);
    }

    // المصدر الأول: السجل الكامل من Supabase.
    try {
        const { data, error } = await supabase
            .from("wallpapers")
            .select("*")
            .eq("id", numericId)
            .maybeSingle();

        if (!error && data) {
            return normalizeWallpaperData(fallbackWallpaper, data);
        }

        if (error) {
            console.warn("DIRECT WALLPAPER SUPABASE LOAD:", error.message);
        }
    } catch (error) {
        console.warn("DIRECT WALLPAPER SUPABASE ERROR:", error);
    }

    // المصدر الثاني: endpoint التفاصيل إن كان موجودًا.
    try {
        const res = await fetch(
            `${API}/${encodeURIComponent(numericId)}`,
            { cache: "no-store" }
        );

        if (res.ok) {
            const payload = await res.json();
            const data = payload?.wallpaper || payload?.data || payload;

            if (data && typeof data === "object" && !Array.isArray(data)) {
                return normalizeWallpaperData(fallbackWallpaper, data);
            }
        }
    } catch (error) {
        console.warn("WALLPAPER DETAIL API FALLBACK:", error);
    }

    // المصدر الأخير: بيانات القائمة.
    return normalizeWallpaperData(fallbackWallpaper);
}


// ===============================
// Media Error Guard
// ===============================

if(wallImage){
    wallImage.addEventListener("error", () => {
        console.error("WALLPAPER IMAGE LOAD ERROR:", wallImage.currentSrc || wallImage.src);
        wallImage.style.display = "none";
    });
}

if(wallVideo){
    wallVideo.addEventListener("error", () => {
        console.error("WALLPAPER VIDEO LOAD ERROR:", wallVideo.currentSrc || wallVideo.src);
    });
}


// ===============================
// AUTO_360_GYROSCOPE
// التوجيه التلقائي لعارض 360 عند توفر مستشعر الحركة.
// لا يوجد زر: يفعّل التوجيه عند عرض خلفية 360 فقط.
// ===============================
let auto360OrientationAttached = false;
let auto360PermissionChecked = false;
let auto360SensorAvailable = false;
let auto360LastAlpha = null;
let auto360LastBeta = null;
let auto360LastGamma = null;

function auto360OrientationHandler(event){
    if(!currentWallpaper?.is360 || !panorama360.active) return;

    const alpha = Number(event.alpha);
    const beta = Number(event.beta);
    const gamma = Number(event.gamma);
    if(!Number.isFinite(alpha) || !Number.isFinite(beta) || !Number.isFinite(gamma)) return;

    auto360SensorAvailable = true;

    // Convert device orientation into incremental view changes.
    // Only apply small deltas to avoid sudden jumps from absolute sensor readings.
    if(auto360LastAlpha === null){
        auto360LastAlpha = alpha;
        auto360LastBeta = beta;
        auto360LastGamma = gamma;
        return;
    }

    let deltaGamma = gamma - auto360LastGamma;
    let deltaBeta = beta - auto360LastBeta;
    let deltaAlpha = alpha - auto360LastAlpha;

    if(deltaGamma > 180) deltaGamma -= 360;
    if(deltaGamma < -180) deltaGamma += 360;
    if(deltaBeta > 180) deltaBeta -= 360;
    if(deltaBeta < -180) deltaBeta += 360;
    if(deltaAlpha > 180) deltaAlpha -= 360;
    if(deltaAlpha < -180) deltaAlpha += 360;

    auto360LastAlpha = alpha;
    auto360LastBeta = beta;
    auto360LastGamma = gamma;

    // In the existing 360 engine, yaw and pitch are radians.
    const sensitivity = 0.006;
    panorama360.targetYaw -= (deltaGamma + deltaAlpha * 0.35) * sensitivity;
    panorama360.targetPitch += deltaBeta * sensitivity;
    panorama360.targetPitch = Math.max(-1.35, Math.min(1.35, panorama360.targetPitch));
}

async function enableAuto360Gyroscope(){
    if(!currentWallpaper?.is360 || !panorama360.active) return;

    if(!("DeviceOrientationEvent" in window)) return;

    try{
        // Browsers such as iOS Safari require permission from a user gesture.
        // Since the feature must be automatic (no button), requestPermission is not
        // invoked automatically where the browser requires a tap; sensor remains unavailable there.
        if(typeof DeviceOrientationEvent.requestPermission === "function"){
            auto360PermissionChecked = true;
            return;
        }
        window.addEventListener("deviceorientation", auto360OrientationHandler, { passive:true });
        auto360OrientationAttached = true;
    }catch(error){
        console.warn("AUTO 360 GYROSCOPE ERROR:", error);
    }
}

function disableAuto360Gyroscope(){
    if(auto360OrientationAttached){
        window.removeEventListener("deviceorientation", auto360OrientationHandler);
    }
    auto360OrientationAttached = false;
    auto360LastAlpha = auto360LastBeta = auto360LastGamma = null;
}


// ===============================
// Load Wallpaper
// ===============================


// =====================================
// Pixabay wallpapers: render in WallpaperHub gallery
// =====================================
function getExternalWallpaperFromSession(){
    try{
        const raw = sessionStorage.getItem("selectedExternalWallpaper");
        if(!raw) return null;
        const item = JSON.parse(raw);
        if(!item || item.source !== "pixabay" || !(item.image || item.thumbnail)) return null;
        return {
            ...item,
            id: String(item.id || ""),
            title: item.title || "خلفية",
            image: item.image || item.thumbnail,
            thumbnail: item.thumbnail || item.image,
            category: item.category || "other",
            source: "pixabay",
            author: item.author || "WallpaperHub",
            resolution: item.resolution || "",
            size: item.size || "",
            description: item.description || "خلفية معروضة داخل WallpaperHub.",
            tags: Array.isArray(item.tags) ? item.tags : [],
            colors: Array.isArray(item.colors) ? item.colors : [],
            downloads: Number(item.downloads || 0),
            likes: Number(item.likes || 0),
            views: Number(item.views || 0),
            rating: Number(item.rating || 0),
            ratingCount: Number(item.ratingCount || 0),
            is360: false,
            type: "image"
        };
    }catch(error){
        console.warn("PIXABAY SESSION WALLPAPER ERROR:", error);
        return null;
    }
}


async function loadWallpaper() {
    // الصور القادمة من Pixabay لا تملك رقماً داخل جدول wallpapers؛ نعرضها من بيانات البطاقة.
    const externalWallpaper = params.get("source") === "pixabay"
        ? getExternalWallpaperFromSession()
        : null;

    if(externalWallpaper){
        currentWallpaper = externalWallpaper;
        allWallpapers = [externalWallpaper];
        categoryWallpapers = [externalWallpaper];
        currentWallpaperIndex = 0;
        wallpaperId = externalWallpaper.id;
        showWallpaper();
        renderExternalWallpaperDetails();
        loadSimilar();
        return;
    }

    try {
        const response = await fetch(API, { cache: "no-store" });
        if (!response.ok) throw new Error("API ERROR");

        const list = await response.json();

        allWallpapers = Array.isArray(list)
            ? list.map(w => normalizeWallpaperData({}, w))
            : [];

        const listWallpaper = allWallpapers.find(
            w => Number(w.id) === Number(wallpaperId)
        );

        if (!listWallpaper) {
            console.error("Wallpaper Not Found:", wallpaperId);
            return;
        }

        // لا نرسم المعلومات قبل جلب السجل الكامل.
        currentWallpaper = await loadWallpaperDetails(
            wallpaperId,
            listWallpaper
        );

        // دمج التفاصيل في القائمة حتى تبقى أزرار التنقل متزامنة.
        allWallpapers = allWallpapers.map(w =>
            Number(w.id) === Number(currentWallpaper.id)
                ? normalizeWallpaperData(w, currentWallpaper)
                : w
        );

        categoryWallpapers = allWallpapers.filter(
            w => w.category === currentWallpaper.category
        );

        currentWallpaperIndex = categoryWallpapers.findIndex(
            w => Number(w.id) === Number(currentWallpaper.id)
        );

        showWallpaper();
        disableAuto360Gyroscope();
        if(currentWallpaper?.is360){
            // Wait one frame so the 360 renderer can initialize and mark itself active.
            requestAnimationFrame(() => enableAuto360Gyroscope());
        }
        autoAnalyzeWallpaper();
        loadSimilar();
        checkLikeStatus();
        loadComments();

        saveUserAction("views", currentWallpaper.id);
        syncUserActionToSupabase("views", currentWallpaper.id);

        if (typeof window.syncUserStats === "function") {
            window.syncUserStats("views", currentWallpaper.id);
        }

        sendView(currentWallpaper.id);

    } catch (error) {
        console.error("LOAD WALLPAPER ERROR", error);
    }
}
// ===============================
// View Counter
// ===============================


async function sendView(id){
 const key=`wallpaper_view_${String(id)}`,now=Date.now(),cooldown=10*60*1000;
 try{const last=Number(sessionStorage.getItem(key)||0);if(last&&now-last<cooldown)return;}catch(_error){}
 let visitorKey="";
 try{
  visitorKey=String(localStorage.getItem("wh_wallpaper_view_key")||"").trim();
  if(!visitorKey){visitorKey=window.crypto?.randomUUID?window.crypto.randomUUID():"whv-"+Date.now().toString(36)+"-"+Math.random().toString(36).slice(2);localStorage.setItem("wh_wallpaper_view_key",visitorKey);}
 }catch(_error){
  try{visitorKey=String(sessionStorage.getItem("wh_wallpaper_view_key")||"").trim();}catch(__error){}
  if(!visitorKey)visitorKey="whv-"+Date.now().toString(36)+"-"+Math.random().toString(36).slice(2);
 }
 try{
  const headers={"X-WH-Visitor-Key":visitorKey,Accept:"application/json"};
  try{const {data}=await supabase.auth.getSession();if(data?.session?.access_token)headers.Authorization="Bearer "+data.session.access_token;}
  catch(sessionError){console.warn("VIEW SESSION LOOKUP:",sessionError?.message||sessionError);}
  const response=await fetch(`${API}/${encodeURIComponent(id)}/view`,{method:"POST",headers,cache:"no-store"});
  const payload=await response.json().catch(()=>({}));
  if(!response.ok||payload?.success!==true)throw new Error(payload?.message||"تعذر تسجيل المشاهدة ("+response.status+")");
  try{sessionStorage.setItem(key,String(now));}catch(_error){}
  if(currentWallpaper&&String(currentWallpaper.id)===String(id)){
   currentWallpaper.views=Number(payload.views)||Number(currentWallpaper.views)||0;
   if(wallViews)wallViews.textContent=new Intl.NumberFormat("ar").format(currentWallpaper.views);
  }
 }catch(error){console.error("VIEW ERROR",error?.message||error);}
}







// ===============================
// Video Auto Play
// ===============================

function setupVideo(src){


    if(!wallVideo)
        return;



    if(window.WallpaperHubSettings?.videosEnabled?.() === false){
        wallVideo.pause();
        wallVideo.removeAttribute("src");
        wallVideo.load();
        wallVideo.style.display="none";
        if(wallImage){
            wallImage.style.display="block";
            wallImage.src=getImageUrl(currentWallpaper?.thumbnail || "/assets/logo/wallpaperhub-w-logo.svg");
        }
        return;
    }

    wallVideo.src =
    getImageUrl(src);



    wallVideo.style.display =
    "block";


    // الفيديو يبقى قابلاً لاستقبال اللمس،
    // بينما يتم التقاط السحب من حاوية المعاينة نفسها.
    wallVideo.style.pointerEvents =
    "auto";



    if(wallImage)

        wallImage.style.display =
        "none";




    wallVideo.muted = true;

    wallVideo.loop = true;

    wallVideo.playsInline = true;



    wallVideo.setAttribute(
        "playsinline",
        ""
    );



    wallVideo.load();



    wallVideo.play()

    .catch(error=>{


        console.log(
        "Video autoplay blocked",
        error
        );


    });


}

// ===============================
// Stop Video
// ===============================


function stopVideo(){


if(!wallVideo)

return;



wallVideo.pause();



wallVideo.removeAttribute(
"src"
);



wallVideo.load();



wallVideo.style.display =

"none";


}

// ===============================
// Quick Stats Formatter
// ===============================
function formatQuickStat(value){
    const n = Number(value);
    if(!Number.isFinite(n)) return String(value ?? 0);
    if(n >= 1000000) return (n/1000000).toFixed(n >= 10000000 ? 0 : 1).replace(/\.0$/,"") + "M";
    if(n >= 1000) return (n/1000).toFixed(n >= 10000 ? 0 : 1).replace(/\.0$/,"") + "K";
    return String(n);
}

// ===============================
// Publisher verification badge — same public source + state as profile.html
// ===============================
function normalizePublisherVerified(value){
    return value === true || value === 1 || value === "1" ||
        String(value || "").trim().toLowerCase() === "true";
}

function renderPublisherVerifiedBadge(value, wallpaperId = null){
    const badge=document.getElementById("wallAuthorVerifiedBadge");
    if(!badge) return;

    if(wallpaperId != null &&
       (!currentWallpaper || Number(currentWallpaper.id)!==Number(wallpaperId))){
        return;
    }

    const visible=normalizePublisherVerified(value);
    badge.hidden=!visible;
    badge.style.display=visible ? "inline-flex" : "none";
    badge.setAttribute("aria-hidden",visible ? "false" : "true");
}

async function loadPublisherVerifiedStatus(uid, wallpaperId = null){
    const publisherUID=String(uid || "").trim();
    if(!publisherUID){
        renderPublisherVerifiedBadge(false,wallpaperId);
        return false;
    }

    // لا نعرض أي شارة افتراضياً أثناء انتظار التحقق من المصدر الرسمي.
    renderPublisherVerifiedBadge(false,wallpaperId);

    try{
        const response=await fetch(
            `/api/users/${encodeURIComponent(publisherUID)}/profile`,
            {
                method:"GET",
                cache:"no-store",
                headers:{Accept:"application/json"}
            }
        );
        if(!response.ok) throw new Error(`PUBLIC PROFILE STATUS ${response.status}`);

        const payload=await response.json();
        const user=payload?.success ? payload.user : null;
        const privacyAllowsBadge=user?.privacy?.showBadges !== false;
        const verified=Boolean(user && privacyAllowsBadge && normalizePublisherVerified(user.is_verified));

        renderPublisherVerifiedBadge(verified,wallpaperId);
        return verified;
    }catch(error){
        renderPublisherVerifiedBadge(false,wallpaperId);
        console.warn("WALLPAPER PUBLISHER VERIFICATION LOAD:",error?.message || error);
        return false;
    }
}

// ===============================
// Real Publisher Profile (UID -> profiles)
// ===============================
async function loadPublisherProfile(uid, wallpaperId = null) {
    const publisherUID = String(uid || "").trim();
    if (!publisherUID) return null;

    const targetWallpaperId = wallpaperId ?? currentWallpaper?.id ?? null;
    void loadPublisherVerifiedStatus(publisherUID,targetWallpaperId);

    // المصدر الحقيقي: جدول profiles.
    try {
        const { data: profile, error } = await supabase
            .from("profiles")
            .select("id, full_name, username, avatar_url")
            .eq("id", publisherUID)
            .maybeSingle();

        if (!error && profile) {
            applyPublisherProfile(profile, publisherUID, targetWallpaperId);
            return profile;
        }

        if (error) {
            console.warn("DIRECT PUBLISHER SUPABASE LOAD:", error.message);
        }
    } catch (error) {
        console.warn("DIRECT PUBLISHER SUPABASE ERROR:", error);
    }

    // fallback للسيرفر.
    try {
        if (targetWallpaperId == null) return null;

        const res = await fetch(
            `/api/wallpapers/${encodeURIComponent(targetWallpaperId)}/publisher?uid=${encodeURIComponent(publisherUID)}`,
            { cache: "no-store" }
        );

        if (!res.ok) throw new Error("PUBLISHER API ERROR");

        const data = await res.json();
        const user = data?.user;

        if (!data?.success || !user) return null;

        applyPublisherProfile(user, publisherUID, targetWallpaperId);
        return user;

    } catch (error) {
        console.warn("LOAD PUBLISHER PROFILE ERROR:", error);
        return null;
    }
}

function applyPublisherProfile(user, publisherUID, wallpaperId = null) {
    if (
        wallpaperId != null &&
        currentWallpaper &&
        Number(currentWallpaper.id) !== Number(wallpaperId)
    ) {
        return;
    }

    const profile = user || {};
    const name =
        profile.full_name ||
        profile.username ||
        profile.name ||
        "مستخدم";

    const avatar =
        profile.avatar_url ||
        profile.avatar ||
        profile.photoURL ||
        "";

    const nameEl = document.getElementById("wallAuthorName");
    const avatarEl = document.getElementById("wallAuthorAvatar");

    if (nameEl) {
        nameEl.textContent = name;
        nameEl.dataset.uid = publisherUID;
        nameEl.style.cursor = "pointer";
        nameEl.onclick = () => {
            location.href =
                `profile.html?uid=${encodeURIComponent(publisherUID)}`;
        };
    }

    if (avatarEl) {
        avatarEl.src = avatar
            ? getImageUrl(avatar)
            : "/assets/logo/wallpaperhub-w-logo.svg";

        avatarEl.dataset.uid = publisherUID;
        avatarEl.style.cursor = "pointer";
        avatarEl.onclick = () => {
            location.href =
                `profile.html?uid=${encodeURIComponent(publisherUID)}`;
        };

        avatarEl.onerror = () => {
            avatarEl.onerror = null;
            avatarEl.src = "/assets/logo/wallpaperhub-w-logo.svg";
        };
    }

    if (
        currentWallpaper &&
        (wallpaperId == null ||
         Number(currentWallpaper.id) === Number(wallpaperId))
    ) {
        currentWallpaper.publisher = profile;
        currentWallpaper.authorName = name;
        currentWallpaper.authorAvatar = avatar;
    }
}

// ===============================
// Wallpaper Links
// ===============================

function getWallpaperPageLink(id){
    if(currentWallpaper?.source === "pixabay"){
        return window.location.href;
    }
    const url = new URL("wallpaper.html", window.location.href);
    url.searchParams.set("id", String(id));
    return url.href;
}

function getWallpaperDirectImageLink(wallpaper){
    const raw = wallpaper?.image || "";
    if(!raw) return "";
    try{
        return new URL(getImageUrl(raw), window.location.origin).href;
    }catch{
        return getImageUrl(raw);
    }
}

async function copyWallpaperLink(value, button){
    if(!value) return;

    try{
        await navigator.clipboard.writeText(value);
        if(button){
            const icon = button.querySelector(".material-icons");
            if(icon){
                const oldIcon = icon.textContent;
                icon.textContent = "check";
                button.classList.add("copied");
                setTimeout(() => {
                    icon.textContent = oldIcon;
                    button.classList.remove("copied");
                }, 1200);
            }
        }
    }catch(error){
        console.error("COPY WALLPAPER LINK ERROR:", error);
        try{
            const area = document.createElement("textarea");
            area.value = value;
            area.setAttribute("readonly", "");
            area.style.position = "fixed";
            area.style.opacity = "0";
            document.body.appendChild(area);
            area.select();
            document.execCommand("copy");
            area.remove();
            if(button){
                button.classList.add("copied");
                setTimeout(() => button.classList.remove("copied"), 1200);
            }
        }catch(fallbackError){
            console.error("COPY WALLPAPER LINK FALLBACK ERROR:", fallbackError);
        }
    }
}

if(copyWallpaperPageLinkBtn){
    copyWallpaperPageLinkBtn.addEventListener("click", () => {
        if(!currentWallpaper) return;
        copyWallpaperLink(getWallpaperPageLink(currentWallpaper.id), copyWallpaperPageLinkBtn);
    });
}

if(copyWallpaperDirectLinkBtn){
    copyWallpaperDirectLinkBtn.addEventListener("click", () => {
        if(!currentWallpaper) return;
        copyWallpaperLink(getWallpaperDirectImageLink(currentWallpaper), copyWallpaperDirectLinkBtn);
    });
}

// ===============================
// PANORAMA_360_ENGINE
// عارض 360 حقيقي داخل نفس مساحة عارض الخلفية الأصلي
// ===============================
const panorama360={
    active:false,
    gl:null,
    program:null,
    texture:null,
    buffer:null,
    pos:null,
    u:null,

    // الحالة المرئية والحالة المستهدفة منفصلتان حتى يكون الدوران
    // ثقيلاً وسلساً بدلاً من القفز مع كل حركة لمس.
    yaw:0,
    pitch:0,
    fov:75,
    targetYaw:0,
    targetPitch:0,
    targetFov:75,

    pointers:new Map(),
    pinch:0,
    raf:0,
    token:0
};

function p360Shader(gl,type,source){
    const shader=gl.createShader(type);
    gl.shaderSource(shader,source);
    gl.compileShader(shader);

    if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)){
        console.error("360 SHADER ERROR:",gl.getShaderInfoLog(shader));
        gl.deleteShader(shader);
        return null;
    }

    return shader;
}

function p360Init(){
    if(!panoramaCanvas) return false;
    if(panorama360.gl) return true;

    const gl=panoramaCanvas.getContext("webgl",{
        alpha:false,
        antialias:true,
        premultipliedAlpha:false,
        preserveDrawingBuffer:false
    });

    if(!gl){
        console.error("360 WEBGL IS NOT AVAILABLE");
        return false;
    }

    const vs=p360Shader(gl,gl.VERTEX_SHADER,`
        attribute vec2 p;
        varying vec2 uv;

        void main(){
            uv=p*.5+.5;
            gl_Position=vec4(p,0.0,1.0);
        }
    `);

    const fs=p360Shader(gl,gl.FRAGMENT_SHADER,`
        precision highp float;

        varying vec2 uv;

        uniform sampler2D tex;
        uniform float yaw;
        uniform float pitch;
        uniform float fov;
        uniform float aspect;

        const float PI=3.141592653589793;

        mat3 rotX(float a){
            float s=sin(a), c=cos(a);
            return mat3(
                1.0,0.0,0.0,
                0.0,c,-s,
                0.0,s,c
            );
        }

        mat3 rotY(float a){
            float s=sin(a), c=cos(a);
            return mat3(
                c,0.0,s,
                0.0,1.0,0.0,
                -s,0.0,c
            );
        }

        void main(){
            vec2 q=uv*2.0-1.0;

            float tanHalf=tan(radians(fov)*.5);

            vec3 ray=normalize(vec3(
                q.x*tanHalf*aspect,
                q.y*tanHalf,
                -1.0
            ));

            ray=rotY(yaw)*rotX(pitch)*ray;

            float lon=atan(ray.x,-ray.z);
            float lat=asin(clamp(ray.y,-1.0,1.0));

            vec2 pano=vec2(
                lon/(2.0*PI)+.5,
                .5-lat/PI
            );

            gl_FragColor=texture2D(tex,pano);
        }
    `);

    if(!vs||!fs) return false;

    const program=gl.createProgram();

    gl.attachShader(program,vs);
    gl.attachShader(program,fs);
    gl.linkProgram(program);

    if(!gl.getProgramParameter(program,gl.LINK_STATUS)){
        console.error("360 PROGRAM ERROR:",gl.getProgramInfoLog(program));
        return false;
    }

    const buffer=gl.createBuffer();

    gl.bindBuffer(gl.ARRAY_BUFFER,buffer);

    gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array([
            -1,-1, 1,-1, -1,1,
            -1,1,  1,-1,  1,1
        ]),
        gl.STATIC_DRAW
    );

    panorama360.gl=gl;
    panorama360.program=program;
    panorama360.buffer=buffer;
    panorama360.pos=gl.getAttribLocation(program,"p");

    panorama360.u={
        tex:gl.getUniformLocation(program,"tex"),
        yaw:gl.getUniformLocation(program,"yaw"),
        pitch:gl.getUniformLocation(program,"pitch"),
        fov:gl.getUniformLocation(program,"fov"),
        aspect:gl.getUniformLocation(program,"aspect")
    };

    return true;
}

function p360Clamp(value,min,max){
    return Math.max(min,Math.min(max,value));
}

function p360Render(){
    panorama360.raf=0;

    if(
        !panorama360.active||
        !panorama360.texture||
        !panorama360.gl
    ){
        return;
    }

    // انتقال تدريجي نحو الهدف = دوران ثقيل وسلس.
    const smoothing=.12;

    panorama360.yaw +=
        (panorama360.targetYaw-panorama360.yaw)*smoothing;

    panorama360.pitch +=
        (panorama360.targetPitch-panorama360.pitch)*smoothing;

    panorama360.fov +=
        (panorama360.targetFov-panorama360.fov)*smoothing;

    const gl=panorama360.gl;
    const dpr=Math.min(window.devicePixelRatio||1,2);

    // هذه أبعاد الرسم الداخلية فقط، ولا تغيّر حجم العارض المرئي.
    const width=Math.max(
        1,
        Math.round(panoramaCanvas.clientWidth*dpr)
    );

    const height=Math.max(
        1,
        Math.round(panoramaCanvas.clientHeight*dpr)
    );

    if(
        panoramaCanvas.width!==width||
        panoramaCanvas.height!==height
    ){
        panoramaCanvas.width=width;
        panoramaCanvas.height=height;
    }

    gl.viewport(0,0,width,height);
    gl.clearColor(0,0,0,1);
    gl.clear(gl.COLOR_BUFFER_BIT);

    gl.useProgram(panorama360.program);

    gl.bindBuffer(
        gl.ARRAY_BUFFER,
        panorama360.buffer
    );

    gl.enableVertexAttribArray(
        panorama360.pos
    );

    gl.vertexAttribPointer(
        panorama360.pos,
        2,
        gl.FLOAT,
        false,
        0,
        0
    );

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(
        gl.TEXTURE_2D,
        panorama360.texture
    );

    gl.uniform1i(
        panorama360.u.tex,
        0
    );

    gl.uniform1f(
        panorama360.u.yaw,
        panorama360.yaw
    );

    gl.uniform1f(
        panorama360.u.pitch,
        panorama360.pitch
    );

    gl.uniform1f(
        panorama360.u.fov,
        panorama360.fov
    );

    gl.uniform1f(
        panorama360.u.aspect,
        width/Math.max(1,height)
    );

    gl.drawArrays(
        gl.TRIANGLES,
        0,
        6
    );

    // نستمر في الرسم أثناء تفعيل 360 حتى تكتمل حركة
    // التنعيم حتى بعد توقف الإصبع.
    if(panorama360.active){
        panorama360.raf=requestAnimationFrame(p360Render);
    }
}

function p360Soon(){
    if(
        panorama360.active &&
        !panorama360.raf
    ){
        panorama360.raf=requestAnimationFrame(
            p360Render
        );
    }
}

function p360Texture(image){
    if(!p360Init()) return false;

    const gl=panorama360.gl;

    if(panorama360.texture){
        gl.deleteTexture(panorama360.texture);
        panorama360.texture=null;
    }

    const texture=gl.createTexture();

    gl.bindTexture(
        gl.TEXTURE_2D,
        texture
    );

    gl.pixelStorei(
        gl.UNPACK_FLIP_Y_WEBGL,
        false
    );

    gl.texParameteri(
        gl.TEXTURE_2D,
        gl.TEXTURE_MIN_FILTER,
        gl.LINEAR
    );

    gl.texParameteri(
        gl.TEXTURE_2D,
        gl.TEXTURE_MAG_FILTER,
        gl.LINEAR
    );

    // ضروري لصور 360 ذات الأبعاد غير Power-of-Two.
    gl.texParameteri(
        gl.TEXTURE_2D,
        gl.TEXTURE_WRAP_S,
        gl.CLAMP_TO_EDGE
    );

    gl.texParameteri(
        gl.TEXTURE_2D,
        gl.TEXTURE_WRAP_T,
        gl.CLAMP_TO_EDGE
    );

    try{
        gl.texImage2D(
            gl.TEXTURE_2D,
            0,
            gl.RGBA,
            gl.RGBA,
            gl.UNSIGNED_BYTE,
            image
        );
    }catch(error){
        console.error(
            "360 TEXTURE UPLOAD ERROR:",
            error
        );

        gl.deleteTexture(texture);
        return false;
    }

    if(gl.getError()!==gl.NO_ERROR){
        console.error(
            "360 WEBGL TEXTURE ERROR"
        );

        gl.deleteTexture(texture);
        return false;
    }

    panorama360.texture=texture;

    return true;
}

function p360Active(active){
    const on=Boolean(active);

    panorama360.active=on;

    if(!panoramaCanvas) return;

    const wrapper=
        panoramaCanvas.closest(
            ".wallpaper-preview-wrapper"
        );

    if(!wrapper) return;

    wrapper.classList.toggle(
        "is-panorama",
        on
    );

    // لا نغير أبعاد العارض ولا نضيف عارضاً آخر.
    // الصورة الأصلية تبقى هي التي تحفظ ارتفاع الـwrapper.
    if(wallImage){
        wallImage.style.visibility=
            on ? "hidden" : "visible";
    }

    if(wallVideo){
        wallVideo.style.visibility=
            on ? "hidden" : "visible";
    }

    if(prevWallpaperBtn){
        prevWallpaperBtn.hidden=!on;
    }

    if(nextWallpaperBtn){
        nextWallpaperBtn.hidden=!on;
    }

    if(on){
        updateWallpaperSideBackground("", false);
        p360Soon();
    }
}

function p360Stop(){
    panorama360.token++;

    panorama360.active=false;

    panorama360.pointers.clear();

    panorama360.pinch=0;

    if(panorama360.raf){
        cancelAnimationFrame(
            panorama360.raf
        );
        panorama360.raf=0;
    }

    if(panoramaCanvas){
        panoramaCanvas.classList.remove(
            "is-dragging"
        );

        panoramaCanvas
            .closest(
                ".wallpaper-preview-wrapper"
            )
            ?.classList.remove(
                "is-panorama"
            );
    }

    if(prevWallpaperBtn){
        prevWallpaperBtn.hidden=true;
    }

    if(nextWallpaperBtn){
        nextWallpaperBtn.hidden=true;
    }

    if(wallImage){
        wallImage.style.visibility="visible";
    }

    if(wallVideo){
        wallVideo.style.visibility="visible";
    }
}

function p360Load(wall){
    const token=++panorama360.token;

    p360Stop();

    // p360Stop يزيد token؛ نعيد تثبيت token الخاص بهذه العملية.
    panorama360.token=token;

    if(
        !panoramaCanvas||
        !wall||
        isVideoMedia(wall)||
        !wall.is360||
        !wall.image
    ){
        return;
    }

    const image=new Image();

    image.crossOrigin="anonymous";
    image.decoding="async";

    image.onload=()=>{
        if(
            token!==panorama360.token||
            !currentWallpaper||
            Number(currentWallpaper.id)!==Number(wall.id)||
            !wall.is360
        ){
            return;
        }

        if(!p360Texture(image)){
            console.error(
                "360: texture failed. Check image CORS."
            );
            p360Stop();
            return;
        }

        panorama360.yaw=0;
        panorama360.pitch=0;
        panorama360.fov=75;

        panorama360.targetYaw=0;
        panorama360.targetPitch=0;
        panorama360.targetFov=75;

        panorama360.pointers.clear();
        panorama360.pinch=0;

        p360Active(true);
    };

    image.onerror=()=>{
        if(token!==panorama360.token) return;

        console.error(
            "360 IMAGE LOAD ERROR:",
            getImageUrl(wall.image)
        );

        p360Stop();
    };

    image.src=getImageUrl(wall.image);
}

function p360Distance(){
    const points=[
        ...panorama360.pointers.values()
    ];

    if(points.length<2) return 0;

    return Math.hypot(
        points[0].x-points[1].x,
        points[0].y-points[1].y
    );
}

if(panoramaCanvas){
    panoramaCanvas.addEventListener(
        "pointerdown",
        event=>{
            if(!panorama360.active) return;

            panorama360.pointers.set(
                event.pointerId,
                {
                    x:event.clientX,
                    y:event.clientY
                }
            );

            if(panorama360.pointers.size===2){
                panorama360.pinch=
                    p360Distance();
            }

            panoramaCanvas.classList.add(
                "is-dragging"
            );

            try{
                panoramaCanvas.setPointerCapture(
                    event.pointerId
                );
            }catch{}
        }
    );

    panoramaCanvas.addEventListener(
        "pointermove",
        event=>{
            if(
                !panorama360.active||
                !panorama360.pointers.has(
                    event.pointerId
                )
            ){
                return;
            }

            const old=
                panorama360.pointers.get(
                    event.pointerId
                );

            // نحصر القفزة إذا أرسل المتصفح حركة كبيرة
            // بين حدثين، حتى لا تدور الخلفية فجأة.
            const dx=p360Clamp(
                event.clientX-old.x,
                -30,
                30
            );

            const dy=p360Clamp(
                event.clientY-old.y,
                -30,
                30
            );

            panorama360.pointers.set(
                event.pointerId,
                {
                    x:event.clientX,
                    y:event.clientY
                }
            );

            if(
                panorama360.pointers.size>=2
            ){
                const distance=
                    p360Distance();

                if(
                    panorama360.pinch>0&&
                    distance>0
                ){
                    // Zoom هادئ أيضاً.
                    panorama360.targetFov-=
                        (distance-panorama360.pinch)*.025;

                    panorama360.targetFov=
                        p360Clamp(
                            panorama360.targetFov,
                            40,
                            95
                        );

                    panorama360.pinch=
                        distance;

                    p360Soon();
                }

                event.preventDefault();
                return;
            }

            // حساسية منخفضة = دوران ثقيل وواقعي.
            const rotationSensitivity=.0022;

            panorama360.targetYaw-=
                dx*rotationSensitivity;

            panorama360.targetPitch+=
                dy*rotationSensitivity;

            panorama360.targetPitch=
                p360Clamp(
                    panorama360.targetPitch,
                    -Math.PI*.46,
                    Math.PI*.46
                );

            event.preventDefault();

            p360Soon();
        },
        {passive:false}
    );

    ["pointerup","pointercancel","pointerleave"].forEach(
        type=>{
            panoramaCanvas.addEventListener(
                type,
                event=>{
                    panorama360.pointers.delete(
                        event.pointerId
                    );

                    if(
                        panorama360.pointers.size<2
                    ){
                        panorama360.pinch=0;
                    }

                    if(
                        panorama360.pointers.size===0
                    ){
                        panoramaCanvas.classList.remove(
                            "is-dragging"
                        );
                    }
                }
            );
        }
    );

    panoramaCanvas.addEventListener(
        "wheel",
        event=>{
            if(!panorama360.active) return;

            event.preventDefault();

            panorama360.targetFov+=
                event.deltaY*.025;

            panorama360.targetFov=
                p360Clamp(
                    panorama360.targetFov,
                    40,
                    95
                );

            p360Soon();
        },
        {passive:false}
    );

    window.addEventListener(
        "resize",
        ()=>{
            if(panorama360.active){
                p360Soon();
            }
        }
    );
}


function renderExternalWallpaperDetails(){
    const wall = currentWallpaper;
    if(!wall) return;

    const setText = (id, value) => {
        const el = document.getElementById(id);
        if(el) el.textContent = value == null || value === "" ? "—" : String(value);
    };

    setText("wallTitle2", wall.title || "خلفية");
    setText("wallDescription", wall.description || "خلفية معروضة داخل WallpaperHub.");
    setText("wallResolution", wall.resolution || "غير متوفر");
    setText("wallSize", wall.size || "غير متوفر");
    setText("wallDownloads", wall.downloads || 0);
    setText("wallAuthor", wall.author || "WallpaperHub");
    setText("wallDate", "—");
    setText("captureLocation", "غير متوفر");
    setText("captureDate", "غير متوفر");
    setText("captureTime", "غير متوفر");
    setText("imageSource", "");
    setText("wallLikes", wall.likes || 0);
    setText("wallViews", wall.views || 0);
    setText("wallQuickRating", wall.ratingCount || 0);
    setText("wallQuickDate", "—");
    setText("wallRating", Number(wall.rating || 0).toFixed(1));
    setText("ratingCount", wall.ratingCount || 0);

    const avatar = document.getElementById("wallAuthorAvatar");
    if(avatar){
        avatar.src = "/assets/logo/wallpaperhub-w-logo.svg";
        avatar.onerror = null;
    }

    if(tagsContainer){
        tagsContainer.innerHTML = "";
        (Array.isArray(wall.tags) ? wall.tags : []).forEach(tag => {
            const span = document.createElement("span");
            span.className = "tag";
            span.textContent = "#" + String(tag);
            tagsContainer.appendChild(span);
        });
    }

    if(colorPalette) colorPalette.innerHTML = "";
    if(wallImageLink) wallImageLink.textContent = location.href;
    if(wallDirectImageLink) wallDirectImageLink.textContent = wall.image || "";

    // Pixabay items are external assets; don't send database-only actions for them.
    const downloadBtn = document.getElementById("downloadBtn");
    if(downloadBtn){
        downloadBtn.dataset.externalImage = wall.image || "";
    }
}

// ===============================
// Stable hero image
// - تُفك ترميز الصورة الجديدة خارج الشاشة ثم تُبدَّل دفعة واحدة (لا وميض ولا ظهور تدريجي)
// - معاينة السحب تبقى فوق الصورة القديمة حتى تجهز الجديدة
// - تحميل مسبق للخلفيتين المجاورتين ليظهرا فورًا عند السحب
// ===============================
var pendingSwipeCover = null;
var pendingSwipeCoverTimer = 0;
var neighborPreloads = [];

function releaseSwipeCover(delay){
    const run = () => {
        const cover = pendingSwipeCover;
        if(!cover) return;
        pendingSwipeCover = null;
        clearTimeout(pendingSwipeCoverTimer);
        requestAnimationFrame(() => requestAnimationFrame(() => {
            if(cover.tagName === "VIDEO"){
                try{ cover.pause(); }catch(e){}
                cover.removeAttribute("src");
                try{ cover.load(); }catch(e){}
            }
            cover.remove();
        }));
    };
    if(delay > 0) setTimeout(run, delay); else run();
}

function scheduleNeighborPreload(){
    const conn = navigator.connection || {};
    if(conn.saveData || /2g|3g/.test(conn.effectiveType || "")) return;
    // محرك الأداء: 2 = السابقة والتالية (جهاز قوي)، 1 = التالية فقط، 0 = بدون تحميل مسبق
    const budget = window.WallpaperPerformance?.limits?.preloadNeighbors ?? 2;
    if(budget <= 0) return;
    const run = () => {
        neighborPreloads = [];
        (budget >= 2 ? [1, -1] : [1]).forEach(step => {
            const index = getWrappedWallpaperIndex(currentWallpaperIndex + step);
            if(index < 0 || index === currentWallpaperIndex) return;
            const target = categoryWallpapers[index];
            if(!target || isVideoMedia(target) || isGifMedia(target)) return;
            const img = new Image();
            img.decoding = "async";
            img.src = getImageUrl(target.image || target.thumbnail);
            if(typeof img.decode === "function") img.decode().catch(() => {});
            neighborPreloads.push(img);
        });
    };
    if("requestIdleCallback" in window) requestIdleCallback(run, {timeout:1500});
    else setTimeout(run, 400);
}

function setHeroImage(imgEl, url){
    if(!imgEl || !url) return;
    const token = (imgEl.__heroToken = (imgEl.__heroToken || 0) + 1);
    const isFirst = !imgEl.getAttribute("src");

    if(imgEl.__heroUrl === url && imgEl.complete && imgEl.naturalWidth){
        releaseSwipeCover(0);
        return;
    }

    imgEl.fetchPriority = "high";
    const probe = new Image();
    probe.decoding = "async";
    probe.fetchPriority = "high";
    probe.src = url;

    const apply = () => {
        if(token !== imgEl.__heroToken) return;
        imgEl.__heroUrl = url;
        if(isFirst) imgEl.style.opacity = "0";
        imgEl.src = url;
        if(isFirst){
            requestAnimationFrame(() => {
                imgEl.style.transition = "opacity .3s ease";
                imgEl.style.opacity = "1";
                setTimeout(() => {
                    if(String(imgEl.style.transition).indexOf("opacity") === 0)
                        imgEl.style.transition = "";
                }, 350);
            });
        }
        releaseSwipeCover(0);
        scheduleNeighborPreload();
    };

    const ready = typeof probe.decode === "function"
        ? probe.decode()
        : new Promise(res => { probe.onload = res; probe.onerror = res; });
    ready.then(apply, apply);
}

function showWallpaper(){


if(!currentWallpaper)

return;

startWallpaperInterestTracking(currentWallpaper.id);



const media =

currentWallpaper.image || "";

// تحديث روابط الخلفية مع كل خلفية يتم فتحها.
if(wallImageLink){
    wallImageLink.textContent = getWallpaperPageLink(currentWallpaper.id);
}

if(wallDirectImageLink){
    wallDirectImageLink.textContent = getWallpaperDirectImageLink(currentWallpaper);
}

// آيفون: زر تفعيل الخلفية عبر اختصار (يظهر في آيفون/آيباد فقط)
if(window.WHIosShortcut){
    window.WHIosShortcut.mount({
        container: document.querySelector(".detail-primary-actions"),
        getImageUrl: () => {
            const raw = currentWallpaper?.image || "";
            if(!raw) return "";
            try{ return new URL(raw, window.location.origin).href; }
            catch{ return raw; }
        },
        isVideo: () => isVideoMedia(currentWallpaper)
    });
}





p360Stop();
if(prevWallpaperBtn) prevWallpaperBtn.hidden=true;
if(nextWallpaperBtn) nextWallpaperBtn.hidden=true;

if(isVideoMedia(currentWallpaper) && window.WallpaperHubSettings?.videosEnabled?.() !== false){

updateWallpaperSideBackground("", false);
setupVideo(media);
releaseSwipeCover(350);



}else{


stopVideo();



if(wallImage){

    // عرض النسخة الأصلية الموجودة في image، وليس thumbnail.
    const originalImageUrl = getImageUrl(
        isVideoMedia(currentWallpaper) && window.WallpaperHubSettings?.videosEnabled?.() === false
            ? (currentWallpaper.thumbnail || "/assets/logo/wallpaperhub-w-logo.svg")
            : (currentWallpaper.image || media)
    );
    updateWallpaperSideBackground(originalImageUrl, !currentWallpaper.is360);

    wallImage.removeAttribute("srcset");
    wallImage.removeAttribute("sizes");
    wallImage.decoding = "async";
    wallImage.loading = "eager";
    prepareWallpaperColorRendering(wallImage, currentWallpaper);
    setHeroImage(wallImage, originalImageUrl);

    wallImage.style.display = "block";

    p360Load(currentWallpaper);
}



}

const wallTitle2 =
document.getElementById("wallTitle2");

const seoFallbackTitle = wallTitle2?.dataset?.seoTitle || "";
const rawWallpaperTitle = String(currentWallpaper.title || "").trim();
const titleLooksLikeFileName = !/[A-Za-z\u0600-\u06FF]/.test(rawWallpaperTitle) ||
    /^\d[\d _.-]*$/.test(rawWallpaperTitle) ||
    /^(?:img|image|dsc|pxl|whatsapp)[-_ ]?\d+/i.test(rawWallpaperTitle);
const displayWallpaperTitle = (!titleLooksLikeFileName && rawWallpaperTitle)
    ? rawWallpaperTitle
    : (seoFallbackTitle || rawWallpaperTitle || "خلفية من WallpaperHub");

if(wallDescription){
    wallDescription.textContent =
        currentWallpaper.description ||
        currentWallpaper.aiDescription ||
        wallDescription.dataset.seoDescription ||
        "خلفية معروضة داخل WallpaperHub.";
}

if(wallTitle2){

wallTitle2.textContent = displayWallpaperTitle;
if(wallImage) wallImage.alt = displayWallpaperTitle;


wallTitle2.classList.remove("scroll-title");


if(
    wallTitle2.scrollWidth >
    wallTitle2.clientWidth
){

    wallTitle2.classList.add("scroll-title");

}

}

// ===============================
// Image Origin Detection
// ===============================
if(imageSource){

if(currentWallpaper.source === "pixabay"){
    imageSource.textContent = "";
}else{

let source =
currentWallpaper.source ||
"unknown";

if(source === "ai"){


imageSource.textContent =
"🤖 مولدة بالذكاء الاصطناعي";


}

else if(source === "camera"){


imageSource.textContent =
"📷 تصوير بشري";


}

else{


imageSource.textContent =
"غير معروف";


}

}
}

// ===============================
// Information
// ===============================

if(wallResolution)

wallResolution.textContent =

currentWallpaper.resolution || "";



if(wallSize)

wallSize.textContent =

currentWallpaper.size || "";



if(wallDownloads)

wallDownloads.textContent =

currentWallpaper.downloads || 0;



if(wallAuthor)

wallAuthor.textContent =

currentWallpaper.author || "";

// معلومات ناشر الخلفية في رأس الصفحة
const wallAuthorName = document.getElementById("wallAuthorName");
const wallAuthorAvatar = document.getElementById("wallAuthorAvatar");

if(wallAuthorName){
    wallAuthorName.textContent =
        currentWallpaper.author ||
        currentWallpaper.userName ||
        "WallpaperHub";
}

if(wallAuthorAvatar){
    const avatar =
        currentWallpaper.authorAvatar ||
        currentWallpaper.avatar ||
        currentWallpaper.userAvatar ||
        currentWallpaper.profileImage ||
        currentWallpaper.userImage ||
        "";

    wallAuthorAvatar.src = avatar
        ? getImageUrl(avatar)
        : "/assets/logo/wallpaperhub-w-logo.svg";

    wallAuthorAvatar.onerror = () => {
        wallAuthorAvatar.onerror = null;
        wallAuthorAvatar.src = "/assets/logo/wallpaperhub-w-logo.svg";
    };
}



    // جلب معلومات الناشر الحقيقية من profiles باستخدام UID المحفوظ مع الخلفية.
    const publisherUID = String(
        currentWallpaper.ownerUID ||
        currentWallpaper.userId ||
        currentWallpaper.user_id ||
        ""
    ).trim();

    // الرابط يجب أن يعتمد دائماً على UID مالك الخلفية المحفوظ معها،
    // وليس UID الحساب الذي يشاهد الصفحة.
    if(publisherUID){
        if(wallAuthorName){
            wallAuthorName.dataset.uid = publisherUID;
            wallAuthorName.style.cursor = "pointer";
            wallAuthorName.onclick = () => {
                location.href = `profile.html?uid=${encodeURIComponent(publisherUID)}`;
            };
        }

        if(wallAuthorAvatar){
            wallAuthorAvatar.dataset.uid = publisherUID;
            wallAuthorAvatar.style.cursor = "pointer";
            wallAuthorAvatar.onclick = () => {
                location.href = `profile.html?uid=${encodeURIComponent(publisherUID)}`;
            };
        }

        loadPublisherProfile(publisherUID, currentWallpaper.id);
    }

if(wallDate)

wallDate.textContent =

currentWallpaper.date || "";


// Quick stats: likes / views / rating / date
if(wallLikes){
    wallLikes.textContent = formatQuickStat(
        currentWallpaper.likes ??
        currentWallpaper.likeCount ??
        0
    );
}
if(wallViews){
    wallViews.textContent = formatQuickStat(
        currentWallpaper.views ??
        currentWallpaper.viewCount ??
        0
    );
}
if(wallQuickRating){
    wallQuickRating.textContent = formatQuickStat(
        currentWallpaper.ratingCount ?? 0
    );
}
if(wallQuickDate){
    wallQuickDate.textContent = currentWallpaper.date || "—";
}
// ===============================
// Photo Metadata
// ===============================

if(captureLocation){

captureLocation.textContent =

currentWallpaper.location ||

"غير معروف";

}

if(captureDate){

captureDate.textContent =

currentWallpaper.captureDate ||

"غير معروف";

}

if(captureTime){

captureTime.textContent =

currentWallpaper.captureTime ||

"غير معروف";

}

updateRatingUI(
    currentWallpaper.rating || 0,
    currentWallpaper.ratingCount || 0,
    getWallpaperRatingDistribution(currentWallpaper)
);








// ===============================
// Quality Badge
// ===============================


if(qualityBadge){


let quality = "HD";



const nums =

(

currentWallpaper.resolution || ""

)

.match(/\d+/g);





if(nums && nums.length >= 2){


const max =

Math.max(

Number(nums[0]),

Number(nums[1])

);




if(max >= 3840)

quality = "4K";


else if(max >= 2560)

quality = "2K";


else if(max >= 1920)

quality = "FULL HD";


}



qualityBadge.textContent =

quality;


}







// ===============================
// Tags
// ===============================


if(tagsContainer){


tagsContainer.innerHTML = "";



(currentWallpaper.tags || [])

.forEach(tag=>{


const span =

document.createElement("span");



span.className = "tag";



span.textContent = "#" + tag;



tagsContainer.appendChild(span);



});


}







// ===============================
// Colors
// ===============================

if(colorPalette){

    colorPalette.innerHTML = "";

    const colors = Array.isArray(currentWallpaper.colors)
        ? currentWallpaper.colors
        : [];

    colors.forEach((color) => {

        const hex = typeof color === "string"
            ? color.trim()
            : "";

        if(!hex) return;

        const item = document.createElement("div");
        item.className = "color-item";

        const swatch = document.createElement("span");
        swatch.className = "color-swatch";
        swatch.style.backgroundColor = hex;

        const value = document.createElement("span");
        value.className = "color-hex";
        value.textContent = hex.toUpperCase();

        const copyBtn = document.createElement("button");
        copyBtn.className = "color-copy-btn";
        copyBtn.type = "button";
        copyBtn.textContent = "نسخ";

        copyBtn.addEventListener("click", async () => {
            try {
                await navigator.clipboard.writeText(hex);
                copyBtn.textContent = "✓";
                setTimeout(() => {
                    copyBtn.textContent = "نسخ";
                }, 1200);
            } catch(error) {
                console.error("Copy color failed:", error);
            }
        });

        item.appendChild(swatch);
        item.appendChild(value);
        item.appendChild(copyBtn);
        colorPalette.appendChild(item);
    });
}

}

// ===============================
// Change Wallpaper
// ===============================

function changeWallpaper(index) {

    if (!categoryWallpapers.length) return;


    if (index >= categoryWallpapers.length)
        index = 0;


    if (index < 0)
        index = categoryWallpapers.length - 1;



    currentWallpaperIndex = index;

    currentWallpaper = categoryWallpapers[index];

    wallpaperId = currentWallpaper.id;



    localStorage.setItem(
        "selectedWallpaper",
        currentWallpaper.id
    );


    history.replaceState(
        {},
        "",
        "wallpaper.html?id=" + currentWallpaper.id
    );


showWallpaper();

// تحليل الخلفية الجديدة أيضًا عند التنقل بين الخلفيات.
autoAnalyzeWallpaper();

loadSimilar();

checkLikeStatus();

    // تحديث تعليقات الخلفية الجديدة
    if(typeof showAllComments !== "undefined"){

        showAllComments = false;

    }


    if(typeof loadComments === "function"){

        loadComments();

    }




    saveUserAction(
        "views",
        currentWallpaper.id
    );
    syncUserActionToSupabase("views", currentWallpaper.id);


    // حفظ المشاهدة في الإحصائيات إذا كانت الدالة متوفرة.
    if (typeof window.syncUserStats === "function") {
        window.syncUserStats(
            "views",
            currentWallpaper.id
        );
    }


    sendView(
        currentWallpaper.id
    );

}

// ===============================
// Interactive Swipe Wallpaper
// تظهر الخلفية التالية/السابقة أثناء السحب نفسه
// يعمل مع الصورة والفيديو
// ===============================

let touchStartX = 0;
let touchStartY = 0;
let touchCurrentX = 0;
let swipeTracking = false;
let swipeLockedVertical = false;
let swipeDirection = 0;
let swipeTargetIndex = -1;
let swipePreviewElement = null;

const wallpaperSwipeArea =
document.querySelector(".wallpaper-preview-wrapper");

function getSwipeMediaElements(){
    return [wallImage, wallVideo].filter(Boolean);
}

function getWrappedWallpaperIndex(index){
    if(!categoryWallpapers.length) return -1;

    if(index >= categoryWallpapers.length)
        return 0;

    if(index < 0)
        return categoryWallpapers.length - 1;

    return index;
}

function createSwipePreview(index, direction){
    if(!wallpaperSwipeArea || !categoryWallpapers.length)
        return null;

    const target = categoryWallpapers[index];
    if(!target) return null;

    // إزالة أي معاينة قديمة.
    if(swipePreviewElement){
        swipePreviewElement.remove();
        swipePreviewElement = null;
    }

    let media;

    const previewVideoEnabled = isVideoMedia(target) && window.WallpaperHubSettings?.videosEnabled?.() !== false;
    if(previewVideoEnabled){
        media = document.createElement("video");
        media.src = getImageUrl(target.image);
        media.muted = true;
        media.loop = true;
        media.playsInline = true;
        media.autoplay = true;
        media.preload = "auto";
        media.setAttribute("playsinline", "");
        media.setAttribute("aria-hidden", "true");
        media.play().catch(()=>{});
    }else{
        media = document.createElement("img");
        media.src = getImageUrl(
            isVideoMedia(target) && window.WallpaperHubSettings?.videosEnabled?.() === false
                ? (target.thumbnail || "/assets/logo/wallpaperhub-w-logo.svg")
                : (isGifMedia(target) ? target.image : (target.image || target.thumbnail))
        );
        media.alt = "";
        media.decoding = "async";
        media.setAttribute("aria-hidden", "true");
    }

    media.className = previewVideoEnabled
        ? "wall-swipe-preview wall-swipe-preview-video"
        : "wall-swipe-preview wall-swipe-preview-image";

    media.style.position = "absolute";
    media.style.inset = "0";
    media.style.width = "100%";
    media.style.height = "100%";
    media.style.objectFit = "cover";
    media.style.borderRadius = "0";
    media.style.display = "block";
    media.style.zIndex = "2";
    media.style.pointerEvents = "none";
    media.style.willChange = "transform";
    media.style.transition = "none";

    // سحب اليسار = التالي، والمعاينة تأتي من اليمين.
    // سحب اليمين = السابق، والمعاينة تأتي من اليسار.
    media.style.transform =
        direction > 0
            ? "translate3d(100%,0,0)"
            : "translate3d(-100%,0,0)";

    wallpaperSwipeArea.appendChild(media);
    swipePreviewElement = media;

    return media;
}

function removeSwipePreview(){
    if(swipePreviewElement){
        if(swipePreviewElement.tagName === "VIDEO"){
            swipePreviewElement.pause();
            swipePreviewElement.removeAttribute("src");
            swipePreviewElement.load();
        }

        swipePreviewElement.remove();
        swipePreviewElement = null;
    }
}

function resetSwipeTransform(){
    getSwipeMediaElements().forEach(media => {
        media.style.transform = "";
        media.style.transition = "";
    });

    removeSwipePreview();

    if(wallpaperSwipeArea){
        wallpaperSwipeArea.classList.remove("is-swiping");
    }

    swipeDirection = 0;
    swipeTargetIndex = -1;
}

function prepareSwipePreview(diffX){
    if(!categoryWallpapers.length)
        return;

    const direction = diffX < 0 ? 1 : -1;

    if(direction === swipeDirection && swipePreviewElement)
        return;

    swipeDirection = direction;

    swipeTargetIndex = getWrappedWallpaperIndex(
        currentWallpaperIndex + direction
    );

    createSwipePreview(
        swipeTargetIndex,
        swipeDirection
    );
}

function applySwipeTransform(deltaX){
    const width =
        wallpaperSwipeArea?.clientWidth ||
        window.innerWidth ||
        1;

    // مقاومة بسيطة، مع إبقاء الحركة مرتبطة بالإصبع.
    const movement =
        deltaX * 0.88;

    getSwipeMediaElements().forEach(media => {
        if(media.style.display === "none") return;

        media.style.transition = "none";
        media.style.transform =
            `translate3d(${movement}px,0,0)`;
    });

    if(swipePreviewElement){
        // المعاينة تبدأ خارج الشاشة وتدخل مع حركة الإصبع.
        const previewOffset =
            swipeDirection > 0
                ? width + movement
                : -width + movement;

        swipePreviewElement.style.transition = "none";
        swipePreviewElement.style.transform =
            `translate3d(${previewOffset}px,0,0)`;
    }
}

if(wallpaperSwipeArea){

    wallpaperSwipeArea.addEventListener(
        "touchstart",
        (e)=>{
            if(panorama360.active) return;
            if(!e.touches || !e.touches.length)
                return;

            const touch = e.touches[0];

            touchStartX = touch.clientX;
            touchStartY = touch.clientY;
            touchCurrentX = touch.clientX;

            swipeTracking = true;
            swipeLockedVertical = false;
            swipeDirection = 0;
            swipeTargetIndex = -1;

            removeSwipePreview();

            getSwipeMediaElements().forEach(media => {
                media.style.transition = "none";
            });
        },
        {passive:true}
    );

    wallpaperSwipeArea.addEventListener(
        "touchmove",
        (e)=>{
            if(panorama360.active) return;
            if(!swipeTracking || !e.touches || !e.touches.length)
                return;

            const touch = e.touches[0];

            touchCurrentX = touch.clientX;

            const diffX =
                touchCurrentX - touchStartX;

            const diffY =
                touch.clientY - touchStartY;

            if(Math.abs(diffX) < 8 && Math.abs(diffY) < 8)
                return;

            // إذا أصبحت الحركة عمودية، نترك المتصفح يتعامل معها كتمرير صفحة.
            if(Math.abs(diffY) > Math.abs(diffX)){
                swipeLockedVertical = true;
                removeSwipePreview();
                return;
            }

            if(swipeLockedVertical)
                return;

            if(Math.abs(diffX) >= 8){
                wallpaperSwipeArea.classList.add("is-swiping");

                prepareSwipePreview(diffX);
                applySwipeTransform(diffX);
            }
        },
        {passive:true}
    );

    wallpaperSwipeArea.addEventListener(
        "touchend",
        ()=>{
            if(panorama360.active){
                swipeTracking=false;
                return;
            }
            if(!swipeTracking)
                return;

            const diffX =
                touchCurrentX - touchStartX;

            const distance =
                Math.abs(diffX);

            swipeTracking = false;

            if(swipeLockedVertical){
                resetSwipeTransform();
                return;
            }

            // السحب القصير: رجوع للصورة الحالية.
            if(distance < 60 || !swipePreviewElement){
                const currentMedia =
                    getSwipeMediaElements();

                currentMedia.forEach(media => {
                    media.style.transition =
                        "transform .25s cubic-bezier(.22,.61,.36,1)";
                    media.style.transform =
                        "translate3d(0,0,0)";
                });

                if(swipePreviewElement){
                    const width =
                        wallpaperSwipeArea.clientWidth ||
                        window.innerWidth;

                    swipePreviewElement.style.transition =
                        "transform .25s cubic-bezier(.22,.61,.36,1)";

                    swipePreviewElement.style.transform =
                        swipeDirection > 0
                            ? `translate3d(${width}px,0,0)`
                            : `translate3d(-${width}px,0,0)`;
                }

                setTimeout(resetSwipeTransform, 260);
                return;
            }

            const direction =
                diffX < 0 ? 1 : -1;

            const width =
                wallpaperSwipeArea.clientWidth ||
                window.innerWidth;

            // أكمل انتقال الخلفيتين معًا.
            getSwipeMediaElements().forEach(media => {
                if(media.style.display === "none") return;

                media.style.transition =
                    "transform .22s cubic-bezier(.4,0,1,1)";

                media.style.transform =
                    direction > 0
                        ? `translate3d(-${width}px,0,0)`
                        : `translate3d(${width}px,0,0)`;
            });

            if(swipePreviewElement){
                swipePreviewElement.style.transition =
                    "transform .22s cubic-bezier(.4,0,1,1)";

                swipePreviewElement.style.transform =
                    "translate3d(0,0,0)";
            }

            const targetIndex = swipeTargetIndex;
            setTimeout(()=>{
                // أبقِ معاينة الخلفية التالية فوق الصورة القديمة حتى تُفك ترميز الجديدة (يمنع الوميض)
                const cover = targetIndex >= 0 ? swipePreviewElement : null;
                swipePreviewElement = null;
                resetSwipeTransform();
                if(cover){
                    cover.style.transition = "none";
                    cover.style.transform = "translate3d(0,0,0)";
                    pendingSwipeCover = cover;
                    clearTimeout(pendingSwipeCoverTimer);
                    pendingSwipeCoverTimer = setTimeout(() => releaseSwipeCover(0), 1500);
                }
                if(targetIndex >= 0){
                    changeWallpaper(targetIndex);
                }
            }, 225);
        },
        {passive:true}
    );

    wallpaperSwipeArea.addEventListener(
        "touchcancel",
        ()=>{
            if(panorama360.active){
                swipeTracking=false;
                swipeLockedVertical=false;
                return;
            }
            swipeTracking = false;
            swipeLockedVertical = false;

            getSwipeMediaElements().forEach(media => {
                media.style.transition =
                    "transform .25s cubic-bezier(.22,.61,.36,1)";
                media.style.transform =
                    "translate3d(0,0,0)";
            });

            if(swipePreviewElement){
                const width =
                    wallpaperSwipeArea.clientWidth ||
                    window.innerWidth;

                swipePreviewElement.style.transition =
                    "transform .25s cubic-bezier(.22,.61,.36,1)";

                swipePreviewElement.style.transform =
                    swipeDirection > 0
                        ? `translate3d(${width}px,0,0)`
                        : `translate3d(-${width}px,0,0)`;
            }

            setTimeout(resetSwipeTransform, 260);
        },
        {passive:true}
    );
}

// ===============================
// Similar Wallpapers
// Video Support Version
// ===============================


function loadSimilar(){


if(!similarContainer || !currentWallpaper)

return;



similarContainer.innerHTML = "";




allWallpapers

.filter(w =>

w.category === currentWallpaper.category

&&

w.id !== currentWallpaper.id

)

.slice(0,4)

.forEach(item=>{



const card =

document.createElement("div");



card.className =
"similar-card";





// إنشاء عناصر الوسائط مباشرةً بدل إدخال روابط/عناوين البيانات داخل innerHTML.
let mediaElement;

if(isVideoMedia(item)){
    mediaElement = document.createElement("video");
    mediaElement.src = getImageUrl(item.image);
    mediaElement.muted = true;
    mediaElement.loop = true;
    mediaElement.autoplay = true;
    mediaElement.playsInline = true;
    mediaElement.setAttribute("loading", "lazy");
}else{
    mediaElement = document.createElement("img");
    mediaElement.src = getImageUrl(
        isGifMedia(item) ? item.image : (item.thumbnail || item.image)
    );
    mediaElement.loading = "lazy";
    mediaElement.alt = String(item.title || "Wallpaper");
}

card.appendChild(mediaElement);



card.onclick = ()=>{


location.href =

"wallpaper.html?id="

+

encodeURIComponent(
item.id
);



};





similarContainer.appendChild(card);



});



}

// ===============================
// Fullscreen
// ===============================


const fullscreenBtn =

document.getElementById("fullscreenBtn");



const fullscreenViewer =

document.getElementById("fullscreenViewer");



const fullscreenImage =

document.getElementById("fullscreenImage");



const fullscreenVideo =

document.getElementById("fullscreenVideo");



const closeFullscreenBtn =

document.getElementById("closeFullscreenBtn");







if(

fullscreenBtn &&

fullscreenViewer &&

fullscreenImage &&

fullscreenVideo

){



fullscreenBtn.onclick = ()=>{


if(!currentWallpaper)

return;




fullscreenViewer.classList.add(

"active"

);





document.body.classList.add(

"viewer-open"

);

if(isVideoMedia(currentWallpaper) && window.WallpaperHubSettings?.videosEnabled?.() !== false){

fullscreenImage.style.display =

"none";

fullscreenVideo.style.display =

"block";

fullscreenVideo.src =

getImageUrl(

currentWallpaper.image

);

fullscreenVideo.play()

.catch(()=>{});



}else{



fullscreenVideo.style.display =

"none";



fullscreenVideo.pause();

fullscreenImage.style.display =

"block";

fullscreenImage.removeAttribute("srcset");
fullscreenImage.removeAttribute("sizes");
fullscreenImage.decoding = "async";
prepareWallpaperColorRendering(fullscreenImage, currentWallpaper);
fullscreenImage.src = getImageUrl(
            isVideoMedia(currentWallpaper) && window.WallpaperHubSettings?.videosEnabled?.() === false
                ? (currentWallpaper.thumbnail || "/assets/logo/wallpaperhub-w-logo.svg")
                : currentWallpaper.image
        );

}

};

}

if(closeFullscreenBtn){



closeFullscreenBtn.onclick = ()=>{


fullscreenViewer.classList.remove(

"active"

);

document.body.classList.remove(

"viewer-open"

);

if(fullscreenVideo)

fullscreenVideo.pause();

};

}



function applyWallpaperMediaSettings(){
    if(!currentWallpaper)return;
    if(isVideoMedia(currentWallpaper)){
        if(window.WallpaperHubSettings?.videosEnabled?.()===false){
            stopVideo();
            if(wallImage){
                wallImage.style.display="block";
                const still=currentWallpaper.thumbnail||"/assets/logo/wallpaperhub-w-logo.svg";
                setHeroImage(wallImage,getImageUrl(still));
            }
        }else{
            setupVideo(currentWallpaper.image);
        }
    }
    if(fullscreenBtn){
        fullscreenBtn.hidden=window.WallpaperHubSettings?.get?.("fullscreen")===false;
    }
}
window.addEventListener("wallpaperhub:settings-loaded",applyWallpaperMediaSettings);
window.addEventListener("wallpaperhub:settings-updated",applyWallpaperMediaSettings);
window.addEventListener("load",applyWallpaperMediaSettings,{once:true});

// ===============================
// Phone Preview — معاينة الخلفية داخل هاتف حقيقي الشكل
// ===============================

const phonePreviewBtn = document.getElementById("phonePreviewBtn");
const phonePreviewModal = document.getElementById("phonePreviewModal");
const closePhonePreviewBtn = document.getElementById("closePhonePreviewBtn");
const phonePreviewImage = document.getElementById("phonePreviewImage");
const phonePreviewVideo = document.getElementById("phonePreviewVideo");
const phonePreviewTime = document.getElementById("phonePreviewTime");
const phonePreviewDownloadBtn = document.getElementById("phonePreviewDownloadBtn");
const phonePreviewSetBtn = document.getElementById("phonePreviewSetBtn");

function updatePhonePreviewTime(){
    if(!phonePreviewTime) return;
    const now = new Date();
    phonePreviewTime.textContent = now.toLocaleTimeString("ar-MA", {
        hour:"2-digit",
        minute:"2-digit",
        hour12:false
    });
}

function openPhonePreview(){
    if(!currentWallpaper || !phonePreviewModal) return;

    const url = getImageUrl(currentWallpaper.image);

    if(isVideoMedia(currentWallpaper) && window.WallpaperHubSettings?.videosEnabled?.() !== false){
        if(phonePreviewImage) phonePreviewImage.style.display = "none";
        if(phonePreviewVideo){
            phonePreviewVideo.style.display = "block";
            phonePreviewVideo.src = url;
            phonePreviewVideo.currentTime = 0;
            phonePreviewVideo.play().catch(() => {});
        }
    }else{
        if(phonePreviewVideo){
            phonePreviewVideo.pause();
            phonePreviewVideo.removeAttribute("src");
            phonePreviewVideo.load();
            phonePreviewVideo.style.display = "none";
        }

        if(phonePreviewImage){
            phonePreviewImage.style.display = "block";
            phonePreviewImage.removeAttribute("srcset");
            phonePreviewImage.removeAttribute("sizes");
            prepareWallpaperColorRendering(phonePreviewImage, currentWallpaper);
            phonePreviewImage.src = url;
        }
    }

    updatePhonePreviewTime();
    phonePreviewModal.classList.add("active");
    phonePreviewModal.setAttribute("aria-hidden", "false");
    document.body.classList.add("phone-preview-open");

    requestAnimationFrame(() => {
        phonePreviewModal.classList.add("show");
    });
}

function closePhonePreview(){
    if(!phonePreviewModal) return;

    phonePreviewModal.classList.remove("show");

    setTimeout(() => {
        phonePreviewModal.classList.remove("active");
        phonePreviewModal.setAttribute("aria-hidden", "true");
        document.body.classList.remove("phone-preview-open");

        if(phonePreviewVideo){
            phonePreviewVideo.pause();
            phonePreviewVideo.removeAttribute("src");
            phonePreviewVideo.load();
        }
    }, 180);
}

if(phonePreviewBtn){
    phonePreviewBtn.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();

        // إغلاق قائمة الثلاث نقاط قبل فتح المعاينة.
        if(optionsMenu) optionsMenu.classList.remove("active");

        openPhonePreview();
    });
}

if(closePhonePreviewBtn){
    closePhonePreviewBtn.addEventListener("click", closePhonePreview);
}

if(phonePreviewModal){
    phonePreviewModal.addEventListener("click", (event) => {
        if(event.target.matches("[data-close-phone-preview]")){
            closePhonePreview();
        }
    });
}

if(phonePreviewDownloadBtn){
    phonePreviewDownloadBtn.addEventListener("click", () => {
        if(!currentWallpaper) return;

        if(typeof downloadWithWatermark === "function"){
            downloadWithWatermark(
                getImageUrl(currentWallpaper.image),
                currentWallpaper.title
            );
        }else if(downloadBtn){
            downloadBtn.click();
        }
    });
}

if(phonePreviewSetBtn){
    phonePreviewSetBtn.addEventListener("click", () => {
        if(setWallpaperBtn){
            setWallpaperBtn.click();
        }
    });
}

document.addEventListener("keydown", (event) => {
    if(event.key === "Escape" &&
       phonePreviewModal &&
       phonePreviewModal.classList.contains("active")){
        closePhonePreview();
    }
});

setInterval(updatePhonePreviewTime, 30000);


// ===============================
// Set Wallpaper from Website
// ===============================

const setWallpaperBtn = document.getElementById("setWallpaperBtn");
const fullscreenSetWallpaperBtn =
    document.getElementById("fullscreenSetWallpaperBtn");

function showWallpaperActionToast(message){
    const toast = document.getElementById("wallpaperActionToast");
    if(!toast) return;

    toast.textContent = message;
    toast.classList.add("show");

    clearTimeout(showWallpaperActionToast.timer);
    showWallpaperActionToast.timer = setTimeout(() => {
        toast.classList.remove("show");
    }, 4200);
}

function getWallpaperFileName(wallpaper, mime){
    const rawTitle = String(
        wallpaper?.title || "WallpaperHub-wallpaper"
    )
    .trim()
    .replace(/[\\/:*?"<>|]+/g, "-")
    .slice(0, 90);

    const extensionMap = {
        "image/jpeg": ".jpg",
        "image/png": ".png",
        "image/webp": ".webp",
        "image/avif": ".avif",
        "image/gif": ".gif",
        "video/mp4": ".mp4",
        "video/webm": ".webm",
        "video/quicktime": ".mov"
    };

    const extension =
        extensionMap[String(mime || "").toLowerCase()] ||
        (isVideoMedia(wallpaper) ? ".mp4" : ".jpg");

    return rawTitle + extension;
}

async function readWallpaperResponse(response,onProgress){
    const contentLength=Number(response.headers.get("content-length") || 0);

    if(!response.body?.getReader){
        const blob=await response.blob();
        onProgress?.(contentLength>0 ? 100 : null,blob.size,contentLength);
        return blob;
    }

    const reader=response.body.getReader();
    const chunks=[];
    let received=0;

    try{
        while(true){
            const {done,value}=await reader.read();
            if(done) break;
            if(!value?.byteLength) continue;
            chunks.push(value);
            received+=value.byteLength;
            const percent=contentLength>0
                ? Math.min(99,Math.round((received/contentLength)*100))
                : null;
            onProgress?.(percent,received,contentLength);
        }
    }catch(error){
        try{await reader.cancel();}catch(cancelError){}
        throw error;
    }

    const blob=new Blob(chunks,{type:response.headers.get("content-type") || ""});
    onProgress?.(contentLength>0 ? 100 : null,received,contentLength);
    return blob;
}

async function fetchWallpaperFile(wallpaper,onProgress){
    if(!wallpaper?.image){
        throw new Error("لم يتم العثور على ملف الخلفية.");
    }

    const wallpaperId=Number(wallpaper.id);
    if(!Number.isSafeInteger(wallpaperId) || wallpaperId<=0){
        throw new Error("معرّف الخلفية غير صالح.");
    }

    const isVideo=isVideoMedia(wallpaper);
    const url=isVideo
        ? getImageUrl(wallpaper.image)
        : `${API}/${encodeURIComponent(wallpaperId)}/file`;

    const fileHeaders={Accept:isVideo ? "video/*,application/octet-stream" : "image/avif,image/webp,image/*"};
    if(!isVideo){
        fileHeaders["X-WH-Visitor-Key"]=getWHAnalyticsVisitorKey();
        fileHeaders["X-WH-Session-Key"]=getWHAnalyticsSessionKey();
        try{
            const {data:sessionData}=await supabase.auth.getSession();
            if(sessionData?.session?.access_token)fileHeaders.Authorization="Bearer "+sessionData.session.access_token;
        }catch(sessionError){console.warn("DOWNLOAD ANALYTICS SESSION:",sessionError?.message||sessionError);}
    }
    const response=await fetch(url,{
        mode:isVideo ? "cors" : "same-origin",
        credentials:"omit",
        cache:"no-store",
        headers:fileHeaders
    });

    if(!response.ok){
        const contentType=String(response.headers.get("content-type") || "");
        const payload=contentType.includes("application/json")
            ? await response.json().catch(()=>({}))
            : {};
        throw new Error(payload.message || `تعذر جلب ملف الخلفية (${response.status}).`);
    }

    const blob=await readWallpaperResponse(response,onProgress);
    if(!blob || !blob.size){
        throw new Error("ملف الخلفية فارغ أو غير متاح.");
    }

    const mime=String(
        blob.type || response.headers.get("content-type") || (isVideo ? "video/mp4" : "image/jpeg")
    ).split(";")[0].trim().toLowerCase();

    if(!isVideo && !mime.startsWith("image/")){
        throw new Error("المصدر لم يُرجع ملف صورة صالحاً.");
    }

    return new File(
        [blob],
        getWallpaperFileName(wallpaper,mime),
        {type:mime}
    );
}

async function shareWallpaperFile(file, isVideo){
    if(!navigator.share){
        return false;
    }

    const shareData = {
        title: currentWallpaper?.title || "WallpaperHub",
        text: isVideo
            ? "اختر تطبيق الخلفيات المتحركة من قائمة المشاركة لتعيين الفيديو كخلفية."
            : "اختر تطبيق الخلفيات أو تعيين كخلفية من قائمة المشاركة."
    };

    if(file && navigator.canShare){
        try{
            if(navigator.canShare({ files:[file] })){
                await navigator.share({
                    ...shareData,
                    files:[file]
                });
                return true;
            }
        }catch(error){
            if(error?.name === "AbortError"){
                return true;
            }
            console.warn("WALLPAPER FILE SHARE ERROR:", error);
        }
    }

    return false;
}

async function downloadWallpaperForManualSet(file){
    const objectUrl = URL.createObjectURL(file);
    const link = document.createElement("a");

    link.href = objectUrl;
    link.download = file.name;
    link.rel = "noopener";

    document.body.appendChild(link);
    link.click();
    link.remove();

    setTimeout(() => URL.revokeObjectURL(objectUrl), 30000);
}

async function setWallpaperFromWebsite(){
    if(!currentWallpaper){
        showWallpaperActionToast("لم يتم تحميل الخلفية بعد.");
        return;
    }

    if(window.WallpaperHubSettings?.canDownload?.(currentWallpaper.size) === false) return;
    const isVideo = isVideoMedia(currentWallpaper);

    try{
        showWallpaperActionToast(
            isVideo
                ? "جاري تجهيز الفيديو للخلفية..."
                : "جاري تجهيز الصورة..."
        );

        // إذا كان الموقع داخل تطبيق (WebView) فيه جسر أصلي، عيّن مباشرة.
        const nativeBridge = window.WallpaperHubAndroid || window.Android || window.AndroidBridge;
        const imageUrl = getImageUrl(currentWallpaper.image);
        if(nativeBridge && typeof nativeBridge.setWallpaper === "function"){
            nativeBridge.setWallpaper(imageUrl);
            showWallpaperActionToast("جاري تعيين الخلفية...");
            return;
        }
        if(window.webkit?.messageHandlers?.setWallpaper){
            window.webkit.messageHandlers.setWallpaper.postMessage(imageUrl);
            showWallpaperActionToast("جاري تعيين الخلفية...");
            return;
        }

        const file = await fetchWallpaperFile(currentWallpaper);

        // المتصفح لا يستطيع تعيين خلفية الهاتف مباشرة (حماية النظام).
        // المسار الحقيقي: تنزيل الصورة فوراً بلا قائمة مشاركة، ثم
        // يفتحها المستخدم من إشعار التنزيل/المعرض ويختار تعيين كخلفية.
        await downloadWallpaperForManualSet(file);

        showWallpaperActionToast(
            isVideo
                ? "تم تنزيل الفيديو. افتحه من التنزيلات واختر «استخدام كخلفية»."
                : "تم تنزيل الصورة. افتحها من إشعار التنزيل أو المعرض، ثم ⋮ ← تعيين كخلفية."
        );

    }catch(error){
        console.error("SET WALLPAPER ERROR:", error);

        // إذا فشل CORS/fetch، افتح المصدر مباشرة كخطة أخيرة.
        try{
            const url = getImageUrl(currentWallpaper.image);
            window.open(url, "_blank", "noopener,noreferrer");

            showWallpaperActionToast(
                isVideo
                    ? "تعذر تجهيز الفيديو تلقائيًا. تم فتحه لتتمكن من تنزيله وتعيينه كخلفية."
                    : "تعذر تجهيز الصورة تلقائيًا. تم فتحها لتتمكن من حفظها وتعيينها كخلفية."
            );
        }catch(fallbackError){
            console.error("SET WALLPAPER FALLBACK ERROR:", fallbackError);
            showWallpaperActionToast(
                "تعذر تجهيز الخلفية من المتصفح."
            );
        }
    }
}

if(setWallpaperBtn){
    setWallpaperBtn.addEventListener("click", async (event) => {
        event.preventDefault();
        event.stopPropagation();

        if(optionsMenu){
            optionsMenu.classList.remove("active");
        }

        await setWallpaperFromWebsite();
    });
}

if(fullscreenSetWallpaperBtn){
    fullscreenSetWallpaperBtn.addEventListener("click", async (event) => {
        event.preventDefault();
        event.stopPropagation();

        await setWallpaperFromWebsite();
    });
}

// ===============================
// Download Wallpaper + Watermark
// ===============================

const downloadBtn = document.getElementById("downloadBtn");
let primaryDownloadResetTimer=0;

function setPrimaryDownloadButtonState(state="idle",progress=null){
    if(!downloadBtn) return;

    window.clearTimeout(primaryDownloadResetTimer);
    downloadBtn.classList.remove("is-downloading","is-downloaded","is-indeterminate");

    const title=downloadBtn.querySelector(".download-primary-copy strong");
    const detail=downloadBtn.querySelector(".download-primary-copy small");
    const icon=downloadBtn.querySelector(".download-primary-icon");
    const arrow=downloadBtn.querySelector(".download-primary-arrow");

    if(state==="loading"){
        downloadBtn.classList.add("is-downloading");
        downloadBtn.disabled=true;
        downloadBtn.setAttribute("aria-busy","true");
        if(Number.isFinite(progress)){
            const safeProgress=Math.max(0,Math.min(100,progress));
            downloadBtn.style.setProperty("--download-progress",safeProgress+"%");
            if(detail) detail.textContent=Math.round(safeProgress)+"% مكتمل";
        }else{
            downloadBtn.classList.add("is-indeterminate");
            downloadBtn.style.setProperty("--download-progress","0%");
            if(detail) detail.textContent="جارٍ جلب الملف…";
        }
        if(title) title.textContent="جارٍ تنزيل الخلفية";
        if(icon) icon.textContent="downloading";
        if(arrow) arrow.textContent="autorenew";
        return;
    }

    downloadBtn.disabled=false;
    downloadBtn.setAttribute("aria-busy","false");
    downloadBtn.style.removeProperty("--download-progress");

    if(state==="success"){
        downloadBtn.classList.add("is-downloaded");
        if(title) title.textContent="تم تنزيل الخلفية";
        if(detail) detail.textContent="الملف جاهز في قائمة التنزيلات";
        if(icon) icon.textContent="download_done";
        if(arrow) arrow.textContent="check";
        downloadBtn.setAttribute("aria-label","تم تنزيل الخلفية");
        primaryDownloadResetTimer=window.setTimeout(()=>setPrimaryDownloadButtonState("idle"),4200);
        return;
    }

    if(title) title.textContent="تحميل الخلفية";
    if(detail) detail.textContent="اختر الصيغة والدقة المناسبة";
    if(icon) icon.textContent="download";
    if(arrow) arrow.textContent="arrow_back";
    downloadBtn.setAttribute("aria-label","تحميل الخلفية");
}

// تحديد لون الشعار حسب الخلفية
function getWatermarkColor(ctx, canvas) {
    const x = 50;
    const y = canvas.height - 50;

    const pixel = ctx.getImageData(x, y, 1, 1).data;
    const brightness = (pixel[0] * 299 + pixel[1] * 587 + pixel[2] * 114) / 1000;

    if (brightness > 150) {
        return "rgba(0,0,0,0.18)";
    } else {
        return "rgba(255,255,255,0.18)";
    }
}

async function downloadWithWatermark(imageUrl, title) {
    if(window.WallpaperHubSettings?.canDownload?.(currentWallpaper?.size) === false) return;
    try {
        const response = await fetch(imageUrl, { mode: "cors" });
        if (!response.ok) throw new Error("IMAGE DOWNLOAD ERROR");

        const blob = await response.blob();
        if(!blob.type.startsWith("image/")){
            throw new Error("WATERMARK_NOT_SUPPORTED_FOR_MEDIA");
        }

        const bitmap = await createImageBitmap(blob);
        const canvas = document.createElement("canvas");
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        const ctx = canvas.getContext("2d", { alpha: false });
        if(!ctx) throw new Error("CANVAS_NOT_SUPPORTED");

        ctx.drawImage(bitmap, 0, 0);

        const padding = Math.max(24, Math.round(canvas.width * 0.025));
        const fontSize = Math.max(18, Math.round(canvas.width * 0.025));
        ctx.font = `600 ${fontSize}px Arial, sans-serif`;
        ctx.textBaseline = "bottom";
        ctx.textAlign = "right";
        ctx.fillStyle = getWatermarkColor(ctx, canvas);
        ctx.shadowColor = "rgba(0,0,0,.18)";
        ctx.shadowBlur = 4;
        ctx.fillText("WallpaperHub", canvas.width - padding, canvas.height - padding);
        ctx.shadowBlur = 0;

        const outputType = blob.type === "image/png" ? "image/png" : "image/jpeg";
        const outputBlob = await new Promise((resolve, reject) => {
            canvas.toBlob(result => result ? resolve(result) : reject(new Error("CANVAS_EXPORT_FAILED")), outputType, 0.96);
        });

        bitmap.close();
        const objectUrl = URL.createObjectURL(outputBlob);
        const link = document.createElement("a");
        link.download = (title || "wallpaper") + (outputType === "image/png" ? ".png" : ".jpg");
        link.href = objectUrl;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    } catch (error) {
        console.error("WATERMARK DOWNLOAD ERROR:", error);
        const link = document.createElement("a");
        link.href = imageUrl;
        link.download = title || "wallpaper";
        link.target = "_blank";
        document.body.appendChild(link);
        link.click();
        link.remove();
    }
}

function getExtensionFromMime(mime){
    const map={
        "image/jpeg":".jpg",
        "image/jpg":".jpg",
        "image/png":".png",
        "image/webp":".webp",
        "image/avif":".avif",
        "image/gif":".gif",
        "video/mp4":".mp4",
        "video/webm":".webm",
        "video/quicktime":".mov"
    };
    return map[String(mime || "").split(";")[0].trim().toLowerCase()] || "";
}

const downloadOptionsModal=document.getElementById("downloadOptionsModal");
const downloadDialog=downloadOptionsModal?.querySelector(".download-options-dialog");
const downloadFormat=document.getElementById("downloadFormat");
const downloadResolution=document.getElementById("downloadResolution");
const downloadKeepOriginal=document.getElementById("downloadKeepOriginal");
const downloadOptionsStatus=document.getElementById("downloadOptionsStatus");
const downloadFormatHint=document.getElementById("downloadFormatHint");
const downloadResolutionHint=document.getElementById("downloadResolutionHint");
const downloadPreviewImage=document.getElementById("downloadPreviewImage");
const downloadPreviewIcon=document.getElementById("downloadPreviewIcon");
const downloadPreviewName=document.getElementById("downloadPreviewName");
const downloadPreviewMeta=document.getElementById("downloadPreviewMeta");
const downloadPreviewType=document.getElementById("downloadPreviewType");
const confirmWallpaperDownload=document.getElementById("confirmWallpaperDownload");
const downloadConfirmReadyMarkup=confirmWallpaperDownload?.innerHTML || '<span class="material-icons">download</span> تنزيل الصورة';
const downloadCloseControls=downloadOptionsModal
    ? [...downloadOptionsModal.querySelectorAll("[data-close-download],#closeDownloadOptions,#cancelDownloadOptions")]
    : [];

let downloadIsBusy=false;
let downloadTriggerElement=null;

function setDownloadStatus(message,isError=false){
    if(!downloadOptionsStatus) return;
    downloadOptionsStatus.textContent=String(message || "");
    downloadOptionsStatus.classList.toggle("error",Boolean(isError));
}

function updateDownloadOptionState(){
    if(!downloadOptionsModal) return;
    const forcedOriginal=Boolean(currentWallpaper && (isGifMedia(currentWallpaper) || isVideoMedia(currentWallpaper)));
    if(forcedOriginal && downloadKeepOriginal) downloadKeepOriginal.checked=true;
    const original=forcedOriginal || Boolean(downloadKeepOriginal?.checked);

    if(downloadFormat) downloadFormat.disabled=downloadIsBusy || original;
    if(downloadResolution) downloadResolution.disabled=downloadIsBusy || original;
    if(downloadKeepOriginal) downloadKeepOriginal.disabled=downloadIsBusy || forcedOriginal;

    const formatHints={
        "image/jpeg":"JPG مناسب لمعظم الأجهزة ويوازن بين الجودة وحجم الملف.",
        "image/png":"PNG يحافظ على التفاصيل والشفافية، وقد ينتج ملفاً أكبر.",
        "image/webp":"WEBP يقدّم جودة جيدة بحجم أقل في المتصفحات الحديثة.",
        "image/avif":"AVIF يضغط الصورة بقوة؛ يعتمد تصديره على دعم المتصفح."
    };
    if(downloadFormatHint){
        downloadFormatHint.textContent=original
            ? "سيتم حفظ الملف كما هو دون تحويل أو فقدان الحركة."
            : (formatHints[downloadFormat?.value] || "اختر الصيغة التي تناسب جهازك.");
    }
    if(downloadResolutionHint){
        downloadResolutionHint.textContent=original
            ? "سيتم الاحتفاظ بأبعاد الملف الأصلية."
            : downloadResolution?.value === "original"
                ? "سيتم الاحتفاظ بأقصى أبعاد متاحة دون تكبير الصورة."
                : `سيكون أطول ضلع حتى ${downloadResolution?.value || 1080} بكسل مع الحفاظ على تناسب الأبعاد.`;
    }
    if(!downloadIsBusy && downloadOptionsStatus && !downloadOptionsStatus.classList.contains("error")){
        setDownloadStatus(original
            ? "الخلفيات المتحركة تُحفظ بصيغتها الأصلية للحفاظ على الحركة."
            : "سيتم تجهيز نسخة بالصورة والدقة اللتين تختارهما.");
    }
}

function downloadBlob(blob,filename){
    if(!(blob instanceof Blob) || !blob.size){
        throw new Error("لم يتم إنشاء ملف صالح للتنزيل.");
    }

    const objectUrl=URL.createObjectURL(blob);
    const link=document.createElement("a");
    link.href=objectUrl;
    link.download=filename;
    link.rel="noopener";
    link.style.position="fixed";
    link.style.left="-9999px";
    link.style.top="0";
    document.body.appendChild(link);

    try{
        link.click();
    }catch(error){
        link.remove();
        URL.revokeObjectURL(objectUrl);
        throw new Error("تعذر بدء تنزيل الملف في هذا المتصفح.");
    }

    window.setTimeout(()=>link.remove(),0);
    // Some mobile browsers begin saving the Blob after the click task has ended.
    // Keep its object URL alive long enough instead of revoking it after 1.5 seconds.
    window.setTimeout(()=>URL.revokeObjectURL(objectUrl),60000);
    return true;
}

function safeDownloadName(title,extension){
    const clean=String(title || "wallpaper")
        .normalize("NFC")
        .replace(/[\\/:*?"<>|\u0000-\u001f]/g,"-")
        .trim()
        .slice(0,90) || "wallpaper";
    const ext=String(extension || "jpg").replace(/^\.+/,"").replace(/[^a-z0-9]/gi,"").slice(0,8) || "jpg";
    return `${clean}.${ext}`;
}

async function createConvertedWallpaper(blob,mime,maxEdge){
    const supportedMimes=new Set(["image/jpeg","image/png","image/webp","image/avif"]);
    if(!supportedMimes.has(mime)){
        throw new Error("الصيغة المختارة غير مدعومة للتحويل.");
    }
    if(!blob?.type?.startsWith("image/")){
        throw new Error("هذا الملف ليس صورة قابلة للتحويل.");
    }

    let bitmap;
    try{
        bitmap=await createImageBitmap(blob);
    }catch(error){
        throw new Error("تعذر قراءة الصورة. اختر الملف الأصلي أو جرّب صورة أخرى.");
    }

    try{
        let width=bitmap.width;
        let height=bitmap.height;
        if(maxEdge !== "original"){
            const edge=Number(maxEdge);
            if(!Number.isFinite(edge) || edge<=0) throw new Error("دقة التنزيل المختارة غير صالحة.");
            const ratio=Math.min(1,edge/Math.max(width,height));
            width=Math.max(1,Math.round(width*ratio));
            height=Math.max(1,Math.round(height*ratio));
        }

        const canvas=document.createElement("canvas");
        canvas.width=width;
        canvas.height=height;
        const context=canvas.getContext("2d",{alpha:mime!=="image/jpeg"});
        if(!context) throw new Error("المتصفح لا يدعم تجهيز الصورة.");
        context.imageSmoothingEnabled=true;
        context.imageSmoothingQuality="high";
        if(mime==="image/jpeg"){
            context.fillStyle="#fff";
            context.fillRect(0,0,width,height);
        }
        context.drawImage(bitmap,0,0,width,height);

        const quality=mime==="image/png" ? undefined : 0.92;
        const output=await new Promise((resolve,reject)=>{
            canvas.toBlob(result=>{
                if(!result) return reject(new Error("تعذر إنشاء ملف الصيغة المختارة."));
                if(result.type!==mime){
                    return reject(new Error("هذا المتصفح لا يدعم تصدير الصيغة المختارة. جرّب JPG أو PNG."));
                }
                resolve(result);
            },mime,quality);
        });

        return {
            blob:output,
            extension:getExtensionFromMime(mime).replace(/^\./,""),
            width,
            height
        };
    }finally{
        bitmap.close?.();
    }
}

async function recordWallpaperDownload(wallpaper=currentWallpaper){
    if(!wallpaper?.id) return;
    saveUserAction("downloads",wallpaper.id);
    // Video downloads are delivered directly by the CDN; image downloads are
    // counted at the same-origin file route. Avoid double-counting images.
    if(isVideoMedia(wallpaper)){
        window.WallpaperHubAnalytics?.trackDownload?.(wallpaper.id);
    }

    try{
        const {data:sessionData}=await supabase.auth.getSession();
        const accessToken=sessionData?.session?.access_token || "";
        // Downloading remains public. Only signed-in users need a server-side
        // counter/profile update and reward; guests are not sent an expected 401.
        if(!accessToken) return;

        const response=await fetch(`${API}/${encodeURIComponent(wallpaper.id)}/download`,{
            method:"POST",
            headers:{Authorization:`Bearer ${accessToken}`},
            cache:"no-store"
        });
        if(!response.ok){
            throw new Error(`Download record request failed (${response.status}).`);
        }
        const result=await response.json().catch(()=>({}));
        if(String(currentWallpaper?.id)===String(wallpaper.id) && wallDownloads && Number.isFinite(Number(result.downloads))){
            wallDownloads.textContent=Number(result.downloads).toLocaleString("ar-MA");
        }
    }catch(error){
        console.warn("WALLPAPER DOWNLOAD RECORD ERROR:",error?.message || error);
    }
}

function setDownloadBusy(isBusy,progress=null,label="جارٍ تجهيز الملف…"){
    downloadIsBusy=Boolean(isBusy);
    if(confirmWallpaperDownload){
        confirmWallpaperDownload.disabled=downloadIsBusy;
        confirmWallpaperDownload.classList.toggle("is-loading",downloadIsBusy);
        confirmWallpaperDownload.classList.toggle("is-indeterminate",downloadIsBusy && !Number.isFinite(progress));
        if(downloadIsBusy && Number.isFinite(progress)){
            const safeProgress=Math.max(0,Math.min(100,progress));
            confirmWallpaperDownload.style.setProperty("--download-progress",safeProgress+"%");
        }else if(!downloadIsBusy){
            confirmWallpaperDownload.style.removeProperty("--download-progress");
        }
        confirmWallpaperDownload.innerHTML=downloadIsBusy
            ? `<span class="material-icons" aria-hidden="true">autorenew</span><span>${label}</span>`
            : downloadConfirmReadyMarkup;
    }
    downloadCloseControls.forEach(control=>{
        if("disabled" in control) control.disabled=downloadIsBusy;
    });
    updateDownloadOptionState();
}

function openDownloadOptions(){
    if(!currentWallpaper || !downloadOptionsModal) return;

    setPrimaryDownloadButtonState("idle");
    downloadTriggerElement=document.activeElement;
    downloadFormat.value="image/jpeg";
    downloadResolution.value="1080";

    const isAnimated=Boolean(isGifMedia(currentWallpaper) || isVideoMedia(currentWallpaper));
    downloadKeepOriginal.checked=isAnimated;
    downloadKeepOriginal.disabled=isAnimated;

    const isVideo=isVideoMedia(currentWallpaper);
    const previewUrl=!isVideo
        ? (currentWallpaper.thumbnail || currentWallpaper.image)
        : currentWallpaper.thumbnail;

    if(downloadPreviewName){
        downloadPreviewName.textContent=currentWallpaper.title || "خلفية بدون اسم";
    }
    if(downloadPreviewMeta){
        const mediaLabel=isVideo ? "خلفية فيديو" : isGifMedia(currentWallpaper) ? "GIF متحرك" : "صورة";
        const resolution=String(currentWallpaper.resolution || "").trim();
        downloadPreviewMeta.textContent=resolution ? `${mediaLabel} · ${resolution}` : mediaLabel;
    }
    if(downloadPreviewType){
        downloadPreviewType.textContent=isAnimated ? "الملف الأصلي" : "جاهز للتخصيص";
    }

    if(downloadPreviewImage && downloadPreviewIcon){
        if(previewUrl){
            downloadPreviewImage.hidden=false;
            downloadPreviewIcon.hidden=true;
            downloadPreviewImage.onerror=()=>{
                downloadPreviewImage.hidden=true;
                downloadPreviewIcon.hidden=false;
            };
            downloadPreviewImage.src=getImageUrl(previewUrl);
        }else{
            downloadPreviewImage.removeAttribute("src");
            downloadPreviewImage.hidden=true;
            downloadPreviewIcon.hidden=false;
            downloadPreviewIcon.textContent=isVideo ? "movie" : "image";
        }
    }

    downloadOptionsStatus?.classList.remove("error");
    setDownloadStatus(isAnimated
        ? "سيتم الاحتفاظ بالحركة عبر تنزيل الملف الأصلي."
        : "اختر الصيغة والدقة المناسبة لك.");
    updateDownloadOptionState();

    downloadOptionsModal.classList.add("is-open");
    downloadOptionsModal.setAttribute("aria-hidden","false");
    document.body.classList.add("download-options-open");
    window.requestAnimationFrame(()=>{
        document.getElementById("closeDownloadOptions")?.focus();
    });
}

function closeDownloadOptions(){
    if(!downloadOptionsModal || downloadIsBusy) return;
    downloadOptionsModal.classList.remove("is-open");
    downloadOptionsModal.setAttribute("aria-hidden","true");
    document.body.classList.remove("download-options-open");
    if(downloadTriggerElement?.isConnected) downloadTriggerElement.focus();
    downloadTriggerElement=null;
}

function handleDownloadModalKeydown(event){
    if(!downloadOptionsModal?.classList.contains("is-open")) return;
    if(event.key==="Escape"){
        event.preventDefault();
        closeDownloadOptions();
        return;
    }
    if(event.key!=="Tab" || !downloadDialog) return;

    const focusable=[...downloadDialog.querySelectorAll("button:not([disabled]),select:not([disabled]),input:not([disabled])")]
        .filter(element=>element.tabIndex>=0);
    if(!focusable.length) return;
    const first=focusable[0];
    const last=focusable[focusable.length-1];
    if(event.shiftKey && (document.activeElement===first || !downloadDialog.contains(document.activeElement))){
        event.preventDefault();
        last.focus();
    }else if(!event.shiftKey && (document.activeElement===last || !downloadDialog.contains(document.activeElement))){
        event.preventDefault();
        first.focus();
    }
}

if(downloadBtn){
    downloadBtn.onclick=event=>{
        event.preventDefault();
        openDownloadOptions();
    };
}
if(downloadKeepOriginal) downloadKeepOriginal.addEventListener("change",updateDownloadOptionState);
if(downloadFormat) downloadFormat.addEventListener("change",updateDownloadOptionState);
if(downloadResolution) downloadResolution.addEventListener("change",updateDownloadOptionState);

["closeDownloadOptions","cancelDownloadOptions"].forEach(id=>{
    document.getElementById(id)?.addEventListener("click",closeDownloadOptions);
});
downloadOptionsModal?.querySelectorAll("[data-close-download]").forEach(element=>{
    element.addEventListener("click",closeDownloadOptions);
});
document.addEventListener("keydown",handleDownloadModalKeydown);

if(confirmWallpaperDownload){
    confirmWallpaperDownload.addEventListener("click",async()=>{
        if(downloadIsBusy || !currentWallpaper) return;

        const wallpaper=currentWallpaper;
        if(window.WallpaperHubSettings?.canDownload?.(wallpaper.size)===false) return;

        const keepOriginal=Boolean(
            downloadKeepOriginal.checked || isGifMedia(wallpaper) || isVideoMedia(wallpaper)
        );
        setPrimaryDownloadButtonState("loading",0);
        setDownloadBusy(true,0,"جارٍ بدء التنزيل…");
        setDownloadStatus("جارٍ جلب ملف الخلفية من مصدره الآمن…");

        try{
            const sourceFile=await fetchWallpaperFile(wallpaper,(percent)=>{
                const visualProgress=Number.isFinite(percent)
                    ? Math.min(86,Math.max(4,4+(percent*.82)))
                    : null;
                setPrimaryDownloadButtonState("loading",visualProgress);
                setDownloadBusy(
                    true,
                    visualProgress,
                    Number.isFinite(percent) ? `جارٍ التنزيل ${percent}%` : "جارٍ تنزيل الملف…"
                );
                if(Number.isFinite(percent)){
                    setDownloadStatus(`جارٍ تنزيل الملف الأصلي… ${percent}%`);
                }
            });
            if(!sourceFile?.size) throw new Error("لم يتم استلام ملف الخلفية.");

            setPrimaryDownloadButtonState("loading",88);
            setDownloadBusy(true,88,"جارٍ تجهيز الملف…");
            setDownloadStatus("اكتمل جلب الملف، جارٍ تجهيز النسخة المطلوبة…");

            const sourceMime=String(sourceFile.type || "application/octet-stream")
                .split(";")[0].trim().toLowerCase();

            if(keepOriginal){
                const extension=getExtensionFromMime(sourceMime).replace(/^\./,"") ||
                    (sourceMime.split("/")[1] || "img").replace("jpeg","jpg");
                setPrimaryDownloadButtonState("loading",96);
                setDownloadBusy(true,96,"جارٍ حفظ الملف…");
                downloadBlob(sourceFile,safeDownloadName(wallpaper.title,extension));
            }else{
                if(!sourceMime.startsWith("image/") || sourceMime==="image/gif"){
                    throw new Error("هذه الخلفية يجب تنزيلها بصيغتها الأصلية.");
                }
                const result=await createConvertedWallpaper(
                    sourceFile,
                    downloadFormat.value,
                    downloadResolution.value
                );
                setPrimaryDownloadButtonState("loading",96);
                setDownloadBusy(true,96,"جارٍ حفظ الملف…");
                downloadBlob(result.blob,safeDownloadName(wallpaper.title,result.extension));
            }

            setDownloadBusy(false);
            setPrimaryDownloadButtonState("success");
            closeDownloadOptions();
            showWallpaperActionToast("بدأ تنزيل الخلفية. ستجد الملف في قائمة التنزيلات.");
            void recordWallpaperDownload(wallpaper);
        }catch(error){
            console.error("WALLPAPER DOWNLOAD ERROR:",error);
            setDownloadBusy(false);
            setPrimaryDownloadButtonState("idle");
            setDownloadStatus(
                error?.message || "تعذر تنزيل الخلفية. تحقق من الاتصال ثم حاول مرة أخرى.",
                true
            );
        }
    });
}

// Like System (Wallpaper)
// مرتبط بحساب Supabase الحالي فقط
// ===============================

const likeBtn = document.getElementById("likeBtn");
let likeRequestInProgress = false;
let likeStatusRequestId = 0;

// طلبات الإعجاب لا ينبغي أن تبقى معلقة إلى ما لا نهاية على الهاتف.
async function fetchLikeRequest(url, options = {}, timeoutMs = 8000){
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
    try{
        return await fetch(url, { ...options, signal: controller.signal });
    }finally{
        clearTimeout(timeoutId);
    }
}

// يقرأ UID من جلسة Supabase فقط.
// لا نستخدم localStorage ولا guest للإعجاب.
async function getAuthenticatedLikeUser(){
    try{
        const { data, error } = await supabase.auth.getSession();

        if(error){
            console.error("LIKE AUTH SESSION ERROR:", error);
            return null;
        }

        return data?.session?.user || null;

    }catch(error){
        console.error("LIKE AUTH ERROR:", error);
        return null;
    }
}

function setLikeButtonState(liked){
    if(!likeBtn) return;

    likeBtn.innerHTML = liked
        ? `
            <span class="material-icons">
                favorite
            </span>
          `
        : `
            <span class="material-icons">
                favorite_border
            </span>
          `;

    likeBtn.classList.toggle("liked", Boolean(liked));
}

// فحص حالة الإعجاب للمستخدم المسجل حالياً.
// الزائر دائماً يرى القلب غير مضغوط.
async function checkLikeStatus(){
    let wallpaperCheckId = null;

    try{

        if(!currentWallpaper || !likeBtn)
            return;

        wallpaperCheckId = currentWallpaper.id;
        const requestId = ++likeStatusRequestId;

        const user = await getAuthenticatedLikeUser();

        // لا يوجد حساب = لا توجد حالة إعجاب شخصية.
        if(!user?.id){
            setLikeButtonState(false);
            return;
        }

        const accessToken =
            (await supabase.auth.getSession())
                ?.data?.session?.access_token || "";

        const res = await fetchLikeRequest(
            `/api/wallpapers/${encodeURIComponent(wallpaperCheckId)}/like-status`,
            {
                headers: accessToken
                    ? { Authorization:`Bearer ${accessToken}` }
                    : {}
            },
            8000
        );

        if(!res.ok){
            throw new Error(`LIKE STATUS HTTP ${res.status}`);
        }

        const data = await res.json();

        // لا نطبق نتيجة طلب قديم على خلفية أخرى.
        if(
            requestId !== likeStatusRequestId ||
            !currentWallpaper ||
            Number(currentWallpaper.id) !== Number(wallpaperCheckId)
        ){
            return;
        }

        setLikeButtonState(Boolean(data?.liked));

    }catch(error){

        console.error(
            "LIKE STATUS ERROR",
            error
        );

        // عند فشل التحقق لا نعرض إعجاباً قديماً من localStorage.
        // لا نغيّر زر خلفية جديدة بسبب طلب قديم انتهت مهلته.
        if(typeof wallpaperCheckId === "undefined" ||
           (currentWallpaper && Number(currentWallpaper.id) === Number(wallpaperCheckId))){
            setLikeButtonState(false);
        }
    }
}

// إعجاب الخلفية.
// يجب أن يكون هناك حساب Supabase حقيقي؛ لا يوجد guest.
async function likeWallpaper(){

    if(likeRequestInProgress) return;

    try{

        if(!currentWallpaper || !likeBtn)
            return;

        likeRequestInProgress = true;
        likeBtn.setAttribute("aria-busy", "true");

        const user = await getAuthenticatedLikeUser();

        // منع أي إعجاب مجهول أو مرتبط ببقايا localStorage.
        if(!user?.id){
            setLikeButtonState(false);

            if(typeof window.showToast === "function"){
                window.showToast("سجل الدخول أولاً لإضافة إعجاب.");
            }else{
                console.log("LIKE BLOCKED: user is not authenticated");
            }

            return;
        }

        const wallpaperLikeId = currentWallpaper.id;

        const { data: sessionData } =
            await supabase.auth.getSession();

        const accessToken =
            sessionData?.session?.access_token || "";

        if(!accessToken){
            setLikeButtonState(false);
            return;
        }

        let storedUserName = "";
        try { storedUserName = localStorage.getItem("userName") || ""; } catch {}

        const response = await fetchLikeRequest(
            `/api/wallpapers/${encodeURIComponent(wallpaperLikeId)}/like`,
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization:`Bearer ${accessToken}`
                },
                body: JSON.stringify({
                    userId: user.id,
                    userName: storedUserName
                        || user.user_metadata?.full_name
                        || user.email
                        || "مستخدم"
                })
            },
            10000
        );

        const data = await response.json().catch(() => ({}));

        if(!response.ok){
            throw new Error(data?.message || data?.error || `LIKE HTTP ${response.status}`);
        }

        console.log("LIKE RESPONSE:", data);

        // لا نغير الزر إذا كان المستخدم انتقل لخلفية أخرى
        // أثناء انتظار الطلب.
        if(
            !currentWallpaper ||
            Number(currentWallpaper.id) !== Number(wallpaperLikeId)
        ){
            return;
        }

        if(data?.success){

            setLikeButtonState(
                data.liked !== undefined
                    ? Boolean(data.liked)
                    : true
            );

            // لا نحفظ الإعجاب في localStorage؛ API/Supabase هما المصدر الوحيد.
            try {
                localStorage.removeItem("likes");
                localStorage.removeItem("likedWallpapers");
            } catch (storageError) {
                console.warn("LEGACY LIKE STORAGE CLEANUP SKIPPED:", storageError);
            }

            if(Number.isFinite(Number(data.totalLikes))){
                currentWallpaper.likes = Number(data.totalLikes);
                const matchingWall = allWallpapers.find(
                    item => Number(item.id) === Number(wallpaperLikeId)
                );
                if(matchingWall) matchingWall.likes = Number(data.totalLikes);
                if(wallLikes){
                    wallLikes.textContent = formatQuickStat(Number(data.totalLikes));
                }
            }

            window.dispatchEvent(new CustomEvent("wallpaperStatsChanged", {
                detail:{ type:"likes", id:String(wallpaperLikeId), liked:Boolean(data.liked) }
            }));

            if(data.liked && data.reward?.awarded){
                const earned = Number(data.reward.points || 0);
                window.dispatchEvent(new CustomEvent("wallpaperHubPointsChanged",{
                    detail:{source:"like",points:earned}
                }));
                if(typeof window.showToast === "function"){
                    window.showToast("حصلت على +" + earned.toFixed(2) + " نقطة مقابل الإعجاب.");
                }
            }

        }else{

            console.error(
                "LIKE FAILED:",
                data
            );

            // إعادة قراءة الحالة الحقيقية من الخادم.
            await checkLikeStatus();
        }

    }catch(error){

        console.error(
            "LIKE ERROR:",
            error
        );

        await checkLikeStatus();
    }finally{
        likeRequestInProgress = false;
        if(likeBtn) likeBtn.removeAttribute("aria-busy");
    }
}

if(likeBtn){

    likeBtn.addEventListener(
        "click",
        likeWallpaper
    );

}

// عند تسجيل الخروج:
// - إزالة الحالة الشخصية من زر القلب فوراً.
// عند تسجيل الدخول:
// - قراءة حالة الحساب الجديد من الخادم.
// لا يتم حذف إجمالي likes العام للخلفية.
supabase.auth.onAuthStateChange((event, session) => {

    if(event === "SIGNED_OUT"){
        setLikeButtonState(false);
        return;
    }

    if(
        event === "SIGNED_IN" ||
        event === "INITIAL_SESSION" ||
        event === "TOKEN_REFRESHED" ||
        event === "USER_UPDATED"
    ){
        // تأخير صغير حتى تستقر جلسة Supabase قبل طلب API.
        setTimeout(() => {
            checkLikeStatus();
        }, 0);
    }
});

// ===============================
// Share
// ===============================


const shareBtn =

document.getElementById("shareBtn");





if(shareBtn){



shareBtn.onclick = async()=>{


if(!currentWallpaper)

return;




if(navigator.share){



await navigator.share({

title:

currentWallpaper.title,

url:

location.href

});



}else{



navigator.clipboard.writeText(

location.href

);



alert(

"تم نسخ الرابط"

);



}



};


}








// ===============================
// Rating — 5-row distribution
// ===============================

const ratingRows = document.querySelectorAll(".rating-row");
const ratingStars = document.querySelectorAll(".rating-row-star");
const ratingTotalInline = document.getElementById("ratingTotalInline");
const ratingTotalFooter = document.getElementById("ratingTotalFooter");

function normalizeRatingDistribution(source = {}){
    return {
        1: Number(source[1] ?? source["1"] ?? source.rating_1_count ?? source.rating1 ?? 0) || 0,
        2: Number(source[2] ?? source["2"] ?? source.rating_2_count ?? source.rating2 ?? 0) || 0,
        3: Number(source[3] ?? source["3"] ?? source.rating_3_count ?? source.rating3 ?? 0) || 0,
        4: Number(source[4] ?? source["4"] ?? source.rating_4_count ?? source.rating4 ?? 0) || 0,
        5: Number(source[5] ?? source["5"] ?? source.rating_5_count ?? source.rating5 ?? 0) || 0
    };
}

function getWallpaperRatingDistribution(wallpaper){
    return normalizeRatingDistribution(
        wallpaper?.ratingDistribution ||
        wallpaper?.rating_distribution ||
        wallpaper?.ratingBreakdown ||
        wallpaper?.rating_breakdown ||
        {}
    );
}

function updateRatingDistribution(distribution = {}){
    const counts = normalizeRatingDistribution(distribution);

    ratingRows.forEach(row => {
        const rate = Number(row.dataset.rate);
        const count = counts[rate] || 0;
        const fill = row.querySelector(".rating-bar-fill");
        const countEl = row.querySelector(".rating-row-count");
        const star = row.querySelector(".rating-row-star");

        // كل 200 تقييم من نفس الدرجة يملأ الشريط 100%.
        const percent = Math.min(100, (count / 200) * 100);

        if(fill) fill.style.width = `${percent}%`;
        if(countEl) countEl.textContent = formatQuickStat(count);

        row.classList.toggle("has-ratings", count > 0);
        if(star) star.classList.toggle("active", count > 0);
    });

    if(currentWallpaper){
        currentWallpaper.ratingDistribution = counts;
    }
}

function updateStars(value){
    // النجوم داخل الصفوف لا تمثل "نجوم المتوسط"،
    // لذلك لا نلوّنها حسب المتوسط هنا.
    const selected = Number(value) || 0;
    ratingRows.forEach(row => {
        row.classList.toggle(
            "selected-rating-row",
            Number(row.dataset.rate) === selected
        );
    });
}

function updateRatingUI(rating, ratingCountValue, distribution){
    const average = Number(rating) || 0;
    const total = Number(ratingCountValue) || 0;
    const counts = normalizeRatingDistribution(distribution);

    if(wallRating){
        wallRating.textContent = average.toFixed(1);
    }

    if(ratingTotalInline){
        ratingTotalInline.textContent = formatQuickStat(total);
    }

    if(ratingTotalFooter){
        ratingTotalFooter.textContent = formatQuickStat(total);
    }

    if(wallQuickRating){
        wallQuickRating.textContent = formatQuickStat(total);
    }

    if(currentWallpaper){
        currentWallpaper.rating = average;
        currentWallpaper.ratingCount = total;
        currentWallpaper.ratingDistribution = counts;
    }

    updateRatingDistribution(counts);
    updateStars(0);
}

function createRatingBurst(star){
    if(!star) return;

    const row = star.closest(".rating-row");
    if(!row) return;

    const burst = document.createElement("span");
    burst.className = "rating-burst";
    burst.setAttribute("aria-hidden", "true");

    const directions = [
        [-25,-12],[-18,-22],[-7,-28],[9,-25],[20,-17],
        [26,-4],[22,11],[12,21],[-3,27],[-17,21],[-25,10]
    ];

    directions.forEach(([x,y],index)=>{
        const particle = document.createElement("span");
        particle.className = "rating-burst-star";
        particle.textContent = "★";
        particle.style.setProperty("--dx",`${x}px`);
        particle.style.setProperty("--dy",`${y}px`);
        particle.style.setProperty("--delay",`${index*14}ms`);
        particle.style.setProperty("--size",`${3+(index%2)}px`);
        burst.appendChild(particle);
    });

    row.appendChild(burst);

    const rr=row.getBoundingClientRect();
    const sr=star.getBoundingClientRect();

    burst.style.left=`${sr.left-rr.left+sr.width/2}px`;
    burst.style.top=`${sr.top-rr.top+sr.height/2}px`;

    setTimeout(()=>burst.remove(),760);
}

function animateRatingRow(rate){
    const row=document.querySelector(`.rating-row[data-rate="${rate}"]`);
    if(!row) return;

    row.classList.remove("rating-row-pulse");
    void row.offsetWidth;
    row.classList.add("rating-row-pulse");
}

let ratingSubmitting = false;

async function submitRating(star){
    if(!currentWallpaper || !star || ratingSubmitting) return;

    const value = Number(star.dataset.rate);
    if(!Number.isInteger(value) || value < 1 || value > 5) return;

    ratingSubmitting = true;

    createRatingBurst(star);
    animateRatingRow(value);

    // تفاعل فوري صغير: النجمة التي ضغط عليها المستخدم تصبح صفراء.
    ratingStars.forEach(s => s.classList.remove("pressed"));
    star.classList.add("pressed");

    try{
        const { data: sessionData } = await supabase.auth.getSession();
        const accessToken = sessionData?.session?.access_token || "";
        const res = await fetch(
            `${API}/${currentWallpaper.id}/rate`,
            {
                method:"POST",
                headers:{
                    "Content-Type":"application/json",
                    ...(accessToken ? { Authorization:`Bearer ${accessToken}` } : {})
                },
                body:JSON.stringify({rating:value})
            }
        );

        const data = await res.json();

        if(!res.ok || !data.success){
            throw new Error(data?.message || "Rating request failed");
        }

        updateRatingUI(
            data.rating,
            data.ratingCount,
            data.ratingDistribution || data.rating_distribution || {}
        );

        // نبقي نجمة الاختيار قابلة للرؤية حتى بعد تحديث الأشرطة.
        const selected = document.querySelector(
            `.rating-row-star[data-rate="${value}"]`
        );
        if(selected) selected.classList.add("pressed");

    }catch(error){
        star.classList.remove("pressed");
        console.error("RATE ERROR:", error);
    } finally {
        ratingSubmitting = false;
    }
}

ratingStars.forEach(star=>{
    star.addEventListener("click",()=>submitRating(star));

    star.addEventListener("keydown",event=>{
        if(event.key==="Enter" || event.key===" "){
            event.preventDefault();
            submitRating(star);
        }
    });
});

// ===============================
// Swipe Close Fullscreen
// ===============================

let fullscreenStartY = 0;


if(fullscreenViewer){


fullscreenViewer.addEventListener(
"touchstart",
(e)=>{

fullscreenStartY =
e.touches[0].clientY;

},
{passive:true}
);



fullscreenViewer.addEventListener(
"touchend",
(e)=>{


let diff =
e.changedTouches[0].clientY -
fullscreenStartY;



if(diff > 120){


fullscreenViewer.classList.add("closing");


setTimeout(()=>{


fullscreenViewer.classList.remove("active");

fullscreenViewer.classList.remove("closing");


document.body.classList.remove(
"viewer-open"
);



if(fullscreenVideo)

fullscreenVideo.pause();



},500);


}



},
{passive:true}

);


}

//=====
//تحليل صورة بي دكاء الاصطناعي 
//=}===

function updateWallpaperAnalysisUI(){
    if(!currentWallpaper) return;

    if(wallDescription){
        wallDescription.textContent =
            currentWallpaper.aiDescription ||
            currentWallpaper.description ||
            "";
    }

    if(captureLocation){
        captureLocation.textContent =
            currentWallpaper.location || "غير معروف";
    }

    if(captureDate){
        captureDate.textContent =
            currentWallpaper.captureDate || "غير معروف";
    }

    if(captureTime){
        captureTime.textContent =
            currentWallpaper.captureTime || "غير معروف";
    }

    if(imageSource){
        const source = String(currentWallpaper.source || "unknown").toLowerCase();

        if(source === "ai"){
            imageSource.textContent = "🤖 مولدة بالذكاء الاصطناعي";
        }else if(source === "camera"){
            imageSource.textContent = "📷 تصوير بشري";
        }else{
            imageSource.textContent = "غير معروف";
        }
    }
}


// ===================================================
// تحليل الخلفية بالذكاء الاصطناعي + EXIF Metadata
// ===================================================
async function autoAnalyzeWallpaper(){

    if(!currentWallpaper || !currentWallpaper.id)
        return;

    const analyzedWallpaperId = Number(currentWallpaper.id);

    // لا نعيد استدعاء AI إذا كانت بيانات التحليل موجودة بالفعل.
    const hasAiVisualData =
        Array.isArray(currentWallpaper.colors) &&
        currentWallpaper.colors.length > 0 &&
        Array.isArray(currentWallpaper.tags) &&
        currentWallpaper.tags.length > 0;

    if(currentWallpaper.aiDescription &&
       (currentWallpaper.source || currentWallpaper.location || currentWallpaper.captureDate) &&
       hasAiVisualData) {
        updateWallpaperAnalysisUI();
        return;
    }

    try{
        const { data: sessionData } = await supabase.auth.getSession();
        const sessionUser = sessionData?.session?.user || null;
        const requesterUID = String(sessionUser?.id || "").trim();
        const ownerUID = String(
            currentWallpaper?.ownerUID ||
            currentWallpaper?.userId ||
            currentWallpaper?.user_id ||
            ""
        ).trim();

        // التحليل يكتب في قاعدة البيانات ويستهلك Gemini.
        // لذلك لا يُشغّل تلقائيًا لزائر أو لحساب ليس مالك الخلفية.
        if(!requesterUID || !ownerUID || requesterUID !== ownerUID){
            return;
        }

        const accessToken = sessionData?.session?.access_token || "";
        const res = await fetch(
            `${API}/${encodeURIComponent(analyzedWallpaperId)}/analyze`,
            {
                method:"POST",
                headers:{
                    "Content-Type":"application/json",
                    ...(accessToken ? { Authorization:`Bearer ${accessToken}` } : {})
                }
            }
        );

        const data = await res.json().catch(() => ({}));

        // إذا انتقل المستخدم لخلفية أخرى أثناء التحليل، لا نضع
        // نتيجة الخلفية القديمة فوق الخلفية الجديدة.
        if(
            !currentWallpaper ||
            Number(currentWallpaper.id) !== analyzedWallpaperId
        ){
            return;
        }

        if(!res.ok || !data?.success){
            throw new Error(
                data?.message ||
                data?.error ||
                "AI ANALYSIS REQUEST FAILED"
            );
        }

        // وصف الذكاء الاصطناعي
        if(data.description){
            currentWallpaper.aiDescription =
                String(data.description).trim();
        }

        // بيانات الصورة: EXIF أو نتيجة تحليل Gemini
        if(data.location !== undefined){
            currentWallpaper.location =
                String(data.location || "").trim();
        }

        if(data.captureDate !== undefined){
            currentWallpaper.captureDate =
                String(data.captureDate || "").trim();
        }

        if(data.captureTime !== undefined){
            currentWallpaper.captureTime =
                String(data.captureTime || "").trim();
        }

        if(data.source !== undefined){
            currentWallpaper.source =
                String(data.source || "unknown").trim().toLowerCase();
        }

        // نتائج Gemini البصرية: الألوان والوسوم.
        if(Array.isArray(data.colors) && data.colors.length){
            currentWallpaper.colors = data.colors;
        }

        if(Array.isArray(data.tags) && data.tags.length){
            currentWallpaper.tags = data.tags;
        }

        // معلومات الكاميرا إن كانت متوفرة من EXIF.
        if(data.exif?.camera !== undefined){
            currentWallpaper.camera =
                String(data.exif.camera || "").trim();
        }

        // تحديث نفس الخلفية داخل القوائم حتى لا تضيع البيانات
        // عند الانتقال للخلفية التالية ثم العودة.
        allWallpapers = allWallpapers.map(w =>
            Number(w.id) === analyzedWallpaperId
                ? normalizeWallpaperData(w, currentWallpaper)
                : w
        );

        categoryWallpapers = categoryWallpapers.map(w =>
            Number(w.id) === analyzedWallpaperId
                ? normalizeWallpaperData(w, currentWallpaper)
                : w
        );

        // إعادة أخذ الكائن المحدّث من categoryWallpapers.
        const updatedCurrent = categoryWallpapers.find(
            w => Number(w.id) === analyzedWallpaperId
        );

        if(updatedCurrent){
            currentWallpaper = updatedCurrent;
        }

        // عرض النتيجة فوراً بدون إعادة تحميل الصفحة.
        updateWallpaperAnalysisUI();

    }catch(error){

        console.error(
            "AI / METADATA ANALYSIS ERROR:",
            error
        );

    }
}

const backBtn =
document.getElementById("backBtn");


if(backBtn){

backBtn.onclick = ()=>{

history.back();

};

}
// ===============================
// COMMENTS + REAL MENTION SYSTEM (SUPABASE)
// ===============================

const commentInput = document.getElementById("commentInput");
const sendCommentBtn = document.getElementById("sendCommentBtn");
const mentionBtn = document.getElementById("mentionBtn");
const mentionSuggestions = document.getElementById("mentionSuggestions");
const commentsContainer = document.getElementById("commentsContainer");
const commentsCountBadge = document.getElementById("commentsCountBadge");

let currentAuthUser = null;
let savedMentionRange = null;

// ===============================
// SUPABASE AUTH - جلسة المستخدم
// ===============================
async function restoreWallpaperAuth(){
    try{
        const { data, error } = await supabase.auth.getSession();
        if(error) throw error;
        currentAuthUser = data?.session?.user || null;
        console.log("Wallpaper Auth UID:", currentAuthUser?.id || "guest");
    }catch(error){
        console.warn("WALLPAPER AUTH RESTORE ERROR", error);
    }
}

let wallpaperCommentsBanned = false;
let wallpaperCommentsBanInfo = null;
let commentBanCheckSequence = 0;

function renderCommentBanState(){
    const notice = document.getElementById("commentBanNotice");
    const details = document.getElementById("commentBanNoticeDetails");
    const editorBox = document.getElementById("addCommentBox");
    if(notice) notice.hidden = !wallpaperCommentsBanned;
    if(editorBox) editorBox.hidden = wallpaperCommentsBanned;

    if(details && wallpaperCommentsBanned){
        const info = wallpaperCommentsBanInfo || {};
        let message = "لا يمكنك إضافة تعليق على الخلفيات حاليًا.";
        if(info.permanent){
            message = "تم منعك من كتابة التعليقات بشكل دائم.";
        }else if(info.until){
            const untilDate = new Date(info.until);
            if(Number.isFinite(untilDate.getTime())){
                message = `تم منعك من كتابة التعليقات حتى ${untilDate.toLocaleString("ar-MA")}.`;
            }
        }
        if(info.reason) message += ` السبب: ${String(info.reason)}`;
        details.textContent = message;
    }
}

async function refreshWallpaperCommentBan(){
    const sequence = ++commentBanCheckSequence;
    try{
        const {data, error} = await supabase.auth.getSession();
        if(error) throw error;
        const session = data?.session;
        currentAuthUser = session?.user || null;

        if(!session?.access_token){
            wallpaperCommentsBanned = false;
            wallpaperCommentsBanInfo = null;
            renderCommentBanState();
            return;
        }

        const response = await fetch("/api/comments/moderation/me", {
            headers:{Authorization:`Bearer ${session.access_token}`},
            cache:"no-store"
        });
        const result = await response.json().catch(()=>({}));
        if(sequence !== commentBanCheckSequence) return;
        if(!response.ok) throw new Error(result.message || "تعذر تحميل حالة التعليقات");

        wallpaperCommentsBanned = Boolean(result.banned);
        wallpaperCommentsBanInfo = wallpaperCommentsBanned ? result : null;
        renderCommentBanState();
        if(wallpaperCommentsBanned){
            if(commentInput) commentInput.innerHTML = "";
            hideMentionSuggestions();
        }
    }catch(error){
        console.warn("COMMENT BAN STATUS CHECK ERROR:", error?.message || error);
        // لا نخفي محرر التعليقات عند تعذر التحقق؛ الخادم يمنع الإرسال دائمًا.
    }
}

supabase.auth.onAuthStateChange((event, session) => {
    currentAuthUser = session?.user || null;
    console.log("Wallpaper Auth Changed:", currentAuthUser?.id || "guest");
    refreshWallpaperCommentBan();
});

restoreWallpaperAuth().then(refreshWallpaperCommentBan);

function getCurrentUserId(){
    if(currentAuthUser?.id){
        return String(currentAuthUser.id).trim();
    }

    const directKeys = ["userId", "uid", "userUID"];
    for(const key of directKeys){
        const value = String(localStorage.getItem(key) || "").trim();
        if(value) return value;
    }

    try{
        const raw = localStorage.getItem("userData");
        if(raw){
            const data = JSON.parse(raw);
            const value = String(
                data?.uid || data?.userId || data?.user_id || data?.id || ""
            ).trim();
            if(value) return value;
        }
    }catch(error){
        console.warn("USER DATA READ ERROR", error);
    }

    return "";
}

// ===============================
// MENTION LOGIC - OWNER ONLY
// ===============================
function escapeHtml(value){
    return String(value ?? "")
        .replace(/&/g,"&amp;")
        .replace(/</g,"&lt;")
        .replace(/>/g,"&gt;")
        .replace(/"/g,"&quot;")
        .replace(/'/g,"&#039;");
}

function getWallpaperMentionTarget(){
    if(!currentWallpaper) return null;

    const userId = String(
        currentWallpaper.ownerUID ||
        currentWallpaper.userId ||
        currentWallpaper.user_id ||
        ""
    ).trim();

    if(!userId) return null;

    const publisher = currentWallpaper.publisher || {};
    const name = String(
        currentWallpaper.authorName ||
        publisher.full_name ||
        publisher.username ||
        currentWallpaper.author ||
        "صاحب الخلفية"
    ).trim();

    const avatar = String(
        currentWallpaper.authorAvatar ||
        publisher.avatar_url ||
        currentWallpaper.avatar ||
        ""
    ).trim();

    return { userId, name, avatar };
}

// تحويل نص الإشارة إلى رابط حقيقي إلى صاحب الخلفية
function formatCommentText(value, mentionedUserId, mentionedName){
    const safe = escapeHtml(value);

    // الإشارة الحقيقية مرتبطة بـ UID + الاسم الكامل المحفوظ في mentions.
    // نطابق الاسم كاملاً حتى لا يصبح "Nabil" أزرق و"Rahali" أسود.
    if(mentionedUserId && mentionedName){
        const fullMention = `@${String(mentionedName).trim()}`;
        const escapedMention = escapeHtml(fullMention).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const fullMentionRegex = new RegExp(`(^|\\s)(${escapedMention})(?=\\s|$|[.,!?،؛:])`, "g");

        return safe.replace(
            fullMentionRegex,
            `$1<a href="profile.html?uid=${encodeURIComponent(mentionedUserId)}" class="comment-mention-link" style="color:#007aff;font-weight:bold;text-decoration:underline;">$2</a>`
        );
    }

    // توافق مع التعليقات القديمة التي لا تحتوي mentionedName.
    if(mentionedUserId){
        return safe.replace(
            /(^|\s)(@[\w\u0600-\u06FF][\w\u0600-\u06FF._-]*)/g,
            `$1<a href="profile.html?uid=${encodeURIComponent(mentionedUserId)}" class="comment-mention-link" style="color:#007aff;font-weight:bold;text-decoration:underline;">$2</a>`
        );
    }

    return safe.replace(
        /(^|\s)(@[\w\u0600-\u06FF][\w\u0600-\u06FF._-]*)/g,
        '$1<span class="comment-mention" style="color:#007aff;font-weight:bold;">$2</span>'
    );
}

function getCommentText(){
    if(!commentInput) return "";

    return String(commentInput.innerText || "")
        .replace(/\u00a0/g," ")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
}

function getMentionPayload(){
    if(!commentInput) return null;

    const tag = commentInput.querySelector(".mention-tag[data-user-id]");
    if(!tag) return null;

    const userId = String(tag.dataset.userId || "").trim();
    const owner = getWallpaperMentionTarget();

    // الواجهة نفسها لا تسمح بأي UID غير UID صاحب الخلفية.
    if(!owner || !userId || userId !== owner.userId){
        return null;
    }

    return {
        userId,
        name: String(tag.dataset.name || tag.textContent || "")
            .replace(/^@/,'')
            .trim()
    };
}

function saveCurrentMentionCaret(){
    if(!commentInput) return;

    const selection = window.getSelection();
    if(!selection || !selection.rangeCount) return;

    const range = selection.getRangeAt(0);
    if(commentInput.contains(range.commonAncestorContainer)){
        savedMentionRange = range.cloneRange();
    }
}

function hideMentionSuggestions(){
    if(!mentionSuggestions) return;
    mentionSuggestions.hidden = true;
    mentionSuggestions.innerHTML = "";
}

// يعرض صاحب الخلفية فقط، ولا يبحث في جميع المستخدمين.
function showOwnerMentionSuggestion(){
    if(!mentionSuggestions) return;

    const target = getWallpaperMentionTarget();
    if(!target){
        mentionSuggestions.innerHTML = `
            <div class="mention-empty" style="padding:10px;text-align:center;color:#888;">
                تعذر تحديد صاحب الخلفية
            </div>
        `;
        mentionSuggestions.hidden = false;
        return;
    }

    const avatarHtml = target.avatar
        ? `<img src="${escapeHtml(target.avatar)}" alt="" style="width:32px;height:32px;border-radius:50%;object-fit:cover;">`
        : `<span class="mention-suggestion-avatar">@</span>`;

    mentionSuggestions.innerHTML = `
        <button type="button" class="mention-suggestion-item">
            ${avatarHtml}
            <span class="mention-suggestion-info">
                <strong style="display:block;font-size:14px;">@${escapeHtml(target.name)}</strong>
                <small>صاحب الخلفية</small>
            </span>
        </button>
    `;

    mentionSuggestions.hidden = false;

    const item = mentionSuggestions.querySelector(".mention-suggestion-item");
    if(item){
        item.onclick = (event)=>{
            event.preventDefault();
            event.stopPropagation();
            insertOwnerMention();
        };
    }
}

function insertOwnerMention(){
    if(!commentInput) return;

    const target = getWallpaperMentionTarget();
    if(!target){
        hideMentionSuggestions();
        return;
    }

    commentInput.focus();

    const selection = window.getSelection();
    let range = null;

    if(savedMentionRange){
        range = savedMentionRange.cloneRange();
    }else if(selection && selection.rangeCount){
        const current = selection.getRangeAt(0);
        if(commentInput.contains(current.commonAncestorContainer)){
            range = current.cloneRange();
        }
    }

    if(!range){
        range = document.createRange();
        range.selectNodeContents(commentInput);
        range.collapse(false);
    }

    // حذف @ أو @جزء من الاسم قبل إدخال صاحب الخلفية.
    if(range.collapsed && range.startContainer.nodeType === Node.TEXT_NODE){
        const node = range.startContainer;
        const before = node.textContent.slice(0, range.startOffset);
        const match = before.match(/(^|\s)@[\w\u0600-\u06FF._-]*$/);

        if(match){
            const removeLength = match[0].length - (match[1] ? 1 : 0);
            range.setStart(node, Math.max(0, range.startOffset - removeLength));
            range.deleteContents();
        }
    }

    const mention = document.createElement("span");
    mention.className = "mention-tag";
    mention.dataset.userId = target.userId;
    mention.dataset.name = target.name;
    mention.contentEditable = "false";
    mention.style.cssText = "color:#007aff;font-weight:bold;";
    mention.textContent = `@${target.name}`;

    range.insertNode(mention);

    const space = document.createTextNode(" ");
    mention.after(space);

    range.setStart(space, 1);
    range.collapse(true);

    selection.removeAllRanges();
    selection.addRange(range);
    savedMentionRange = range.cloneRange();

    hideMentionSuggestions();
}

// ===============================
// COMMENTS SYSTEM - THREADS / REPLIES PRO
// ===============================

let allComments = [];
let showAllComments = false;
const expandedReplyThreads = new Set();
let replyingToComment = null;

function ensureReplyBar(){
    if(!commentInput) return null;

    let bar = document.getElementById("replyingToBar");

    if(!bar){
        bar = document.createElement("div");
        bar.id = "replyingToBar";
        bar.className = "replying-to-bar";
        bar.hidden = true;

        const inputBox =
            commentInput.closest(".add-comment-box") ||
            commentInput.parentElement;

        if(inputBox){
            inputBox.insertBefore(bar, inputBox.firstChild);
        }
    }

    return bar;
}

function clearReplyTarget(){
    replyingToComment = null;

    const bar = document.getElementById("replyingToBar");

    if(bar){
        bar.hidden = true;
        bar.innerHTML = "";
    }

    if(commentInput){
        commentInput.focus();
    }
}

function setReplyTarget(comment){
    if(!comment) return;

    // الردود ترتبط بالتعليق الرئيسي، وليس برد داخل رد.
    const rootId = Number(comment.parentId || comment.id);

    const rootComment =
        allComments.find(item => Number(item.id) === rootId) ||
        comment;

    replyingToComment = {
        id: rootId,
        user: rootComment.user || comment.user || "مستخدم"
    };

    const bar = ensureReplyBar();

    if(bar){
        bar.innerHTML = `
            <span class="material-icons">reply</span>
            <span>الرد على <strong>${escapeHtml(replyingToComment.user)}</strong></span>
            <button type="button" class="cancel-reply-btn" aria-label="إلغاء الرد">
                <span class="material-icons">close</span>
            </button>
        `;

        bar.hidden = false;

        const cancel = bar.querySelector(".cancel-reply-btn");
        if(cancel){
            cancel.onclick = clearReplyTarget;
        }
    }

    if(commentInput){
        commentInput.focus();
    }
}

function getReplyList(parentId){
    const id = Number(parentId);

    return allComments.filter(comment =>
        Number(comment.parentId || 0) === id
    );
}

function createCommentCard(comment, isReply = false){
    const box = document.createElement("div");

    box.className =
        isReply
        ? "comment-card comment-reply-card"
        : "comment-card";

    const avatarHtml = comment.avatar
        ? `<img src="${escapeHtml(comment.avatar)}" alt="">`
        : `<span class="material-icons">account_circle</span>`;

    const authorLink = comment.userId
        ? `<a href="profile.html?uid=${encodeURIComponent(comment.userId)}" class="comment-author-link">${escapeHtml(comment.user || "مستخدم")}</a>`
        : escapeHtml(comment.user || "مستخدم");

    const replies = isReply ? [] : getReplyList(comment.id);

    box.innerHTML = `
        <div class="user-avatar">${avatarHtml}</div>

        <div class="comment-content">

            <div class="comment-header">
                <div>
                    <div class="comment-author">
                        ${authorLink}
                    </div>

                    <span class="comment-email">
                        ${escapeHtml(comment.email || "غير مسجل")}
                    </span>
                </div>

                ${isReply ? `<span class="reply-label">رد</span>` : ""}
            </div>

            <div class="comment-text">
                ${formatCommentText(
                    comment.text || "",
                    comment.mentionedUserId,
                    comment.mentionedName
                )}
            </div>

            <div class="comment-footer">

                <div class="comment-date">
                    ⏱ ${escapeHtml(comment.date || "")}
                    ${escapeHtml(comment.time || "")}
                </div>

                <div class="comment-actions">

                    <button
                        class="comment-action-btn reply-comment-btn"
                        type="button">
                        <span class="material-icons">reply</span>
                        رد
                    </button>

                    <button
                        class="comment-like"
                        type="button">
                        ❤️ ${Number(comment.likes || 0)}
                    </button>

                    <button
                        class="comment-action-btn copy-comment-btn"
                        type="button"
                        title="نسخ التعليق">
                        <span class="material-icons">content_copy</span>
                    </button>

                </div>
            </div>

            ${
                !isReply && replies.length
                ? `
                    <button
                        type="button"
                        class="toggle-replies-btn"
                        data-comment-id="${Number(comment.id)}">
                        <span class="material-icons">forum</span>
                        <span class="toggle-replies-text">
                            ${expandedReplyThreads.has(Number(comment.id))
                                ? "إخفاء الردود"
                                : `عرض ${replies.length} ${replies.length === 1 ? "رد" : "ردود"}`
                            }
                        </span>
                        <span class="material-icons toggle-replies-icon">
                            ${expandedReplyThreads.has(Number(comment.id))
                                ? "expand_less"
                                : "expand_more"
                            }
                        </span>
                    </button>
                `
                : ""
            }

            ${
                !isReply && replies.length && expandedReplyThreads.has(Number(comment.id))
                ? `<div class="comment-replies"></div>`
                : ""
            }

        </div>
    `;

    const replyBtn = box.querySelector(".reply-comment-btn");
    if(replyBtn){
        replyBtn.onclick = () => setReplyTarget(comment);
    }

    const likeBtn = box.querySelector(".comment-like");
    if(likeBtn){
        likeBtn.onclick = () => likeComment(Number(comment.id));
    }

    const copyBtn = box.querySelector(".copy-comment-btn");
    if(copyBtn){
        copyBtn.onclick = async () => {
            try{
                await navigator.clipboard.writeText(String(comment.text || ""));
                copyBtn.innerHTML =
                    '<span class="material-icons">check</span>';
                setTimeout(() => {
                    copyBtn.innerHTML =
                        '<span class="material-icons">content_copy</span>';
                }, 1200);
            }catch(error){
                console.log("COPY COMMENT ERROR", error);
            }
        };
    }

    const toggleBtn = box.querySelector(".toggle-replies-btn");
    if(toggleBtn){
        toggleBtn.onclick = () => {
            const id = Number(comment.id);

            if(expandedReplyThreads.has(id)){
                expandedReplyThreads.delete(id);
            }else{
                expandedReplyThreads.add(id);
            }

            loadComments();
        };
    }

    if(!isReply && replies.length && expandedReplyThreads.has(Number(comment.id))){
        const replyContainer = box.querySelector(".comment-replies");

        if(replyContainer){
            replies.forEach(reply => {
                replyContainer.appendChild(createCommentCard(reply, true));
            });
        }
    }

    return box;
}

async function loadComments(){
    if(!currentWallpaper || !commentsContainer) return;

    try{
        const res =
            await fetch(`${API}/${currentWallpaper.id}/comments`, {
                cache:"no-store"
            });

        const comments = await res.json();

        allComments = Array.isArray(comments)
            ? comments.slice()
            : [];

        commentsContainer.innerHTML = "";

        if(commentsCountBadge){
            commentsCountBadge.textContent =
                `${allComments.length} تعليق`;
        }

        if(allComments.length === 0){
            commentsContainer.innerHTML = `
                <p class="no-comments">
                    لا توجد تعليقات بعد، كن أول من يعلق!
                </p>
            `;
            return;
        }

        const rootComments = allComments
            .filter(comment => !comment.parentId)
            .sort((a,b) => Number(b.id || 0) - Number(a.id || 0));

        const requestedCommentId = new URLSearchParams(location.search).get("comment");
        if(requestedCommentId) showAllComments = true;
        const displayComments = showAllComments
            ? rootComments
            : rootComments.slice(0,2);

        displayComments.forEach(comment => {
            commentsContainer.appendChild(
                createCommentCard(comment, false)
            );
        });

        if(rootComments.length > 2 && !showAllComments){
            const btn = document.createElement("button");
            btn.className = "show-all-comments-btn";
            btn.innerHTML = `
                <span class="material-icons">expand_more</span>
                عرض جميع التعليقات (${rootComments.length})
            `;

            btn.onclick = () => {
                showAllComments = true;
                loadComments();
            };

            commentsContainer.appendChild(btn);
        }
        if(requestedCommentId){
            setTimeout(()=>{
                const card=commentsContainer.querySelector(`[data-comment-id="${CSS.escape(String(requestedCommentId))}"]`);
                if(card){card.scrollIntoView({behavior:"smooth",block:"center"});card.style.outline="2px solid #8b5cf6";card.style.outlineOffset="3px";setTimeout(()=>{card.style.outline="";},2600);}
            },250);
        }

    }catch(error){
        console.log("LOAD COMMENTS ERROR", error);
    }
}

// ===============================
// SEND COMMENT + REAL MENTION
// ===============================
async function sendComment(){
    if(!currentWallpaper || !commentInput) return;
    if(wallpaperCommentsBanned){
        renderCommentBanState();
        return;
    }

    const text = getCommentText();
    if(!text) return;

    try{
        const now = new Date();
        const userName = localStorage.getItem("userName") || "مستخدم";
        const userEmail = localStorage.getItem("userEmail") || "user@email.com";
        const userAvatar = localStorage.getItem("userAvatar") || "";
        const userId = getCurrentUserId();
        const mention = getMentionPayload();

        const { data: sessionData } = await supabase.auth.getSession();
        const accessToken = sessionData?.session?.access_token || "";

        const res = await fetch(
            `${API}/${currentWallpaper.id}/comments`,
            {
                method:"POST",
                headers:{
                    "Content-Type":"application/json",
                    ...(accessToken ? { Authorization:`Bearer ${accessToken}` } : {})
                },
                body:JSON.stringify({
                    text,
                    user:userName,
                    email:userEmail,
                    avatar:userAvatar,
                    userId,
                    likes:0,
                    likedBy:[],
                    parentId: replyingToComment?.id || null,
                    mentionedUserId: mention?.userId || "",
                    mentionedName: mention?.name || "",
                    date:now.toLocaleDateString("ar-MA"),
                    time:now.toLocaleTimeString("ar-MA", {
                        hour:"2-digit",
                        minute:"2-digit"
                    })
                })
            }
        );

        const data = await res.json();

        if(res.status === 403 && data.code === "COMMENTS_RESTRICTED"){
            wallpaperCommentsBanned = true;
            wallpaperCommentsBanInfo = {
                banned:true,
                permanent:Boolean(data.permanent),
                until:data.until || null,
                reason:data.reason || null
            };
            renderCommentBanState();
            if(commentInput) commentInput.innerHTML = "";
            hideMentionSuggestions();
            return;
        }

        if(data.success){
            commentInput.innerHTML = "";
            hideMentionSuggestions();
            clearReplyTarget();

            if(data.reward?.awarded){
                const earned = Number(data.reward.points || 0);
                window.dispatchEvent(new CustomEvent("wallpaperHubPointsChanged",{
                    detail:{source:"comment",points:earned}
                }));
                if(typeof window.showToast === "function"){
                    window.showToast("حصلت على +" + earned.toFixed(2) + " نقطة مقابل التعليق.");
                }
            }else if(data.reward?.daily_limit && typeof window.showToast === "function"){
                window.showToast("وصلت للحد اليومي لمكافآت التعليقات. يمكنك متابعة التعليق دون نقاط إضافية اليوم.");
            }

            if(data.comment?.parentId){
                expandedReplyThreads.add(Number(data.comment.parentId));
            }

            loadComments();
        }else{
            console.error("SEND COMMENT FAILED:", data);
        }
    }catch(error){
        console.log("SEND COMMENT ERROR", error);
    }
}

if(sendCommentBtn){
    sendCommentBtn.onclick = sendComment;
}

// ===============================
// @ BUTTON + TYPING SUGGESTION
// ===============================
if(mentionBtn && commentInput){
    mentionBtn.addEventListener("mousedown", (event)=>{
        event.preventDefault();
        saveCurrentMentionCaret();
    });

    mentionBtn.addEventListener("click", (event)=>{
        event.preventDefault();
        event.stopPropagation();
        saveCurrentMentionCaret();
        showOwnerMentionSuggestion();
    });

    commentInput.addEventListener("keyup", ()=>{
        saveCurrentMentionCaret();
    });

    commentInput.addEventListener("input", ()=>{
        saveCurrentMentionCaret();

        const text = getCommentText();
        const match = text.match(/(^|\s)@([\w\u0600-\u06FF._-]*)$/);

        if(match){
            showOwnerMentionSuggestion();
        }else{
            hideMentionSuggestions();
        }
    });

    commentInput.addEventListener("keydown", (event)=>{
        if(event.key === "Escape"){
            hideMentionSuggestions();
            return;
        }

        if(event.key === "Enter" && !event.shiftKey){
            event.preventDefault();
            sendComment();
        }
    });

    document.addEventListener("click", (event)=>{
        if(
            mentionSuggestions &&
            !mentionSuggestions.contains(event.target) &&
            event.target !== mentionBtn &&
            !commentInput.contains(event.target)
        ){
            hideMentionSuggestions();
        }
    });
}

// ===============================
// LIKE COMMENT
// ===============================
async function likeComment(id){
    try{
        const user = localStorage.getItem("userName") || "مستخدم";
        const userId = getCurrentUserId();

        const { data: sessionData } = await supabase.auth.getSession();
        const accessToken = sessionData?.session?.access_token || "";

        const res = await fetch(
            `/api/comments/${id}/like`,
            {
                method:"POST",
                headers:{
                    "Content-Type":"application/json",
                    ...(accessToken ? { Authorization:`Bearer ${accessToken}` } : {})
                },
                body:JSON.stringify({user,userId})
            }
        );

        const data = await res.json();
        if(data.success) loadComments();
    }catch(error){
        console.log("LIKE COMMENT ERROR", error);
    }
}

window.likeComment = likeComment;
// ===============================
// Start
// ===============================


document.addEventListener(

"DOMContentLoaded",

()=>{


if(prevWallpaperBtn){
 prevWallpaperBtn.addEventListener("click",(event)=>{
  event.preventDefault();
  event.stopPropagation();
  if(currentWallpaper?.is360){
    changeWallpaper(currentWallpaperIndex - 1);
  }
 });
}

if(nextWallpaperBtn){
 nextWallpaperBtn.addEventListener("click",(event)=>{
  event.preventDefault();
  event.stopPropagation();
  if(currentWallpaper?.is360){
    changeWallpaper(currentWallpaperIndex + 1);
  }
 });
}

loadWallpaper();



});
// =========================================================
// Wallpaper Tabs
// المعلومات / خلفيات مشابهة / التعليقات
// =========================================================
(function setupWallpaperTabs(){
    const tabs = Array.from(document.querySelectorAll(".wallpaper-tab[data-tab]"));
    const panels = Array.from(document.querySelectorAll(".tab-panel[data-panel]"));

    if(!tabs.length || !panels.length) return;

    function updateCommentsTabCount(){
        const source = document.getElementById("commentsCountBadge");
        const target = document.getElementById("tabCommentsCount");
        if(!target) return;

        const text = source ? source.textContent : "0";
        const match = String(text).match(/\d+/);
        target.textContent = match ? match[0] : "0";
    }

    function activateTab(name, updateHash = true){
        tabs.forEach(tab => {
            const active = tab.dataset.tab === name;
            tab.classList.toggle("active", active);
            tab.setAttribute("aria-selected", active ? "true" : "false");
            tab.tabIndex = active ? 0 : -1;
        });

        panels.forEach(panel => {
            const active = panel.dataset.panel === name;
            panel.hidden = !active;
            panel.classList.toggle("active", active);
        });

        updateCommentsTabCount();

        // لا نقفز لأعلى الصفحة عند تغيير التبويب.
        if(updateHash){
            try{
                history.replaceState(null, "", `#${name}`);
            }catch(error){}
        }
    }

    tabs.forEach((tab, index) => {
        tab.addEventListener("click", () => {
            activateTab(tab.dataset.tab);
        });

        tab.addEventListener("keydown", (event) => {
            if(event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;

            event.preventDefault();

            const direction = event.key === "ArrowRight" ? -1 : 1;
            const nextIndex = (index + direction + tabs.length) % tabs.length;
            tabs[nextIndex].focus();
            activateTab(tabs[nextIndex].dataset.tab);
        });
    });

    const countBadge = document.getElementById("commentsCountBadge");
    if(countBadge && typeof MutationObserver !== "undefined"){
        new MutationObserver(updateCommentsTabCount).observe(countBadge, {
            childList:true,
            characterData:true,
            subtree:true
        });
    }

    const initialHash = location.hash.replace("#", "");
    const initialTab = tabs.some(t => t.dataset.tab === initialHash)
        ? initialHash
        : "info";

    activateTab(initialTab, false);
    updateCommentsTabCount();
})();


window.addEventListener("pagehide", disableAuto360Gyroscope);
