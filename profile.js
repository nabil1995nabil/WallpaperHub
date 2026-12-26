/* ===================================================
   WallpaperHub Profile JS
   Part 1/4
=================================================== */


/* ==========================
   supabase
========================== */


import { supabase, exchangeGoogleIdToken, friendlyAuthError, signOutLocalFirst } from "./supabase.js?v=20261226-logout-mi-1";





console.log(
"WallpaperHub Profile Loaded"
);

// تنظيف آمن لمفاتيح الإعجابات القديمة؛ المصدر الوحيد هو Supabase.
try {
    localStorage.removeItem("likes");
    localStorage.removeItem("likedWallpapers");
} catch (error) {
    console.warn("OLD LOCAL LIKES CLEANUP:", error);
}





/* ==========================
   Provider
========================== */


// Google OAuth is configured in Supabase Auth.






/* ==========================
   User State
========================== */


let currentUser = null;
let profileBootstrappedFor = "";
const profileBootstrapPromises = new Map();
let profileBooks = [];
let profileBooksTargetUID = "";
let activeProfileBook = null;
let activeProfileBookItems = [];
let profileBookEditorId = null;
let profileBookPickerVisible = 48;
let profileBookPickerBusy = new Set();
let profileBookRequestedId = "";


/* ===================================================
   Supabase User Cloud Sync
   المصدر الدائم لبيانات المستخدم عبر الأجهزة
   =================================================== */
const USER_SYNC_TABLE = "user_profile_sync";
const DEFAULT_PROFILE_COVER = "assets/images/default-cover.jpg";
const COVER_HISTORY_LOCAL_KEY = "userCoverHistory";
const MAX_COVER_HISTORY = 12;
let coverHistory = [];
let activeCoverIndex = 0;

function normalizeCoverHistory(value){
    if(!Array.isArray(value)) return [];
    const seen = new Set();
    return value.map(item => {
        if(item && typeof item === "object"){
            return {
                src: String(item.src || item.url || "").trim(),
                created_at: String(item.created_at || item.createdAt || "").trim()
            };
        }
        return { src:String(item || "").trim(), created_at:"" };
    }).filter(item => {
        if(!item.src || seen.has(item.src)) return false;
        seen.add(item.src);
        return true;
    }).slice(0, MAX_COVER_HISTORY);
}

function getLocalCoverHistory(){
    try{
        return normalizeCoverHistory(
            JSON.parse(localStorage.getItem(COVER_HISTORY_LOCAL_KEY) || "[]")
        );
    }catch{
        return [];
    }
}

function setLocalCoverHistory(history){
    coverHistory = normalizeCoverHistory(history);
    try{
        localStorage.setItem(COVER_HISTORY_LOCAL_KEY, JSON.stringify(coverHistory));
    }catch(error){
        console.warn("COVER HISTORY LOCAL SAVE:", error);
    }
}

function renderCoverHistory(){
    if(!coverImage) return;
    coverHistory=normalizeCoverHistory(coverHistory);
    if(!coverHistory.length){
        activeCoverIndex=0;
        coverImage.src=DEFAULT_PROFILE_COVER;
    }else{
        activeCoverIndex=Math.max(0,Math.min(activeCoverIndex,coverHistory.length-1));
        coverImage.src=coverHistory[activeCoverIndex].src||DEFAULT_PROFILE_COVER;
    }
    const dots=document.getElementById("coverHistoryDots");
    const count=document.getElementById("coverHistoryCount");
    const label=document.getElementById("coverHistoryLabel");
    if(count)count.textContent=coverHistory.length?(`${activeCoverIndex+1} / ${coverHistory.length}`):"0";
    if(label)label.textContent=coverHistory.length>1?(`اسحب للتبديل · ${activeCoverIndex+1} من ${coverHistory.length}`):"غلاف الحساب";
    if(dots){
        dots.innerHTML="";
        coverHistory.forEach((cover,index)=>{
            const dot=document.createElement("button");
            dot.type="button";
            dot.className=`cover-history-dot${index===activeCoverIndex?" active":""}`;
            dot.setAttribute("aria-label",`اختيار الغلاف ${index+1}`);
            dot.setAttribute("aria-current",index===activeCoverIndex?"true":"false");
            dot.onclick=()=>selectCover(index,true);
            dots.appendChild(dot);
        });
    }
}

function attachProfileCoverSwipe(){
    const stage=document.querySelector(".cover-stage");
    if(!stage||stage.dataset.swipeReady==="1")return;
    stage.dataset.swipeReady="1";
    let gesture=null;
    stage.addEventListener("pointerdown",event=>{
        if(!isOwnProfile()||coverHistory.length<2||event.button>0||event.target.closest("button,a,input"))return;
        gesture={id:event.pointerId,x:event.clientX,y:event.clientY,axis:""};
    },{passive:true});
    document.addEventListener("pointermove",event=>{
        if(!gesture||gesture.id!==event.pointerId)return;
        const dx=event.clientX-gesture.x,dy=event.clientY-gesture.y;
        if(!gesture.axis){
            if(Math.abs(dx)<10&&Math.abs(dy)<10)return;
            gesture.axis=Math.abs(dx)>Math.abs(dy)*1.2?"horizontal":"vertical";
        }
        if(gesture.axis!=="horizontal")return;
        stage.style.setProperty("--cover-drag-offset",`${Math.max(-90,Math.min(90,dx))}px`);
        stage.classList.add("is-swiping");
        if(event.cancelable)event.preventDefault();
    },{passive:false});
    const finish=event=>{
        if(!gesture||gesture.id!==event.pointerId)return;
        const dx=event.clientX-gesture.x,axis=gesture.axis;
        gesture=null;stage.classList.remove("is-swiping");stage.style.removeProperty("--cover-drag-offset");
        if(axis==="horizontal"&&Math.abs(dx)>=48){
            const next=activeCoverIndex+(dx<0?1:-1);
            if(next>=0&&next<coverHistory.length)void selectCover(next,true);
        }
    };
    document.addEventListener("pointerup",finish,{passive:true});
    document.addEventListener("pointercancel",()=>{gesture=null;stage.classList.remove("is-swiping");stage.style.removeProperty("--cover-drag-offset");},{passive:true});
}
document.addEventListener("DOMContentLoaded",attachProfileCoverSwipe,{once:true});

async function persistCoverHistory(){
    if(!currentUser?.id || !isOwnProfile()) return;

    try{
        const { error } = await supabase
            .from(USER_SYNC_TABLE)
            .upsert({
                user_id: currentUser.id,
                cover_history: normalizeCoverHistory(coverHistory)
            }, { onConflict:"user_id" });

        if(error) throw error;
    }catch(error){
        // لا نعطل البروفايل إذا كان العمود الجديد لم يُضف بعد.
        console.warn("COVER HISTORY CLOUD SAVE:", error.message);
    }
}

async function loadCoverHistory(user){
    if(!user?.id || !isOwnProfile()) return;

    const localHistory = getLocalCoverHistory();
    let cloudHistory = [];

    try{
        const { data, error } = await supabase
            .from(USER_SYNC_TABLE)
            .select("cover_history")
            .eq("user_id", user.id)
            .maybeSingle();

        if(!error && data?.cover_history){
            cloudHistory = normalizeCoverHistory(data.cover_history);
        }
    }catch(error){
        console.warn("COVER HISTORY CLOUD LOAD:", error.message);
    }

    coverHistory = normalizeCoverHistory([...cloudHistory, ...localHistory]);

    const currentCover = String(localStorage.getItem("userCover") || "").trim();
    if(currentCover && !coverHistory.some(item => item.src === currentCover)){
        coverHistory.unshift({
            src: currentCover,
            created_at: new Date().toISOString()
        });
    }

    setLocalCoverHistory(coverHistory);

    const currentIndex = currentCover
        ? coverHistory.findIndex(item => item.src === currentCover)
        : 0;

    activeCoverIndex = currentIndex >= 0 ? currentIndex : 0;
    renderCoverHistory();
}

async function selectCover(index, persist = true){
    if(!coverHistory.length) return;

    activeCoverIndex = Math.max(
        0,
        Math.min(Number(index) || 0, coverHistory.length - 1)
    );

    const selected = coverHistory[activeCoverIndex];
    if(!selected?.src) return;

    if(persist && currentUser && isOwnProfile()){
        try{
            // Even previously saved covers pass through the server-side safety gate.
            await saveProfileMedia("cover",selected.src);
        }catch(error){
            console.error("PROFILE COVER HISTORY MODERATION:",error);
            alert(error.message||"لم يتم اعتماد هذا الغلاف. اختر صورة أخرى.");
            return;
        }
    }

    coverImage.src = selected.src;
    if(!isPublicProfile || isOwnProfile()) localStorage.setItem("userCover", selected.src);
    renderCoverHistory();

    window.dispatchEvent(new CustomEvent("profileCoverChanged", {
        detail:{ src:selected.src, index:activeCoverIndex }
    }));
}

function addCoverToHistory(src){
    const clean = String(src || "").trim();
    if(!clean) return;

    coverHistory = normalizeCoverHistory([
        { src:clean, created_at:new Date().toISOString() },
        ...coverHistory
    ]).slice(0, MAX_COVER_HISTORY);

    activeCoverIndex = 0;
    setLocalCoverHistory(coverHistory);
    renderCoverHistory();
}


function normalizeActionList(value){
    if(!Array.isArray(value)) return [];
    return [...new Set(value
        .map(item => {
            if(item && typeof item === "object"){
                return item.id ?? item.wallpaperId ?? item.wallpaper_id ?? item.wallId ?? null;
            }
            return item;
        })
        .filter(id => id !== null && id !== undefined && String(id).trim() !== "")
        .map(String)
    )];
}


/* ===================================================
   Social Links — public profile icons
   روابط التواصل تُحفظ كروابط، وتُعرض كأيقونات SVG فقط.
=================================================== */

const SOCIAL_LINK_KEYS = ["telegram","facebook","youtube","tiktok"];

function normalizeSocialLinks(value){
    const source = value && typeof value === "object" ? value : {};
    const clean = {};
    SOCIAL_LINK_KEYS.forEach(key => {
        clean[key] = String(source[key] || "").trim();
    });
    return clean;
}

function getLocalSocialLinks(){
    try{
        return normalizeSocialLinks(
            JSON.parse(localStorage.getItem("profileSocialLinks") || "{}")
        );
    }catch{
        return normalizeSocialLinks({});
    }
}

function setLocalSocialLinks(value){
    const clean = normalizeSocialLinks(value);
    localStorage.setItem("profileSocialLinks", JSON.stringify(clean));
    return clean;
}

function socialHasAny(value){
    return SOCIAL_LINK_KEYS.some(key => Boolean(String(value?.[key] || "").trim()));
}

function normalizeSocialUrl(value){
    const raw = String(value || "").trim();
    if(!raw) return "";

    try{
        const url = new URL(
            /^https?:\/\//i.test(raw) ? raw : `https://${raw}`
        );

        if(url.protocol !== "http:" && url.protocol !== "https:"){
            return "";
        }

        return url.href;
    }catch{
        return "";
    }
}

function renderProfileSocialLinks(value){
    const card = document.getElementById("profileSocialCard");
    const container = document.getElementById("profileSocialLinks");
    if(!card || !container) return;

    const links = normalizeSocialLinks(value);
    container.replaceChildren();

    const icons = {
        telegram: {
            label:"Telegram",
            path:"M21.5 4.2 18.1 20c-.25 1.12-.91 1.4-1.85.87l-5.1-3.76-2.46 2.37c-.27.27-.5.13-.59-.35l-.92-4.75-4.2-1.5c-1.13-.33-1.14-1.1.24-1.63L19.6 2.74c.98-.36 1.84.24 1.9 1.46Z",
            className:"telegram"
        },
        facebook: {
            label:"Facebook",
            path:"M13.5 21v-8h2.7l.4-3h-3.1V8.08c0-.87.24-1.46 1.5-1.46h1.7V3.94c-.3-.04-1.33-.14-2.53-.14-2.5 0-4.2 1.53-4.2 4.35V10H7.2v3h2.77v8h3.53Z",
            className:"facebook"
        },
        youtube: {
            label:"YouTube",
            path:"M23.5 6.2a3 3 0 0 0-2.12-2.12C19.5 3.5 12 3.5 12 3.5s-7.5 0-9.38.58A3 3 0 0 0 .5 6.2 31 31 0 0 0 0 12a31 31 0 0 0 .5 5.8 3 3 0 0 0 2.12 2.12C4.5 20.5 12 20.5 12 20.5s7.5 0 9.38-.58a3 3 0 0 0 2.12-2.12A31 31 0 0 0 24 12a31 31 0 0 0-.5-5.8ZM9.6 15.5v-7l6 3.5-6 3.5Z",
            className:"youtube"
        },
        tiktok: {
            label:"TikTok",
            path:"M16.3 3h3.05c.25 1.55 1.13 2.9 2.65 3.65v3.05a8.7 8.7 0 0 1-2.64-.8v6.2A5.9 5.9 0 1 1 13.46 9v3.16a2.75 2.75 0 1 0 2.84 2.94V3Z",
            className:"tiktok"
        }
    };

    SOCIAL_LINK_KEYS.forEach(key => {
        const href = normalizeSocialUrl(links[key]);
        if(!href) return;

        const meta = icons[key];
        const link = document.createElement("a");

        link.className = `profile-social-link ${meta.className}`;
        link.href = href;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.setAttribute("aria-label", meta.label);
        link.title = meta.label;

        link.innerHTML = `
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                <path d="${meta.path}"></path>
            </svg>
        `;

        container.appendChild(link);
    });

    const hasLinks = container.children.length > 0;
    card.hidden = !hasLinks;
}

function readEditSocialLinks(){
    return normalizeSocialLinks({
        telegram: document.getElementById("editSocialTelegram")?.value || "",
        facebook: document.getElementById("editSocialFacebook")?.value || "",
        youtube: document.getElementById("editSocialYoutube")?.value || "",
        tiktok: document.getElementById("editSocialTiktok")?.value || ""
    });
}

function fillEditSocialLinks(value){
    const links = normalizeSocialLinks(value);
    const map = {
        telegram:"editSocialTelegram",
        facebook:"editSocialFacebook",
        youtube:"editSocialYoutube",
        tiktok:"editSocialTiktok"
    };

    Object.entries(map).forEach(([key,id]) => {
        const el = document.getElementById(id);
        if(el) el.value = links[key] || "";
    });
}

function profileKeepsLocalActivity(){
    try{
        const prefs=JSON.parse(localStorage.getItem("wallpaperSettings")||"{}");
        if(typeof prefs.localActivity==="boolean") return prefs.localActivity;
    }catch(_error){}
    return window.WallpaperHubSettings?.keepLocalActivity?.() !== false;
}

function getLocalSyncData(){
    const read = key => {
        try { return JSON.parse(localStorage.getItem(key) || "[]"); }
        catch { return []; }
    };

    return {
        full_name: localStorage.getItem("userName") || "",
        username: localStorage.getItem("username") || "",
        avatar_url: localStorage.getItem("userAvatar") || "",
        cover_url: localStorage.getItem("userCover") || "",
        bio: localStorage.getItem("profileBio") || "",
        join_date: localStorage.getItem("joinDate") || "",
        favorite_ids: normalizeActionList(read("favorites")),
        download_ids: normalizeActionList([
            ...read("downloads"),
            ...(!profileKeepsLocalActivity() ? (window.WallpaperHubCloudActivity?.downloads || []) : [])
        ]),
        view_ids: normalizeActionList([
            ...read("views"),
            ...(!profileKeepsLocalActivity() ? (window.WallpaperHubCloudActivity?.views || []) : [])
        ]),
        social_links: getLocalSocialLinks()
    };
}

function applyCloudUserData(data){
    if(!data) return;
    window.WallpaperHubCloudActivity={
        favorites:normalizeActionList(data.favorite_ids),
        downloads:normalizeActionList(data.download_ids),
        views:normalizeActionList(data.view_ids)
    };

    const setIfPresent = (key, value) => {
        if(value !== null && value !== undefined && String(value) !== ""){
            localStorage.setItem(key, String(value));
        }
    };

    setIfPresent("userName", data.full_name);
    setIfPresent("username", data.username);
    setIfPresent("userAvatar", data.avatar_url);
    setIfPresent("userCover", data.cover_url);
    setIfPresent("profileBio", data.bio);
    setIfPresent("joinDate", data.join_date);

    if(data.social_links){
        setLocalSocialLinks(data.social_links);
        renderProfileSocialLinks(data.social_links);
    }

    [
        ["favorites", data.favorite_ids],
        ["downloads", data.download_ids],
        ["views", data.view_ids]
    ].forEach(([key, value]) => {
        if(Array.isArray(value)){
            if(key==="favorites" || profileKeepsLocalActivity()){
                localStorage.setItem(key, JSON.stringify(normalizeActionList(value)));
            }
        }
    });
}

function mergeSyncData(cloud, local){
    const merged = { ...(cloud || {}) };
    const textFields = ["full_name","username","avatar_url","cover_url","bio","join_date"];

    textFields.forEach(key => {
        if((!merged[key] || String(merged[key]).trim() === "") && local[key]){
            merged[key] = local[key];
        }
    });

    merged.social_links = normalizeSocialLinks(
        cloud?.social_links || local?.social_links || {}
    );

    ["favorite_ids","download_ids","view_ids"].forEach(key => {
        merged[key] = normalizeActionList([
            ...(Array.isArray(cloud?.[key]) ? cloud[key] : []),
            ...(Array.isArray(local?.[key]) ? local[key] : [])
        ]);
    });

    return merged;
}

async function loadCloudUserData(user, options = {}){
    if(!user?.id || (isPublicProfile && !isOwnProfile())) return null;

    try{
        const { data: cloud, error } = await supabase
            .from(USER_SYNC_TABLE)
            .select("user_id,full_name,username,avatar_url,cover_url,bio,join_date,favorite_ids,download_ids,view_ids,social_links")
            .eq("user_id", user.id)
            .maybeSingle();

        if(error) throw error;

        const local = getLocalSyncData();
        const merged = mergeSyncData(cloud, local);

        applyCloudUserData(merged);

        const shouldWrite = !cloud || options.forceWrite || JSON.stringify(merged) !== JSON.stringify(cloud);
        if(shouldWrite){
            void saveCloudUserData(user, merged);
        }

        if(user.email) localStorage.setItem("userEmail", user.email);
        if(merged.cover_url && coverImage) coverImage.src = merged.cover_url;
        if(merged.bio && heroBio) heroBio.textContent = merged.bio;
        void loadCoverHistory(user);

        updateHeroIdentity(
            user,
            merged.full_name || user.user_metadata?.full_name || user.email?.split("@")[0] || "مستخدم",
            merged
        );
        return merged;
    }catch(error){
        console.error("USER CLOUD LOAD ERROR:", error);
        return null;
    }
}

async function saveCloudUserData(user, data = getLocalSyncData()){
    if(!user?.id || (isPublicProfile && !isOwnProfile())) return false;

    const payload = {
        user_id: user.id,
        full_name: data.full_name || "",
        username: data.username || "",
        bio: data.bio || "",
        join_date: data.join_date || "",
        favorite_ids: normalizeActionList(data.favorite_ids),
        download_ids: normalizeActionList(data.download_ids),
        view_ids: normalizeActionList(data.view_ids),
        social_links: normalizeSocialLinks(data.social_links)
    };

    try{
        const { error } = await supabase
            .from(USER_SYNC_TABLE)
            .upsert(payload, { onConflict:"user_id" });

        if(error) throw error;
        return true;
    }catch(error){
        console.error("USER CLOUD SAVE ERROR:", error);
        return false;
    }
}

async function saveProfileMedia(mediaType, imageData){
    const {data,error}=await supabase.auth.getSession();
    if(error) throw error;
    const token=data?.session?.access_token;
    if(!token) throw new Error("انتهت جلسة الحساب. سجّل الدخول من جديد.");

    const response=await fetch("/api/user/profile-media",{
        method:"PUT",
        headers:{
            "Content-Type":"application/json",
            "Accept":"application/json",
            "Authorization":"Bearer "+token
        },
        body:JSON.stringify({mediaType,imageData}),
        cache:"no-store"
    });
    const result=await response.json().catch(()=>({}));
    if(!response.ok||result.success!==true){
        const error=new Error(result.message||"تعذر فحص الصورة وحفظها.");
        error.code=result.code||"PROFILE_MEDIA_SAVE_FAILED";
        throw error;
    }
    return result;
}

async function saveProfilePreset(mediaType, presetId){
    const {data,error}=await supabase.auth.getSession();
    if(error) throw error;
    const token=data?.session?.access_token;
    if(!token) throw new Error("انتهت جلسة الحساب. سجّل الدخول من جديد.");
    const response=await fetch("/api/user/profile-media",{method:"PUT",headers:{"Content-Type":"application/json","Accept":"application/json","Authorization":"Bearer "+token},body:JSON.stringify({mediaType,presetId,badgeKey:typeof presetId==="string"?presetId:undefined}),cache:"no-store"});
    const result=await response.json().catch(()=>({}));
    if(!response.ok||result.success!==true) throw new Error(result.message||"تعذر حفظ الصورة.");
    return result;
}

async function syncCloudAction(type, id){
    if(!currentUser?.id || id === null || id === undefined) return;

    const keyMap = {
        favorites:"favorite_ids",
        favorite:"favorite_ids",
        // الإعجابات محفوظة في جدول likes، ولا تُحفظ داخل favorite_ids.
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
        const { data: cloud } = await supabase
            .from(USER_SYNC_TABLE)
            .select("user_id,full_name,username,avatar_url,cover_url,bio,join_date,favorite_ids,download_ids,view_ids,social_links")
            .eq("user_id", currentUser.id)
            .maybeSingle();

        const local = getLocalSyncData();
        const merged = mergeSyncData(cloud, local);
        const value = String(id);

        merged[key] = normalizeActionList([...(merged[key] || []), value]);
        applyCloudUserData(merged);
        await saveCloudUserData(currentUser, merged);
        updateUserStats();
        renderProfile();
    }catch(error){
        console.error("USER CLOUD ACTION SYNC ERROR:", error);
    }
}

window.syncCloudUserAction = syncCloudAction;

// ==========================
// Public Profile Mode
// ==========================
// إذا كان هناك uid في الرابط فهذا بروفايل مستخدم آخر/عام.
const profileTargetUID = String(
    new URLSearchParams(window.location.search).get("uid") || ""
).trim();

