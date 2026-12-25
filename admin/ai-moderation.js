import { supabase } from "../supabase.js";

const $ = (selector) => document.querySelector(selector);
const LEVELS = [2,3,4,5,6,7];
let settingsLoaded=false;
let canEditSettings=false;

async function getToken(){
  const {data,error}=await supabase.auth.getSession();
  if(error)throw error;
  const token=data?.session?.access_token;
  if(!token)throw new Error("انتهت جلسة الإدارة. سجّل الدخول من جديد.");
  return token;
}
async function api(url,options={}){
  const token=await getToken();
  const response=await fetch(url,{
    ...options,
    headers:{
      "Content-Type":"application/json",
      "Accept":"application/json",
      ...(options.headers||{}),
      "Authorization":"Bearer "+token
    },
    cache:"no-store"
  });
  const payload=await response.json().catch(()=>({}));
  if(!response.ok||payload.success!==true)throw new Error(payload.message||"تعذر تنفيذ طلب الإشراف الآلي");
  return payload;
}
function escapeHtml(value){
  return String(value??"").replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
}
function formatDate(value){
  if(!value)return "—";
  const date=new Date(value);
  return Number.isNaN(date.getTime())?String(value):new Intl.DateTimeFormat("ar-MA",{dateStyle:"medium",timeStyle:"short"}).format(date);
}
function setStatus(text,enabled=null){
  const node=$("#aiModerationStatus");
  if(!node)return;
  node.textContent=text;
  node.className="ai-moderation-status"+(enabled===true?" enabled":enabled===false?" disabled":"");
}
function fillSettings(settings){
  $("#aiModerationEnabled").checked=Boolean(settings.enabled);
  $("#aiModerationTextEnabled").checked=Boolean(settings.text_enabled);
  $("#aiModerationImageEnabled").checked=Boolean(settings.image_enabled);
  $("#aiModerationPersonalEnabled").checked=Boolean(settings.block_personal_photos);
  $("#aiModerationSanctionsEnabled").checked=Boolean(settings.auto_sanctions_enabled);
  LEVELS.forEach(level=>{
    const select=document.querySelector('[data-ai-sanction-level="'+level+'"]');
    if(select)select.value=String(settings.sanction_durations?.[String(level)]??({2:60,3:360,4:1440,5:4320,6:10080,7:43200}[level]));
  });
  setStatus(settings.enabled?"الإشراف الآلي مفعّل":"الإشراف الآلي متوقف",Boolean(settings.enabled));
  $("#aiModerationSaveState").textContent=settings.updated_at?"آخر حفظ: "+formatDate(settings.updated_at):"الإعدادات الافتراضية";
}
function decisionLabel(decision){
  if(decision==="temporary_ban")return "حظر مؤقت";
  if(decision==="warning")return "تنبيه أول";
  return "حذف المحتوى";
}
function typeLabel(type){
  return ({social_post:"منشور اجتماعي",social_poll:"تصويت",social_comment:"تعليق منشور",wallpaper_comment:"تعليق خلفية",wallpaper_submission:"طلب خلفية",community_message:"رسالة مجتمع",community_room_message:"رسالة منتدى",profile_media:"صورة الملف الشخصي أو الغلاف",private_message:"رسالة خاصة"})[type]||"محتوى";
}
function reasonLabel(code){
  return ({
    personal_photo:"صورة شخصية لشخص حقيقي",
    sexual_content:"عري أو محتوى جنسي",
    abusive_language:"سبّ أو إساءة أو تهديد"
  })[code]||"مخالفة إرشادات المجتمع";
}
function renderEvents(rows){
  const container=$("#aiModerationEvents");
  if(!container)return;
  if(!rows.length){
    container.innerHTML='<div class="placeholder">لا توجد قرارات إشراف آلي حتى الآن.</div>';
    return;
  }
  container.innerHTML='<div class="ai-moderation-event-list">'+rows.map(row=>{
    const banned=row.decision==="temporary_ban";
    const decisionClass=banned?"temporary_ban":row.decision==="warning"?"warning":"";
    const sanction=row.sanction_until?" · ينتهي الحظر: "+formatDate(row.sanction_until):"";
    return '<article class="ai-moderation-event"><div><strong>'+escapeHtml(row.user_name||"عضو")+' · '+escapeHtml(typeLabel(row.content_type))+'</strong><small>'+escapeHtml(reasonLabel(row.reason_code))+' · المخالفة رقم '+escapeHtml(row.offense_count)+' · '+escapeHtml(formatDate(row.created_at))+escapeHtml(sanction)+'</small></div><span class="event-decision '+decisionClass+'">'+escapeHtml(decisionLabel(row.decision))+'</span></article>';
  }).join("")+'</div>';
}
async function loadEvents(){
  const data=await api("/api/admin/content-moderation/events?limit=25");
  renderEvents(Array.isArray(data.events)?data.events:[]);
}
async function load(){
  const saveBtn=$("#saveAiModerationSettings");
  if(saveBtn)saveBtn.disabled=true;
  setStatus("جارٍ تحميل الإعدادات…");
  try{
    const [data]=await Promise.all([
      api("/api/admin/content-moderation"),
      loadEvents()
    ]);
    fillSettings(data.settings||{});
    settingsLoaded=true;
    try{const me=await api("/api/admin/me");canEditSettings=me.isSiteOwner===true;}catch(_e){canEditSettings=false;}
    const saveBtn=$("#saveAiModerationSettings");
    if(saveBtn){saveBtn.disabled=!canEditSettings;if(!canEditSettings)saveBtn.textContent="إعدادات المراقبة خاصة بالمالك";}
  }catch(error){
    settingsLoaded=false;
    const saveBtn=$("#saveAiModerationSettings");
    if(saveBtn)saveBtn.disabled=true;
    setStatus("تعذر تحميل الإعدادات",false);
    $("#aiModerationSaveState").textContent=error.message||"تعذر الاتصال بالخادم";
    console.error("AI MODERATION ADMIN LOAD:",error);
  }
}
async function save(){
  if(!settingsLoaded||!canEditSettings)return;
  const button=$("#saveAiModerationSettings");
  button.disabled=true;
  button.textContent="جارٍ الحفظ…";
  $("#aiModerationSaveState").textContent="يتم حفظ صلاحيات الإشراف وسُلّم الحظر…";
  try{
    const sanction_durations={};
    LEVELS.forEach(level=>{
      sanction_durations[String(level)]=Number(document.querySelector('[data-ai-sanction-level="'+level+'"]').value);
    });
    const payload={
      enabled:$("#aiModerationEnabled").checked,
      text_enabled:$("#aiModerationTextEnabled").checked,
      image_enabled:$("#aiModerationImageEnabled").checked,
      block_personal_photos:$("#aiModerationPersonalEnabled").checked,
      auto_sanctions_enabled:$("#aiModerationSanctionsEnabled").checked,
      sanction_durations
    };
    const result=await api("/api/admin/content-moderation",{method:"PATCH",body:JSON.stringify(payload)});
    fillSettings(result.settings||payload);
    $("#aiModerationSaveState").textContent="تم حفظ إعدادات الذكاء الاصطناعي.";
  }catch(error){
    $("#aiModerationSaveState").textContent=error.message||"تعذر حفظ الإعدادات";
    console.error("AI MODERATION ADMIN SAVE:",error);
  }finally{
    button.disabled=!settingsLoaded||!canEditSettings;
    button.textContent=canEditSettings?"حفظ صلاحيات الذكاء الاصطناعي":"إعدادات المراقبة خاصة بالمالك";
  }
}
$("#saveAiModerationSettings")?.addEventListener("click",save);
$("#refreshAiModerationEvents")?.addEventListener("click",async()=>{
  const button=$("#refreshAiModerationEvents");
  button.disabled=true;
  try{await loadEvents();}catch(error){$("#aiModerationEvents").textContent=error.message||"تعذر تحديث السجل";}
  finally{button.disabled=false;}
});
load();
