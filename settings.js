function getSettingsAccessToken(){
    try{
        for(let i=0;i<localStorage.length;i++){
            const key=localStorage.key(i)||"";
            if(!key.startsWith("sb-")||!key.endsWith("-auth-token")) continue;
            const raw=localStorage.getItem(key);if(!raw)continue;
            let session;
            try{session=JSON.parse(raw);}catch(_){
                if(!raw.startsWith("base64-"))continue;
                const bytes=Uint8Array.from(atob(raw.slice(7)),c=>c.charCodeAt(0));
                session=JSON.parse(new TextDecoder().decode(bytes));
            }
            const token=String(session?.access_token||session?.currentSession?.access_token||"").trim();
            if(token)return token;
        }
    }catch(error){console.warn("SETTINGS AUTH TOKEN ERROR:",error);}
    return "";
}

// WallpaperHub Settings — Pro
const DEFAULT_SETTINGS = {
    darkMode:false,
    animations:true,
    videos:true,
    highQuality:true,
    fullscreen:true,
    autoUpdate:true,
    wifiOnly:false,
    notifications:true,
    ratingsNotify:true,
    updatesNotify:true,
    notificationSound:true,
    browserNotifications:false,
    localActivity:true,
    systemUpdate:true,
    homeLayoutMode:"one-row",
    homeCardSize:100
};

const STORAGE_KEY = "wallpaperSettings";
const CARD_STYLE_KEY = "cardStyle";

function loadSettings(){
    try{
        const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
        const cardStyle = localStorage.getItem(CARD_STYLE_KEY) || saved.cardStyle || "classic";
        return {...DEFAULT_SETTINGS, ...saved, cardStyle};
    }catch{
        return {...DEFAULT_SETTINGS, cardStyle:"classic"};
    }
}

let settings = loadSettings();

const $ = id => document.getElementById(id);

function saveSettings(){
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    localStorage.setItem(CARD_STYLE_KEY, settings.cardStyle || "classic");
    window.dispatchEvent(new CustomEvent("wallpaperhub:settings-updated",{
        detail:{settings:{...settings},source:"local-change"}
    }));
    showSaved();
}

function showSaved(){
    const el = $("saveIndicator");
    if(!el) return;
    el.innerHTML = `<span class="material-icons">check</span> محفوظ على الجهاز`;
    el.classList.add("saved");
    clearTimeout(showSaved.timer);
    showSaved.timer = setTimeout(() => {
        el.innerHTML = `<span class="material-icons">check</span> تم الحفظ`;
    }, 900);
}

function applySetting(key){
    if(key === "darkMode"){
        if(typeof window.setWallpaperHubTheme === "function"){
            window.setWallpaperHubTheme(!!settings.darkMode);
        }else{
            document.documentElement.classList.toggle("dark", !!settings.darkMode);
            document.body.classList.toggle("dark", !!settings.darkMode);
            localStorage.setItem("darkMode", String(!!settings.darkMode));
        }
        window.dispatchEvent(new CustomEvent("wallpaperhub:settings-updated", {
            detail:{key:"darkMode", value:!!settings.darkMode}
        }));
    }
    if(key === "animations"){
        document.body.classList.toggle("no-animation", !settings.animations);
    }
}

function bindSettings(){
    Object.keys(DEFAULT_SETTINGS).forEach(key => {
        const input = $(key === "notifications" ? "notificationsEnabled" : key);
        if(!input || input.type !== "checkbox") return;

        input.checked = !!settings[key];

        input.addEventListener("change", async () => {
            settings[key] = input.checked;
            applySetting(key);
            saveSettings();

            if(key === "browserNotifications"){
                window.dispatchEvent(new CustomEvent("wallpaperhub:push-toggle",{detail:{enabled:input.checked}}));
            }
        });
    });

    Object.keys(settings).forEach(applySetting);
}