const isPublicProfile = Boolean(profileTargetUID);
let publicProfileLoaded = false;

// The original profile flow referenced this check without defining it.
// Only a verified Supabase session can own a profile.
function isOwnProfile(){
    const viewerId=String(currentUser?.id||window.WallpaperHubCurrentUserId||"").trim();
    if(!viewerId) return false;
    return !isPublicProfile || viewerId===String(profileTargetUID||"").trim();
}

// Premium navigation: use a root-relative URL and preserve the viewed profile UID.
const premiumProfileCard = document.querySelector("[data-premium-link]");

function getPremiumProfileUID(){
    return String(
        profileTargetUID ||
        currentUser?.id ||
        window.WallpaperHubCurrentUserId ||
        localStorage.getItem("userId") ||
        localStorage.getItem("uid") ||
        localStorage.getItem("userUID") ||
        ""
    ).trim();
}

function getPremiumProfileUrl(){
    const target = new URL("/premium-user.html", window.location.origin);
    const uid = getPremiumProfileUID();
    if(uid) target.searchParams.set("uid",uid);
    return target.pathname + target.search;
}

let premiumAccessFromServer = {
    checked:false,
    allowed:false,
    isOwner:false,
    earned:0,
    total:0
};

async function refreshPremiumAccessFromServer(uid=getPremiumProfileUID()){
    const targetUID=String(uid||"").trim();
    premiumAccessFromServer={checked:false,allowed:false,isOwner:false,earned:0,total:0};
    updatePremiumAccessState();

    if(!targetUID) return premiumAccessFromServer;

    try{
        const response=await fetch(
            `/api/users/${encodeURIComponent(targetUID)}/premium-access`,
            {method:"GET",headers:{Accept:"application/json"},cache:"no-store"}
        );
        const payload=await response.json().catch(()=>({}));

        if(!response.ok || payload?.success!==true ||
           String(payload.userId||"").trim().toLowerCase()!==targetUID.toLowerCase()){
            throw new Error(payload?.message||"تعذر التحقق من حالة الشارات من السيرفر");
        }

        premiumAccessFromServer={
            checked:true,
            allowed:payload.allowed===true || payload.isOwner===true,
            isOwner:payload.isOwner===true,
            earned:Number(payload.earned)||0,
            total:Number(payload.total)||0
        };
    }catch(error){
        console.error("PREMIUM ACCESS SERVER CHECK:",error);
    }

    updatePremiumAccessState();
    return premiumAccessFromServer;
}

if(premiumProfileCard){
    premiumProfileCard.addEventListener("click",event=>{
        const allowed=(premiumAccessFromServer.checked &&
            (premiumAccessFromServer.allowed===true || premiumAccessFromServer.isOwner===true)) ||
            isFounderProfile();

        if(premiumProfileCard.disabled || !allowed){
            event.preventDefault();
            event.stopImmediatePropagation();
            return;
        }

        event.preventDefault();
        window.location.assign(getPremiumProfileUrl());
    });
}
function updatePublicProfileActions(){
    const actions = document.getElementById("publicProfileActions");
    const editButton = document.getElementById("heroEditProfileBtn");
    const pointsButton = document.getElementById("profilePointsBtn");
    if(!actions) return;

    const viewingOther = Boolean(isPublicProfile && !isOwnProfile());
    actions.hidden = !viewingOther;
    if(editButton) editButton.style.display = viewingOther ? "none" : "";
    if(pointsButton && viewingOther) pointsButton.style.display = "none";
    if(settingsBtn) settingsBtn.hidden = viewingOther;
}

function hideOwnerEditControls(){
    const ids = [
        "editProfileBtn",
        "heroEditProfileBtn",
        "modalChangeAvatarBtn",
        "modalChangeCoverBtn",
        "avatarInput",
        "coverInput"
    ];

    ids.forEach(id => {
        const el = document.getElementById(id);
        if(el) el.style.display = "none";
    });
}

function showOwnerEditControls(){
    const editBtn = document.getElementById("editProfileBtn");
    const avatarBtn = document.getElementById("modalChangeAvatarBtn");

    if(editBtn) editBtn.style.display = "";
    if(avatarBtn) avatarBtn.style.display = "";

    const coverBtn = document.getElementById("modalChangeCoverBtn");
    if(coverBtn) coverBtn.style.display = "";
}

async function loadPublicProfile(uid){
    const targetUID=String(uid||"").trim();
    if(!targetUID||publicProfileLoaded===targetUID)return;
    hideOwnerEditControls();
    paintCachedProfile(targetUID);
    if(await loadProfileBootstrap(targetUID)){
        publicProfileLoaded=targetUID;
        return;
    }
    try{
        const response=await fetch(`/api/users/${encodeURIComponent(targetUID)}/profile`,{cache:"no-store",headers:{Accept:"application/json"}});
        const payload=await response.json().catch(()=>({}));
        if(response.status===403||payload?.blocked){
            const nameEl=document.getElementById("heroDisplayName"),bioEl=document.getElementById("heroBio"),stats=document.querySelector(".profile-stats");
            if(nameEl)nameEl.textContent="هذا الملف غير متاح";
            if(bioEl)bioEl.textContent=payload?.message||"لا يمكن عرض هذا الحساب بسبب إعدادات الحظر.";
            if(stats)stats.hidden=true;
            return;
        }
        if(!response.ok||payload?.success!==true||!payload?.user)throw new Error(payload?.message||"تعذر تحميل الملف الشخصي");
        const profile=payload.user;
        const privacy={
            showStats:true,showOwnWallpapers:true,showFavorites:false,showDownloads:false,showViews:false,
            showBadges:true,showSocialLinks:true,showFollowStats:true,allowFollow:true,allowMessages:true,
            ...(profile.privacy&&typeof profile.privacy==="object"?profile.privacy:{})
        };
        activePublicProfilePrivacy=privacy;
        const verified=await loadVerifiedStatus(targetUID,profile.is_verified);
        profile.is_verified=verified;
        const verifiedBadgeEl=document.getElementById("verifiedBadge");
        if(verifiedBadgeEl)verifiedBadgeEl.hidden=!privacy.showBadges||!profile.is_verified;
        const avatarCrownEl=document.querySelector(".profile-avatar-crown");
        if(avatarCrownEl)avatarCrownEl.hidden=!privacy.showBadges;

        if(avatarCrownEl)avatarCrownEl.hidden=!privacy.showBadges;
        const name=String(profile.full_name||profile.username||"مستخدم WallpaperHub").trim();
        const avatar=String(profile.avatar_url||profile.avatar||profile.photoURL||"").trim();
        const publicCover=String(profile.cover_url||profile.cover||"").trim();
        if(coverImage){if(publicCover)coverImage.src=publicCover;else coverImage.removeAttribute("src");}
        if(userName)userName.textContent=name;
        if(infoUserName)infoUserName.textContent=name;
        if(userEmail)userEmail.textContent="البريد الإلكتروني مخفي";
        if(infoUserEmail)infoUserEmail.textContent="البريد الإلكتروني مخفي";
        if(accountType)accountType.textContent="ملف عام";
        if(joinDate)joinDate.textContent=profile.join_date||"—";
        if(lastLogin)lastLogin.textContent="—";
        updateHeroIdentity(null,name,{
            full_name:name,username:profile.username||"",bio:profile.bio||"",
            join_date:profile.join_date||"",is_verified:profile.is_verified===true
        });
        if(userAvatar){
            userAvatar.src=avatar||"assets/images/user.png";
            userAvatar.onerror=()=>{userAvatar.onerror=null;userAvatar.src="assets/images/user.png";};
        }
        renderProfileSocialLinks(privacy.showSocialLinks?(profile.social_links||{}):{});
        const socialCard=document.getElementById("profileSocialCard");
        if(socialCard)socialCard.hidden=!privacy.showSocialLinks||!Object.keys(profile.social_links||{}).length;
        if(uidText)uidText.textContent="••••••••••••••";
        userUID="";uidVisible=false;
        syncUidCardVisibility();

        const stats=document.querySelector(".profile-stats");
        if(stats)stats.hidden=!privacy.showStats;
        const followStats=document.getElementById("profileFollowStats");
        if(followStats)followStats.hidden=!privacy.showFollowStats;
        const sideStack=document.querySelector(".identity-side-stack");
        if(sideStack)sideStack.hidden=!privacy.showBadges;
        document.querySelectorAll(".profile-medal-history").forEach(el=>el.hidden=!privacy.showBadges);
        if(settingsBtn)settingsBtn.hidden=true;

        const followButton=document.getElementById("followProfileBtn");
        if(followButton){
            followButton.hidden=false;
            followButton.disabled=!privacy.allowFollow&&!followStatsState.is_following;
            followButton.setAttribute("aria-disabled",String(followButton.disabled));
            followButton.title=privacy.allowFollow?"متابعة الحساب":"صاحب الحساب لا يستقبل متابعات جديدة حالياً";
            const label=followButton.querySelector(".follow-profile-label");
            if(label)label.textContent=followStatsState.is_following?"إلغاء المتابعة":(privacy.allowFollow?"متابعة":"المتابعة مغلقة");
        }
        const messageButton=document.getElementById("messageProfileBtn");
        if(messageButton)messageButton.hidden=!privacy.allowMessages;

        const allWallsResponse=await fetch(API,{cache:"no-store"});
        if(!allWallsResponse.ok)throw new Error("تعذر تحميل خلفيات الحساب");
        const allWalls=await allWallsResponse.json();
        wallpapers=Array.isArray(allWalls)?allWalls:[];
        const ownerWalls=wallpapers.filter(w=>{
            const owner=String(w.ownerUID||w.userId||w.user_id||w.owner_id||"").trim();
            return owner===targetUID;
        });
        updateWallpaperCount(ownerWalls.length);
        let ownerStats=null;
        try{
            const statsResponse=await fetch("/api/users/"+encodeURIComponent(targetUID)+"/statistics",{method:"GET",headers:{Accept:"application/json"},cache:"no-store"});
            const statsPayload=await statsResponse.json().catch(()=>({}));
            if(statsResponse.ok&&statsPayload?.success===true&&statsPayload?.visible!==false&&statsPayload?.stats)ownerStats=statsPayload.stats;
        }catch(statsError){console.warn("PUBLIC PROFILE STATISTICS LOAD ERROR:",statsError?.message||statsError);}
        const statValues={
            wallpaperCount:Number(ownerStats?.wallpapers_published??ownerWalls.length)||0,
            downloadCount:ownerStats?Number(ownerStats.total_downloads)||0:"—",
            viewCount:ownerStats?Number(ownerStats.total_views)||0:"—",
            likeCount:ownerStats?Number(ownerStats.total_likes)||0:"—"
        };
        Object.entries(statValues).forEach(([id,value])=>{
            const el=document.getElementById(id);if(el)el.textContent=String(value);
        });
        const sections=[
            {key:"wallpapers",visible:privacy.showOwnWallpapers,ids:ownerWalls.map(w=>w.id),container:ownWallpapersContainer},
            {key:"favorites",visible:privacy.showFavorites,ids:profile.favorite_ids||[],container:document.getElementById("favoriteWallpapers")},
            {key:"downloads",visible:privacy.showDownloads,ids:profile.download_ids||[],container:downloadedContainer},
            {key:"views",visible:privacy.showViews,ids:profile.view_ids||[],container:viewedContainer}
        ];
        sections.forEach(section=>{
            const tab=document.querySelector(`.profile-tab[data-profile-tab="${section.key}"]`);
            const panel=document.querySelector(`.profile-panel[data-profile-panel="${section.key}"]`);
            if(tab)tab.hidden=!section.visible;
            if(panel)panel.hidden=!section.visible;
            if(section.visible&&section.container)renderWalls(section.container,section.ids);
            else if(section.container)section.container.innerHTML="";
        });
        await Promise.allSettled([
            loadProfileBooks(targetUID),
            loadProfileMedals(targetUID),
            refreshProfileBlockState()
        ]);
        publicProfileLoaded=targetUID;
        updatePublicProfileActions();
        if(profileBlockState.blockedByViewer){
            if(followButton)followButton.hidden=true;
            if(messageButton)messageButton.hidden=true;
        }
        void loadFollowStats(targetUID);
        console.log("PUBLIC PROFILE LOADED:",targetUID);
    }catch(error){
        console.error("PUBLIC PROFILE LOAD ERROR:",error);
        const bioEl=document.getElementById("heroBio");
        if(bioEl)bioEl.textContent=error.message||"تعذر تحميل الملف الشخصي.";
    }
}




/* ==========================
   DOM
========================== */


const loginBtn =
document.getElementById(
"loginBtn"
);

const settingsBtn =
document.getElementById(
"settingsBtn"
);

const profileMenuBtn =
document.getElementById(
"profileMenuBtn"
);



const userName =
document.getElementById(
"userName"
);



const userEmail =
document.getElementById(
"userEmail"
);




const userAvatar =
document.getElementById(
"userAvatar"
);

/* Avatar fallback: keep the avatar element visible even when the
   previous stored image URL is missing/expired. */
const DEFAULT_AVATAR_DATA =
"data:image/svg+xml;charset=UTF-8," +
encodeURIComponent(
`<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#eef2f8"/>
      <stop offset="1" stop-color="#d7dce6"/>
    </linearGradient>
  </defs>
  <circle cx="128" cy="128" r="128" fill="url(#g)"/>
  <circle cx="128" cy="101" r="42" fill="#7f8796"/>
  <path d="M53 218c9-47 39-72 75-72s66 25 75 72" fill="#7f8796"/>
</svg>`
);

function setAvatarSource(src){
    if(!userAvatar) return;
    const value = String(src || "").trim();
    userAvatar.dataset.fallbackApplied = "0";
    userAvatar.onerror = () => {
        if(userAvatar.dataset.fallbackApplied === "1") return;
        userAvatar.dataset.fallbackApplied = "1";
        userAvatar.src = DEFAULT_AVATAR_DATA;
    };
    userAvatar.src = value || DEFAULT_AVATAR_DATA;
}

setAvatarSource(userAvatar?.getAttribute("src"));


const coverImage =
document.getElementById(
"coverImage"
);







/* ==========================
   Update Login Button
========================== */


function updateLoginState(user){
    if(!loginBtn) return;

    const googleMount = document.getElementById("googleSignInButtonMount");

    // A public profile belonging to somebody else must not expose auth actions.
    if(isPublicProfile && !isOwnProfile()){
        loginBtn.style.display = "none";
        loginBtn.setAttribute("aria-hidden", "true");
        loginBtn.setAttribute("tabindex", "-1");
        if(googleMount) googleMount.style.display = "none";
        return;
    }

    loginBtn.removeAttribute("aria-hidden");
    loginBtn.removeAttribute("tabindex");

    if(user){
        const editBtn=document.getElementById("heroEditProfileBtn"); if(editBtn && isOwnProfile()) editBtn.style.display="";
        const crownEl=document.querySelector(".profile-avatar-crown"); if(crownEl && isOwnProfile()) crownEl.hidden=false;
        if(googleMount) googleMount.style.display = "none";
        loginBtn.style.display = "";
        loginBtn.innerHTML = '<span class="material-icons">logout</span>';
        loginBtn.setAttribute("aria-label", "تسجيل الخروج");
        loginBtn.title = "تسجيل الخروج";
    }else{
        const crownEl=document.querySelector(".profile-avatar-crown"); if(crownEl) crownEl.hidden=true;
        // Guest: person button opens the full login page (email, Google, ...),
        // on the website and inside the app alike. No Google-only button here.
        if(googleMount) googleMount.style.display = "none";
        loginBtn.style.display = "";
        loginBtn.innerHTML = '<span class="material-icons">person</span>';
        loginBtn.setAttribute("aria-label", "تسجيل الدخول");
        loginBtn.title = "تسجيل الدخول";
    }
}








/* ==========================
   Supabase Auth Listener - WITH FULL DATA RESTORE
========================== */

supabase.auth.onAuthStateChange(async (event, session) => {
    const user = session?.user ?? null;
    currentUser = user;
    if(!user){
        void refreshProfilePoints();
        void refreshLikeStats();
    }

    // Founder crown controller: expose only the current user's UID.
    // No auth token or private data is exposed.
    window.WallpaperHubCurrentUserId = user?.id ? String(user.id) : "";

    updateLoginState(user);

    // بروفايل عام: لا نستخدم localStorage الخاص بالزائر ولا نسمح بالتعديل.
    if (isPublicProfile && !isOwnProfile()) {
        hideOwnerEditControls();
        loadPublicProfile(profileTargetUID);
        return;
    }

    if (user) {
        // رسم فوري من بيانات الجهاز، ثم طلب واحد مجمّع يحدّث كل شيء.
        paintCachedProfile(user.id);
        const bootstrapped = await loadProfileBootstrap(String(user.id));
        if(!bootstrapped){
            await Promise.allSettled([
                loadCloudUserData(user),
                loadVerifiedStatus(user.id),
                loadProfileMedals(user.id),
                loadFollowStats(String(user.id)),
                refreshProfilePoints(),
                refreshLikeStats()
            ]);
        }
        void syncLocalFavoritesToCloud();

        const metadata = user.user_metadata || {};
        const syncedName = String(localStorage.getItem("userName") || "").trim();
        const syncedUsername = String(localStorage.getItem("username") || "").trim();

        const displayName =
            syncedName ||
            metadata.full_name ||
            metadata.name ||
            user.email?.split("@")[0] ||
            "مستخدم";

        updateHeroIdentity(user, displayName, {
            full_name: displayName,
            username: syncedUsername,
            is_verified: currentVerifiedStatus
        });

        // احتفظ بالصورة التي اختارها المستخدم؛ صورة Google مجرد قيمة افتراضية.
        const photoURL = String(
            localStorage.getItem("userAvatar") ||
            localStorage.getItem("avatar_url") ||
            metadata.avatar_url ||
            metadata.picture ||
            ""
        ).trim();

        localStorage.setItem("userName", displayName);
        localStorage.setItem("userEmail", user.email || "");
        if(photoURL) localStorage.setItem("userAvatar", photoURL);
        localStorage.setItem(
            "joinDate",
            localStorage.getItem("joinDate") || new Date().toLocaleDateString("ar-MA")
        );
        localStorage.setItem("lastLogin", new Date().toLocaleString("ar-MA"));

        const userNameEl = document.getElementById("userName");
        if (userNameEl) userNameEl.textContent = displayName;

        const userEmailEl = document.getElementById("userEmail");
        if (userEmailEl) userEmailEl.textContent = user.email || "غير مسجل";

        const infoUserNameEl = document.getElementById("infoUserName");
        if (infoUserNameEl) infoUserNameEl.textContent = displayName;

        const infoUserEmailEl = document.getElementById("infoUserEmail");
        if (infoUserEmailEl) infoUserEmailEl.textContent = user.email || "غير مسجل";

        const accountTypeEl = document.getElementById("accountType");
        if (accountTypeEl) accountTypeEl.textContent = "حساب Google";

        const joinDateEl = document.getElementById("joinDate");
        if (joinDateEl) {
            joinDateEl.textContent =
                localStorage.getItem("joinDate") || new Date().toLocaleDateString("ar-MA");
        }

        const lastLoginEl = document.getElementById("lastLogin");
        if (lastLoginEl) {
            lastLoginEl.textContent =
                localStorage.getItem("lastLogin") || new Date().toLocaleString("ar-MA");
        }

        const avatarEl = document.getElementById("userAvatar");
        if (avatarEl) setAvatarSource(photoURL);

        const downloads = profileBootstrappedFor===String(user.id)
            ? getList("downloads") : await getActualDownloadIds();
        const views = getList("views");

        if(profileBootstrappedFor!==String(user.id)) loadWallpapers();

        console.log("✅ تم تسجيل الدخول واستعادة البيانات:");
        console.log("📥 تحميلات:", downloads.length);
        console.log("👁️ مشاهدات:", views.length);
    } else {
        resetGuestProfile();
    }
});// استعادة الإحصائيات من localStorage بشكل فوري قبل اكتمال Supabase.
const initialDownloads = getList("downloads");
const initialFavorites = getList("favorites");
const initialLikes = [];
const initialViews = getList("views");

const initialWallpaperCount = document.getElementById("wallpaperCount");
const initialDownloadCount = document.getElementById("downloadCount");
const initialFavoriteCount =
    document.getElementById("favoriteCount") ||
    document.getElementById("favoritesCount");
const initialLikeCount = document.getElementById("likeCount");
const initialViewCount = document.getElementById("viewCount");

if(initialWallpaperCount) initialWallpaperCount.textContent = "0";
if(initialDownloadCount) initialDownloadCount.textContent = "…";
if(initialFavoriteCount) initialFavoriteCount.textContent = initialFavorites.length;
if(initialLikeCount) initialLikeCount.textContent = "…";
if(initialViewCount) initialViewCount.textContent = "…";

/* ==========================
   Reset Guest Profile - FULL RESET
========================== */

