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
