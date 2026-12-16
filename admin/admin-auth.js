import { supabase } from "../supabase.js";

function userName(user){
    const m=user?.user_metadata||{};
    return String(m.full_name||m.name||m.user_name||m.preferred_username||user?.email?.split("@")[0]||"مالك الموقع").trim();
}
function userAvatar(user){
    const m=user?.user_metadata||{};
    return String(m.avatar_url||m.picture||m.avatar||"").trim();
}
function initials(name){return String(name||"W").trim().slice(0,1).toUpperCase();}

function ensurePageBar(){
    if(document.getElementById("adminPageBar"))return;
    const bar=document.createElement("div");
    bar.id="adminPageBar";
    bar.className="admin-page-bar";
    bar.innerHTML=`
      <a class="admin-page-home" href="admin.html">🏠 لوحة التحكم</a>
      <div class="admin-page-account">
        <span class="admin-page-online">● متصل</span>
        <div class="admin-page-avatar" id="adminPageAvatar"></div>
        <div class="admin-page-user"><strong id="adminPageName">مالك الموقع</strong><small id="adminPageEmail"></small></div>
        <button id="adminPageLogout" type="button">🚪 خروج</button>
      </div>`;
    document.body.prepend(bar);
}
function paintAccount(user){
    const name=userName(user),avatar=userAvatar(user);
    [document.getElementById("adminUserName"),document.getElementById("adminPageName"),document.getElementById("adminUserNameCard")]
        .forEach(el=>{if(el)el.textContent=name;});
    [document.getElementById("adminUserEmail"),document.getElementById("adminPageEmail")]
        .forEach(el=>{if(el)el.textContent=user?.email||"";});
    [document.getElementById("adminUserAvatar"),document.getElementById("adminPageAvatar")]
        .forEach(el=>{
            if(!el)return;
            el.innerHTML=avatar?`<img src="${avatar.replace(/"/g,"&quot;")}" alt="">`:`<span>${initials(name)}</span>`;
        });
}
async function clearOwnerCookie(){
    try{await fetch("/api/admin/session/logout",{method:"POST",credentials:"same-origin",cache:"no-store"});}
    catch(_error){}
}
async function denyAdminAccess(){
    await clearOwnerCookie();
    window.location.replace("/admin");
}
async function requireAdminPage(){
    const {data,error}=await supabase.auth.getSession();
    if(error||!data?.session?.user){await denyAdminAccess();return null;}
    const session=data.session;
    const response=await fetch("/api/admin/me",{
        headers:{Authorization:`Bearer ${session.access_token}`},
        cache:"no-store"
    });
    const result=await response.json().catch(()=>({}));
    if(!response.ok||result.isSiteOwner!==true){await denyAdminAccess();return null;}
    await fetch("/api/admin/session",{
        method:"POST",
        headers:{Authorization:`Bearer ${session.access_token}`,Accept:"application/json"},
        credentials:"same-origin",cache:"no-store"
    }).catch(()=>{});
    paintAccount(session.user);
    return session;
}
function setupLogout(){
    [document.getElementById("logoutBtn"),document.getElementById("adminPageLogout")].filter(Boolean).forEach(btn=>{
        btn.addEventListener("click",async()=>{
            btn.disabled=true;
            await clearOwnerCookie();
            await supabase.auth.signOut({scope:"local"});
            location.href="/profile.html";
        });
    });
}
document.addEventListener("DOMContentLoaded",async()=>{
    if(!document.body.classList.contains("admin-main-page") && !document.body.classList.contains("contact-inbox-page"))ensurePageBar();
    const session=await requireAdminPage();
    if(!session)return;
    setupLogout();
    window.wallpaperHubAdminSession=session;
});