function resetGuestProfile() {
    document.body.classList.remove("profile-loading");
    try{ localStorage.removeItem("wh-profile-snapshot-v1"); }catch(_e){}
    resetProfileMedals();
    profileBooks=[];
    profileBooksTargetUID="";
    profileBookUpdateCount();
    const booksTab=document.getElementById("profileBooksTab");
    const booksPanel=document.querySelector('.profile-panel[data-profile-panel="books"]');
    if(booksTab)booksTab.hidden=true;
    if(booksPanel)booksPanel.hidden=true;
    // 1. تصفير النصوص
    const textElements = {
        "userName": "زائر",
        "userEmail": "غير مسجل",
        "infoUserName": "زائر",
        "infoUserEmail": "غير مسجل",
        "accountType": "زائر",
        "joinDate": "-",
        "lastLogin": "-"
    };
    
    Object.keys(textElements).forEach(id => {
        const el = document.getElementById(id);
        if (el) el.textContent = textElements[id];
    });

    if(heroDisplayName) heroDisplayName.textContent = "زائر";
    if(heroUsername) heroUsername.textContent = "@user";
    if(heroBio) heroBio.textContent = "مصمم خلفيات ومحب للتصميم ✨";
    if(heroJoinDate) heroJoinDate.textContent = "-";

    currentVerifiedStatus = false;
    renderVerifiedBadge(false);
    
    // 2. تصفير UID
    const uidEl = document.getElementById("userUid");
    if (uidEl) uidEl.textContent = "••••••••••••••";
    
    // 3. تصفير الإحصائيات
    ["downloadCount", "likeCount", "viewCount"].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.textContent = "0";
    });
    
    // 4. تصفير الصورة الشخصية
    const avatar = document.getElementById("userAvatar");
    if (avatar) avatar.src = "assets/images/user.png";
    
    // 5. تصفير الخلفيات المعروضة
    ["ownWallpapers", "downloadedWallpapers", "likedWallpapers", "favoriteWallpapers", "favoritesWallpapers", "viewedWallpapers"].forEach(id => {
        const container = document.getElementById(id);
        if (container) {
            container.innerHTML = '<div class="empty-profile">لا توجد خلفيات حاليا</div>';
        }
    });
    
    // 6. تنظيف localStorage من بيانات المستخدم
    const userKeys = [
        "userName", 
        "username",
        "userEmail", 
        "userAvatar", 
        "userCover",
        "joinDate", 
        "lastLogin",
        "profileBio",
        "downloads",
        "downloads-wallpapers",
        "downloadedWallpapers",
        "favorites",
        "views",
        "likes",
        "likedWallpapers",
        "profileSocialLinks",
        COVER_HISTORY_LOCAL_KEY,
        "userData"
    ];
    userKeys.forEach(key => localStorage.removeItem(key));
    ["avatar_url","userId","uid","userUID"].forEach(key => localStorage.removeItem(key));
    try{ sessionStorage.removeItem("wh-notice-cache"); }catch(_e){}
    window.WallpaperHubCloudActivity = null;
    coverHistory = []; activeCoverIndex = 0;
    if(coverImage) coverImage.src = DEFAULT_PROFILE_COVER;
    renderCoverHistory();
    setAvatarSource("");
    renderProfileSocialLinks({});
    document.querySelectorAll("[data-follow-count]").forEach(el=>{ el.textContent="0"; });
    ["wallpaperCount","favoriteCount","favoritesCount"].forEach(id=>{ const el=document.getElementById(id); if(el) el.textContent="0"; });
    const pointsEl=document.getElementById("profilePointsValue"); if(pointsEl) pointsEl.textContent="0.0";
    const editBtn=document.getElementById("heroEditProfileBtn"); if(editBtn) editBtn.style.display="none";
    const crownEl=document.querySelector(".profile-avatar-crown"); if(crownEl) crownEl.hidden=true;
    console.log("👋 تم تسجيل الخروج وتصفير البيانات");
}

/* ==========================
   Login / Logout Button - FIXED
========================== */


// Google Identity Services: render Google's real sign-in button directly in the
// profile header. Do not call id.prompt(): One Tap can be suppressed by the browser,
// especially when it is called after asynchronous fetch/script loading.
let googleClientIdPromise = null;
let googleScriptPromise = null;
let googleInitPromise = null;
let googleSignInBusy = false;
let googleButtonRendered = false;

async function getGoogleClientId(){
    if(googleClientIdPromise) return googleClientIdPromise;
    googleClientIdPromise = (async()=>{
        const response = await fetch("/api/auth/google-config", {
            method:"GET",
            cache:"no-store",
            headers:{ "Accept":"application/json" }
        });
        if(!response.ok) throw new Error("تعذر تحميل إعدادات Google.");
        const config = await response.json();
        const clientId = String(config?.clientId || "").trim();
        if(!clientId) throw new Error("GOOGLE_CLIENT_ID غير مضبوط في إعدادات Vercel.");
        return clientId;
    })();
    try{
        return await googleClientIdPromise;
    }catch(error){
        googleClientIdPromise = null;
        throw error;
    }
}

async function ensureGoogleIdentityApi(){
    if(window.google?.accounts?.id) return;
    if(googleScriptPromise) return googleScriptPromise;

    googleScriptPromise = new Promise((resolve,reject)=>{
        let script = document.querySelector('script[src="https://accounts.google.com/gsi/client"]');
        if(script?.dataset.whLoaded === "1" && window.google?.accounts?.id){
            resolve();
            return;
        }
        if(!script){
            script = document.createElement("script");
            script.src = "https://accounts.google.com/gsi/client";
            script.async = true;
            script.defer = true;
        }
        const onLoad = ()=>{
            if(window.google?.accounts?.id){
                script.dataset.whLoaded = "1";
                resolve();
            }else{
                reject(new Error("تعذر تحميل تسجيل الدخول الرسمي من Google."));
            }
        };
        const onError = ()=> reject(new Error("تعذر الاتصال بخدمة Google."));
        script.addEventListener("load", onLoad, {once:true});
        script.addEventListener("error", onError, {once:true});
        if(!script.isConnected) document.head.appendChild(script);
        // Handle an API script that finished loading before listeners were attached.
        if(window.google?.accounts?.id) resolve();
    }).catch(error=>{
        googleScriptPromise = null;
        throw error;
    });
    return googleScriptPromise;
}

function getGoogleButtonMount(){
    if(!loginBtn?.parentElement) return null;
    let mount = document.getElementById("googleSignInButtonMount");
    if(!mount){
        mount = document.createElement("div");
        mount.id = "googleSignInButtonMount";
        mount.setAttribute("role", "group");
        mount.setAttribute("aria-label", "تسجيل الدخول باستخدام Google");
        mount.style.cssText = [
            "width:50px", "height:50px", "min-width:50px", "max-width:50px",
            "flex:0 0 50px", "display:none", "align-items:center",
            "justify-content:center", "overflow:hidden", "position:relative"
        ].join(";");
        loginBtn.parentElement.insertBefore(mount, loginBtn);
    }
    return mount;
}

const inAndroidApp = Boolean(window.WallpaperHubAndroid);
if(inAndroidApp){
    window.__nativeGoogleIdToken = async (idToken)=>{
        try{
            const {data, error} = await exchangeGoogleIdToken(idToken).catch(e=>({data:null,error:e}));
            if(error) throw error;
            currentUser = data?.user || data?.session?.user || null;
            updateLoginState(currentUser);
            window.location.reload();
        }catch(error){ alert(friendlyAuthError(error) || "تعذر تسجيل الدخول عبر Google"); }
    };
    window.__nativeGoogleIdTokenError = (code)=>{ alert("خطأ تسجيل Google: " + code); };
}

// nonce لتسجيل Google في الموقع: Google يضع بصمة SHA-256 داخل
// id_token، وSupabase يحتاج القيمة الخام في signInWithIdToken،
// وإلا رفض التبديل بخطأ nonce mismatch.
async function createGoogleNonce(){
    const raw = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw));
    const hashed = [...new Uint8Array(digest)].map(b=>b.toString(16).padStart(2,"0")).join("");
    return {raw, hashed};
}
async function mountGoogleSignInButton(){
    const mount = getGoogleButtonMount();
    if(inAndroidApp && !currentUser && loginBtn){
        loginBtn.style.display = "none";
        loginBtn.setAttribute("aria-hidden", "true");
        loginBtn.setAttribute("tabindex", "-1");
    }
    if(!mount || googleButtonRendered || currentUser || (isPublicProfile && !isOwnProfile())) return;
    if(inAndroidApp){
        // Web Google button opens accounts.google.com popup -> white page in WebView.
        // Use native account picker via bridge instead.
        mount.replaceChildren();
        const btn=document.createElement("button");
        btn.type="button"; btn.textContent="G"; btn.setAttribute("aria-label","تسجيل الدخول باستخدام Google");
        btn.style.cssText="width:40px;height:40px;border-radius:50%;border:1px solid #dadce0;background:#fff;color:#4285f4;font-weight:700;font-size:18px;cursor:pointer";
        btn.onclick=()=>{ try{ window.WallpaperHubAndroid.signInWithGoogle(); }catch(e){ alert("جسر التطبيق غير موجود"); } };
        mount.appendChild(btn);
        googleButtonRendered = true;
        mount.style.display = "flex";
        loginBtn.style.display = "none";
        return;
    }

    try{
        const [clientId] = await Promise.all([getGoogleClientId(), ensureGoogleIdentityApi()]);
        if(currentUser || (isPublicProfile && !isOwnProfile())) return;

        if(!googleInitPromise){
            googleInitPromise = (async()=>{
                const nonce = await createGoogleNonce();
                window.google.accounts.id.initialize({
                    client_id: clientId,
                    ux_mode: "popup",
                    auto_select: false,
                    nonce: nonce.hashed,
                    callback: async response=>{
                        if(googleSignInBusy) return;
                        googleSignInBusy = true;
                        mount.style.pointerEvents = "none";
                        try{
                            if(!response?.credential) throw new Error("لم يصل رمز التحقق من Google.");
                            const {data, error} = await exchangeGoogleIdToken(response.credential, nonce.raw).catch(e=>({data:null,error:e}));
                            if(error) throw error;
                            currentUser = data?.user || data?.session?.user || null;
                            if(!currentUser) throw new Error("لم يتم إنشاء جلسة WallpaperHub.");
                            updateLoginState(currentUser);
                            window.location.reload();
                        }catch(error){
                            console.error("GOOGLE SIGN-IN ERROR:", error);
                            alert(error?.message || "تعذر تسجيل الدخول عبر Google. حاول مرة أخرى.");
                        }finally{
                            googleSignInBusy = false;
                            mount.style.pointerEvents = "";
                        }
                    }
                });
            }).catch(error=>{
                googleInitPromise = null;
                throw error;
            });
        }
        await googleInitPromise;
        if(googleButtonRendered || currentUser) return;

        window.google.accounts.id.cancel?.();
        window.google.accounts.id.disableAutoSelect?.();
        mount.replaceChildren();
        window.google.accounts.id.renderButton(mount, {
            type:"icon",
            theme:"outline",
            size:"large",
            shape:"circle",
            logo_alignment:"center",
            width:40,
            locale:"en"
        });
        googleButtonRendered = true;
        mount.style.display = "flex";
        // Show only the official Google button for guest login, never an extra site modal.
        loginBtn.style.display = "none";
        loginBtn.setAttribute("aria-hidden", "true");
        loginBtn.setAttribute("tabindex", "-1");
    }catch(error){
        // Keep the original header control visible if the Google service/config is unavailable.
        console.error("GOOGLE BUTTON INITIALIZATION ERROR:", error?.message || error);
        mount.style.display = "none";
        loginBtn.style.display = "";
        loginBtn.removeAttribute("aria-hidden");
        loginBtn.removeAttribute("tabindex");
    }
}

// Guest login goes through login.html; no Google button is mounted in the profile header.

if(loginBtn){
    loginBtn.onclick = async()=>{
        if(!currentUser){
            window.location.href = "login.html";
            return;
        }
        loginBtn.disabled = true;
        resetGuestProfile();
        await signOutLocalFirst();
        location.replace("login.html?logged_out=1");
    };
}

/* ==========================
   Header Actions
========================== */

// Profile actions, profile privacy and sharing.
const PROFILE_PRIVACY_DEFAULTS={
 showStats:true,showOwnWallpapers:true,showFavorites:false,showDownloads:false,showViews:false,
 showBadges:true,showSocialLinks:true,showFollowStats:true,allowFollow:true,allowMessages:true
};
let profileBlockState={blockedByViewer:false,blockedViewer:false};
let profilePrivacySaving=false;
function getProfileActionTarget(){
 return String((isPublicProfile&&!isOwnProfile()?profileTargetUID:(currentUser?.id||profileTargetUID||""))||"").trim();
}
function getProfileShareUrl(){
 const target=getProfileActionTarget(),url=new URL("/profile.html",window.location.origin);
 if(target)url.searchParams.set("uid",target);
 return url.href;
}
function profileToast(message){
 const toast=document.getElementById("profileToast");
 if(!toast){console.info(message);return;}
 toast.textContent=String(message||"");toast.classList.add("show");
 clearTimeout(profileToast.timer);profileToast.timer=setTimeout(()=>toast.classList.remove("show"),2800);
}
async function profileHeaders(){
 const {data,error}=await supabase.auth.getSession();
 if(error)throw error;
 const token=data?.session?.access_token;
 if(!token)throw new Error("سجّل الدخول أولاً");
 return {Authorization:`Bearer ${token}`,"Content-Type":"application/json",Accept:"application/json"};
}
function setProfileModal(id,open){
 const modal=document.getElementById(id);if(!modal)return;
 modal.hidden=!open;modal.classList.toggle("is-open",Boolean(open));modal.setAttribute("aria-hidden",open?"false":"true");
 document.body.classList.toggle("profile-overlay-open",Boolean(open));
 if(open){const target=modal.querySelector("button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled])");setTimeout(()=>target?.focus(),30);}
}


const PROFILE_BOOKS_TABLE = "profile_wallpaper_books";
const PROFILE_BOOK_ITEMS_TABLE = "profile_wallpaper_book_items";