function setupCardStyles(){
    const btn = $("cardStyleBtn");
    const menu = $("cardStyleMenu");
    const value = $("cardStyleValue");
    if(!btn || !menu) return;

    let current = localStorage.getItem(CARD_STYLE_KEY) || "classic";
    const names = {classic:"كلاسيكي",glass:"زجاجي",premium:"مميز"};

    function render(){
        value.textContent = names[current] || names.classic;
        document.querySelectorAll(".style-option").forEach(option => {
            option.classList.toggle("active", option.dataset.style === current);
        });
    }

    function setMenu(open){
        menu.hidden = !open;
        btn.setAttribute("aria-expanded", String(open));
    }
    btn.onclick = () => setMenu(menu.hidden);
    document.addEventListener("click", event => {
        if(!menu.hidden && !menu.contains(event.target) && !btn.contains(event.target)) setMenu(false);
    });
    document.addEventListener("keydown", event => {
        if(event.key === "Escape" && !menu.hidden){ setMenu(false); btn.focus(); }
    });

    document.querySelectorAll(".style-option").forEach(option => {
        option.onclick = () => {
            current = option.dataset.style;
            settings.cardStyle = current;
            saveSettings();
            render();
            setMenu(false);
        };
    });

    render();
}

function renderHomeLayoutControls(){
    const sizeRange=$("homeCardSize");
    const sizeControl=$("homeCardSizeControl");
    if(!sizeRange || !sizeControl) return;

    const mode=settings.homeLayoutMode==="two-rows"?"two-rows":"one-row";
    const requested=Number(settings.homeCardSize);
    const size=Number.isFinite(requested)?Math.min(130,Math.max(70,Math.round(requested/5)*5)):100;
    settings.homeLayoutMode=mode;
    settings.homeCardSize=size;

    document.querySelectorAll("[data-home-layout-mode]").forEach(button=>{
        const active=button.dataset.homeLayoutMode===mode;
        button.classList.toggle("active",active);
        button.setAttribute("aria-pressed",String(active));
    });

    sizeRange.value=String(size);
    sizeRange.disabled=mode==="two-rows";
    sizeControl.hidden=mode==="two-rows";
    const output=$("homeCardSizeValue");
    if(output) output.textContent=size+"%";
    const hint=$("homeLayoutHint");
    if(hint) hint.textContent=mode==="two-rows"
        ?"تُرتّب الخلفيات في صفّين قابلين للسحب، ويُصغّر حجم البطاقات تلقائيًا."
        :"يمكنك تكبير البطاقات أو تصغيرها باستخدام شريط الحجم أعلاه.";
}

function setupHomeLayoutControls(){
    const buttons=[...document.querySelectorAll("[data-home-layout-mode]")];
    const sizeRange=$("homeCardSize");
    if(!buttons.length || !sizeRange) return;

    buttons.forEach(button=>{
        button.addEventListener("click",()=>{
            settings.homeLayoutMode=button.dataset.homeLayoutMode==="two-rows"?"two-rows":"one-row";
            saveSettings();
            renderHomeLayoutControls();
        });
    });

    sizeRange.addEventListener("input",()=>{
        settings.homeCardSize=Number(sizeRange.value);
        saveSettings();
        renderHomeLayoutControls();
    });

    renderHomeLayoutControls();
}

function setupSearch(){
    const input = $("settingsSearch");
    const clear = $("clearSettingsSearch");
    const empty = $("settingsEmpty");
    const sections = [...document.querySelectorAll(".settings-section")];
    const reset = document.querySelector(".reset-zone");

    function filter(){
        const q = input.value.trim().toLowerCase();
        let visible = 0;
        sections.forEach(section => {
            let sectionVisible = 0;
            section.querySelectorAll("[data-search]").forEach(item => {
                const match = !q || item.dataset.search.toLowerCase().includes(q) || item.textContent.toLowerCase().includes(q);
                item.hidden = !match;
                if(match) sectionVisible++;
            });
            const menu = $("cardStyleMenu");
            if(menu && q) menu.hidden = true;
            section.hidden = sectionVisible === 0;
            visible += sectionVisible;
        });
        if(reset) reset.hidden = !!q && !reset.textContent.toLowerCase().includes(q) && !(reset.dataset.search||"").includes(q);
        clear.style.display = q ? "flex" : "none";
        empty.hidden = visible !== 0;
    }

    input.addEventListener("input", filter);
    clear.onclick = () => { input.value = ""; filter(); input.focus(); };
}

