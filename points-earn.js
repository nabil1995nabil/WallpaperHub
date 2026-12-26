import { supabase } from "./supabase.js";

const $ = id => document.getElementById(id);
const referralInput = $("referralLink");
const copyButton = $("referralCopyBtn");
const shareButton = $("referralShareBtn");
const statusNode = $("referralStatus");
const loginLink = $("referralLoginLink");

function setStatus(message,kind=""){
    if(!statusNode) return;
    statusNode.textContent=String(message||"");
    statusNode.classList.toggle("is-error",kind==="error");
    statusNode.classList.toggle("is-success",kind==="success");
}

function formatReferralPoints(value){
    const n=Number(value||0);
    return Number.isFinite(n)?n.toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2}):"0.00";
}

function setActionsEnabled(enabled){
    if(copyButton) copyButton.disabled=!enabled;
    if(shareButton) shareButton.disabled=!enabled;
    if(referralInput) referralInput.disabled=!enabled;
}

async function loadReferralDetails(){
    try{
        const {data,error}=await supabase.auth.getSession();
        if(error) throw error;
        const token=data?.session?.access_token;
        if(!token){
            setActionsEnabled(false);
            if(referralInput) referralInput.placeholder="سجّل الدخول لإنشاء رابط الدعوة";
            if($("referralCount")) $("referralCount").textContent="—";
            if($("referralPoints")) $("referralPoints").textContent="—";
            if(loginLink) loginLink.hidden=false;
            setStatus("سجّل الدخول إلى حسابك حتى تحصل على رابط دعوة خاص بك.");
            return;
        }

        const response=await fetch("/api/referrals/me",{
            method:"GET",
            headers:{Authorization:"Bearer "+token,Accept:"application/json"},
            cache:"no-store"
        });
        const result=await response.json().catch(()=>({}));
        if(!response.ok || result.success!==true) throw new Error(result.message||"تعذر تحميل رابط الدعوة.");

        if(referralInput) referralInput.value=String(result.referralUrl||"");
        if($("referralCount")) $("referralCount").textContent=String(Number(result.referralCount||0));
        if($("referralPoints")) $("referralPoints").textContent=formatReferralPoints(result.pointsEarned);
        setActionsEnabled(Boolean(result.referralUrl));
        if(loginLink) loginLink.hidden=true;
        setStatus("رابطك جاهز للمشاركة. كل تسجيل جديد ومؤكد عبره يمنحك 5 نقاط.", "success");
    }catch(error){
        console.error("REFERRAL DETAILS LOAD:",error?.message||error);
        setActionsEnabled(false);
        setStatus(error?.message||"تعذر تحميل رابط الدعوة حالياً.", "error");
    }
}

async function copyReferralLink(){
    const value=String(referralInput?.value||"").trim();
    if(!value) return;
    try{
        if(navigator.clipboard?.writeText){
            await navigator.clipboard.writeText(value);
        }else{
            referralInput.focus();
            referralInput.select();
            const copied=document.execCommand("copy");
            referralInput.setSelectionRange(0,0);
            if(!copied) throw new Error("تعذر نسخ الرابط من هذا المتصفح.");
        }
        setStatus("تم نسخ رابط الدعوة. شاركه مع أصدقائك!", "success");
    }catch(error){
        setStatus(error?.message||"تعذر نسخ الرابط. اضغط مطولاً على الرابط لنسخه.", "error");
    }
}

async function shareReferralLink(){
    const value=String(referralInput?.value||"").trim();
    if(!value) return;
    const shareData={
        title:"دعوة إلى WallpaperHub",
        text:"انضم إلى WallpaperHub واكتشف الخلفيات وشارك إبداعك. هذا رابط دعوتي:",
        url:value
    };
    if(typeof navigator.share==="function"){
        try{
            await navigator.share(shareData);
            setStatus("تم فتح المشاركة. شكراً لمشاركة WallpaperHub!", "success");
            return;
        }catch(error){
            if(error?.name==="AbortError") return;
        }
    }
    await copyReferralLink();
    setStatus("نسخنا الرابط لك؛ أرسله إلى أصدقائك من التطبيق الذي تفضله.", "success");
}