function profileBookText(value){return String(value ?? "").trim();}
function profileBookWallpaperId(wallpaper){
    return String(wallpaper?.id ?? wallpaper?.wallpaperId ?? wallpaper?.wallpaper_id ?? wallpaper?.wallId ?? "").trim();
}
function profileBookFindWallpaper(id){
    const key=String(id ?? "").trim();
    return wallpapers.find(item=>profileBookWallpaperId(item)===key) || null;
}
function profileBookImageUrl(wallpaper){
    if(!wallpaper)return "";
    const source=String((String(wallpaper.type||"").toLowerCase()==="gif"?wallpaper.image:(wallpaper.thumbnail||wallpaper.image))||"").trim();
    if(!source)return "";
    return window.WallpaperHubSettings?.optimizeImageUrl(source)||source;
}
function profileBookTitle(wallpaper){
    return String(wallpaper?.title||wallpaper?.name||wallpaper?.caption||("خلفية #"+profileBookWallpaperId(wallpaper))||"خلفية");
}
function profileBookNormalizeSearch(value){
    return String(value||"").toLowerCase().trim().replace(/[أإآ]/g,"ا").replace(/ة/g,"ه");
}
function profileBookIsOwner(book){
    return Boolean(currentUser?.id && book?.owner_id && String(currentUser.id)===String(book.owner_id));
}
function profileBookButton(label,icon,className,handler){
    const button=document.createElement("button");
    button.type="button";
    button.className=className||"profile-book-tool";
    if(icon){
        const symbol=document.createElement("span");
        symbol.className="material-icons";
        symbol.textContent=icon;
        button.appendChild(symbol);
    }
    const text=document.createElement("span");
    text.textContent=label;
    button.appendChild(text);
    button.addEventListener("click",handler);
    return button;
}
function profileBookSetStatus(message,isError=false){
    const status=document.getElementById("profileBooksStatus");
    if(!status)return;
    status.textContent=String(message||"");
    status.classList.toggle("is-error",Boolean(isError));
}
function profileBookActivateTab(){
    document.querySelectorAll(".profile-tab").forEach(tab=>tab.classList.toggle("active",tab.dataset.profileTab==="books"));
    document.querySelectorAll(".profile-panel").forEach(panel=>panel.classList.toggle("active",panel.dataset.profilePanel==="books"));
}
function profileBookUpdateCount(){
    const count=document.getElementById("profileBooksCount");
    if(count)count.textContent=String(profileBooks.length);
}
function profileBookRenderEmpty(isOwner){
    const grid=document.getElementById("profileBooksGrid");
    if(!grid)return;
    grid.replaceChildren();
    const box=document.createElement("div");
    box.className="profile-books-empty";
    const icon=document.createElement("span");
    icon.className="material-icons";
    icon.textContent="auto_stories";
    const title=document.createElement("strong");
    title.textContent=isOwner?"لم تنشئ أي دفتر بعد":"لا توجد دفاتر عامة";
    const description=document.createElement("p");
    description.textContent=isOwner
        ?"ابدأ بجمع الخلفيات التي تحبها في دفاتر خاصة أو شارك مجموعاتك مع مجتمع WallpaperHub."
        :"لم يشارك صاحب هذا الملف أي دفتر عام حتى الآن.";
    box.append(icon,title,description);
    if(isOwner){
        const create=profileBookButton("إنشاء أول دفتر","add","profile-book-primary",()=>openProfileBookEditor());
        box.appendChild(create);
    }
    grid.appendChild(box);
}
function profileBookCreateCard(){
    const card=document.createElement("button");
    card.type="button";
    card.className="profile-book-new-card";
    const icon=document.createElement("span");
    icon.className="material-icons";
    icon.textContent="add";
    const title=document.createElement("strong");
    title.textContent="أنشئ دفترًا جديدًا";
    const hint=document.createElement("small");
    hint.textContent="رتّب صورك في مجموعة تحمل اسمك وذوقك";
    card.append(icon,title,hint);
    card.addEventListener("click",()=>openProfileBookEditor());
    return card;
}
function profileBookRenderCard(book){
    const card=document.createElement("button");
    card.type="button";
    card.className="profile-book-card";
    card.setAttribute("aria-label","فتح دفتر "+String(book.title||""));
    const cover=document.createElement("div");
    cover.className="profile-book-card-cover";
    const wallpaper=profileBookFindWallpaper(book.cover_wallpaper_id);
    if(wallpaper){
        const image=document.createElement("img");
        image.src=profileBookImageUrl(wallpaper);
        image.alt="";
        image.loading="lazy";
        image.onerror=()=>{image.remove();};
        cover.appendChild(image);
    }
    const symbol=document.createElement("span");
    symbol.className="profile-book-card-symbol";
    symbol.innerHTML='<span class="material-icons">auto_stories</span>';
    cover.appendChild(symbol);
    const spine=document.createElement("span");
    spine.className="profile-book-card-spine";
    cover.appendChild(spine);
    const coverTitle=document.createElement("strong");
    coverTitle.className="profile-book-card-cover-title";
    coverTitle.textContent=String(book.title||"دفتر جديد");
    cover.appendChild(coverTitle);

    const body=document.createElement("div");
    body.className="profile-book-card-body";
    const meta=document.createElement("div");
    meta.className="profile-book-card-meta";
    const count=document.createElement("span");
    count.innerHTML='<span class="material-icons">photo_library</span>';
    count.appendChild(document.createTextNode(String(Number(book.item_count)||0)+" خلفية"));
    meta.appendChild(count);
    if(profileBookIsOwner(book)){
        const privacy=document.createElement("span");
        privacy.className="profile-book-visibility";
        privacy.textContent=book.visibility==="public"?"عام":"خاص";
        meta.appendChild(privacy);
    }
    const title=document.createElement("h3");
    title.textContent=String(book.title||"دفتر جديد");
    const description=document.createElement("p");
    description.textContent=String(book.description||"مجموعة خلفيات من WallpaperHub");
    body.append(meta,title,description);
    card.append(cover,body);
    card.addEventListener("click",()=>openProfileBook(book.id));
    return card;
}
async function loadProfileBooks(uid=String(profileTargetUID||currentUser?.id||"")){
    const target=String(uid||"").trim();
    const tab=document.getElementById("profileBooksTab");
    const panel=document.querySelector('.profile-panel[data-profile-panel="books"]');
    const grid=document.getElementById("profileBooksGrid");
    const createButton=document.getElementById("profileBookCreateButton");
    if(!target){
        profileBooks=[];
        profileBooksTargetUID="";
        profileBookUpdateCount();
        if(tab)tab.hidden=true;
        if(panel)panel.hidden=true;
        return [];
    }
    const isOwner=Boolean(currentUser?.id&&String(currentUser.id)===target);
    if(createButton)createButton.hidden=!isOwner;
    if(grid)grid.innerHTML='<div class="profile-books-empty"><span class="material-icons">hourglass_top</span><strong>نرتّب دفاترك...</strong><p>يتم تحميل مجموعات الخلفيات الخاصة بهذا الحساب</p></div>';
    try{
        const query=supabase.from(PROFILE_BOOKS_TABLE)
            .select("id,owner_id,title,description,cover_wallpaper_id,visibility,created_at,updated_at,profile_wallpaper_book_items(count)")
            .eq("owner_id",target)
            .order("updated_at",{ascending:false});
        if(!isOwner)query.eq("visibility","public");
        const {data,error}=await query;
        if(error)throw error;
        profileBooks=(Array.isArray(data)?data:[]).map(book=>{
            const relation=book.profile_wallpaper_book_items;
            const itemCount=Array.isArray(relation)?Number(relation[0]?.count)||0:Number(relation?.count)||0;
            return {...book,item_count:itemCount};
        });
        profileBooksTargetUID=target;
        profileBookUpdateCount();
        if(tab)tab.hidden=!isOwner&&!profileBooks.length&&!new URLSearchParams(location.search).get("book");
        if(panel)panel.hidden=Boolean(tab?.hidden);
        if(!profileBooks.length){
            profileBookRenderEmpty(isOwner);
        }else if(grid){
            grid.replaceChildren();
            profileBooks.forEach(book=>grid.appendChild(profileBookRenderCard(book)));
            if(isOwner&&profileBooks.length<30)grid.appendChild(profileBookCreateCard());
        }
        profileBookSetStatus("");
        const requested=new URLSearchParams(location.search).get("book");
        if(requested&&requested!==profileBookRequestedId){
            profileBookRequestedId=requested;
            profileBookActivateTab();
            await openProfileBook(requested,{fromSharedLink:true});
        }
        return profileBooks;
    }catch(error){
        console.warn("PROFILE BOOKS LOAD ERROR:",error?.message||error);
        profileBooks=[];
        profileBooksTargetUID=target;
        profileBookUpdateCount();
        if(tab)tab.hidden=!isOwner;
        if(panel)panel.hidden=Boolean(tab?.hidden);
        profileBookSetStatus(isOwner?"تعذر تحميل دفاترك. حدّث الصفحة وحاول مرة أخرى.":"تعذر تحميل الدفاتر العامة.",true);
        if(grid)grid.replaceChildren();
        if(isOwner)profileBookRenderEmpty(true);
        const requested=new URLSearchParams(location.search).get("book");
        if(requested){
            profileBookActivateTab();
            profileBookRenderUnavailableBook();
        }
        return [];
    }
}
function profileBookRenderUnavailableBook(){
    const detail=document.getElementById("profileBookDetail");
    const grid=document.getElementById("profileBooksGrid");
    if(grid)grid.hidden=true;
    if(!detail)return;
    detail.hidden=false;
    detail.replaceChildren();
    const empty=document.createElement("div");
    empty.className="profile-books-empty";
    const icon=document.createElement("span");
    icon.className="material-icons";
    icon.textContent="lock";
    const title=document.createElement("strong");
    title.textContent="هذا الدفتر غير متاح";
    const description=document.createElement("p");
    description.textContent="قد يكون الدفتر خاصاً أو لم يعد موجوداً.";
    const back=profileBookButton("العودة إلى الدفاتر","arrow_forward","profile-book-tool",()=>{
        detail.hidden=true;if(grid)grid.hidden=false;
    });
    empty.append(icon,title,description,back);
    detail.appendChild(empty);
}
async function openProfileBook(bookId,options={}){
    const book=profileBooks.find(item=>String(item.id)===String(bookId));
    if(!book){
        profileBookRenderUnavailableBook();
        return;
    }
    activeProfileBook=book;
    const detail=document.getElementById("profileBookDetail");
    const grid=document.getElementById("profileBooksGrid");
    if(grid)grid.hidden=true;
    if(!detail)return;
    detail.hidden=false;
    detail.innerHTML='<div class="profile-books-empty"><span class="material-icons">hourglass_top</span><strong>نفتح الدفتر...</strong><p>يتم تجهيز الخلفيات</p></div>';
    try{
        const {data,error}=await supabase.from(PROFILE_BOOK_ITEMS_TABLE)
            .select("id,wallpaper_id,sort_order,created_at")
            .eq("book_id",book.id)
            .order("sort_order",{ascending:true})
            .order("created_at",{ascending:true});
        if(error)throw error;
        activeProfileBookItems=Array.isArray(data)?data:[];
        profileBookRenderDetail();
    }catch(error){
        console.warn("PROFILE BOOK ITEMS LOAD ERROR:",error?.message||error);
        detail.innerHTML='<div class="profile-books-empty"><span class="material-icons">error_outline</span><strong>تعذر فتح الدفتر</strong><p>تحقق من اتصالك بالإنترنت ثم حاول مرة أخرى.</p></div>';
    }
}
function profileBookRenderDetail(){
    const detail=document.getElementById("profileBookDetail");
    if(!detail||!activeProfileBook)return;
    detail.replaceChildren();
    const book=activeProfileBook;
    const owner=profileBookIsOwner(book);
    const head=document.createElement("header");
    head.className="profile-book-detail-head";
    const back=profileBookButton("","arrow_forward","profile-book-back",()=>{
        detail.hidden=true;
        const grid=document.getElementById("profileBooksGrid");
        if(grid)grid.hidden=false;
        activeProfileBook=null;
        activeProfileBookItems=[];
    });
    back.setAttribute("aria-label","العودة إلى الدفاتر");
    const copy=document.createElement("div");
    copy.className="profile-book-detail-copy";
    const kicker=document.createElement("span");
    kicker.className="profile-books-kicker";
    kicker.textContent="WALLPAPER BOOK";
    const title=document.createElement("h3");
    title.textContent=String(book.title||"دفتر الخلفيات");
    const description=document.createElement("p");
    description.textContent=String(book.description||"مجموعة خلفيات مرتبة بعناية");
    copy.append(kicker,title,description);
    head.append(back,copy);
    detail.appendChild(head);

    const tools=document.createElement("div");
    tools.className="profile-book-detail-tools";
    if(owner){
        tools.appendChild(profileBookButton("إضافة خلفيات","add_photo_alternate","profile-book-tool",()=>openProfileBookPicker()));
        tools.appendChild(profileBookButton("تعديل الدفتر","edit","profile-book-tool",()=>openProfileBookEditor(book)));
        tools.appendChild(profileBookButton("حذف الدفتر","delete","profile-book-tool is-danger",()=>deleteProfileBook(book)));
    }
    if(book.visibility==="public"){
        tools.appendChild(profileBookButton("مشاركة الدفتر","share","profile-book-tool",()=>shareProfileBook(book)));
    }
    detail.appendChild(tools);

    const hero=document.createElement("div");
    hero.className="profile-book-detail-hero";
    const cover=document.createElement("div");
    cover.className="profile-book-detail-cover";
    const coverWallpaper=profileBookFindWallpaper(book.cover_wallpaper_id);
    if(coverWallpaper){
        const image=document.createElement("img");
        image.src=profileBookImageUrl(coverWallpaper);
        image.alt="";
        image.loading="lazy";
        cover.appendChild(image);
    }
    const facts=document.createElement("div");
    facts.className="profile-book-detail-facts";
    const total=document.createElement("strong");
    total.textContent=String(activeProfileBookItems.length)+" خلفية في هذا الدفتر";
    const privacy=document.createElement("span");
    privacy.textContent=book.visibility==="public"?"دفتر عام · يمكن مشاركته مع الآخرين":"دفتر خاص · لا يراه سواك";
    facts.append(total,privacy);
    hero.append(cover,facts);
    detail.appendChild(hero);

    const wallGrid=document.createElement("div");
    wallGrid.className="profile-book-wall-grid";
    activeProfileBookItems.forEach(item=>{
        const wall=profileBookFindWallpaper(item.wallpaper_id);
        if(!wall)return;
        const card=document.createElement("article");
        card.className="profile-book-wall-card";
        card.tabIndex=0;
        card.setAttribute("role","link");
        const image=document.createElement("img");
        image.src=profileBookImageUrl(wall);
        image.alt=profileBookTitle(wall);
        image.loading="lazy";
        image.onerror=()=>{image.removeAttribute("src");image.alt="تعذر تحميل الخلفية";};
        card.appendChild(image);
        const open=()=>{location.href="/wallpaper.html?id="+encodeURIComponent(profileBookWallpaperId(wall));};
        card.addEventListener("click",open);
        card.addEventListener("keydown",event=>{
            if(event.key==="Enter"||event.key===" "){event.preventDefault();open();}
        });
        if(owner){
            const remove=document.createElement("button");
            remove.type="button";
            remove.className="profile-book-wall-remove";
            remove.title="إزالة الخلفية من الدفتر";
            remove.setAttribute("aria-label","إزالة الخلفية من الدفتر");
            remove.innerHTML='<span class="material-icons">close</span>';
            remove.addEventListener("click",event=>{
                event.stopPropagation();
                removeProfileBookWallpaper(item);
            });
            card.appendChild(remove);
        }
        wallGrid.appendChild(card);
    });
    if(!wallGrid.children.length){
        const empty=document.createElement("div");
        empty.className="profile-books-empty";
        const icon=document.createElement("span");icon.className="material-icons";icon.textContent="photo_library";
        const title=document.createElement("strong");title.textContent="هذا الدفتر فارغ";
        const text=document.createElement("p");text.textContent=owner?"أضف أول خلفية إلى مجموعتك وابدأ ترتيبها.":"لا توجد خلفيات ظاهرة في هذا الدفتر حالياً.";
        empty.append(icon,title,text);
        if(owner)empty.appendChild(profileBookButton("إضافة خلفيات","add_photo_alternate","profile-book-primary",()=>openProfileBookPicker()));
        wallGrid.appendChild(empty);
    }
    detail.appendChild(wallGrid);
}
function profileBookRenderCoverOptions(selected=""){
    const select=document.getElementById("profileBookCoverInput");
    const preview=document.getElementById("profileBookCoverPreview");
    const previewImage=document.getElementById("profileBookCoverPreviewImage");
    if(!select)return;
    select.replaceChildren();
    const first=document.createElement("option");
    first.value="";
    first.textContent="اختيار تلقائي من محتوى الدفتر";
    select.appendChild(first);
    wallpapers.slice(0,1500).forEach(wall=>{
        const id=profileBookWallpaperId(wall);
        if(!id)return;
        const option=document.createElement("option");
        option.value=id;
        option.textContent=profileBookTitle(wall);
        select.appendChild(option);
    });
    select.value=String(selected||"");
    const update=()=>{
        const wall=profileBookFindWallpaper(select.value);
        if(preview&&previewImage){
            preview.hidden=!wall;
            if(wall){previewImage.src=profileBookImageUrl(wall);}
            else previewImage.removeAttribute("src");
        }
    };
    select.onchange=update;
    update();
}
function openProfileBookEditor(book=null){
    if(!currentUser?.id||!isOwnProfile()){
        profileToast("سجّل الدخول لإنشاء دفترك الخاص");
        return;
    }
    profileBookEditorId=book?.id?String(book.id):null;
    const title=document.getElementById("profileBookTitleInput");
    const description=document.getElementById("profileBookDescriptionInput");
    const visibility=document.getElementById("profileBookVisibilityInput");
    const heading=document.getElementById("profileBookEditorTitle");
    const save=document.getElementById("profileBookSaveButton");
    if(title)title.value=String(book?.title||"");
    if(description)description.value=String(book?.description||"");
    if(visibility)visibility.value=book?.visibility==="public"?"public":"private";
    if(heading)heading.textContent=book?"تعديل الدفتر":"إنشاء دفتر جديد";
    if(save)save.textContent=book?"حفظ التعديلات":"حفظ الدفتر";
    profileBookRenderCoverOptions(book?.cover_wallpaper_id||"");
    setProfileModal("profileBookEditor",true);
}
async function saveProfileBook(){
    if(!currentUser?.id||!isOwnProfile())return;
    const title=profileBookText(document.getElementById("profileBookTitleInput")?.value);
    const description=profileBookText(document.getElementById("profileBookDescriptionInput")?.value);
    const visibility=document.getElementById("profileBookVisibilityInput")?.value==="public"?"public":"private";
    const rawCover=String(document.getElementById("profileBookCoverInput")?.value||"").trim();
    const numericCover=Number(rawCover);
    const coverId=rawCover&&Number.isSafeInteger(numericCover)&&numericCover>0?numericCover:null;
    if(!title){profileToast("اكتب اسماً للدفتر أولاً");return;}
    if(title.length>70||description.length>240){profileToast("تحقق من طول الاسم والوصف");return;}
    if(!profileBookEditorId&&profileBooks.length>=30){profileToast("وصلت إلى الحد الأقصى: 30 دفتراً");return;}
    const save=document.getElementById("profileBookSaveButton");
    if(save){save.disabled=true;save.textContent="جارٍ الحفظ...";}
    try{
        const payload={title,description,visibility,cover_wallpaper_id:coverId,updated_at:new Date().toISOString()};
        let savedBook=null;
        if(profileBookEditorId){
            const result=await supabase.from(PROFILE_BOOKS_TABLE).update(payload)
                .eq("id",profileBookEditorId).eq("owner_id",currentUser.id)
                .select("id,owner_id,title,description,cover_wallpaper_id,visibility,created_at,updated_at").single();
            if(result.error)throw result.error;
            savedBook=result.data;
        }else{
            const result=await supabase.from(PROFILE_BOOKS_TABLE).insert({...payload,owner_id:currentUser.id})
                .select("id,owner_id,title,description,cover_wallpaper_id,visibility,created_at,updated_at").single();
            if(result.error)throw result.error;
            savedBook=result.data;
        }
        setProfileModal("profileBookEditor",false);
        profileToast(profileBookEditorId?"تم حفظ تعديلات الدفتر":"تم إنشاء الدفتر بنجاح");
        await loadProfileBooks(String(currentUser.id));
        if(savedBook?.id)await openProfileBook(savedBook.id);
    }catch(error){
        console.error("PROFILE BOOK SAVE ERROR:",error);
        profileToast(error?.message||"تعذر حفظ الدفتر");
    }finally{
        if(save){save.disabled=false;save.textContent=profileBookEditorId?"حفظ التعديلات":"حفظ الدفتر";}
    }
}
async function deleteProfileBook(book){
    if(!profileBookIsOwner(book))return;
    if(!window.confirm("سيتم حذف الدفتر وجميع الخلفيات المرتبطة به. هل تريد المتابعة؟"))return;
    try{
        const {error}=await supabase.from(PROFILE_BOOKS_TABLE).delete().eq("id",book.id).eq("owner_id",currentUser.id);
        if(error)throw error;
        activeProfileBook=null;activeProfileBookItems=[];
        const detail=document.getElementById("profileBookDetail");
        if(detail)detail.hidden=true;
        const grid=document.getElementById("profileBooksGrid");
        if(grid)grid.hidden=false;
        await loadProfileBooks(String(currentUser.id));
        profileToast("تم حذف الدفتر");
    }catch(error){
        console.error("PROFILE BOOK DELETE ERROR:",error);
        profileToast(error?.message||"تعذر حذف الدفتر");
    }
}
async function shareProfileBook(book){
    if(!book||book.visibility!=="public")return;
    const url=new URL("/profile.html",location.origin);
    url.searchParams.set("uid",String(book.owner_id));
    url.searchParams.set("book",String(book.id));
    try{
        if(navigator.share){
            await navigator.share({title:String(book.title||"دفتر خلفيات"),text:"شاهد مجموعة الخلفيات هذه على WallpaperHub",url:url.href});
        }else{
            await navigator.clipboard.writeText(url.href);
            profileToast("تم نسخ رابط الدفتر العام");
        }
    }catch(error){
        if(error?.name==="AbortError")return;
        try{
            await navigator.clipboard.writeText(url.href);
            profileToast("تم نسخ رابط الدفتر العام");
        }catch(_){profileToast("تعذرت مشاركة الرابط");}
    }
}
function openProfileBookPicker(){
    if(!profileBookIsOwner(activeProfileBook))return;
    profileBookPickerVisible=48;
    const input=document.getElementById("profileBookSearchInput");
    if(input)input.value="";
    profileBookRenderPicker();
    setProfileModal("profileBookPicker",true);
}
function profileBookRenderPicker(){
    const grid=document.getElementById("profileBookPickerGrid");
    const more=document.getElementById("profileBookPickerMore");
    if(!grid)return;
    grid.replaceChildren();
    const query=profileBookNormalizeSearch(document.getElementById("profileBookSearchInput")?.value||"");
    const added=new Set(activeProfileBookItems.map(item=>String(item.wallpaper_id)));
    const filtered=wallpapers.filter(wall=>{
        const tags=Array.isArray(wall.tags)?wall.tags.join(" "):String(wall.tags||"");
        const haystack=profileBookNormalizeSearch([profileBookTitle(wall),wall.category,wall.type,wall.description,tags].join(" "));
        return !query||haystack.includes(query);
    });
    const visible=filtered.slice(0,profileBookPickerVisible);
    if(!visible.length){
        const empty=document.createElement("div");
        empty.className="profile-books-empty";
        const title=document.createElement("strong");
        title.textContent=query?"لا توجد نتائج مطابقة":"لا توجد خلفيات متاحة حالياً";
        empty.appendChild(title);grid.appendChild(empty);
    }
    visible.forEach(wall=>{
        const id=profileBookWallpaperId(wall);
        const card=document.createElement("article");
        card.className="profile-book-picker-card";
        const image=document.createElement("img");
        image.src=profileBookImageUrl(wall);
        image.alt=profileBookTitle(wall);
        image.loading="lazy";
        image.onerror=()=>image.removeAttribute("src");
        const body=document.createElement("div");
        body.className="profile-book-picker-card-body";
        const title=document.createElement("strong");
        title.textContent=profileBookTitle(wall);
        const meta=document.createElement("small");
        meta.textContent=String(wall.category||wall.type||"خلفية");
        const add=document.createElement("button");
        add.type="button";
        add.textContent=added.has(id)?"مضافة إلى الدفتر":"إضافة إلى الدفتر";
        add.disabled=added.has(id)||profileBookPickerBusy.has(id)||activeProfileBookItems.length>=200;
        add.addEventListener("click",()=>addProfileBookWallpaper(id,add));
        body.append(title,meta,add);
        card.append(image,body);
        grid.appendChild(card);
    });
    if(more){
        more.hidden=filtered.length<=visible.length;
        more.disabled=visible.length>=filtered.length;
    }
}
async function addProfileBookWallpaper(wallpaperId,button){
    if(!profileBookIsOwner(activeProfileBook))return;
    const id=String(wallpaperId||"");
    const numericId=Number(id);
    if(!Number.isSafeInteger(numericId)||numericId<=0||profileBookPickerBusy.has(id))return;
    if(activeProfileBookItems.some(item=>String(item.wallpaper_id)===id)){profileToast("هذه الخلفية موجودة بالفعل");return;}
    if(activeProfileBookItems.length>=200){profileToast("يمكن أن يحتوي الدفتر على 200 خلفية كحد أقصى");return;}
    profileBookPickerBusy.add(id);
    if(button){button.disabled=true;button.textContent="جارٍ الإضافة...";}
    try{
        const {error}=await supabase.from(PROFILE_BOOK_ITEMS_TABLE).insert({
            book_id:activeProfileBook.id,
            wallpaper_id:numericId,
            sort_order:activeProfileBookItems.length
        });
        if(error)throw error;
        await openProfileBook(activeProfileBook.id);
        await loadProfileBooks(String(currentUser.id));
        profileToast("تمت إضافة الخلفية إلى الدفتر");
        profileBookRenderPicker();
    }catch(error){
        if(error?.code==="23505")profileToast("هذه الخلفية موجودة بالفعل");
        else{
            console.error("PROFILE BOOK ITEM ADD ERROR:",error);
            profileToast(error?.message||"تعذرت إضافة الخلفية");
        }
    }finally{
        profileBookPickerBusy.delete(id);
        profileBookRenderPicker();
    }
}
async function removeProfileBookWallpaper(item){
    if(!profileBookIsOwner(activeProfileBook)||!item?.id)return;
    if(!window.confirm("إزالة هذه الخلفية من الدفتر؟"))return;
    try{
        const {error}=await supabase.from(PROFILE_BOOK_ITEMS_TABLE).delete()
            .eq("id",item.id).eq("book_id",activeProfileBook.id);
        if(error)throw error;
        await openProfileBook(activeProfileBook.id);
        await loadProfileBooks(String(currentUser.id));
        profileToast("تمت إزالة الخلفية من الدفتر");
    }catch(error){
        console.error("PROFILE BOOK ITEM REMOVE ERROR:",error);
        profileToast(error?.message||"تعذرت إزالة الخلفية");
    }
}
document.getElementById("profileBookCreateButton")?.addEventListener("click",()=>openProfileBookEditor());
document.getElementById("profileBookSaveButton")?.addEventListener("click",saveProfileBook);
document.getElementById("profileBookSearchInput")?.addEventListener("input",()=>{
    profileBookPickerVisible=48;
    profileBookRenderPicker();
});
document.getElementById("profileBookPickerMore")?.addEventListener("click",()=>{
    profileBookPickerVisible+=48;
    profileBookRenderPicker();
});
document.querySelectorAll("[data-profile-book-close]").forEach(button=>{
    button.addEventListener("click",()=>setProfileModal(button.dataset.profileBookClose,false));
});