function setupTabs(){
    document.querySelectorAll(".settings-tab").forEach(tab => {
        tab.onclick = () => {
            const target = $(tab.dataset.target);
            if(!target) return;

            document.querySelectorAll(".settings-tab").forEach(t => t.classList.remove("active"));
            tab.classList.add("active");
            tab.scrollIntoView({behavior:"smooth", inline:"center", block:"nearest"});
            target.scrollIntoView({behavior:"smooth", block:"start"});
        };
    });

    const sections = document.querySelectorAll(".settings-section");
    const tabs = document.querySelectorAll(".settings-tab");

    const observer = new IntersectionObserver(entries => {
        const visible = entries.filter(entry => entry.isIntersecting).sort((a,b) => b.intersectionRatio - a.intersectionRatio)[0];
        if(!visible) return;
        tabs.forEach(tab => tab.classList.toggle("active", tab.dataset.target === visible.target.id));
    }, {rootMargin:"-120px 0px -60% 0px", threshold:[0,.2,.5]});

    sections.forEach(section => observer.observe(section));
}

function downloadJSON(filename, data){
    const blob = new Blob([JSON.stringify(data,null,2)], {type:"application/json"});
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 500);
}

function renderSearchHistory(){
    const box = $("searchHistoryChips");
    if(!box) return;
    let history = [];
    try{ const parsed = JSON.parse(localStorage.getItem("searchHistory") || "[]"); history = Array.isArray(parsed) ? parsed.map(String).filter(Boolean) : []; }catch{}
    box.innerHTML = "";
    if(!history.length){
        const empty = document.createElement("span");
        empty.className = "search-history-empty";
        empty.textContent = "لا توجد كلمات بحث محفوظة بعد.";
        box.appendChild(empty);
        return;
    }
    history.slice(0,30).forEach(word => {
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = "search-history-chip";
        chip.textContent = word;
        chip.onclick = () => { location.href = "all-wallpapers.html?search=" + encodeURIComponent(word); };
        box.appendChild(chip);
    });
}

