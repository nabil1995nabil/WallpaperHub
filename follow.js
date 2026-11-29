import { supabase } from "./supabase.js";
const $=(selector,root=document)=>root.querySelector(selector),$$=(selector,root=document)=>Array.from(root.querySelectorAll(selector));
const params=new URLSearchParams(location.search);
const state={uid:String(params.get("uid")||"").trim(),type:params.get("type")==="following"?"following":"followers",user:null,owner:null,offset:0,limit:24,total:0,more:true,loading:false,rows:[],query:""};
const list=$("#followList"),loadMore=$("#followLoadMore"),toastNode=$("#followToast");let toastTimer=0;
function esc(value){return String(value==null?"":value).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function safeImage(value){const url=String(value||"").trim();if(!url)return "";if(url.startsWith("/")&&!url.startsWith("//"))return url;try{const parsed=new URL(url);return parsed.protocol==="https:"?parsed.href:"";}catch(_){return "";}}
function toast(message){toastNode.textContent=String(message||"");toastNode.classList.add("show");clearTimeout(toastTimer);toastTimer=setTimeout(()=>toastNode.classList.remove("show"),2600);}
async function authHeaders(){const {data,error}=await supabase.auth.getSession();if(error)throw error;const token=data?.session?.access_token||"";return token?{Authorization:"Bearer "+token,Accept:"application/json"}:{Accept:"application/json"};}
async function getJson(url,options){const response=await fetch(url,{cache:"no-store",...(options||{})});const payload=await response.json().catch(()=>({}));if(!response.ok||payload.success===false)throw new Error(payload.message||"تعذر تحميل بيانات المتابعة");return payload;}
function showState(title,message,icon){list.innerHTML='<div class="follow-state"><span class="material-icons" aria-hidden="true">'+esc(icon||"group_off")+'</span><b>'+esc(title)+'</b><p>'+esc(message||"")+'</p></div>';}
function updateTabs(){
 $$(".follow-tab").forEach(button=>{const active=button.dataset.followType===state.type;button.classList.toggle("active",active);button.setAttribute("aria-selected",active?"true":"false");});
 $("#followPageTitle").textContent=state.type==="followers"?"المتابعون":"الحسابات التي أتابعها";
 $("#followListHeading").textContent=state.type==="followers"?"الأشخاص الذين يتابعون الحساب":"الأشخاص الذين يتابعهم الحساب";
 $("#followListHint").textContent=state.type==="followers"?"تعرّف على الأشخاص المهتمين بما تشاركه.":"اكتشف الحسابات التي يتابعها هذا العضو.";
 $("#followTotalLabel").textContent=state.type==="followers"?"متابع":"حساب";
}
function updateFollowButton(button,user){
 const following=Boolean(user.is_following),allowed=user.can_follow!==false||following;
 button.classList.toggle("is-following",following);
 button.innerHTML=following?'<span class="material-icons">check</span><span>تتابعه</span>':'<span class="material-icons">person_add_alt_1</span><span>متابعة</span>';
 button.setAttribute("aria-pressed",following?"true":"false");button.title=allowed?(following?"إلغاء المتابعة":"متابعة"):"صاحب الحساب لا يستقبل متابعات";
 button.disabled=!allowed||button.dataset.busy==="true";
}
function renderRows(){
 const query=state.query.trim().toLocaleLowerCase(),rows=state.rows.filter(user=>!query||(String(user.full_name||"")+" "+String(user.username||"")).toLocaleLowerCase().includes(query));
 $("#followTotal").textContent=Number(state.total||0).toLocaleString("ar-MA");loadMore.hidden=!state.more;
 if(!rows.length){if(state.rows.length&&query)showState("لا توجد نتائج مطابقة","جرّب اسماً أو اسم مستخدم مختلفاً.","search_off");else showState(state.type==="followers"?"لا يوجد متابعون بعد":"لم تتم متابعة أي حساب بعد",state.type==="followers"?"عندما يتابعك أحد أعضاء WallpaperHub سيظهر هنا.":"عندما تتابع حساباً سيظهر هنا، ويمكنك اكتشاف حسابات جديدة من منشورات المجتمع.",state.type==="followers"?"group_add":"person_search");return;}
 list.innerHTML=rows.map(user=>{
  const uid=String(user.id||""),avatar=safeImage(user.avatar_url),name=String(user.full_name||"عضو WallpaperHub"),username=String(user.username||"").replace(/^@/,"");
  const self=Boolean(state.user&&uid===String(state.user.id)),action=self?"":'<button class="follow-action" type="button" data-follow-user="'+esc(uid)+'"></button>';
  return '<article class="follow-person" data-user-row="'+esc(uid)+'"><a class="follow-person-main" href="profile.html?uid='+encodeURIComponent(uid)+'"><span class="follow-person-avatar">'+(avatar?'<img src="'+esc(avatar)+'" alt="" loading="lazy" referrerpolicy="no-referrer">':esc(name.trim().slice(0,1)||"ع"))+'</span><span class="follow-person-copy"><span class="follow-person-name"><strong>'+esc(name)+'</strong>'+(user.is_verified?'<span class="material-icons" aria-label="حساب موثق">verified</span>':"")+'</span>'+(username?'<small>@'+esc(username)+'</small>':'<small>عضو في WallpaperHub</small>')+'</span></a>'+action+'</article>';
 }).join("");
 $$(".follow-action",list).forEach(button=>{const user=state.rows.find(row=>String(row.id)===String(button.dataset.followUser));if(user)updateFollowButton(button,user);});
}
async function loadPage(reset){
 if(state.loading)return;if(reset){state.offset=0;state.rows=[];state.more=true;list.setAttribute("aria-busy","true");list.innerHTML='<div class="follow-state"><span class="follow-spinner"></span><b>جارٍ تحميل القائمة…</b></div>';}if(!state.more)return;
 state.loading=true;loadMore.disabled=true;
 try{
  const headers=await authHeaders(),url="/api/users/"+encodeURIComponent(state.uid)+"/follow-list?type="+encodeURIComponent(state.type)+"&limit="+state.limit+"&offset="+state.offset;
  const result=await getJson(url,{headers}),incoming=Array.isArray(result.users)?result.users:[];
  state.rows=reset?incoming:state.rows.concat(incoming);state.total=Number(result.total||0);state.offset+=incoming.length;state.more=Boolean(result.has_more);renderRows();
 }catch(error){console.error("FOLLOW PAGE LOAD:",error);if(reset)showState("تعذر تحميل القائمة",error.message||"تحقق من اتصالك ثم حاول مرة أخرى.","cloud_off");else toast(error.message||"تعذر تحميل المزيد");}
 finally{state.loading=false;list.setAttribute("aria-busy","false");loadMore.disabled=false;loadMore.hidden=!state.more;}
}
async function toggleFollow(uid,button){
 if(!state.user){toast("سجّل الدخول أولاً حتى تتمكن من متابعة الأعضاء");return;}
 const user=state.rows.find(row=>String(row.id)===String(uid));if(!user||!button||button.disabled)return;
 button.dataset.busy="true";updateFollowButton(button,user);
 try{
  const headers=await authHeaders(),result=await getJson("/api/users/"+encodeURIComponent(uid)+"/follow",{method:"POST",headers:{"Content-Type":"application/json",...headers},body:"{}"});
  user.is_following=Boolean(result.is_following);user.can_follow=true;button.dataset.busy="false";
  if(state.type==="following"&&!user.is_following){state.rows=state.rows.filter(row=>String(row.id)!==String(uid));state.total=Math.max(0,state.total-1);renderRows();}else updateFollowButton(button,user);
  window.dispatchEvent(new CustomEvent("wallpaperhub:follow-changed",{detail:{userId:String(uid),isFollowing:user.is_following}}));toast(user.is_following?"تمت متابعة الحساب":"تم إلغاء المتابعة");
 }catch(error){button.dataset.busy="false";updateFollowButton(button,user);toast(error.message||"تعذرت متابعة الحساب");}
}
async function initialize(){
 try{
  const {data,error}=await supabase.auth.getSession();if(error)throw error;state.user=data?.session?.user||null;if(!state.uid&&state.user)state.uid=String(state.user.id);
  if(!state.uid){location.replace("/login.html");return;}
  const headers=await authHeaders(),profile=await getJson("/api/users/"+encodeURIComponent(state.uid)+"/profile",{headers});state.owner=profile.user||{};
  const avatar=safeImage(state.owner.avatar_url||"");if(avatar)$("#followOwnerProfile").innerHTML='<img src="'+esc(avatar)+'" alt="" referrerpolicy="no-referrer">';
  $("#followOwnerProfile").href="profile.html?uid="+encodeURIComponent(state.uid);
  $("#followPageSubtitle").textContent=state.user&&String(state.user.id)===state.uid?"هذه قائمتك، ويمكنك إدارة متابعاتك في أي وقت.":"قائمة المتابعة الخاصة بـ "+(state.owner.full_name||"هذا العضو")+".";
  updateTabs();await loadPage(true);
  supabase.auth.onAuthStateChange((_event,session)=>{state.user=session?.user||null;state.rows=[];state.offset=0;loadPage(true);});
 }catch(error){console.error("FOLLOW PAGE INIT:",error);showState("تعذر فتح صفحة المتابعة",error.message||"أعد المحاولة بعد التحقق من الاتصال.","cloud_off");}
}
$("#followBack").addEventListener("click",()=>history.length>1?history.back():location.assign("profile.html?uid="+encodeURIComponent(state.uid)));
$("#followLoadMore").addEventListener("click",()=>loadPage(false));
$("#followSearch").addEventListener("input",event=>{state.query=event.target.value||"";renderRows();});
$$(".follow-tab").forEach(button=>button.addEventListener("click",()=>{const next=button.dataset.followType;if(!["followers","following"].includes(next)||next===state.type)return;state.type=next;params.set("type",next);history.replaceState(null,"",location.pathname+"?"+params.toString());state.query="";$("#followSearch").value="";updateTabs();loadPage(true);}));
list.addEventListener("click",event=>{const button=event.target.closest("[data-follow-user]");if(!button)return;event.preventDefault();event.stopPropagation();toggleFollow(button.dataset.followUser,button);});
initialize();