function closeProfileMenu(){
 const sheet=document.getElementById("profileMenuSheet");if(!sheet)return;
 sheet.hidden=true;sheet.classList.remove("is-open");sheet.setAttribute("aria-hidden","true");
 profileMenuBtn?.setAttribute("aria-expanded","false");
}
function addProfileMenuAction(list,icon,label,description,action,options={}){
 const button=document.createElement("button");button.type="button";button.className="profile-menu-action"+(options.danger?" is-danger":"");button.disabled=Boolean(options.disabled);
 const symbol=document.createElement("span");symbol.className="material-icons profile-menu-action-icon";symbol.textContent=icon;
 const copy=document.createElement("span");copy.className="profile-menu-action-copy";
 const title=document.createElement("strong");title.textContent=label;
 const hint=document.createElement("small");hint.textContent=description||"";
 copy.append(title,hint);
 const arrow=document.createElement("span");arrow.className="material-icons profile-menu-action-arrow";arrow.textContent="chevron_left";
 button.append(symbol,copy,arrow);button.addEventListener("click",()=>{closeProfileMenu();if(action)action();});
 list.appendChild(button);
}
async function refreshProfileBlockState(){
 const target=getProfileActionTarget();profileBlockState={blockedByViewer:false,blockedViewer:false};
 if(!target||!currentUser||String(currentUser.id)===target)return profileBlockState;
 try{
  const response=await fetch(`/api/users/${encodeURIComponent(target)}/block-status`,{cache:"no-store",headers:await profileHeaders()});
  const payload=await response.json().catch(()=>({}));
  if(response.ok&&payload.success)profileBlockState={blockedByViewer:Boolean(payload.blockedByViewer),blockedViewer:Boolean(payload.blockedViewer)};
 }catch(error){console.warn("PROFILE BLOCK STATUS:",error.message);}
 return profileBlockState;
}
async function openProfileMenu(){
 const sheet=document.getElementById("profileMenuSheet"),list=document.getElementById("profileMenuActionList");
 if(!sheet||!list)return;
 list.innerHTML="";
 const own=!isPublicProfile||isOwnProfile();
 addProfileMenuAction(list,"ios_share","مشاركة الملف","إرسال رابط الحساب",shareProfile);
 addProfileMenuAction(list,"content_copy","نسخ رابط الملف","نسخ الرابط إلى الحافظة",copyProfileLink);
 if(own){
  addProfileMenuAction(list,"qr_code_2","رمز QR","فتح الحساب بمسح الرمز",openProfileQr);
  addProfileMenuAction(list,"download","حفظ بطاقة الحساب","تنزيل بطاقة تعريف بصورة واسم الحساب",downloadProfileCard);
 }else if(!currentUser){
  addProfileMenuAction(list,"flag","الإبلاغ عن الحساب","سجّل الدخول لإرسال بلاغ",()=>profileToast("سجّل الدخول أولاً لإرسال بلاغ"));
  addProfileMenuAction(list,"block","حظر الحساب","سجّل الدخول لاستخدام الحظر",()=>profileToast("سجّل الدخول أولاً لحظر الحساب"));
 }else{
  await refreshProfileBlockState();
  if(profileBlockState.blockedViewer){
   addProfileMenuAction(list,"lock","هذا الحساب حظرك","لا يمكن بدء تواصل معه",null,{disabled:true});
  }else{
   addProfileMenuAction(list,"flag","الإبلاغ عن الحساب","إرسال بلاغ إلى فريق الإدارة",openProfileReport);
   addProfileMenuAction(list,profileBlockState.blockedByViewer?"person_check":"block",profileBlockState.blockedByViewer?"إلغاء حظر الحساب":"حظر الحساب",
    profileBlockState.blockedByViewer?"السماح بالتواصل معه مجدداً":"منع المتابعة والرسائل بين الحسابين",toggleProfileBlock,{danger:!profileBlockState.blockedByViewer});
  }
 }
 sheet.hidden=false;sheet.classList.add("is-open");sheet.setAttribute("aria-hidden","false");profileMenuBtn?.setAttribute("aria-expanded","true");
}
async function copyProfileLink(){
 const url=getProfileShareUrl();
 try{
  if(navigator.clipboard?.writeText)await navigator.clipboard.writeText(url);
  else{const field=document.createElement("textarea");field.value=url;field.style.position="fixed";field.style.opacity="0";document.body.appendChild(field);field.select();if(!document.execCommand("copy"))throw new Error("copy failed");field.remove();}
  profileToast("تم نسخ رابط الملف");
 }catch(error){profileToast("تعذر نسخ الرابط تلقائياً");}
}
async function shareProfile(){
 const url=getProfileShareUrl(),title=document.getElementById("heroDisplayName")?.textContent||"ملفي على WallpaperHub";
 try{if(navigator.share)await navigator.share({title,text:"شاهد هذا الملف على WallpaperHub",url});else await copyProfileLink();}
 catch(error){if(error?.name!=="AbortError")await copyProfileLink();}
}
function openProfileQr(){
 const url=getProfileShareUrl(),image=document.getElementById("profileQrImage"),label=document.getElementById("profileQrUrl");
 if(image)image.src=`https://api.qrserver.com/v1/create-qr-code/?size=320x320&margin=12&data=${encodeURIComponent(url)}`;
 if(label)label.textContent=url;setProfileModal("profileQrModal",true);
}
async function downloadProfileCard(){
 const canvas=document.createElement("canvas");canvas.width=1200;canvas.height=630;
 const ctx=canvas.getContext("2d");if(!ctx){profileToast("تعذر إنشاء البطاقة");return;}
 const gradient=ctx.createLinearGradient(0,0,1200,630);gradient.addColorStop(0,"#f5f7ff");gradient.addColorStop(1,"#e7ecff");
 ctx.fillStyle=gradient;ctx.fillRect(0,0,1200,630);ctx.fillStyle="#fff";
 if(ctx.roundRect){ctx.beginPath();ctx.roundRect(54,54,1092,522,38);ctx.fill();}else ctx.fillRect(54,54,1092,522);
 ctx.fillStyle="#5664d8";ctx.font="700 26px Arial";ctx.fillText("WALLPAPERHUB MOROCCO",104,128);
 const name=document.getElementById("heroDisplayName")?.textContent||"WallpaperHub member";
 const username=document.getElementById("heroUsername")?.textContent||"";
 ctx.fillStyle="#17233c";ctx.font="700 54px Arial";ctx.fillText(name.slice(0,30),104,285);
 ctx.fillStyle="#748099";ctx.font="28px Arial";ctx.fillText(username.slice(0,40),104,346);
 ctx.fillStyle="#5966d8";ctx.font="24px Arial";ctx.fillText("اكتشف الحساب والأعمال على WallpaperHub",104,438);
 ctx.fillStyle="#929bb0";ctx.font="18px Arial";ctx.fillText(getProfileShareUrl(),104,510);
 try{
  const avatar=document.getElementById("userAvatar");
  if(avatar?.src){const img=new Image();img.crossOrigin="anonymous";img.src=avatar.src;await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=reject;});
   ctx.save();ctx.beginPath();ctx.arc(920,315,116,0,Math.PI*2);ctx.clip();ctx.drawImage(img,804,199,232,232);ctx.restore();}
 }catch(error){console.warn("PROFILE CARD AVATAR SKIPPED:",error.message);}
 const link=document.createElement("a");link.download="wallpaperhub-profile.png";link.href=canvas.toDataURL("image/png");link.click();profileToast("تم تنزيل بطاقة الملف");
}
async function openProfilePrivacy(){
 if(!currentUser?.id||!isOwnProfile()){profileToast("سجّل الدخول أولاً لفتح الإعدادات");return;}
 try{
  const response=await fetch(`/api/users/${encodeURIComponent(currentUser.id)}/privacy`,{cache:"no-store"});
  const payload=await response.json().catch(()=>({}));if(!response.ok||!payload.success)throw new Error(payload.message||"تعذر تحميل الخصوصية");
  const settings={...PROFILE_PRIVACY_DEFAULTS,...(payload.settings||{})};
  document.querySelectorAll("[data-privacy-key]").forEach(input=>input.checked=settings[input.dataset.privacyKey]===true);
  setProfileModal("profilePrivacyModal",true);
 }catch(error){profileToast(error.message||"تعذر تحميل الإعدادات");}
}
async function saveProfilePrivacy(){
 if(profilePrivacySaving)return;
 const button=document.getElementById("profilePrivacySave"),settings={...PROFILE_PRIVACY_DEFAULTS};
 document.querySelectorAll("[data-privacy-key]").forEach(input=>settings[input.dataset.privacyKey]=Boolean(input.checked));
 profilePrivacySaving=true;if(button){button.disabled=true;button.textContent="جارٍ الحفظ…";}
 try{
  const response=await fetch("/api/user/profile-privacy",{method:"PUT",headers:await profileHeaders(),body:JSON.stringify({settings})});
  const payload=await response.json().catch(()=>({}));if(!response.ok||!payload.success)throw new Error(payload.message||"تعذر حفظ الخصوصية");
  setProfileModal("profilePrivacyModal",false);profileToast("تم حفظ إعدادات الخصوصية");
 }catch(error){profileToast(error.message||"تعذر حفظ الإعدادات");}
 finally{profilePrivacySaving=false;if(button){button.disabled=false;button.textContent="حفظ الإعدادات";}}
}
function openProfileReport(){
 const reason=document.getElementById("profileReportReason"),details=document.getElementById("profileReportDetails");
 if(reason)reason.value="";if(details)details.value="";setProfileModal("profileReportModal",true);
}
async function submitProfileReport(){
 const target=getProfileActionTarget(),reason=document.getElementById("profileReportReason")?.value||"",details=document.getElementById("profileReportDetails")?.value||"";
 const button=document.getElementById("profileReportSubmit");
 if(!target||!reason){profileToast("اختر سبب البلاغ أولاً");return;}
 if(button){button.disabled=true;button.textContent="جارٍ الإرسال…";}
 try{
  const response=await fetch(`/api/users/${encodeURIComponent(target)}/report`,{method:"POST",headers:await profileHeaders(),body:JSON.stringify({reason,details})});
  const payload=await response.json().catch(()=>({}));if(!response.ok||!payload.success)throw new Error(payload.message||"تعذر إرسال البلاغ");
  setProfileModal("profileReportModal",false);profileToast(payload.duplicate?"البلاغ السابق ما زال قيد المراجعة":"وصل البلاغ إلى فريق الإدارة");
 }catch(error){profileToast(error.message||"تعذر إرسال البلاغ");}
 finally{if(button){button.disabled=false;button.textContent="إرسال البلاغ";}}
}
async function toggleProfileBlock(){
 const target=getProfileActionTarget();if(!target)return;
 const removing=profileBlockState.blockedByViewer;
 if(!window.confirm(removing?"هل تريد إلغاء حظر هذا الحساب؟":"حظر هذا الحساب؟ سيُمنع التواصل والمتابعة بينكما وتُلغى المتابعة المتبادلة."))return;
 try{
  const response=await fetch(`/api/users/${encodeURIComponent(target)}/block`,{method:removing?"DELETE":"POST",headers:await profileHeaders()});
  const payload=await response.json().catch(()=>({}));if(!response.ok||!payload.success)throw new Error(payload.message||"تعذر تنفيذ الحظر");
  profileBlockState.blockedByViewer=!removing;
  if(followProfileBtn){followProfileBtn.disabled=!removing;followProfileBtn.hidden=!removing;}
  if(messageProfileBtn)messageProfileBtn.hidden=!removing;
  profileToast(removing?"تم إلغاء الحظر":"تم حظر الحساب");await openProfileMenu();
 }catch(error){profileToast(error.message||"تعذر تنفيذ الحظر");}
}
if(settingsBtn)settingsBtn.onclick=()=>openProfilePrivacy();
if(profileMenuBtn)profileMenuBtn.onclick=()=>openProfileMenu();
document.getElementById("profileMenuClose")?.addEventListener("click",closeProfileMenu);
document.getElementById("profileMenuBackdrop")?.addEventListener("click",closeProfileMenu);
document.getElementById("profilePrivacySave")?.addEventListener("click",saveProfilePrivacy);
document.getElementById("profileReportSubmit")?.addEventListener("click",submitProfileReport);
document.getElementById("profileQrCopy")?.addEventListener("click",copyProfileLink);
document.querySelectorAll("[data-profile-close]").forEach(button=>button.addEventListener("click",()=>setProfileModal(button.dataset.profileClose,false)));
document.addEventListener("keydown",event=>{
 if(event.key==="Escape"){closeProfileMenu();document.querySelectorAll(".profile-modal.is-open").forEach(modal=>setProfileModal(modal.id,false));}
});



/* ===================================================
   User Profile Data
   Part 2/4
=================================================== */


/* ==========================
   UID - Professional Style
========================== */

let userUID = "";
let uidVisible = false;

const uidCard = document.getElementById("profileUidCard");
const uidText = document.getElementById("userUid");
const toggleUid = document.getElementById("toggleUid");
const copyUid = document.getElementById("copyUid");

// لا يمكن عرض UID إلا لصاحب الحساب نفسه وبعد التحقق من جلسة Supabase.
function canViewUid(){
    return Boolean(currentUser?.id) && isOwnProfile();
}

function syncUidCardVisibility(){
    const allowed = canViewUid();
    if(uidCard){
        uidCard.hidden = !allowed;
        uidCard.setAttribute("aria-hidden", String(!allowed));
    }
    if(!allowed){
        uidVisible = false;
        if(uidText) uidText.textContent = "••••••••••••••";
    }
    if(toggleUid) toggleUid.disabled = !allowed;
    if(copyUid) copyUid.disabled = !allowed;
}

// أبقِ البطاقة مخفية حتى تصل جلسة المالك الموثقة.
syncUidCardVisibility();

// تحديث UID عند تغيير حالة المستخدم
supabase.auth.onAuthStateChange((event, session) => {
    const user = session?.user ?? null;
    currentUser = user;

    if(!canViewUid()){
        // لا نحتفظ بمعرّف الحساب الذي يزوره المستخدم داخل متغير عرض UID.
        userUID = "";
        uidVisible = false;
        if(uidText) uidText.textContent = "••••••••••••••";
        syncUidCardVisibility();
        return;
    }

    userUID = String(user.id);
    uidVisible = false;
    if(uidText) uidText.textContent = "••••••••••••••";
    syncUidCardVisibility();
});

// ============================
// زر إظهار/إخفاء UID (احترافي)
// ============================
if (toggleUid) {
    toggleUid.onclick = () => {
        if(!canViewUid()) return;
        uidVisible = !uidVisible;
        
        if (uidVisible) {
            // إظهار UID
            uidText.textContent = userUID || "لا يوجد UID";
            toggleUid.innerHTML = `
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/>
                    <line x1="1" y1="1" x2="23" y2="23"/>
                </svg>
            `;
            toggleUid.title = "إخفاء UID";
        } else {
            // إخفاء UID
            uidText.textContent = "••••••••••••••";
            toggleUid.innerHTML = `
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/>
                    <circle cx="12" cy="12" r="3"/>
                </svg>
            `;
            toggleUid.title = "إظهار UID";
        }
    };
}

// ============================
// زر نسخ UID (احترافي)
// ============================
if (copyUid) {
    copyUid.onclick = async () => {
        if(!canViewUid()) return;
        if (!userUID) {
            // رسالة خطأ أنيقة
            const toast = document.createElement("div");
            toast.style.cssText = `
                position: fixed;
                bottom: 80px;
                left: 50%;
                transform: translateX(-50%);
                background: #ff3b30;
                color: white;
                padding: 12px 24px;
                border-radius: 12px;
                font-size: 14px;
                font-weight: 600;
                box-shadow: 0 8px 30px rgba(255, 59, 48, 0.4);
                z-index: 9999;
                animation: fadeInUp 0.3s ease;
                direction: rtl;
            `;
            toast.textContent = "⚠️ لا يوجد UID لتنسخه";
            document.body.appendChild(toast);
            
            setTimeout(() => {
                toast.style.opacity = "0";
                toast.style.transition = "opacity 0.3s";
                setTimeout(() => toast.remove(), 300);
            }, 2500);
            return;
        }
        
        try {
            await navigator.clipboard.writeText(userUID);
            
            // رسالة نجاح أنيقة
            const toast = document.createElement("div");
            toast.style.cssText = `
                position: fixed;
                bottom: 80px;
                left: 50%;
                transform: translateX(-50%);
                background: #34c759;
                color: white;
                padding: 12px 24px;
                border-radius: 12px;
                font-size: 14px;
                font-weight: 600;
                box-shadow: 0 8px 30px rgba(52, 199, 89, 0.4);
                z-index: 9999;
                animation: fadeInUp 0.3s ease;
                direction: rtl;
            `;
            toast.innerHTML = `
                <span style="display:flex;align-items:center;gap:8px;">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
                        <polyline points="20 6 9 17 4 12"/>
                    </svg>
                    تم نسخ UID بنجاح ✅
                </span>
            `;
            document.body.appendChild(toast);
            
            setTimeout(() => {
                toast.style.opacity = "0";
                toast.style.transition = "opacity 0.3s";
                setTimeout(() => toast.remove(), 300);
            }, 2500);
            
        } catch (error) {
            console.error("نسخ UID فشل:", error);
            alert("❌ فشل نسخ UID");
        }
    };
}

// ============================
// إضافة أنيميشن fadeInUp
// ============================
const style = document.createElement("style");
style.textContent = `
    @keyframes fadeInUp {
        from {
            opacity: 0;
            transform: translateX(-50%) translateY(20px);
        }
        to {
            opacity: 1;
            transform: translateX(-50%) translateY(0);
        }
    }
`;
document.head.appendChild(style);


/* ==========================
   Profile Elements
========================== */


const infoUserName =
document.getElementById(
"infoUserName"
);



const infoUserEmail =
document.getElementById(
"infoUserEmail"
);



const accountType =
document.getElementById(
"accountType"
);



const joinDate =
document.getElementById(
"joinDate"
);



const lastLogin =
document.getElementById(
"lastLogin"
);

// ==========================
// New Profile Identity UI
// ==========================
const heroDisplayName = document.getElementById("heroDisplayName");
const heroUsername = document.getElementById("heroUsername");
const copyProfileUsernameBtn = document.getElementById("copyProfileUsernameBtn");
const heroBio = document.getElementById("heroBio");
const heroJoinDate = document.getElementById("heroJoinDate");
const heroEditProfileBtn = document.getElementById("heroEditProfileBtn");
const publicProfileActions = document.getElementById("publicProfileActions");
const followProfileBtn = document.getElementById("followProfileBtn");
const messageProfileBtn = document.getElementById("messageProfileBtn");

async function copyProfileUsername(){
    const username=String(heroUsername?.textContent||"").trim();
    if(!username){
        profileToast("لا يوجد اسم مستخدم لنسخه");
        return;
    }

    try{
        if(navigator.clipboard?.writeText){
            try{
                await navigator.clipboard.writeText(username);
                profileToast("تم نسخ اسم المستخدم");
                return;
            }catch(_clipboardError){
                // Fall through to the compatible selection-based copy method.
            }
        }

        const field=document.createElement("textarea");
        field.value=username;
        field.setAttribute("readonly","");
        field.style.position="fixed";
        field.style.opacity="0";
        field.style.pointerEvents="none";
        document.body.appendChild(field);
        field.select();
        const copied=document.execCommand("copy");
        field.remove();
        if(!copied) throw new Error("copy failed");
        profileToast("تم نسخ اسم المستخدم");
    }catch(error){
        profileToast("تعذر نسخ اسم المستخدم تلقائياً");
    }
}
copyProfileUsernameBtn?.addEventListener("click",copyProfileUsername);

// ======================================
// Follow system — server-backed and session-verified
// ======================================
let followStatsTarget = "";
let followStatsState = { followers:0, following:0, is_following:false };
let activePublicProfilePrivacy = {allowFollow:true};
function syncPublicFollowControl(){
    if(!followProfileBtn || !isPublicProfile || isOwnProfile()) return;
    const alreadyFollowing=Boolean(followStatsState.is_following);
    const allowed=activePublicProfilePrivacy.allowFollow!==false;
    followProfileBtn.hidden=false;
    followProfileBtn.disabled=!allowed&&!alreadyFollowing;
    followProfileBtn.setAttribute("aria-disabled",String(followProfileBtn.disabled));
    followProfileBtn.innerHTML=alreadyFollowing
        ? '<span class="material-icons">how_to_reg</span><span>إلغاء المتابعة</span>'
        : allowed
            ? '<span class="material-icons">person_add</span><span>متابعة</span>'
            : '<span class="material-icons">lock</span><span>المتابعة مغلقة</span>';
    followProfileBtn.title=alreadyFollowing?"إلغاء متابعة هذا الحساب":(allowed?"متابعة الحساب":"صاحب الحساب لا يستقبل متابعات جديدة حالياً");
}
let followStatsRow = null;

// عرض هيكل الإحصائيات فور تحميل الصفحة، ثم تعبئته من السيرفر عند توفر الجلسة.
document.addEventListener("DOMContentLoaded",()=>renderFollowStats(),{once:true});

function ensureFollowStatsUI(){
    // استخدم العنصر الموجود في HTML حتى لا يعتمد ظهور الإحصائيات على إنشاء DOM ديناميكي.
    followStatsRow = document.getElementById("profileFollowStats");
    if(!followStatsRow){
        const identity = document.querySelector(".identity-main");
        if(!identity) return null;
        followStatsRow = document.createElement("div");
        followStatsRow.className = "profile-follow-stats";
        followStatsRow.id = "profileFollowStats";
        followStatsRow.dir = "rtl";
        followStatsRow.innerHTML = `
          <button type="button" class="follow-stat-item" data-follow-list="followers" aria-label="عرض المتابعين">
            <span class="material-icons follow-stat-icon" aria-hidden="true">groups</span>
            <strong data-follow-count="followers">0</strong><span data-follow-label="followers">يتابعونك</span>
          </button>
          <button type="button" class="follow-stat-item" data-follow-list="following" aria-label="عرض الحسابات التي أتابعها">
            <span class="material-icons follow-stat-icon" aria-hidden="true">person_add_alt_1</span>
            <strong data-follow-count="following">0</strong><span data-follow-label="following">تتابعهم</span>
          </button>`;
        const actions = document.getElementById("publicProfileActions");
        if(actions && actions.parentElement === identity){
            actions.insertAdjacentElement("afterend", followStatsRow);
        }else{
            identity.appendChild(followStatsRow);
        }
    }

    if(!followStatsRow.dataset.listenersAttached){
        followStatsRow.querySelectorAll("[data-follow-list]").forEach(button=>{
            button.addEventListener("click",()=>{
                const type=button.dataset.followList;
                if(!followStatsTarget) return;
                const url=new URL("/follow.html",window.location.origin);
                url.searchParams.set("uid",followStatsTarget);
                url.searchParams.set("type",type);
                window.location.assign(url.pathname+url.search);
            });
        });
        followStatsRow.dataset.listenersAttached="true";
    }
    return followStatsRow;
}

function renderFollowStats(){
    const row=ensureFollowStatsUI();
    if(!row) return;
    const own = !isPublicProfile || isOwnProfile();
    const followersLabel = row.querySelector('[data-follow-label="followers"]');
    const followingLabel = row.querySelector('[data-follow-label="following"]');
    const followersCount = row.querySelector('[data-follow-count="followers"]');
    const followingCount = row.querySelector('[data-follow-count="following"]');
    if(followersCount) followersCount.textContent=Number(followStatsState.followers||0).toLocaleString("en-US");
    if(followingCount) followingCount.textContent=Number(followStatsState.following||0).toLocaleString("en-US");
    if(followersLabel) followersLabel.textContent=own ? "يتابعونك" : "يتابعونه";
    if(followingLabel) followingLabel.textContent=own ? "تتابعهم" : "يتابعهم";
    row.hidden=!own && activePublicProfilePrivacy.showFollowStats===false;

    if(followProfileBtn){
        followProfileBtn.classList.toggle("is-following",Boolean(followStatsState.is_following));
        followProfileBtn.innerHTML = followStatsState.is_following
          ? '<span class="material-icons">how_to_reg</span><span>تتابعه</span>'
          : '<span class="material-icons">person_add</span><span>متابعة</span>';
        followProfileBtn.setAttribute("aria-pressed",String(Boolean(followStatsState.is_following)));
        followProfileBtn.disabled=own;
        if(own) followProfileBtn.style.display="none";
        else followProfileBtn.style.display="";
        if(!own) syncPublicFollowControl();
    }
}

async function loadFollowStats(uid){
    const target=String(uid||"").trim();
    if(!target) return;
    followStatsTarget=target;
    try{
        const {data:sessionData}=await supabase.auth.getSession();
        const token=sessionData?.session?.access_token;
        const headers={Accept:"application/json"};
        if(token) headers.Authorization=`Bearer ${token}`;
        const response=await fetch(`/api/users/${encodeURIComponent(target)}/follow-stats`,{
            method:"GET",headers,cache:"no-store"
        });
        const payload=await response.json().catch(()=>({}));
        if(!response.ok || payload.success!==true) throw new Error(payload.message||"تعذر تحميل المتابعات");
        if(followStatsTarget!==target) return;
        followStatsState={
            followers:Number(payload.followers||0),
            following:Number(payload.following||0),
            is_following:Boolean(payload.is_following)
        };
        renderFollowStats();
        syncPublicFollowControl();
    }catch(error){
        console.warn("FOLLOW STATS LOAD ERROR:",error.message);
        renderFollowStats();
        syncPublicFollowControl();
    }
}