function setupDataTools(){
    $("exportSettings").onclick = () => {
        downloadJSON("wallpaperhub-settings.json", {
            exported_at:new Date().toISOString(),
            settings,
            cardStyle:localStorage.getItem(CARD_STYLE_KEY) || "classic"
        });
        showSaved();
    };

    $("exportActivity").onclick = async () => {
        const read = key => {
            try{return JSON.parse(localStorage.getItem(key) || "[]");}
            catch{return [];}
        };
        const backup = {
            exported_at:new Date().toISOString(),
            source:"local-device",
            favorites:read("favorites"),
            downloads:read("downloads"),
            views:read("views"),
            likes:read("likes")
        };
        const token = getSettingsAccessToken();
        if(token){
            try{
                const response = await fetch("/api/user/activity-backup",{cache:"no-store",headers:{Authorization:"Bearer "+token}});
                const cloud = await response.json().catch(()=>({}));
                if(response.ok && cloud.success){
                    backup.source="local-device+supabase-account";
                    backup.favorites=[...new Set([...backup.favorites,...(cloud.favorites||[])].map(String))];
                    backup.downloads=[...new Set([...backup.downloads,...(cloud.downloads||[])].map(String))];
                    backup.views=[...new Set([...backup.views,...(cloud.views||[])].map(String))];
                    backup.likes=[...new Set([...backup.likes,...(cloud.likes||[])].map(String))];
                }
            }catch(error){console.warn("CLOUD ACTIVITY BACKUP ERROR:",error);}
        }
        downloadJSON("wallpaperhub-activity-backup.json",backup);
    };

    const importFile = $("importSettingsFile");
    $("importSettings").onclick = () => importFile.click();
    importFile.onchange = async () => {
        const file = importFile.files && importFile.files[0];
        importFile.value = "";
        if(!file) return;
        if(file.size > 2*1024*1024){ alert("الملف كبير جدًا. اختر ملف JSON صدّرته من WallpaperHub."); return; }
        let data;
        try{ data = JSON.parse(await file.text()); }
        catch{ alert("هذا الملف ليس JSON صالحًا."); return; }
        if(!data || typeof data !== "object" || Array.isArray(data)){ alert("صيغة الملف غير معروفة."); return; }

        const incoming = (data.settings && typeof data.settings === "object") ? data.settings : null;
        const activityKeys = ["favorites","downloads","views","likes"].filter(key => Array.isArray(data[key]));
        if(!incoming && !activityKeys.length){
            alert("لم أجد إعدادات أو نشاطًا في هذا الملف. اختر ملفًا صدّرته من قسم البيانات والتخزين.");
            return;
        }
        const parts = [];
        if(incoming) parts.push("إعداداتك الحالية ستُستبدل بإعدادات الملف");
        if(activityKeys.length) parts.push("سيُدمج النشاط (المفضلة والتنزيلات والمشاهدات والإعجابات) مع نشاط هذا الجهاز دون حذف الحالي");
        if(!confirm(parts.join("، و") + ". هل تريد المتابعة؟")) return;

        if(incoming){
            const clean = {...DEFAULT_SETTINGS};
            Object.keys(DEFAULT_SETTINGS).forEach(key => {
                if(!(key in incoming)) return;
                const value = incoming[key];
                if(typeof DEFAULT_SETTINGS[key] === "boolean" && typeof value === "boolean") clean[key] = value;
                else if(key === "homeLayoutMode" && ["one-row","two-rows"].includes(value)) clean[key] = value;
                else if(key === "homeCardSize" && Number.isFinite(Number(value))) clean[key] = Math.min(130,Math.max(70,Math.round(Number(value)/5)*5));
            });
            const style = data.cardStyle || incoming.cardStyle;
            clean.cardStyle = ["classic","glass","premium"].includes(style) ? style : "classic";
            settings = clean;
            localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
            localStorage.setItem(CARD_STYLE_KEY, settings.cardStyle);
            window.dispatchEvent(new CustomEvent("wallpaperhub:settings-updated",{
                detail:{settings:{...settings},source:"local-change"}
            }));
            try{ await window.WallpaperHubSettings?.syncAccountSettings?.(); }catch(error){ console.warn("IMPORT SYNC ERROR:",error); }
        }
        activityKeys.forEach(key => {
            let current = [];
            try{ const parsed = JSON.parse(localStorage.getItem(key) || "[]"); current = Array.isArray(parsed) ? parsed : []; }catch{}
            const merged = [...new Set([...current, ...data[key]].map(String).filter(Boolean))];
            localStorage.setItem(key, JSON.stringify(merged));
        });
        alert("تم الاستيراد بنجاح. ستُعاد تحميل الصفحة لتطبيق الإعدادات.");
        location.reload();
    };

    $("clearAccountFavorites").onclick = async () => {
        const token = getSettingsAccessToken();
        if(!token){ alert("سجّل الدخول أولاً لمسح مفضلة الحساب."); return; }
        if(!confirm("سيتم حذف مفضلة حسابك من الخادم وهذا الجهاز نهائيًا، ولا يمكن التراجع. هل تريد المتابعة؟")) return;
        if(!confirm("تأكيد أخير: حذف كل مفضلة الحساب؟")) return;
        try{
            const response = await fetch("/api/user/favorites",{method:"DELETE",cache:"no-store",headers:{Authorization:"Bearer "+token}});
            const result = await response.json().catch(()=>({}));
            if(!response.ok || !result.success) throw new Error(result.message || "تعذر المسح");
            localStorage.removeItem("favorites");
            alert("تم مسح مفضلة الحساب والجهاز.");
        }catch(error){ alert(error.message || "تعذر مسح مفضلة الحساب. حاول من جديد."); }
    };

    renderSearchHistory();

    $("clearSearch").onclick = () => {
        if(!confirm("هل تريد مسح سجل البحث من هذا الجهاز؟")) return;
        localStorage.removeItem("searchHistory");
        renderSearchHistory();
        alert("تم مسح سجل البحث.");
    };

    $("clearFavorites").onclick = () => {
        if(!confirm("سيتم حذف المفضلة المحلية من هذا المتصفح. هل تريد المتابعة؟")) return;
        localStorage.removeItem("favorites");
        alert("تم مسح المفضلة المحلية.");
    };

    $("resetSettings").onclick = async () => {
        if(!confirm("سيتم إرجاع إعدادات WallpaperHub الافتراضية إلى الجهاز والحساب. هل تريد المتابعة؟")) return;
        settings = {...DEFAULT_SETTINGS,cardStyle:"classic",browserNotifications:false};
        localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
        localStorage.setItem(CARD_STYLE_KEY, "classic");
        window.dispatchEvent(new CustomEvent("wallpaperhub:settings-updated",{
            detail:{settings:{...settings},source:"local-change"}
        }));
        if(window.WallpaperHubPush?.disable) await window.WallpaperHubPush.disable();
        else window.dispatchEvent(new CustomEvent("wallpaperhub:push-toggle",{detail:{enabled:false}}));
        await window.WallpaperHubSettings?.syncAccountSettings?.();
        location.reload();
    };
}