copyButton?.addEventListener("click",copyReferralLink);
shareButton?.addEventListener("click",shareReferralLink);
window.addEventListener("wallpaperHubPointsChanged",event=>{
    if(event?.detail?.source==="referral") void loadReferralDetails();
});
void loadReferralDetails();

/* Rewarded ads: points are granted ONLY by the server after a signed
   AdMob server-side verification callback. This page never grants points
   from a client-side "ad finished" claim; it only starts a signed session,
   asks the Android bridge to show the ad, then polls the server. */
const rewardedBtn = $("rewardedAdBtn");
const rewardedBtnText = $("rewardedAdBtnText");
const rewardedStatus = $("rewardedAdStatus");
let rewardedState = null;
let rewardedBusy = false;
let rewardedPollTimer = null;

function setRewardedStatus(message, kind = "") {
    if (!rewardedStatus) return;
    rewardedStatus.textContent = String(message || "");
    rewardedStatus.classList.toggle("is-error", kind === "error");
    rewardedStatus.classList.toggle("is-success", kind === "success");
}

function rewardedBridge() {
    const bridge = window.WallpaperHubAndroid || window.Android || window.AndroidBridge || null;
    return bridge && typeof bridge.showRewardedAd === "function" ? bridge : null;
}

async function rewardedApi(path, options = {}) {
    const { data, error } = await supabase.auth.getSession();
    if (error) throw error;
    const token = data?.session?.access_token;
    if (!token) {
        const err = new Error("سجّل الدخول أولاً حتى تُضاف النقاط إلى حسابك.");
        err.code = "LOGIN_REQUIRED";
        throw err;
    }
    const response = await fetch(path, {
        ...options,
        headers: { Authorization: "Bearer " + token, Accept: "application/json", ...(options.headers || {}) },
        cache: "no-store"
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || result.success !== true) {
        throw new Error(result.message || "تعذر الاتصال بخادم المكافآت.");
    }
    return result;
}

function renderRewardedState(state) {
    rewardedState = state;
    if ($("rewardedPointsValue")) $("rewardedPointsValue").textContent = Number(state.pointsPerAd || 0.5).toFixed(2);
    if ($("rewardedTodayCount")) $("rewardedTodayCount").textContent = String(Number(state.todayCount || 0));
    if ($("rewardedDailyCap")) $("rewardedDailyCap").textContent = String(Number(state.dailyCap || 10));
    if ($("rewardedBalance")) $("rewardedBalance").textContent = state.balance == null ? "—" : Number(state.balance).toFixed(2);
    if (!rewardedBtn || rewardedBusy) return;
    const bridge = rewardedBridge();
    if (state.dailyLimitReached) {
        rewardedBtn.disabled = true;
        rewardedBtnText.textContent = "وصلت إلى حد اليوم";
        setRewardedStatus("أكملت كل إعلانات المكافآت المتاحة اليوم. عد غداً للمزيد.");
    } else if (!state.configured) {
        rewardedBtn.disabled = true;
        rewardedBtnText.textContent = "الإعلانات المكافِئة قيد التجهيز";
        setRewardedStatus("وحدة الإعلان المكافئ لم تُربط بعد من الإدارة، لذلك لا يمكن منح نقاط الآن.");
    } else if (!bridge) {
        rewardedBtn.disabled = false;
        rewardedBtnText.textContent = "شاهد إعلاناً واكسب النقاط";
        setRewardedStatus("الإعلانات المكافِئة تعمل داخل تطبيق WallpaperHub. افتح هذه الصفحة من التطبيق بعد تحديثه.");
    } else {
        rewardedBtn.disabled = false;
        rewardedBtnText.textContent = "شاهد إعلاناً واكسب " + Number(state.pointsPerAd || 0.5).toFixed(2) + " نقطة";
        setRewardedStatus(state.cooldownSeconds > 0
            ? "انتظر " + state.cooldownSeconds + " ثانية قبل الإعلان التالي."
            : "اضغط الزر، شاهد الإعلان حتى النهاية، وستُضاف النقاط بعد تأكيد الخادم.");
        if (state.cooldownSeconds > 0) rewardedBtn.disabled = true;
    }
}

async function loadRewardedState() {
    if (!rewardedBtn) return;
    try {
        renderRewardedState(await rewardedApi("/api/rewards/rewarded/status"));
    } catch (error) {
        rewardedBtn.disabled = true;
        if (rewardedBtnText) rewardedBtnText.textContent = error.code === "LOGIN_REQUIRED" ? "سجّل الدخول للمشاهدة" : "تعذر تحميل المكافآت";
        setRewardedStatus(error.message || "تعذر تحميل حالة المكافآت.", "error");
    }
}

function stopRewardedPolling() {
    if (rewardedPollTimer) clearInterval(rewardedPollTimer);
    rewardedPollTimer = null;
}

function pollRewardedSession(sessionToken) {
    stopRewardedPolling();
    let attempts = 0;
    rewardedPollTimer = setInterval(async () => {
        attempts += 1;
        try {
            const result = await rewardedApi("/api/rewards/rewarded/session-status?session=" + encodeURIComponent(sessionToken));
            if (result.granted) {
                stopRewardedPolling();
                rewardedBusy = false;
                setRewardedStatus("تم تأكيد المشاهدة وأُضيفت " + Number(result.points || 0.5).toFixed(2) + " نقطة إلى رصيدك.", "success");
                window.dispatchEvent(new CustomEvent("wallpaperHubPointsChanged", { detail: { source: "rewarded_ad", points: Number(result.points || 0.5) } }));
                await loadRewardedState();
                return;
            }
        } catch (_error) { /* keep polling briefly; SSV can lag */ }
        if (attempts >= 20) {
            stopRewardedPolling();
            rewardedBusy = false;
            setRewardedStatus("انتهى الإعلان، لكن تأكيد الخادم لم يصل بعد. حدّث الصفحة بعد قليل للتحقق من رصيدك.");
            void loadRewardedState();
        }
    }, 3000);
}

/* Native bridge contract (next APK): showRewardedAd(customData, userId)
   loads a Rewarded ad with ServerSideVerificationOptions(userId, customData)
   and calls window.__whRewardedAdResult("earned"|"dismissed"|"failed"). */
window.__whRewardedAdResult = function (result) {
    if (result === "earned") {
        setRewardedStatus("أحسنت! ننتظر تأكيد خادم الإعلانات لإضافة النقاط…");
        if (window.__whRewardedSessionToken) pollRewardedSession(window.__whRewardedSessionToken);
    } else if (result === "dismissed") {
        rewardedBusy = false;
        setRewardedStatus("أُغلق الإعلان قبل اكتماله، لذلك لم تُضاف نقاط.", "error");
        void loadRewardedState();
    } else {
        rewardedBusy = false;
        setRewardedStatus("لا يوجد إعلان متاح الآن. حاول بعد قليل.", "error");
        void loadRewardedState();
    }
};

rewardedBtn?.addEventListener("click", async () => {
    if (rewardedBusy) return;
    const bridge = rewardedBridge();
    if (!bridge) {
        setRewardedStatus("افتح WallpaperHub من التطبيق المحدّث لمشاهدة الإعلان المكافئ. في المتصفح لا يمكن منح نقاط مقابل إعلان عادي.", "error");
        return;
    }
    rewardedBusy = true;
    rewardedBtn.disabled = true;
    rewardedBtnText.textContent = "جارٍ تجهيز الإعلان…";
    try {
        const session = await rewardedApi("/api/rewards/rewarded/session", { method: "POST" });
        window.__whRewardedSessionToken = session.sessionToken;
        setRewardedStatus("جارٍ فتح الإعلان… شاهده حتى النهاية.");
        bridge.showRewardedAd(String(session.sessionToken), String(session.userId));
        /* Safety: if the bridge never answers, unlock and poll once. */
        setTimeout(() => {
            if (rewardedBusy && !rewardedPollTimer) pollRewardedSession(session.sessionToken);
        }, 90000);
    } catch (error) {
        rewardedBusy = false;
        setRewardedStatus(error.message || "تعذر بدء الإعلان المكافئ.", "error");
        void loadRewardedState();
    }
});

void loadRewardedState();