if(followProfileBtn){
    followProfileBtn.addEventListener("click", async()=>{
        if(!currentUser){
            alert("سجّل الدخول أولاً حتى تتمكن من متابعة الأعضاء.");
            return;
        }
        if(!profileTargetUID || isOwnProfile()) return;
        if(followProfileBtn.disabled) return;
        followProfileBtn.disabled=true;
        try{
            const {data:sessionData,error:sessionError}=await supabase.auth.getSession();
            if(sessionError) throw sessionError;
            const token=sessionData?.session?.access_token;
            if(!token) throw new Error("انتهت الجلسة. سجّل الدخول مجدداً.");
            const response=await fetch(`/api/users/${encodeURIComponent(profileTargetUID)}/follow`,{
                method:"POST",
                headers:{Authorization:`Bearer ${token}`,Accept:"application/json","Content-Type":"application/json"},
                body:"{}"
            });
            const payload=await response.json().catch(()=>({}));
            if(!response.ok || payload.success!==true) throw new Error(payload.message||"تعذرت المتابعة");
            followStatsState={
                followers:Number(payload.followers||0),
                following:followStatsState.following,
                is_following:Boolean(payload.is_following)
            };
            renderFollowStats();
            syncPublicFollowControl();
            window.dispatchEvent(new CustomEvent("wallpaperhub:follow-changed",{
                detail:{userId:profileTargetUID,isFollowing:followStatsState.is_following,followers:followStatsState.followers}
            }));
        }catch(error){
            alert(error.message||"وقع خطأ أثناء المتابعة");
        }finally{
            syncPublicFollowControl();
            if(!isPublicProfile || isOwnProfile()) followProfileBtn.disabled=false;
        }
    });
}

if(messageProfileBtn){
    messageProfileBtn.addEventListener("click",async()=>{
        const target=String(profileTargetUID||"").trim();
        if(!currentUser){profileToast("سجّل الدخول أولاً لإرسال رسالة");return;}
        if(!target||target===String(currentUser.id)){profileToast("هذا ملفك الشخصي");return;}
        messageProfileBtn.disabled=true;
        try{
            const response=await fetch("/api/community/private/conversations",{method:"POST",headers:await profileHeaders(),body:JSON.stringify({userId:target})});
            const payload=await response.json().catch(()=>({}));
            if(!response.ok||!payload?.success||!payload?.conversation?.id)throw new Error(payload.message||"تعذر فتح المحادثة");
            const url=new URL("/community.html",window.location.origin);
            url.searchParams.set("privateConversation",String(payload.conversation.id));
            window.location.assign(url.pathname+url.search);
        }catch(error){profileToast(error.message||"تعذر فتح المحادثة");}
        finally{messageProfileBtn.disabled=false;}
    });
}


function getHeroUsername(name, user, profileData = null){
    const metadata = user?.user_metadata || {};
    const username =
        profileData?.username ||
        metadata.username ||
        metadata.user_name ||
        localStorage.getItem("username") ||
        "";

    if(String(username).trim()){
        return "@" + String(username).trim().replace(/^@+/, "");
    }

    const fallback = String(name || "user").trim()
        .toLowerCase()
        .replace(/\s+/g, "");
    return "@" + (fallback || "user");
}

function getHeroBio(user){
    const metadata = user?.user_metadata || {};
    return String(
        metadata.bio ||
        localStorage.getItem("profileBio") ||
        "مصمم خلفيات ومحب للتصميم ✨"
    ).trim();
}

let currentVerifiedStatus = false;

function normalizeVerified(value){
    return value === true ||
        value === 1 ||
        value === "1" ||
        String(value || "").trim().toLowerCase() === "true";
}

async function loadVerifiedStatus(uid, knownValue = undefined){
    const targetUID = String(uid || "").trim();

    if(!targetUID){
        currentVerifiedStatus = false;
        renderVerifiedBadge(false);
        return false;
    }

    // المصدر الموثوق الأول: API السيرفر.
    // السيرفر يقرأ user_profile_sync بصلاحياته، لذلك لا نعتمد
    // على RLS الخاص بمتصفح المستخدم.
    try{
        const response = await fetch(
            `/api/users/${encodeURIComponent(targetUID)}/profile`,
            {
                method:"GET",
                cache:"no-store",
                headers:{ "Accept":"application/json" }
            }
        );

        if(response.ok){
            const payload = await response.json();
            if(payload?.success && payload?.user){
                currentVerifiedStatus = normalizeVerified(payload.user.is_verified);
                renderVerifiedBadge(currentVerifiedStatus);
                return currentVerifiedStatus;
            }
        }
    }catch(error){
        console.warn("PROFILE VERIFICATION SERVER LOAD:", error.message);
    }

    // نستخدم القيمة القادمة من المصدر العام كاحتياط.
    if(knownValue !== undefined && knownValue !== null){
        currentVerifiedStatus = normalizeVerified(knownValue);
        renderVerifiedBadge(currentVerifiedStatus);
        return currentVerifiedStatus;
    }

    // احتياط أخير فقط إذا تعذر السيرفر.
    try{
        const { data, error } = await supabase
            .from("user_profile_sync")
            .select("is_verified")
            .eq("user_id", targetUID)
            .maybeSingle();

        if(error) throw error;

        currentVerifiedStatus = normalizeVerified(data?.is_verified);
    }catch(error){
        currentVerifiedStatus = false;
        console.warn("PROFILE VERIFICATION SUPABASE FALLBACK:", error.message);
    }

    renderVerifiedBadge(currentVerifiedStatus);
    return currentVerifiedStatus;
}

function renderVerifiedBadge(value){
    const verifiedBadge = document.getElementById("verifiedBadge");
    if(!verifiedBadge) return;

    const visible = normalizeVerified(value);

    // profile.html has style="display:none" on the badge by default.
    // hidden alone does not override an inline display:none.
    verifiedBadge.hidden = !visible;
    verifiedBadge.style.display = visible ? "inline-flex" : "none";
    verifiedBadge.setAttribute("aria-hidden", visible ? "false" : "true");
}

function updateHeroIdentity(user, name, profileData = null){
    const displayName = String(
        profileData?.full_name ||
        name ||
        "زائر"
    ).trim();

    renderVerifiedBadge(
        profileData?.is_verified !== undefined
            ? profileData.is_verified
            : currentVerifiedStatus
    );

    if(heroDisplayName) heroDisplayName.textContent = displayName;
    if(heroUsername) heroUsername.textContent = getHeroUsername(displayName, user, profileData);

    if(heroBio){
        heroBio.textContent = String(
            profileData?.bio ||
            getHeroBio(user)
        ).trim();
    }

    if(heroJoinDate){
        const savedJoinDate =
            profileData?.join_date ||
            localStorage.getItem("joinDate");

        heroJoinDate.textContent =
            savedJoinDate ||
            (user?.created_at
                ? new Date(user.created_at).toLocaleDateString("ar-MA", {
                    year:"numeric",
                    month:"long"
                })
                : "-");
    }
}

// رصيد النقاط الحقيقي يُقرأ من API بعد التحقق من جلسة Supabase؛ لا نستخدم قيمة تجريبية.
async function refreshProfilePoints(){
    const valueEl = document.getElementById("profilePointsValue");
    const button = document.getElementById("profilePointsBtn");
    if(!valueEl || !button) return;
    if(isPublicProfile && !isOwnProfile()){
        button.style.display = "none";
        return;
    }
    button.style.display = "flex";
    valueEl.textContent = "…";
    try{
        const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
        if(sessionError) throw sessionError;
        const token = sessionData?.session?.access_token;
        if(!token){ valueEl.textContent = "0.0"; return; }
        const response = await fetch("/api/points/me", {
            method:"GET", cache:"no-store",
            headers:{ Authorization:`Bearer ${token}`, Accept:"application/json" }
        });
        const payload = await response.json().catch(() => ({}));
        if(!response.ok || payload?.success !== true) throw new Error(payload?.message || "تعذر تحميل النقاط");
        const total = Number(payload.total);
        if(!Number.isFinite(total) || total < 0) throw new Error("رصيد غير صالح");
        valueEl.textContent = total.toLocaleString("en-US", {minimumFractionDigits:1, maximumFractionDigits:1});
    }catch(error){
        console.warn("PROFILE POINTS LOAD ERROR:", error?.message || error);
        valueEl.textContent = currentUser ? "—" : "0.0";
    }
}

if(heroEditProfileBtn){
    heroEditProfileBtn.onclick = () => {
        if(!isOwnProfile()){
            hideOwnerEditControls();
            return;
        }

        const modal = document.getElementById("editModal");
        const nameInput = document.getElementById("editName");
        const bioInput = document.getElementById("editBio");

        if(modal) modal.classList.add("show");

        if(nameInput){
            nameInput.value = String(
                localStorage.getItem("userName") ||
                heroDisplayName?.textContent ||
                ""
            ).trim();
        }

        if(bioInput){
            bioInput.value = String(
                localStorage.getItem("profileBio") || ""
            ).slice(0, 40);
            bioInput.maxLength = 40;
        }
    };
}









/* ==========================
   Load User Data
========================== */


function loadUserData(){

    // عند فتح بروفايل مستخدم آخر، ممنوع تحميل بيانات الزائر
    // من localStorage لأنها كانت تستبدل بروفايل صاحب UID الموجود في الرابط.
    if (isPublicProfile && !isOwnProfile()) {
        return;
    }
    // بلا جلسة دخول: لا نرسم بيانات محفوظة في المتصفح أبداً (سبب بقاء
    // الاسم والصورة والغلاف بعد تسجيل الخروج)، بل نعرض بروفايل زائر نظيف.
    let hasSession=false;
    try{ hasSession=Boolean(localStorage.getItem("sb-etuayfsoldimixslaqxx-auth-token")); }catch(_e){}
    if(!hasSession && !currentUser){ resetGuestProfile(); return; }

const name =

localStorage.getItem(
"userName"
)
||
"زائر";




const email =

localStorage.getItem(
"userEmail"
)
||
"غير مسجل";




const avatar =

localStorage.getItem(
"userAvatar"
);

const cover =
localStorage.getItem(
"userCover"
);







if(userName)

userName.textContent =
name;




if(userEmail)

userEmail.textContent =
email;





if(userAvatar)

setAvatarSource(avatar);

if(coverImage && cover)

coverImage.src = cover;







if(infoUserName)

infoUserName.textContent =
name;





if(infoUserEmail)

infoUserEmail.textContent =
email;







if(email !== "غير مسجل"){


if(accountType)

accountType.textContent =
"حساب Google";


}else{


if(accountType)

accountType.textContent =
"زائر";


}






let join =

localStorage.getItem(
"joinDate"
);





if(joinDate)

joinDate.textContent =
join ||
"-";





if(lastLogin)

lastLogin.textContent =
new Date()
.toLocaleString(
"ar-MA"
);

// الهوية والعدّادات من الكاش فوراً، بلا انتظار أي طلب شبكة.
updateHeroIdentity(currentUser, name, {
    full_name:name,
    username:localStorage.getItem("username") || "",
    bio:localStorage.getItem("profileBio") || "",
    join_date:join || ""
});
paintCachedProfile(String(currentUser?.id || localStorage.getItem("userId") || localStorage.getItem("uid") || ""));

}

/* ===================================================
   Wallpapers + Statistics
   Part 3/4
=================================================== */


/* ==========================
   API
========================== */


const API =
"/api/wallpapers";



let wallpapers = [];







/* ==========================
   Containers
========================== */


const ownWallpapersContainer = document.getElementById("ownWallpapers");

const downloadedContainer =
document.getElementById(
"downloadedWallpapers"
);



const likedContainer =
document.getElementById(
"likedWallpapers"
);



const viewedContainer =
document.getElementById(
"viewedWallpapers"
);






const downloadCount =
document.getElementById(
"downloadCount"
);



const likeCount =
document.getElementById(
"likeCount"
);



const viewCount =
document.getElementById(
"viewCount"
);








/* ==========================
   Local Data
========================== */


function getList(key){
    try{
        const raw = JSON.parse(localStorage.getItem(key) || "[]");
        const localList=Array.isArray(raw)?raw:[];
        const cloudKey=key==="favorites"?"favorites":key==="downloads"?"downloads":key==="views"?"views":null;
        const cloudList=cloudKey&&window.WallpaperHubCloudActivity?.[cloudKey]
            ? window.WallpaperHubCloudActivity[cloudKey] : [];
        const source=(["downloads","views"].includes(key)&&!profileKeepsLocalActivity())
            ? [...cloudList] : [...localList,...cloudList];

        return normalizeActionList(source)
            .map(item => {
                if(item && typeof item === "object"){
                    return item.id ?? item.wallpaperId ?? item.wallpaper_id ?? item.wallId ?? null;
                }
                return item;
            })
            .filter(id => id !== null && id !== undefined && String(id).trim() !== "")
            .map(id => String(id));
    }catch(error){
        console.warn("PROFILE LIST READ ERROR:", key, error);
        return [];
    }
}








async function getActualLikedIds(){
    // كل عمليات قراءة الإعجابات تمر عبر server.js؛ لا قراءة مباشرة من العميل.
    if(!currentUser?.id) return [];

    try{
        const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
        if(sessionError) throw sessionError;
        const token = sessionData?.session?.access_token;
        if(!token) throw new Error("جلسة تسجيل الدخول غير متاحة");

        const response = await fetch("/api/wallpapers/liked-ids", {
            method: "GET",
            headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
            cache: "no-store"
        });
        const payload = await response.json().catch(() => ({}));
        if(!response.ok || payload?.success !== true){
            throw new Error(payload?.message || `تعذر تحميل الإعجابات (${response.status})`);
        }

        const ids = normalizeActionList(
            (Array.isArray(payload.ids) ? payload.ids : [])
                .filter(id => id !== null && id !== undefined && String(id).trim() !== "")
        );

        // تنظيف مفاتيح الإعجابات القديمة فقط؛ لا نعتمد عليها في القراءة أو الحفظ.
        try {
            localStorage.removeItem("likes");
            localStorage.removeItem("likedWallpapers");
        } catch(storageError) {
            console.warn("OLD LOCAL LIKES CLEANUP:", storageError);
        }
        return ids;
    }catch(error){
        console.error("PROFILE LIKES LOAD ERROR:", error);
        // null تعني أن الطلب فشل، وليست صفراً.
        return null;
    }
}

/**
 * تحديث إحصائية الإعجابات بشكل مستقل عن تحميل الخلفيات والمحفوظات والتنزيلات.
 * يُستدعى عند تسجيل الدخول وعند تغيّر الإعجابات.
 */
let likesRefreshSequence=0;
async function refreshLikeStats(){
 const sequence=++likesRefreshSequence;
 if(!currentUser?.id){if(likedContainer)renderWalls(likedContainer,[]);return;}
 const ids=await getActualLikedIds();
 if(sequence!==likesRefreshSequence||!Array.isArray(ids))return;
 if(likedContainer)renderWalls(likedContainer,ids);
}
// Personal liked items stay separate from likes received by this member's wallpapers.
void refreshLikeStats();

async function getActualDownloadIds(){
    // جلب التحميلات من كلا المفتاحين المحليين لضمان عدم ضياع أي بيانات
    const localDownloads = getList("downloads");
    const localDownloadedWalls = normalizeActionList([
        ...getList("downloads-wallpapers"),
        ...getList("downloadedWallpapers")
    ]);
    const combinedLocal = normalizeActionList([...localDownloads, ...localDownloadedWalls]);

    // إذا لم يكن المستخدم مسجلاً للدخول، نعيد البيانات المحلية مباشرة
    if(!currentUser?.id) {
        return combinedLocal;
    }

    try{
        const { data: cloud, error } = await supabase
            .from(USER_SYNC_TABLE)
            .select("user_id,full_name,username,avatar_url,cover_url,bio,join_date,favorite_ids,download_ids,view_ids")
            .eq("user_id", currentUser.id)
            .maybeSingle();

        if(error) throw error;

        const cloudIds = normalizeActionList(cloud?.download_ids);
        const finalIds = normalizeActionList([...cloudIds, ...combinedLocal]);
        window.WallpaperHubCloudActivity=window.WallpaperHubCloudActivity||{favorites:[],downloads:[],views:[]};
        window.WallpaperHubCloudActivity.downloads=finalIds;

        // تحديث التخزين المحلي بالنتيجة المدمجة
        if(profileKeepsLocalActivity()){
            localStorage.setItem("downloads", JSON.stringify(finalIds));
        }

        // مزامنة السحابة إذا كان هناك نقص في المعرفات
        if(finalIds.length !== cloudIds.length){
            const merged = mergeSyncData(cloud, getLocalSyncData());
            merged.download_ids = finalIds;
            await saveCloudUserData(currentUser, merged);
        }

        return finalIds;
    }catch(error){
        console.warn("PROFILE DOWNLOADS LOAD ERROR:", error);
        return combinedLocal;
    }
}


async function getActualFavoriteIds(){
    if(!currentUser?.id) return getList("favorites");
    try{
        const { data, error } = await supabase
            .from("favorites")
            .select("wallpaper_id")
            .eq("user_id", currentUser.id);
        if(error) throw error;
        const ids = [...new Set((data || []).map(row => row?.wallpaper_id)
            .filter(id => id !== null && id !== undefined && String(id).trim() !== "")
            .map(String))];
        localStorage.setItem("favorites", JSON.stringify(ids));
        return ids;
    }catch(error){
        console.warn("PROFILE FAVORITES LOAD ERROR:", error);
        return getList("favorites");
    }
}

async function syncLocalFavoritesToCloud(){
    if(!currentUser?.id) return;
    try{
        const local = getList("favorites");
        if(!local.length) return;
        const rows = local.map(id => ({user_id:currentUser.id, wallpaper_id:Number(id)}))
            .filter(row => Number.isFinite(row.wallpaper_id));
        if(!rows.length) return;
        const {error} = await supabase.from("favorites")
            .upsert(rows, {onConflict:"user_id,wallpaper_id", ignoreDuplicates:true});
        if(error) throw error;
    }catch(error){
        console.warn("PROFILE FAVORITES SYNC ERROR:", error);
    }
}

function clearUserStats(){


localStorage.removeItem(
"downloads"
);


localStorage.removeItem(
"favorites"
);


localStorage.removeItem(
"views"
);


}








/* ==========================
   Wallpaper count
========================== */

function updateWallpaperCount(count){
    const value = Number.isFinite(Number(count)) ? Number(count) : 0;

    const countEl = document.getElementById("wallpaperCount");
    if(countEl) countEl.textContent = value;

    const headingEl = document.getElementById("wallpaperHeadingCount");
    if(headingEl) headingEl.textContent = value;
}



let ownedProfileStatsSequence=0;
async function refreshOwnedProfileStats(uid=String(currentUser?.id||"")){
 const targetUID=String(uid||"").trim(),sequence=++ownedProfileStatsSequence,ids=["downloadCount","likeCount","viewCount"];
 if(!targetUID){ids.forEach(id=>{const el=document.getElementById(id);if(el)el.textContent="0";});return null;}
 ids.forEach(id=>{const el=document.getElementById(id);if(el)el.textContent="…";});
 try{
  const {data:sessionData}=await supabase.auth.getSession(),headers={Accept:"application/json"};
  if(sessionData?.session?.access_token)headers.Authorization="Bearer "+sessionData.session.access_token;
  const response=await fetch("/api/users/"+encodeURIComponent(targetUID)+"/statistics",{method:"GET",headers,cache:"no-store"});
  const payload=await response.json().catch(()=>({}));
  if(!response.ok||payload?.success!==true||payload?.visible===false||!payload?.stats)throw new Error(payload?.message||"تعذر تحميل إحصائيات صاحب الخلفيات");
  if(sequence!==ownedProfileStatsSequence||String(currentUser?.id||"")!==targetUID)return null;
  const s=payload.stats,values={downloadCount:Number(s.total_downloads)||0,likeCount:Number(s.total_likes)||0,viewCount:Number(s.total_views)||0};
  Object.entries(values).forEach(([id,value])=>{const el=document.getElementById(id);if(el)el.textContent=new Intl.NumberFormat("ar").format(value);});
  return s;
 }catch(error){
  if(sequence===ownedProfileStatsSequence&&String(currentUser?.id||"")===targetUID)ids.forEach(id=>{const el=document.getElementById(id);if(el)el.textContent="—";});
  console.warn("OWNED PROFILE STATISTICS LOAD ERROR:",error?.message||error);return null;
 }
}

/* ==========================
   Load Wallpapers
========================== */


let loadWallpapersPromise=null;
async function loadWallpapers(){
    if(loadWallpapersPromise) return loadWallpapersPromise;
    loadWallpapersPromise=(async()=>{
    try{
        const res = await fetch(API, { cache: "no-store" });
        if(!res.ok) throw new Error(`WALLPAPERS API ${res.status}`);
        const payload = await res.json();
        wallpapers = Array.isArray(payload) ? payload : [];
    }catch(error){
        console.warn("WALLPAPERS LIST LOAD ERROR:", error);
        wallpapers = [];
    }finally{
        await renderProfile();
        if(currentUser?.id&&!isPublicProfile)await loadProfileBooks(String(currentUser.id));
        loadWallpapersPromise=null;
    }
    })();
    return loadWallpapersPromise;
}


/* ==========================
   Render Statistics
========================== */

async function renderProfile() {
    // كل إحصائية تُحمّل بشكل مستقل حتى لا يؤدي فشل جدول واحد
    // (مثل favorites أو likes) إلى توقف بقية الإحصائيات.
    const results = await Promise.allSettled([
        getActualDownloadIds(),
        getActualFavoriteIds(),
        Promise.resolve(getList("views")),
        getActualLikedIds()
    ]);

    const downloads = results[0].status === "fulfilled"
        ? results[0].value : getList("downloads");

    const saved = results[1].status === "fulfilled"
        ? results[1].value : getList("favorites");

    const views = results[2].status === "fulfilled"
        ? results[2].value : getList("views");

    const likesLoaded = results[3].status === "fulfilled" && Array.isArray(results[3].value);
    const likes = likesLoaded ? results[3].value : [];

    const ownUID = String(currentUser?.id || "").trim();
    const ownWalls = ownUID
        ? wallpapers.filter(w => {
            const owner = String(
                w.ownerUID || w.userId || w.user_id || w.owner_id || ""
            ).trim();
            return owner === ownUID;
        })
        : [];

    // يدعم أي نسخة من profile.html تستخدم أحد هذين المعرفين.
    const favoriteCountEl =
        document.getElementById("favoriteCount") ||
        document.getElementById("favoritesCount");
    if(favoriteCountEl) favoriteCountEl.textContent = saved.length;

    updateWallpaperCount(ownWalls.length);
    void refreshOwnedProfileStats(ownUID);

    renderWalls(ownWallpapersContainer, ownWalls.map(w => w.id));
    renderWalls(downloadedContainer, downloads);
    renderWalls(likedContainer, likes);

    // لا نخلط المحفوظات مع الإعجابات: favorites مخصص للمحفوظات فقط.
    // لا نستخدم حاوية الإعجابات كبديل للمفضلة؛ وإلا ستستبدل إحدى القائمتين الأخرى.
    const savedContainer =
        document.getElementById("favoriteWallpapers") ||
        document.getElementById("favoritesWallpapers");

    if(savedContainer) renderWalls(savedContainer, saved);

    renderWalls(viewedContainer, views);
}