window.addEventListener("wallpaperhub:settings-loaded",event=>{
    const remote=event.detail?.settings;
    if(!remote||typeof remote!=="object")return;
    settings={...DEFAULT_SETTINGS,...remote};
    document.querySelectorAll(".settings-section input[type='checkbox']").forEach(input=>{
        const key=input.id==="notificationsEnabled"?"notifications":input.id;
        if(key in settings)input.checked=!!settings[key];
    });
    const style=String(settings.cardStyle||"classic");
    const styleValue=$("cardStyleValue");
    if(styleValue)styleValue.textContent=({classic:"كلاسيكي",glass:"زجاجي",premium:"مميز"})[style]||"كلاسيكي";
    document.querySelectorAll(".style-option").forEach(option=>option.classList.toggle("active",option.dataset.style===style));
    Object.keys(settings).forEach(applySetting);
    renderHomeLayoutControls();
});

function setupDeleteAccount(){
    const openButton = $("deleteAccount");
    const backdrop = $("deleteAccountBackdrop");
    const wordBox = $("deleteAccountWord");
    const input = $("deleteAccountConfirm");
    const submit = $("deleteAccountSubmit");
    const cancel = $("deleteAccountCancel");
    const errorBox = $("deleteAccountError");
    const label = backdrop.querySelector(".delete-account-label");
    if(!openButton || !backdrop || !wordBox || !input || !submit || !cancel) return;

    let challenge = "";
    let expectedWord = "";
    let busy = false;

    function showError(message){
        errorBox.textContent = message || "";
        errorBox.hidden = !message;
    }
    function resetChallengeUi(){
        wordBox.hidden = false;
        wordBox.removeAttribute("dir");
        wordBox.classList.remove("delete-account-protected");
        if(label) label.hidden = false;
        input.hidden = false;
        input.disabled = false;
        submit.hidden = false;
        cancel.textContent = "إلغاء";
    }
    function showProtected(){
        // Staff accounts get no challenge word by design; say so clearly
        // instead of leaving a dash where the word would be.
        if(label) label.hidden = true;
        input.hidden = true;
        submit.hidden = true;
        wordBox.hidden = false;
        wordBox.setAttribute("dir","rtl");
        wordBox.classList.add("delete-account-protected");
        wordBox.textContent = "حسابك حساب إدارة محمي، ولا يُحذف من الإعدادات لحماية الموقع. لهذا لا تظهر كلمة تأكيد.";
        cancel.textContent = "إغلاق";
        showError("");
    }
    function refreshSubmit(){
        submit.disabled = busy || !challenge || input.value.trim() !== expectedWord;
    }
    function close(){
        if(busy) return;
        backdrop.hidden = true;
        document.body.style.overflow = "";
        input.value = "";
        challenge = "";
        expectedWord = "";
        showError("");
        refreshSubmit();
        openButton.focus();
    }
    async function open(){
        const token = getSettingsAccessToken();
        if(!token){ alert("سجّل الدخول أولاً لحذف الحساب."); location.href = "login.html"; return; }
        backdrop.hidden = false;
        document.body.style.overflow = "hidden";
        input.value = "";
        challenge = "";
        expectedWord = "";
        resetChallengeUi();
        wordBox.setAttribute("dir","ltr");
        wordBox.textContent = "…";
        showError("");
        refreshSubmit();
        try{
            const response = await fetch("/api/user/delete-account/challenge",{
                method:"POST",cache:"no-store",
                headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},
                body:"{}"
            });
            const result = await response.json().catch(()=>({}));
            if(response.status === 403 && result.code === "staff_protected"){
                showProtected();
                refreshSubmit();
                return;
            }
            if(!response.ok || !result.success || !result.word || !result.challenge){
                throw new Error(result.message || "تعذر تجهيز تأكيد الحذف.");
            }
            expectedWord = String(result.word);
            challenge = String(result.challenge);
            wordBox.textContent = expectedWord;
            input.focus();
        }catch(error){
            wordBox.removeAttribute("dir");
            wordBox.textContent = error.message || "تعذر تجهيز تأكيد الحذف. حاول من جديد.";
            showError("");
        }
        refreshSubmit();
    }

    openButton.onclick = open;
    cancel.onclick = close;
    backdrop.addEventListener("click", event => { if(event.target === backdrop) close(); });
    document.addEventListener("keydown", event => {
        if(event.key === "Escape" && !backdrop.hidden) close();
    });
    input.addEventListener("input", refreshSubmit);
    input.addEventListener("keydown", event => {
        if(event.key === "Enter" && !submit.disabled) submit.click();
    });

    submit.onclick = async () => {
        if(busy || input.value.trim() !== expectedWord) return;
        const token = getSettingsAccessToken();
        if(!token){ showError("انتهت جلسة الدخول. سجّل الدخول من جديد."); return; }
        busy = true;
        submit.textContent = "جارٍ حذف الحساب…";
        cancel.disabled = true;
        input.disabled = true;
        showError("");
        refreshSubmit();
        try{
            const response = await fetch("/api/user/delete-account",{
                method:"DELETE",cache:"no-store",
                headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},
                body:JSON.stringify({confirmation:input.value.trim(),challenge})
            });
            const result = await response.json().catch(()=>({}));
            if(!response.ok || !result.success){
                throw new Error(result.message || "تعذر حذف الحساب. حاول من جديد.");
            }
            try{ localStorage.clear(); sessionStorage.clear(); }catch(_){}
            alert(result.message || "تم حذف حسابك نهائيًا.");
            location.replace("home.html");
        }catch(error){
            busy = false;
            submit.textContent = "حذف حسابي نهائيًا";
            cancel.disabled = false;
            input.disabled = false;
            showError(error.message || "تعذر حذف الحساب. حاول من جديد.");
            refreshSubmit();
        }
    };
}

bindSettings();
setupCardStyles();
setupHomeLayoutControls();
setupSearch();
setupTabs();
setupDataTools();
setupDeleteAccount();