/* ==========================
   Update User Stats (after download/like/view)
========================== */

async function updateUserStats() {
    const results = await Promise.allSettled([
        getActualDownloadIds(),
        getActualFavoriteIds(),
        Promise.resolve(getList("views")),
        getActualLikedIds()
    ]);

    const downloads = results[0].status === "fulfilled"
        ? results[0].value : getList("downloads");

    const saved = results[1].status === "fulfilled"
        ? results[1].value : getList("favorites");

    const views = results[2].status === "fulfilled"
        ? results[2].value : getList("views");

    const likesLoaded = results[3].status === "fulfilled" && Array.isArray(results[3].value);
    const likes = likesLoaded ? results[3].value : [];

    const favoriteEl =
        document.getElementById("favoriteCount") ||
        document.getElementById("favoritesCount");
    if(favoriteEl) favoriteEl.textContent = saved.length;

    const ownUID = String(currentUser?.id || "").trim();
    const ownWalls = ownUID
        ? wallpapers.filter(w =>
            String(w.ownerUID || w.userId || w.user_id || w.owner_id || "").trim() === ownUID
        )
        : [];

    updateWallpaperCount(ownWalls.length);
    void refreshOwnedProfileStats(ownUID);
}

/* ==========================
   Sync User Stats (Global)
========================== */

window.syncUserStats = function(type, id) {
    if(id === null || id === undefined || String(id).trim() === "") return;

    const actionType = String(type).toLowerCase();

    // الإعجابات تُدار حصراً عبر API وجدول likes في Supabase.
    // تجاهل أي نداء قديم يحاول تسجيل الإعجاب محلياً.
    if(actionType === "like" || actionType === "likes" || actionType === "likedwallpapers"){
        try {
            localStorage.removeItem("likes");
            localStorage.removeItem("likedWallpapers");
        } catch (error) {
            console.warn("OLD LOCAL LIKES CLEANUP:", error);
        }
        void refreshLikeStats();
        updateUserStats();
        renderProfile();
        return;
    }

    const allowed = {
        favorite: "favorites",
        favorites: "favorites",
        download: "downloads",
        downloads: "downloads",
        view: "views",
        views: "views"
    };

    const key = allowed[actionType] || String(type);
    const list = getList(key);
    const value = String(id);
    const keepLocal = !["downloads","views"].includes(key) || profileKeepsLocalActivity();

    if(keepLocal && !list.includes(value)){
        list.push(value);
        localStorage.setItem(key, JSON.stringify(list));
    }

    updateUserStats();
    renderProfile();
    syncCloudAction(key, value);
    window.dispatchEvent(new CustomEvent("wallpaperStatsChanged", {
        detail:{ type:key, id:value }
    }));
};

/* ==========================
   Render Cards
========================== */
function profileIsGifMedia(wallpaper){
    if(!wallpaper) return false;
    const type = String(wallpaper.type || "").toLowerCase();
    if(type === "gif") return true;
    return String(wallpaper.image || "").toLowerCase().includes(".gif");
}

function renderWalls(container, ids){
    if(!container) return;
    container.innerHTML = "";

    // تطهير المعرفات وتوحيدها لمنع أي تضارب
    const cleanIds = normalizeActionList(ids);

    if(cleanIds.length === 0){
        container.innerHTML = `
            <div class="empty-profile">
                لا توجد خلفيات حاليا
            </div>
        `;
        return;
    }

    cleanIds.forEach(id => {
        // البحث بجميع الاحتمالات الممكنة لمُعرف الخلفية (id أو wallpaper_id أو wall_id)
        const wall = wallpapers.find(item => {
            const itemId = String(
                item.id ?? item.wallpaperId ?? item.wallpaper_id ?? item.wallId ?? ""
            ).trim();
            return itemId === String(id).trim();
        });

        if(!wall) return;

        const card = document.createElement("div");
        card.className = "profile-wall-card";

        const image = document.createElement("img");
        image.alt = String(wall.title || wall.name || "خلفية");
        image.loading = "lazy";
        image.referrerPolicy = "no-referrer";
        const profileImageSource=String(
            profileIsGifMedia(wall) ? wall.image : (wall.thumbnail || wall.image || "")
        );
        image.src = window.WallpaperHubSettings?.optimizeImageUrl(profileImageSource) || profileImageSource;
        image.onerror = () => {
            image.onerror = null;
            image.removeAttribute("src");
            image.alt = "تعذر تحميل الخلفية";
        };
        card.appendChild(image);

        card.setAttribute("role", "link");
        card.setAttribute("tabindex", "0");
        const finalId = wall.id ?? wall.wallpaperId ?? wall.wallpaper_id ?? wall.wallId ?? id;
        const openWallpaper = () => {
            location.href = "wallpaper.html?id=" + encodeURIComponent(String(finalId));
        };
        card.addEventListener("click", openWallpaper);
        card.addEventListener("keydown", event => {
            if(event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                openWallpaper();
            }
        });

        container.appendChild(card);
    });

    // إذا لم تطابق أي معرفات خلفية موجودة، لا تترك القسم فارغًا.
    if(!container.children.length){
        container.innerHTML = '<div class="empty-profile">لا توجد خلفيات حاليا</div>';
    }
}


/* ===================================================
   Edit Profile + Start
   Part 4/4
=================================================== */


/* ==========================
   Edit Elements
========================== */


const editProfileBtn =
document.getElementById("editProfileBtn") ||
document.getElementById("heroEditProfileBtn");


const editModal =
document.getElementById(
"editModal"
);


const closeEditBtn =
document.getElementById(
"closeEditBtn"
);


const saveProfileBtn =
document.getElementById(
"saveProfileBtn"
);


const editName =
document.getElementById(
"editName"
);

const editBio =
document.getElementById(
"editBio"
);

const editBioCount =
document.getElementById("editBioCount");

if(editBio && editBioCount){
    editBio.addEventListener("input", ()=>{
        editBioCount.textContent = Array.from(editBio.value || "").length;
    });
}


const avatarInput =
document.getElementById(
"avatarInput"
);


const coverInput =
document.getElementById(
"coverInput"
);

const modalChangeCoverBtn =
document.getElementById("modalChangeCoverBtn");

const editCoverPreview =
document.getElementById("editCoverPreview");




const modalChangeAvatarBtn =
document.getElementById(
"modalChangeAvatarBtn"
);

const editAvatarPreview =
document.getElementById(
"editAvatarPreview"
);

const profileMediaPicker=document.getElementById("profileMediaPicker");
const mediaPickerGrid=document.getElementById("mediaPickerGrid");
const mediaPickerTitle=document.getElementById("mediaPickerTitle");
let mediaPickerType="avatar";
let mediaPickerBadgesRefreshing=false;
function closeMediaPicker(){
    if(profileMediaPicker){profileMediaPicker.hidden=true;profileMediaPicker.setAttribute("aria-hidden","true");}
    document.body.classList.remove("profile-overlay-open");
    mediaPickerBadgesRefreshing=false;
}
function openMediaPicker(type){
    if(!isOwnProfile()||!profileMediaPicker||!mediaPickerGrid) return;
    mediaPickerType=type==="cover"?"cover":"avatar";
    const isCover=mediaPickerType==="cover";
    if(mediaPickerTitle) mediaPickerTitle.textContent=isCover?"اختر غلاف الحساب":"اختر صورة الحساب";
    mediaPickerGrid.className="media-picker-grid "+(isCover?"cover-grid":"avatar-grid");
    mediaPickerGrid.innerHTML="";
    const upload=document.createElement("button");
    upload.type="button";upload.className="media-picker-tile media-picker-upload";
    upload.innerHTML='<span class="material-icons">add_a_photo</span><span>إضافة صورة</span>';
    upload.onclick=()=>{closeMediaPicker();(isCover?coverInput:avatarInput)?.click();};
    mediaPickerGrid.appendChild(upload);
    if(!isCover){
        const earned=(typeof profileMedals!=="undefined"?profileMedals:[])
            .filter(m=>typeof ownedProfileMedals!=="undefined"&&ownedProfileMedals.has(String(m.key)))
            .sort((a,b)=>String(ownedProfileMedals.get(String(b.key))?.awarded_at||"").localeCompare(String(ownedProfileMedals.get(String(a.key))?.awarded_at||"")))
            .slice(0,4);
        for(let slot=0;slot<4;slot++){
            const medal=earned[slot];
            const tile=document.createElement("button");
            tile.type="button";
            tile.className="media-picker-tile media-picker-badge"+(medal?"":" locked");
            tile.disabled=!medal;
            tile.setAttribute("aria-label",medal?("استعمال شارة "+medal.title+" كصورة حساب"):"شارة غير مكتسبة بعد");
            tile.innerHTML=medal
                ? '<span class="material-icons">'+String(medal.icon||"workspace_premium").replace(/[^a-z_]/g,"")+'</span><small></small>'
                : '<span class="material-icons">lock</span><small>شارة مقفلة</small>';
            if(medal){
                tile.querySelector("small").textContent=medal.title;
                tile.onclick=async()=>{
                    tile.disabled=true;
                    try{
                        const result=await saveProfilePreset("avatar",String(medal.key));
                        const saved=result.imageUrl;
                        setAvatarSource(saved);
                        if(editAvatarPreview)editAvatarPreview.src=saved;
                        localStorage.setItem("userAvatar",saved);
                        closeMediaPicker();
                    }catch(error){alert(error.message||"تعذر استعمال الشارة.");tile.disabled=false;}
                };
            }
            mediaPickerGrid.appendChild(tile);
        }
        const label=document.createElement("div");
        label.className="media-picker-section";
        label.textContent="أفاتارات متنوعة";
        mediaPickerGrid.appendChild(label);
        if(typeof loadProfileMedals==="function"&&currentUser?.id&&earned.length<4&&!mediaPickerBadgesRefreshing){
            mediaPickerBadgesRefreshing=true;
            loadProfileMedals(currentUser.id).then(()=>{
                if(profileMediaPicker&&!profileMediaPicker.hidden&&mediaPickerType==="avatar")openMediaPicker("avatar");
            }).catch(()=>{});
        }
    }
    const count=30;
    const current=isCover?(coverImage?.getAttribute("src")||""):(userAvatar?.getAttribute("src")||"");
    for(let i=1;i<=count;i++){
        const id=String(i).padStart(2,"0");
        const src=isCover?`assets/profile-covers/cover-${id}.svg`:`assets/profile-avatars/avatar-${id}.svg`;
        const tile=document.createElement("button");
        tile.type="button";tile.className="media-picker-tile"+(current.endsWith(src)?" selected":"");
        tile.setAttribute("aria-label",(isCover?"غلاف ":"أفاتار ")+i);
        const img=document.createElement("img");img.src=src;img.alt="";img.loading="lazy";tile.appendChild(img);
        tile.onclick=async()=>{
            if(!currentUser?.id){alert("سجّل الدخول أولاً.");return;}
            tile.disabled=true;
            try{
                const result=await saveProfilePreset(mediaPickerType,i);
                const saved=result.imageUrl||src;
                if(isCover){
                    addCoverToHistory(saved);
                    if(editCoverPreview)editCoverPreview.src=saved;
                    if(coverImage)coverImage.src=saved;
                    localStorage.setItem("userCover",saved);
                    await persistCoverHistory();
                }else{
                    setAvatarSource(saved);
                    if(editAvatarPreview)editAvatarPreview.src=saved;
                    localStorage.setItem("userAvatar",saved);
                }
                closeMediaPicker();
            }catch(error){console.error("PROFILE PRESET:",error);alert(error.message||"تعذر حفظ الصورة.");tile.disabled=false;}
        };
        mediaPickerGrid.appendChild(tile);
    }
    profileMediaPicker.hidden=false;profileMediaPicker.setAttribute("aria-hidden","false");
    document.body.classList.add("profile-overlay-open");
}
document.querySelectorAll("[data-close-media-picker]").forEach(btn=>btn.addEventListener("click",closeMediaPicker));
if(modalChangeAvatarBtn) modalChangeAvatarBtn.onclick=()=>openMediaPicker("avatar");
if(editAvatarPreview) editAvatarPreview.addEventListener("click",()=>openMediaPicker("avatar"));
if(userAvatar) userAvatar.addEventListener("click",()=>{if(isOwnProfile())openMediaPicker("avatar");});
if(modalChangeCoverBtn) modalChangeCoverBtn.onclick=()=>openMediaPicker("cover");
if(editCoverPreview) editCoverPreview.addEventListener("click",()=>openMediaPicker("cover"));






/* ==========================
   Open Edit
========================== */


if(editProfileBtn){


editProfileBtn.onclick = ()=>{

if(!isOwnProfile()){
    hideOwnerEditControls();
    return;
}
showOwnerEditControls();

if(editModal){
    editModal.classList.add("show");
    editModal.setAttribute("aria-hidden", "false");
}



if(editName)

editName.value =
(heroDisplayName?.textContent || infoUserName?.textContent || "");

const editUsername=document.getElementById("editUsername");
if(editUsername) editUsername.value=String(heroUsername?.textContent||localStorage.getItem("username")||"@user").trim();
if(editBio){
    editBio.value =
        String(localStorage.getItem("profileBio") || "").slice(0, 40);
    editBio.maxLength = 40;
}

if(editAvatarPreview && userAvatar){
    editAvatarPreview.src = userAvatar.src || "assets/images/user.png";
}

fillEditSocialLinks(getLocalSocialLinks());

if(editCoverPreview && coverImage){
    editCoverPreview.src =
        coverImage.src ||
        localStorage.getItem("userCover") ||
        DEFAULT_PROFILE_COVER;
}

const editBioCount = document.getElementById("editBioCount");
if(editBioCount && editBio){
    editBioCount.textContent = Array.from(editBio.value || "").length;
}



};


}








/* ==========================
   Close Edit
========================== */


if(closeEditBtn){
    closeEditBtn.onclick = ()=>{
        if(editModal){
            editModal.classList.remove("show");
            editModal.setAttribute("aria-hidden", "true");
        }
    };
}

const closeEditSecondaryBtn =
document.getElementById("closeEditSecondaryBtn");

if(closeEditSecondaryBtn){
    closeEditSecondaryBtn.onclick = ()=>{
        if(editModal){
            editModal.classList.remove("show");
            editModal.setAttribute("aria-hidden", "true");
        }
    };
}








/* ==========================
   Save Name
========================== */


if(saveProfileBtn){


saveProfileBtn.onclick = async ()=>{

if(!isOwnProfile()){
    if(editModal) editModal.classList.remove("show");
    return;
}

const name =
editName?.value.trim() || "";

const bio =
Array.from(String(editBio?.value || "").trim())
    .slice(0, 40)
    .join("");

if(name){

    localStorage.setItem(
        "userName",
        name
    );

}

localStorage.setItem(
    "profileBio",
    bio
);

const socialLinks = readEditSocialLinks();
setLocalSocialLinks(socialLinks);
renderProfileSocialLinks(socialLinks);

if(currentUser){
    try{
        const {data:sessionData}=await supabase.auth.getSession();
        const token=sessionData?.session?.access_token;
        const response=await fetch("/api/user/profile",{method:"PUT",headers:{"Content-Type":"application/json","Accept":"application/json","Authorization":"Bearer "+token},body:JSON.stringify({full_name:name,bio,social_links:socialLinks}),cache:"no-store"});
        const result=await response.json().catch(()=>({}));
        if(!response.ok||result.success!==true) throw new Error(result.message||"تعذر حفظ التعديلات.");
        if(result.username){
            localStorage.setItem("username",result.username);
            if(heroUsername) heroUsername.textContent="@"+String(result.username).replace(/^@+/,"");
            const locked=document.getElementById("editUsername");
            if(locked) locked.value="@"+String(result.username).replace(/^@+/,"");
        }
    }catch(error){console.error("PROFILE SAVE:",error);alert(error.message||"تعذر حفظ التعديلات.");return;}
}

if(userName && name)
    userName.textContent = name;

if(infoUserName && name)
    infoUserName.textContent = name;

if(heroDisplayName && name)
    heroDisplayName.textContent = name;

if(heroBio)
    heroBio.textContent =
        bio || "مصمم خلفيات ومحب للتصميم ✨";



if(editModal)

editModal.classList.remove(
"show"
);



};


}








/* ==========================
   Image Reader
========================== */


function readImage(file, callback){
    if(!file) return;

    if(!file.type || !file.type.startsWith("image/")){
        alert("يرجى اختيار ملف صورة صالح.");
        return;
    }

    // Data URLs تُخزّن في localStorage؛ حدّ الحجم يمنع امتلاء التخزين.
    const MAX_IMAGE_SIZE = 2 * 1024 * 1024;
    if(file.size > MAX_IMAGE_SIZE){
        alert("حجم الصورة كبير. اختر صورة لا يتجاوز حجمها 2 ميغابايت.");
        return;
    }

    const reader = new FileReader();
    reader.onload = () => {
        if(typeof reader.result === "string") callback(reader.result);
    };
    reader.onerror = () => alert("تعذرت قراءة الصورة. حاول اختيار صورة أخرى.");
    reader.readAsDataURL(file);
}








/* ==========================
   Avatar
========================== */







if(avatarInput){


avatarInput.onchange = ()=>{

if(!isOwnProfile()) return;

const file =
avatarInput.files[0];



readImage(
file,
async (src)=>{
    if(!currentUser?.id){
        alert("سجّل الدخول أولاً لتغيير صورة الحساب.");
        return;
    }
    try{
        await saveProfileMedia("avatar",src);
        setAvatarSource(src);
        if(editAvatarPreview)editAvatarPreview.src=src;
        localStorage.setItem("userAvatar",src);
    }catch(error){
        console.error("PROFILE AVATAR MODERATION:",error);
        alert(error.message||"لم يتم قبول الصورة. اختر صورة أخرى.");
    }
}
);


};



}








/* ==========================
   Cover
========================== */


if(coverInput){


coverInput.onchange = ()=>{

if(!isOwnProfile()) return;

const file =
coverInput.files[0];



readImage(
file,
async (src)=>{
    if(!currentUser?.id){
        alert("سجّل الدخول أولاً لتغيير غلاف الحساب.");
        return;
    }
    try{
        await saveProfileMedia("cover",src);
        addCoverToHistory(src);
        if(editCoverPreview)editCoverPreview.src=src;
        if(coverImage)coverImage.src=src;
        localStorage.setItem("userCover",src);
        await persistCoverHistory();
        window.dispatchEvent(new CustomEvent("profileCoverChanged",{
            detail:{src,index:activeCoverIndex}
        }));
    }catch(error){
        console.error("PROFILE COVER MODERATION:",error);
        alert(error.message||"لم يتم قبول صورة الغلاف. اختر صورة أخرى.");
    }
}
);



};


}








/* ===================================================
   Profile Live Sync
   =================================================== */

window.addEventListener("wallpaperStatsChanged", () => {
    renderProfile();
});

window.addEventListener("storage", event => {
    if(["favorites", "downloads", "views", "userCover", COVER_HISTORY_LOCAL_KEY].includes(event.key)){
        if(event.key === "userCover" && coverImage){
            coverImage.src = event.newValue || DEFAULT_PROFILE_COVER;
        }
        if(event.key === COVER_HISTORY_LOCAL_KEY){
            coverHistory = getLocalCoverHistory();
            renderCoverHistory();
        }
        renderProfile();
        updateUserStats();
    }
});

/* ===================================================
   Profile Tabs
   =================================================== */

const profileTabs = document.querySelectorAll(".profile-tab");
const profilePanels = document.querySelectorAll(".profile-panel");

profileTabs.forEach(tab => {
    tab.addEventListener("click", () => {
        const target = tab.dataset.profileTab;
        if(!target) return;

        profileTabs.forEach(item => item.classList.remove("active"));
        profilePanels.forEach(panel => panel.classList.remove("active"));

        tab.classList.add("active");

        const panel = document.querySelector(
            `.profile-panel[data-profile-panel="${target}"]`
        );

        if(panel) panel.classList.add("active");
        if(target==="books"){
            const targetUID=String(profileTargetUID||currentUser?.id||"").trim();
            if(targetUID&&profileBooksTargetUID!==targetUID)void loadProfileBooks(targetUID);
        }
    });
});


/* ===================================================
   Profile bootstrap + instant cache paint
   One request paints identity, stats, points, follow,
   medals, books and the shown wallpapers. The cached
   snapshot paints instantly on the next visit while the
   fresh request runs in the background.
   =================================================== */
const PROFILE_SNAPSHOT_KEY="wh-profile-snapshot-v1";
function saveProfileSnapshot(uid){
    const target=String(uid||"").trim(); if(!target) return;
    const text=id=>String(document.getElementById(id)?.textContent||"").trim();
    try{
        localStorage.setItem(PROFILE_SNAPSHOT_KEY,JSON.stringify({
            uid:target,ts:Date.now(),
            name:String(heroDisplayName?.textContent||""),username:String(heroUsername?.textContent||""),
            bio:String(heroBio?.textContent||""),avatar:String(userAvatar?.src||""),
            cover:String(coverImage?.src||""),points:text("profilePointsValue"),
            wallpaperCount:text("wallpaperCount"),downloadCount:text("downloadCount"),
            likeCount:text("likeCount"),viewCount:text("viewCount"),
            favoriteCount:text("favoriteCount")||text("favoritesCount"),
            followers:String(document.querySelector('[data-follow-count="followers"]')?.textContent||""),
            following:String(document.querySelector('[data-follow-count="following"]')?.textContent||"")
        }));
    }catch(_e){}
}
function paintCachedProfile(uid){
    const target=String(uid||"").trim(); if(!target) return false;
    try{
        const snap=JSON.parse(localStorage.getItem(PROFILE_SNAPSHOT_KEY)||"null");
        if(!snap||String(snap.uid)!==target) return false;
        if(snap.name&&heroDisplayName)heroDisplayName.textContent=snap.name;
        if(snap.username&&heroUsername)heroUsername.textContent=snap.username;
        if(snap.bio&&heroBio)heroBio.textContent=snap.bio;
        if(snap.avatar&&userAvatar)setAvatarSource(snap.avatar);
        if(snap.cover&&coverImage)coverImage.src=snap.cover;
        const set=(id,value)=>{const el=document.getElementById(id);if(el&&value&&value!=="…")el.textContent=value;};
        set("profilePointsValue",snap.points);set("wallpaperCount",snap.wallpaperCount);
        set("downloadCount",snap.downloadCount);set("likeCount",snap.likeCount);
        set("viewCount",snap.viewCount);set("favoriteCount",snap.favoriteCount);
        set("favoritesCount",snap.favoriteCount);
        const followers=document.querySelector('[data-follow-count="followers"]');
        const following=document.querySelector('[data-follow-count="following"]');
        if(followers&&snap.followers)followers.textContent=snap.followers;
        if(following&&snap.following)following.textContent=snap.following;
        document.body.classList.remove("profile-loading");
        return true;
    }catch(_e){ return false; }
}
function storedAccessToken(){
    try{
        const raw=JSON.parse(localStorage.getItem("sb-etuayfsoldimixslaqxx-auth-token")||"null");
        return String(raw?.access_token||raw?.currentSession?.access_token||raw?.session?.access_token||"");
    }catch(_e){ return ""; }
}
async function applyProfileBootstrap(payload){
    const uid=String(payload.uid||"").trim();
    const user=payload.user||{};
    const privacy=payload.privacy||{};
    const isOwner=payload.isOwner===true;
    wallpapers=Array.isArray(payload.wallpapers)?payload.wallpapers:[];
    profileBootstrappedFor=uid;
    currentVerifiedStatus=normalizeVerified(user.is_verified);
    const name=String(user.full_name||user.username||"مستخدم WallpaperHub").trim();
    updateHeroIdentity(currentUser||{id:uid},name,user);
    if(userName)userName.textContent=name;
    if(infoUserName)infoUserName.textContent=name;
    if(userAvatar)setAvatarSource(user.avatar_url||"");
    if(coverImage&&user.cover_url)coverImage.src=user.cover_url;
    if(Array.isArray(user.cover_history)&&user.cover_history.length){
        coverHistory=normalizeCoverHistory(user.cover_history);
        const current=String(user.cover_url||"");
        const idx=coverHistory.findIndex(item=>item.src===current);
        activeCoverIndex=idx>=0?idx:0;
        renderCoverHistory();
    }
    renderProfileSocialLinks(user.social_links||{});
    const socialCard=document.getElementById("profileSocialCard");
    if(socialCard)socialCard.hidden=!Object.keys(user.social_links||{}).length;
    const crownEl=document.querySelector(".profile-avatar-crown");
    if(crownEl)crownEl.hidden=!(isOwner||privacy.showBadges);
    if(isOwner){
        applyCloudUserData({
            full_name:user.full_name,username:user.username,avatar_url:user.avatar_url,
            cover_url:user.cover_url,bio:user.bio,join_date:user.join_date,
            social_links:user.social_links,
            favorite_ids:payload.owner?.favorite_ids||payload.favorite_ids||[],
            download_ids:payload.download_ids||[],view_ids:payload.view_ids||[]
        });
        const pointsEl=document.getElementById("profilePointsValue");
        if(pointsEl&&payload.owner)pointsEl.textContent=Number(payload.owner.points||0)
            .toLocaleString("en-US",{minimumFractionDigits:1,maximumFractionDigits:1});
    }
    const stats=payload.stats;
    updateWallpaperCount(stats?.wallpapers_published??(payload.ownWallpaperIds||[]).length);
    const setCount=(id,value)=>{const el=document.getElementById(id);if(el)el.textContent=value===null||value===undefined?"—":new Intl.NumberFormat("ar").format(Number(value)||0);};
    setCount("downloadCount",stats?stats.total_downloads:null);
    setCount("likeCount",stats?stats.total_likes:null);
    setCount("viewCount",stats?stats.total_views:null);
    const favoriteIds=isOwner?(payload.owner?.favorite_ids||[]):(payload.favorite_ids||[]);
    const favoriteCountEl=document.getElementById("favoriteCount")||document.getElementById("favoritesCount");
    if(favoriteCountEl)favoriteCountEl.textContent=String(favoriteIds.length);
    if(payload.follow){
        followStatsTarget=uid;
        followStatsState={followers:Number(payload.follow.followers||0),following:Number(payload.follow.following||0),is_following:Boolean(payload.follow.is_following)};
        renderFollowStats();
    }
    if(payload.premium)premiumAccessFromServer={...payload.premium};
    if(payload.medals)applyProfileMedalData({medals:payload.medals.catalog,owned:payload.medals.owned});
    updatePremiumAccessState();
    // Books without a second fetch
    profileBooks=Array.isArray(payload.books)?payload.books:[];
    profileBooksTargetUID=uid;
    profileBookUpdateCount();
    const booksTab=document.getElementById("profileBooksTab");
    const booksPanel=document.querySelector('.profile-panel[data-profile-panel="books"]');
    const booksGrid=document.getElementById("profileBooksGrid");
    const createButton=document.getElementById("profileBookCreateButton");
    if(createButton)createButton.hidden=!isOwner;
    if(booksTab)booksTab.hidden=!isOwner&&!profileBooks.length&&!new URLSearchParams(location.search).get("book");
    if(booksPanel)booksPanel.hidden=Boolean(booksTab?.hidden);
    if(booksGrid){
        if(!profileBooks.length)profileBookRenderEmpty(isOwner);
        else{
            booksGrid.replaceChildren();
            profileBooks.forEach(book=>booksGrid.appendChild(profileBookRenderCard(book)));
            if(isOwner&&profileBooks.length<30)booksGrid.appendChild(profileBookCreateCard());
        }
    }
    profileBookSetStatus("");
    // Sections
    const likedIds=isOwner?(payload.owner?.liked_ids||[]):[];
    const sections=[
        {key:"wallpapers",visible:isOwner||privacy.showOwnWallpapers!==false,ids:payload.ownWallpaperIds||[],container:ownWallpapersContainer},
        {key:"favorites",visible:isOwner||privacy.showFavorites===true,ids:favoriteIds,container:document.getElementById("favoriteWallpapers")||document.getElementById("favoritesWallpapers")},
        {key:"downloads",visible:isOwner||privacy.showDownloads===true,ids:payload.download_ids||[],container:downloadedContainer},
        {key:"views",visible:isOwner||privacy.showViews===true,ids:payload.view_ids||[],container:viewedContainer}
    ];
    sections.forEach(section=>{
        const tab=document.querySelector(`.profile-tab[data-profile-tab="${section.key}"]`);
        const panel=document.querySelector(`.profile-panel[data-profile-panel="${section.key}"]`);
        if(!isOwner){
            if(tab)tab.hidden=!section.visible;
            if(panel)panel.hidden=!section.visible;
        }
        if(section.container)renderWalls(section.container,section.visible?section.ids:[]);
    });
    if(isOwner&&likedContainer)renderWalls(likedContainer,likedIds);
    if(!isOwner){
        hideOwnerEditControls();
        const statsEl=document.querySelector(".profile-stats");
        if(statsEl)statsEl.hidden=privacy.showStats===false;
        const followStats=document.getElementById("profileFollowStats");
        if(followStats)followStats.hidden=privacy.showFollowStats===false;
        const sideStack=document.querySelector(".identity-side-stack");
        if(sideStack)sideStack.hidden=privacy.showBadges===false;
        document.querySelectorAll(".profile-medal-history").forEach(el=>el.hidden=privacy.showBadges===false);
        if(settingsBtn)settingsBtn.hidden=true;
        const followButton=document.getElementById("followProfileBtn");
        if(followButton){
            followButton.hidden=false;
            followButton.disabled=privacy.allowFollow===false&&!followStatsState.is_following;
            const label=followButton.querySelector(".follow-profile-label");
            if(label)label.textContent=followStatsState.is_following?"إلغاء المتابعة":(privacy.allowFollow===false?"المتابعة مغلقة":"متابعة");
        }
        const messageButton=document.getElementById("messageProfileBtn");
        if(messageButton)messageButton.hidden=privacy.allowMessages===false;
        updatePublicProfileActions();
        syncPublicFollowControl();
        void refreshProfileBlockState();
    }
    document.body.classList.remove("profile-loading");
    if(isOwner)saveProfileSnapshot(uid);
    const requestedBook=new URLSearchParams(location.search).get("book");
    if(requestedBook&&requestedBook!==profileBookRequestedId){
        profileBookRequestedId=requestedBook;
        profileBookActivateTab();
        void openProfileBook(requestedBook,{fromSharedLink:true});
    }
    return true;
}
async function loadProfileBootstrap(uid){
    const target=String(uid||"").trim();
    if(!target)return false;
    if(profileBootstrapPromises.has(target))return profileBootstrapPromises.get(target);
    const promise=(async()=>{
        try{
            const headers={Accept:"application/json"};
            let token=storedAccessToken();
            if(!token){
                const session=await Promise.race([
                    supabase.auth.getSession().catch(()=>null),
                    new Promise(resolve=>setTimeout(()=>resolve(null),1500))
                ]);
                token=String(session?.data?.session?.access_token||"");
            }
            if(token)headers.Authorization="Bearer "+token;
            const response=await fetch(`/api/users/${encodeURIComponent(target)}/bootstrap`,{headers,cache:"no-store"});
            const payload=await response.json().catch(()=>({}));
            if(response.status===403||payload?.blocked){
                const nameEl=document.getElementById("heroDisplayName"),bioEl=document.getElementById("heroBio"),stats=document.querySelector(".profile-stats");
                if(nameEl)nameEl.textContent="هذا الملف غير متاح";
                if(bioEl)bioEl.textContent=payload?.message||"لا يمكن عرض هذا الحساب بسبب إعدادات الحظر.";
                if(stats)stats.hidden=true;
                document.body.classList.remove("profile-loading");
                return true;
            }
            if(!response.ok||payload?.success!==true)return false;
            return await applyProfileBootstrap(payload);
        }catch(error){
            console.warn("PROFILE BOOTSTRAP LOAD ERROR:",error?.message||error);
            return false;
        }finally{
            profileBootstrapPromises.delete(target);
        }
    })();
    profileBootstrapPromises.set(target,promise);
    return promise;
}

/* ==========================
   Start App
========================== */


document.addEventListener(
"DOMContentLoaded",
()=>{

    // إذا كان الرابط يحمل UID، ابدأ بالبروفايل المطلوب مباشرة.
    // هذا يمنع ظهور بيانات الحساب الحالي أثناء انتظار Auth.
    if (isPublicProfile && (!currentUser || !isOwnProfile())) {
        hideOwnerEditControls();
        if (loginBtn) {
            loginBtn.style.display = "none";
            loginBtn.setAttribute("aria-hidden", "true");
            loginBtn.setAttribute("tabindex", "-1");
        }
        loadPublicProfile(profileTargetUID);
        return;
    }

    loadUserData();
    const storedUID=String(localStorage.getItem("userId")||localStorage.getItem("uid")||localStorage.getItem("userUID")||"").trim();
    if(storedUID && localStorage.getItem("sb-etuayfsoldimixslaqxx-auth-token")){
        void loadProfileBootstrap(storedUID).then(ok=>{ if(!ok) loadWallpapers(); });
    }else{
        document.body.classList.remove("profile-loading");
    }

});/* =========================================================
   Profile Medals — inline expansion
   ========================================================= */

const profileMedalsFallback = [
    {key:"founder", icon:"workspace_premium", title:"المؤسس", description:"مستخدم مميز"},
    {key:"gold", icon:"diamond", title:"الذهبي", description:"مستوى العضوية"},
    {key:"active", icon:"bolt", title:"النشط", description:"نشاط مستمر"},
    {key:"supporter", icon:"star", title:"الداعم", description:"دعم المجتمع"}
];

let profileMedals = [...profileMedalsFallback];
let ownedProfileMedals = new Map();

const profileMedalsBtn=document.getElementById("profileMedalsBtn");
const profileMedalsPanel=document.getElementById("profileMedalsPanel");
const profileMedalsViewport=document.getElementById("profileMedalsViewport");
const profileMedalsTrack=document.getElementById("profileMedalsTrack");
const profileMedalsDots=document.getElementById("profileMedalsDots");
const profileMedalHistoryList=document.getElementById("profileMedalHistoryList");

function escapeMedalHtml(value){
    return String(value ?? "")
        .replace(/&/g,"&amp;")
        .replace(/</g,"&lt;")
        .replace(/>/g,"&gt;")
        .replace(/"/g,"&quot;")
        .replace(/'/g,"&#039;");
}

function formatMedalDate(value){
    if(!value) return "غير محدد";
    const d=new Date(value);
    if(Number.isNaN(d.getTime())) return "غير محدد";
    return new Intl.DateTimeFormat("ar-EG",{
        year:"numeric",
        month:"short",
        day:"numeric"
    }).format(d);
}

function isMedalOwned(key){
    return ownedProfileMedals.has(String(key));
}

function getMedalOwnedDate(key){
    return ownedProfileMedals.get(String(key))?.awarded_at || null;
}

function renderProfileMedals(){
    if(!profileMedalsTrack)return;

    const pages=[];
    for(let i=0;i<profileMedals.length;i+=4){
        pages.push(profileMedals.slice(i,i+4));
    }

    profileMedalsTrack.innerHTML=pages.map(page=>`
        <div class="profile-medals-page">
            ${page.map(m=>{
                const unlocked=isMedalOwned(m.key);
                return `
                    <div class="profile-medal ${unlocked ? "unlocked" : "locked"}"
                         title="${escapeMedalHtml(m.title)}"
                         aria-label="${escapeMedalHtml(m.title)}">
                        <span class="profile-medal-badge">
                            <span class="material-icons">${escapeMedalHtml(m.icon)}</span>
                        </span>
                    </div>
                `;
            }).join("")}
        </div>
    `).join("");

    if(profileMedalsDots){
        profileMedalsDots.innerHTML=pages.length>1
            ? pages.map((_,i)=>`<span class="profile-medal-dot${i===0?" active":""}"></span>`).join("")
            : "";
    }
}

function renderProfileMedalHistory(){
    if(!profileMedalHistoryList)return;

    profileMedalHistoryList.innerHTML=profileMedals.map(m=>{
        const unlocked=isMedalOwned(m.key);
        const date=getMedalOwnedDate(m.key);

        return `
            <div class="profile-medal-history-item ${unlocked ? "unlocked" : "locked"}">
                <span class="profile-medal-history-badge">
                    <span class="material-icons">${escapeMedalHtml(m.icon)}</span>
                </span>
                <div>
                    <div class="profile-medal-history-name">${escapeMedalHtml(m.title)}</div>
                    <div class="profile-medal-history-desc">${escapeMedalHtml(m.description || "")}</div>
                </div>
                <div class="profile-medal-history-date">
                    <small>${unlocked ? "تاريخ الحصول" : "الحالة"}</small>
                    ${unlocked ? formatMedalDate(date) : "لم تُكتسب بعد"}
                </div>
            </div>
        `;
    }).join("");
}

function updateProfileMedalCount(){
    const count=profileMedals.filter(m=>isMedalOwned(m.key)).length;
    document.querySelectorAll(".premium-medals-count").forEach(el=>{
        el.textContent=count+" / "+profileMedals.length;
    });
    updatePremiumAccessState();
}

// افتح صفحة Premium فقط عند امتلاك جميع الشارات النشطة في الكتالوج.
function isFounderProfile(){
    const founderUID=String(window.WallpaperHubFounderUID || "").trim().toLowerCase();
    const storedUID=String(
        localStorage.getItem("userId") ||
        localStorage.getItem("uid") ||
        localStorage.getItem("userUID") ||
        ""
    ).trim().toLowerCase();
    const viewedUID=String(profileTargetUID || currentUser?.id || storedUID || "").trim().toLowerCase();
    return Boolean(founderUID && viewedUID && viewedUID===founderUID);
}

function hasPremiumProfileAccess(){
    const total=profileMedals.filter(m=>m.key).length;
    const earned=profileMedals.filter(m=>m.key && isMedalOwned(m.key)).length;
    return isFounderProfile() || (total>0 && earned===total);
}

function updatePremiumAccessState(){
    if(!premiumProfileCard) return;

    // Prefer the authoritative server owner flag; keep the founder marker
    // only as an immediate UI fallback while the first API check is pending.
    const isOwner=(premiumAccessFromServer.checked && premiumAccessFromServer.isOwner===true) || isFounderProfile();
    const checked=premiumAccessFromServer.checked;
    const unlocked=isOwner || (checked && premiumAccessFromServer.allowed===true);
    const earned=premiumAccessFromServer.earned;
    const total=premiumAccessFromServer.total;
    const progress=premiumProfileCard.querySelector("[data-premium-progress]");
    const arrow=premiumProfileCard.querySelector(".premium-arrow");

    premiumProfileCard.disabled=!unlocked;
    premiumProfileCard.classList.toggle("is-locked",!unlocked);
    premiumProfileCard.classList.toggle("is-unlocked",unlocked);
    premiumProfileCard.classList.toggle("is-owner",isOwner);
    premiumProfileCard.setAttribute("aria-disabled",String(!unlocked));

    if(unlocked){
        premiumProfileCard.setAttribute("aria-label","صفحة المستخدم المميز مفتوحة");
        premiumProfileCard.title=isOwner
            ? "مالك الموقع · وصول دائم إلى صفحة المستخدم المميز"
            : "اكتملت جميع الشارات — افتح صفحة المستخدم المميز";
        if(progress) progress.textContent="مفتوح";
        if(arrow) arrow.textContent=isOwner ? "workspace_premium" : "chevron_left";
    }else{
        const status=checked
            ? "مقفول · "+earned+" من "+total+" شارات"
            : "جارٍ التحقق من الشارات…";
        premiumProfileCard.setAttribute("aria-label",status);
        premiumProfileCard.title=checked
            ? "تحتاج إلى جميع الشارات لفتح الصفحة · "+earned+"/"+total
            : "ينتظر تأكيد Supabase من السيرفر";
        if(progress) progress.textContent=status;
        if(arrow) arrow.textContent="lock";
    }
}

// Initial owner-aware state: owner opens immediately; all others start locked.
updatePremiumAccessState();

function applyProfileMedalData(payload){
    const catalog=Array.isArray(payload?.medals) ? payload.medals : [];
    const owned=Array.isArray(payload?.owned) ? payload.owned : [];

    profileMedals=(catalog.length ? catalog : profileMedalsFallback).map(m=>({
        key:String(m.key || m.medal_key || "").trim(),
        icon:String(m.icon || "workspace_premium"),
        title:String(m.title || m.name || m.key || m.medal_key || "ميدالية"),
        description:String(m.description || "")
    })).filter(m=>m.key);

    // دعم key و medal_key حتى لا تنكسر الواجهة مع أي نسخة قديمة.
    ownedProfileMedals=new Map(
        owned
            .map(item => {
                const key = String(item?.key ?? item?.medal_key ?? "").trim();
                if(!key) return null;

                return [
                    key,
                    {
                        awarded_at:item?.awarded_at || item?.awardedAt || null,
                        metadata:item?.metadata || null
                    }
                ];
            })
            .filter(Boolean)
    );

    renderProfileMedals();
    renderProfileMedalHistory();
    updateProfileMedalCount();
}

async function loadProfileMedals(uid=null){
    try{
        const targetUID = String(uid || currentUser?.id || "").trim();
        const premiumPromise = refreshPremiumAccessFromServer(targetUID);
        let url = "";
        const headers = { "Accept":"application/json" };

        // للحساب الشخصي أيضًا نستخدم UID الصريح، وبالتالي نفس مصدر
        // user_medals الذي تستخدمه صفحة الإدارة والبروفايل العام.
        if(targetUID){
            url = `/api/users/${encodeURIComponent(targetUID)}/medals`;
        }else{
            url = "/api/profile/medals";
            const {data}=await supabase.auth.getSession();
            const token=data?.session?.access_token;
            if(token) headers.Authorization=`Bearer ${token}`;
        }

        const [response]=await Promise.all([
            fetch(url,{method:"GET",headers,cache:"no-store"}),
            premiumPromise
        ]);

        if(!response.ok){
            const body = await response.text().catch(()=>"");
            throw new Error(
                `MEDALS API ${response.status}${body ? `: ${body.slice(0,180)}` : ""}`
            );
        }

        const payload=await response.json();

        if(payload?.success){
            applyProfileMedalData(payload);

            console.log("PROFILE MEDALS SYNC:", {
                userId: payload.userId || targetUID,
                owned: Array.isArray(payload.owned)
                    ? payload.owned.map(m => m?.key || m?.medal_key).filter(Boolean)
                    : []
            });

            return payload;
        }

        throw new Error(payload?.message || "تعذر تحميل الميداليات");
    }catch(error){
        console.warn("PROFILE MEDALS LOAD:",error.message);

        ownedProfileMedals=new Map();
        renderProfileMedals();
        renderProfileMedalHistory();
        updateProfileMedalCount();
        updatePremiumAccessState();

        return null;
    }
}

function resetProfileMedals(){
    ownedProfileMedals=new Map();
    profileMedals=[...profileMedalsFallback];
    renderProfileMedals();
    renderProfileMedalHistory();
    updateProfileMedalCount();
    updatePremiumAccessState();
}

// Refresh badge state when returning from the admin panel or another tab.
document.addEventListener("visibilitychange",()=>{
    if(document.visibilityState!=="visible") return;
    const uid=getPremiumProfileUID();
    if(uid) void loadProfileMedals(uid);
});

function toggleProfileMedals(){
    if(!profileMedalsPanel || !profileMedalsBtn)return;

    const open=profileMedalsPanel.classList.toggle("open");
    profileMedalsPanel.setAttribute("aria-hidden",String(!open));
    profileMedalsBtn.setAttribute("aria-expanded",String(open));

    if(open && profileMedalsViewport){
        profileMedalsViewport.scrollLeft=0;
    }
}

profileMedalsBtn?.addEventListener("click",toggleProfileMedals);

profileMedalsViewport?.addEventListener("scroll",()=>{
    const pageWidth=profileMedalsViewport.clientWidth||1;
    const index=Math.round(Math.abs(profileMedalsViewport.scrollLeft)/pageWidth);

    [...(profileMedalsDots?.children||[])].forEach((dot,i)=>{
        dot.classList.toggle("active",i===index);
    });
},{passive:true});

renderProfileMedals();
renderProfileMedalHistory();
