/* WallpaperHub — Admin Users
   Fixed version
   - Fixes temporary-ban duration values (1h/6h/24h/3d/7d/30d)
   - Uses customBanDate for custom bans
   - Normalizes owned medal key returned by the backend
   - Removes misplaced drawer-jump code and duplicate loadUsers()
   - Keeps verification in user_profile_sync
*/

import { supabase } from "../supabase.js";

async function loadAdminIdentity(){
  const nameEl = document.getElementById("adminPageUserName");
  const emailEl = document.getElementById("adminPageUserEmail");
  const avatarEl = document.getElementById("adminPageUserAvatar");

  try{
    const { data, error } = await supabase.auth.getSession();
    if(error || !data?.session){
      location.href = "/admin";
      return;
    }

    const session = data.session;
    const user = session.user;

    const response = await fetch("/api/admin/me", {
      method:"GET",
      headers:{ Authorization:`Bearer ${session.access_token}` },
      cache:"no-store"
    });

    const result = await response.json().catch(() => ({}));
    window.__whIsOwner = result.isSiteOwner === true;
    const roleSelect=document.getElementById("roleSelect"), saveRole=document.getElementById("saveRole");
    if(roleSelect) roleSelect.disabled = !window.__whIsOwner;
    if(saveRole){ saveRole.disabled = !window.__whIsOwner; if(!window.__whIsOwner) saveRole.textContent="تغيير الدور خاص بالمالك"; }
    if(!response.ok || !result.isAdmin){
      location.href = "/admin";
      return;
    }

    const metadata = user?.user_metadata || {};
    let profile = null;

    try{
      const { data:profileRow } = await supabase
        .from("user_profile_sync")
        .select("full_name,username,avatar_url")
        .eq("user_id", user.id)
        .maybeSingle();
      profile = profileRow || null;
    }catch(profileError){
      console.warn("ADMIN PROFILE LOAD:", profileError);
    }

    const displayName =
      profile?.full_name ||
      metadata.full_name ||
      metadata.name ||
      metadata.user_name ||
      profile?.username ||
      metadata.username ||
      user?.email?.split("@")[0] ||
      "المدير";

    if(nameEl) nameEl.textContent = displayName;
    if(emailEl) emailEl.textContent = user?.email || "—";

    const avatarUrl =
      profile?.avatar_url ||
      metadata.avatar_url ||
      metadata.picture ||
      metadata.avatar ||
      "";

    if(avatarEl){
      avatarEl.innerHTML = "";
      if(avatarUrl){
        const img = document.createElement("img");
        img.src = avatarUrl;
        img.alt = displayName;
        img.referrerPolicy = "no-referrer";
        img.onerror = () => {
          avatarEl.innerHTML = '<span class="material-icons-round">person</span>';
        };
        avatarEl.appendChild(img);
      }else{
        avatarEl.innerHTML = '<span class="material-icons-round">person</span>';
      }
    }
  }catch(error){
    console.error("ADMIN IDENTITY ERROR:", error);
    if(emailEl) emailEl.textContent = "تعذر تحميل بيانات الحساب";
  }
}

document.addEventListener("DOMContentLoaded", loadAdminIdentity);

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];

let users = [];
let selected = null;
let selectedDetail = null;
let activeFilter = "all";
let currentPage = 1;
const PAGE_SIZE = 18;
let communityReports = [];
let activeReportStatus = "all";
let activeReportPriority = "all";
let activeMemberReportKind = "all";
let selectedCommunityReport = null;
let activeWorkspace = "members";

function esc(v){
  return String(v ?? "").replace(/[&<>"']/g, c => ({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
  }[c]));
}

function fmt(v){
  if(!v) return "—";
  const d = new Date(v);
  if(Number.isNaN(d.getTime())) return String(v);
  return new Intl.DateTimeFormat("ar", {
    dateStyle:"medium",
    timeStyle:"short"
  }).format(d);
}

function avatar(u){
  return u?.avatar_url || u?.avatar ||
    "https://ui-avatars.com/api/?name=" +
    encodeURIComponent(u?.name || u?.username || "U") +
    "&background=eaf3ff&color=168bf0";
}

function isNew(u){
  if(!u?.created_at) return false;
  const d = new Date(u.created_at);
  if(Number.isNaN(d.getTime())) return false;
  return d.toDateString() === new Date().toDateString();
}

function isBanned(u){
  return ["banned","blocked"].includes(
    String(u?.status || "").toLowerCase()
  );
}

function isActive(u){
  return !isBanned(u) &&
    String(u?.status || "active").toLowerCase() === "active";
}

function showToast(msg){
  const t = $("#toast");
  if(!t) return;
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => t.classList.remove("show"), 2600);
}

async function getToken(){
  try{
    const { data, error } = await supabase.auth.getSession();
    if(error){
      console.warn("تعذر قراءة جلسة Supabase:", error);
      return "";
    }
    return data?.session?.access_token || "";
  }catch(error){
    console.warn("تعذر قراءة جلسة Supabase:", error);
    return "";
  }
}

async function api(url, options = {}){
  const token = await getToken();

  if(!token){
    const error = new Error("انتهت جلسة الإدارة. أعد فتح لوحة التحكم.");
    error.code = "AUTH_REQUIRED";
    throw error;
  }

  const headers = {
    "Content-Type":"application/json",
    ...(options.headers || {}),
    Authorization:`Bearer ${token}`
  };

  const response = await fetch(url, {...options, headers, cache:"no-store"});

  let data = {};
  try{ data = await response.json(); }catch{}

  if(response.status === 401 || response.status === 403){
    const error = new Error(data.message || "انتهت صلاحية جلسة الإدارة.");
    error.code = "AUTH_REQUIRED";
    throw error;
  }

  if(!response.ok){
    throw new Error(data.message || `HTTP ${response.status}`);
  }

  return data;
}

function renderStats(stats){
  const fallback = {
    total_users:users.length,
    new_today:users.filter(isNew).length,
    verified:users.filter(u => u.is_verified).length,
    banned:users.filter(isBanned).length,
    disabled:users.filter(u => String(u?.status || "").toLowerCase() === "disabled").length,
    admins:users.filter(u => String(u?.role || u?.control_role || "").toLowerCase() === "admin").length,
    active_now:users.filter(u => {
      if(!u.last_sign_in_at) return false;
      const t = new Date(u.last_sign_in_at).getTime();
      return Number.isFinite(t) && Date.now() - t <= 15 * 60 * 1000;
    }).length
  };

  const s = stats || fallback;
  $("#statTotal").textContent = s.total_users ?? fallback.total_users;
  $("#statNew").textContent = s.new_today ?? fallback.new_today;
  $("#statVerified").textContent = s.verified ?? fallback.verified;
  $("#statBanned").textContent = s.banned ?? fallback.banned;
  $("#statActive").textContent = s.active_now ?? fallback.active_now;
  if($("#statDisabled")) $("#statDisabled").textContent = s.disabled ?? fallback.disabled;
  if($("#statAdmins")) $("#statAdmins").textContent = s.admins ?? fallback.admins;
}

function matches(u){
  const query = ($("#userSearch")?.value || "").trim().toLowerCase();
  const searchable = [u.name,u.username,u.uid || u.id,u.email].join(" ").toLowerCase();
  if(query && !searchable.includes(query)) return false;
  const status=String(u?.status || "active").toLowerCase();
  const role=String(u?.role || u?.control_role || "user").toLowerCase();
  const activity=new Date(u?.last_activity_at || u?.last_sign_in_at || 0).getTime();
  const online=Number.isFinite(activity) && activity>0 && Date.now()-activity<=15*60*1000;
  if(activeFilter==="active" && status!=="active") return false;
  if(activeFilter==="disabled" && status!=="disabled") return false;
  if(activeFilter==="online" && !online) return false;
  if(activeFilter==="verified" && !u.is_verified) return false;
  if(activeFilter==="unverified" && u.is_verified) return false;
  if(activeFilter==="banned" && !isBanned(u)) return false;
  if(activeFilter==="admin" && role!=="admin") return false;
  if(activeFilter==="moderator" && role!=="moderator") return false;
  if(activeFilter==="new" && !isNew(u)) return false;
  return true;
}
function renderPagination(total){
  const pages=Math.max(1,Math.ceil(total/PAGE_SIZE));
  currentPage=Math.min(Math.max(1,currentPage),pages);
  const prev=$("#prevUsers"),next=$("#nextUsers"),label=$("#pageIndicator");
  if(prev)prev.disabled=currentPage<=1;
  if(next)next.disabled=currentPage>=pages;
  if(label)label.textContent=currentPage+" / "+pages;
}
function renderUsers(){
  const list=$("#usersList"); if(!list)return;
  const filtered=users.filter(matches).sort((a,b)=>(new Date(b.created_at||0).getTime()||0)-(new Date(a.created_at||0).getTime()||0));
  const pages=Math.max(1,Math.ceil(filtered.length/PAGE_SIZE)); currentPage=Math.min(Math.max(1,currentPage),pages);
  const start=(currentPage-1)*PAGE_SIZE,rows=filtered.slice(start,start+PAGE_SIZE);
  $("#resultCount").textContent=filtered.length+" من "+users.length+" مستخدم";
  list.innerHTML=rows.map((u,index)=>{
    const id=String(u.id||u.uid||""),role=String(u.role||u.control_role||"user").toLowerCase(),status=String(u.status||"active").toLowerCase(),name=u.name||u.username||"مستخدم";
    const state=isBanned(u)?'<span class="badge banned">محظور</span>':status==="disabled"?'<span class="badge disabled">معطل</span>':'<span class="badge">نشط</span>';
    const active=selected&&String(selected.id||selected.uid)===id?" selected":"";
    const verified=u.is_verified?'<span class="badge verified">موثق</span>':"";
    const roleTag=role==="admin"?'<span class="badge admin">Admin</span>':role==="moderator"?'<span class="badge">Moderator</span>':"";
    return '<article class="user-row'+active+'" data-id="'+esc(id)+'" tabindex="0" role="button" aria-label="فتح صفحة '+esc(name)+'">'+
      '<img class="user-avatar" src="'+esc(avatar(u))+'" alt="" loading="lazy" referrerpolicy="no-referrer">'+
      '<div class="user-main"><strong>'+esc(name)+'</strong><small>@'+esc(u.username||"—")+' · '+esc(u.email||u.uid||id)+'</small><div class="row-status">'+verified+roleTag+state+'</div></div>'+
      '<div class="row-meta"><span class="row-number">'+String(start+index+1).padStart(3,"0")+'</span></div></article>';
  }).join("");
  $("#emptyState").hidden=filtered.length>0; renderPagination(filtered.length);
  $$(".user-row").forEach(row=>{
    const open=()=>openDrawer(row.dataset.id); row.addEventListener("click",open);
    row.addEventListener("keydown",event=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();open();}});
  });
}
/* Backend returns owned medals as { key, awarded_at, metadata }.
   Older frontend code expected medal_key, so normalize both shapes here. */
function medalKey(row){
  return String(row?.key ?? row?.medal_key ?? "");
}

function renderMedals(detail){
  const list = $("#medalsList");
  if(!list) return;

  const catalog = Array.isArray(detail?.medals) ? detail.medals : [];
  const owned = Array.isArray(detail?.owned_medals) ? detail.owned_medals : [];
  const ownedKeys = new Set(owned.map(medalKey).filter(Boolean));

  if(!catalog.length){
    list.innerHTML = '<div class="placeholder">لا توجد ميداليات معرفة حاليًا.</div>';
    return;
  }

  list.innerHTML = catalog.map(medal => {
    const key = String(medal.key || medal.medal_key || "");
    const has = ownedKeys.has(key);
    const ownedRow = owned.find(m => medalKey(m) === key);

    return `
      <div class="medal-admin-row" style="display:flex;align-items:center;gap:10px;padding:10px;border:1px solid #edf0f4;border-radius:12px;background:#fafbfc">
        <div style="font-size:22px;min-width:28px">${esc(medal.icon || "🏅")}</div>
        <div style="flex:1;min-width:0">
          <strong>${esc(medal.title || key)}</strong>
          <small style="display:block;color:#8791a2">${esc(medal.description || "")}</small>
          ${
            has
              ? `<small style="display:block;color:#168bf0">مكتسبة: ${esc(fmt(ownedRow?.awarded_at))}</small>`
              : '<small style="display:block;color:#9aa3b2">غير مكتسبة</small>'
          }
        </div>
        ${
          has
            ? `<button class="small-btn medal-remove" data-medal="${esc(key)}">إزالة</button>`
            : `<button class="small-btn medal-add" data-medal="${esc(key)}">إضافة</button>`
        }
      </div>
    `;
  }).join("");

  $$(".medal-add").forEach(btn => btn.addEventListener("click", async () => {
    if(!selected) return;

    const uid = String(selected.uid || selected.id || "").trim();
    const medalKeyValue = String(
      btn.dataset.medal ||
      btn.dataset.medalKey ||
      ""
    ).trim();

    if(!uid){
      showToast("تعذر تحديد UID المستخدم");
      return;
    }

    if(!medalKeyValue){
      showToast("تعذر تحديد مفتاح الميدالية");
      return;
    }

    await medalAction(
      "POST",
      `/api/admin/users/${encodeURIComponent(uid)}/medals`,
      {
        uid,
        medal_key: medalKeyValue
      }
    );
  }));

  $$(".medal-remove").forEach(btn => btn.addEventListener("click", async () => {
    if(!selected) return;
    if(!confirm("هل تريد إزالة هذه الميدالية من المستخدم؟")) return;

    await medalAction(
      "DELETE",
      `/api/admin/users/${encodeURIComponent(selected.id)}/medals/${encodeURIComponent(btn.dataset.medal)}`
    );
  }));
}

function renderUserWallpapers(rows){
  const box=$("#wallpapersList"); if(!box)return;
  if(!Array.isArray(rows)||!rows.length){box.innerHTML='<div class="placeholder">لا توجد خلفيات منشورة مسجلة لهذا الحساب.</div>';return;}
  box.innerHTML=rows.slice(0,15).map(w=>{
    const title=w.title||"خلفية بدون عنوان",image=w.thumbnail||w.image||"";
    const counts=Number(w.views||0).toLocaleString("ar")+" مشاهدة · "+Number(w.downloads||0).toLocaleString("ar")+" تحميل";
    const imageHtml=image?'<img src="'+esc(image)+'" alt="" loading="lazy" referrerpolicy="no-referrer">':'<span class="wallpaper-thumb-empty"></span>';
    return '<article class="wallpaper-record">'+imageHtml+'<div><strong>'+esc(title)+'</strong><small>'+esc(fmt(w.date||w.created_at))+'</small></div><span class="wallpaper-counts">'+esc(counts)+'</span></article>';
  }).join("");
}
function renderAudit(logs){
  const box = $("#auditLog");
  if(!box) return;

  if(!Array.isArray(logs) || !logs.length){
    box.innerHTML = '<div class="placeholder">لا توجد إجراءات مسجلة حاليًا.</div>';
    return;
  }

  box.innerHTML = logs.map(log => `
    <div style="padding:10px 0;border-bottom:1px solid #edf0f4">
      <strong style="display:block">${esc(log.action || "إجراء إداري")}</strong>
      <small style="display:block;color:#7f899b">${esc(fmt(log.created_at))}</small>
      <small style="display:block;color:#8a94a6;word-break:break-word">${esc(JSON.stringify(log.details || {}))}</small>
    </div>
  `).join("");
}

let forumVerifyExpanded = false;
function renderForumVerification(forums){
  const list = $("#forumVerifyList");
  const more = $("#forumVerifyMore");
  const count = $("#forumVerifyCount");
  if(!list || !more) return;
  const rows = Array.isArray(forums) ? forums : [];
  if(count) count.textContent = rows.length ? `${rows.length} منتدى` : "";
  list.innerHTML = "";
  if(!rows.length){
    list.innerHTML = '<div class="placeholder">هذا المستخدم لا يملك أي منتدى بعد.</div>';
    more.hidden = true;
    return;
  }
  const visible = forumVerifyExpanded ? rows : rows.slice(0,1);
  visible.forEach(forum => {
    const row = document.createElement("div");
    row.className = "forum-verify-row";
    const verified = Boolean(forum.is_verified);
    row.innerHTML = `
      ${forum.image_url ? `<img src="${esc(forum.image_url)}" alt="">` : ""}
      <div class="forum-verify-info">
        <strong><span class="material-icons-round forum-verify-badge ${verified ? "" : "is-off"}">verified</span>${esc(forum.name || "منتدى بدون اسم")}</strong>
        <small>${verified ? "منتدى موثق" : "غير موثق"}${forum.is_private ? " · خاص" : ""}</small>
      </div>
      <button type="button" class="${verified ? "secondary-btn" : "primary-btn"} forum-verify-btn">${verified ? "إلغاء التوثيق" : "توثيق المنتدى"}</button>`;
    row.querySelector("button").onclick = async () => {
      const next = !verified;
      if(!confirm(next ? `توثيق منتدى «${forum.name || ""}»؟` : `إلغاء توثيق منتدى «${forum.name || ""}»؟`)) return;
      await action(
        `/api/admin/forums/${encodeURIComponent(forum.id)}/verification`,
        {verified:next},
        next ? "تم توثيق المنتدى" : "تم إلغاء توثيق المنتدى"
      );
    };
    list.appendChild(row);
  });
  more.hidden = rows.length <= 1;
  more.textContent = forumVerifyExpanded ? "إخفاء باقي المنتديات" : `إظهار باقي المنتديات (${rows.length - 1})`;
  more.onclick = () => {
    forumVerifyExpanded = !forumVerifyExpanded;
    renderForumVerification(rows);
  };
}

function fillDetail(detail){
  const u = detail?.user || detail || {};
  const control = detail?.control || {};
  const stats = detail?.stats || {};

  selectedDetail = detail || {};
  selected = u;

  $("#detailAvatar").src = avatar(u);
  $("#detailName").textContent = u.name || u.username || "مستخدم";
  if($("#recordPageNumber")){const i=users.findIndex(x=>String(x.id||x.uid)===String(u.id||u.uid));$("#recordPageNumber").textContent=i>=0?String(i+1).padStart(3,"0"):"—";}
  $("#drawerTitle").textContent="صفحة العضو";
  $("#detailUsername").textContent = u.username ? `@${u.username}` : "—";

  $("#detailBadges").innerHTML = `
    ${u.is_verified ? '<span class="badge verified">موثق ✓</span>' : '<span class="badge">غير موثق</span>'}
    <span class="badge">${esc(String(control.role || u.role || "user").toUpperCase())}</span>
    <span class="badge ${isBanned(u) ? "banned" : ""}">
      ${esc(u.status === "disabled" ? "معطل" : isBanned(u) ? "محظور" : "نشط")}
    </span>
  `;

  $("#detailStatus").textContent =
    u.status === "disabled" ? "معطل" :
    isBanned(u) ? "محظور" : "نشط";
  if($("#disableAccount")) $("#disableAccount").hidden = u.status === "disabled" || isBanned(u);
  if($("#enableAccount")) $("#enableAccount").hidden = u.status !== "disabled";
  if($("#accountStateHint")) $("#accountStateHint").textContent = isBanned(u) ? "الحساب محظور؛ استخدم إلغاء الحظر لإعادة فتحه." : u.status === "disabled" ? "الحساب معطل؛ أعد تفعيله للسماح بتسجيل الدخول." : "التعطيل يمنع تسجيل الدخول، والتفعيل يعيد الوصول للحساب.";

  $("#detailRole").textContent =
    String(control.role || u.role || "user").toUpperCase();

  $("#detailActivity").textContent = fmt(u.last_activity_at);
  $("#detailLogin").textContent = fmt(u.last_sign_in_at);
  $("#detailEmail").textContent = u.email || "—";
  $("#detailEmailVerified").textContent = u.email_confirmed ? "مؤكد" : "غير مؤكد";
  $("#detailUid").textContent = u.uid || u.id || "—";
  $("#detailAvatarStatus").textContent =
    u.has_avatar || u.avatar_url ? "لديه صورة" : "بدون صورة";

  const role = control.role || u.role || "user";
  $("#roleSelect").value =
    ["user","moderator","admin"].includes(role) ? role : "user";

  $("#verifyState").textContent = u.is_verified ? "موثق ✓" : "غير موثق";
  $("#verifyMeta").textContent = u.verified_at
    ? `تم التوثيق: ${fmt(u.verified_at)}${u.verified_by ? ` · بواسطة ${u.verified_by}` : ""}`
    : "لم يتم التوثيق بعد.";

  $("#toggleVerify").textContent =
    u.is_verified ? "إلغاء التوثيق" : "توثيق الحساب";

  if(renderForumVerification._uid !== String(u.id || u.uid || "")){
    renderForumVerification._uid = String(u.id || u.uid || "");
    forumVerifyExpanded = false;
  }
  renderForumVerification(detail?.forums || []);

  $("#metricWallpapers").textContent = stats.wallpapers_published ?? 0;
  $("#metricViews").textContent = stats.total_views ?? 0;
  $("#metricDownloads").textContent = stats.total_downloads ?? 0;
  $("#metricLikes").textContent = stats.total_likes ?? 0;
  $("#metricFavorites").textContent = stats.favorites ?? 0;

  const top = Array.isArray(stats.most_viewed) ? stats.most_viewed[0] : null;
  $("#metricTop").textContent = top
    ? `${top.title || "خلفية"} · ${top.views ?? 0}`
    : "—";

  $("#detailProfileLink").href =
    u.profile_url || `/profile.html?uid=${encodeURIComponent(u.id || "")}`;

  $("#adminNotes").value =
    control.admin_notes ?? u.admin_notes ?? "";

  $("#actionReason").value =
    control.ban_reason ?? u.ban_reason ?? "";

  setBanFields(control.ban_until || u.ban_until || null);

  renderMedals(detail);
  renderUserWallpapers(detail?.wallpapers || []);
  renderAudit(detail?.audit_logs || []);
  renderWarningHistory(detail?.warnings || []);
  activeMemberReportKind="all";
  $$("#memberReportFilters [data-member-report-kind]").forEach(button=>button.classList.toggle("active",button.dataset.memberReportKind==="all"));
  renderMemberReports(u);
  if(u?.id || u?.uid) loadModerationState(u.id || u.uid).catch(error=>console.warn("MODERATION STATE:",error));
}

let detailRequestVersion = 0;
let moderationRequestVersion = 0;

async function loadUserDetail(id){
  const requestedId = String(id);
  const version = ++detailRequestVersion;
  const data = await api(`/api/admin/users/${encodeURIComponent(requestedId)}`);
  if(version !== detailRequestVersion || !selected || String(selected.id || selected.uid) !== requestedId) return data;
  selectedDetail = data;
  fillDetail(data);
  return data;
}

async function openDrawer(id){
  setWorkspace("members");
  selectedCommunityReport=null;
  $("#memberReportDetails").hidden=true;
  const u = users.find(x => String(x.id || x.uid) === String(id));
  if(!u) return;
  selected = u;
  renderUsers();
  resetModerationInputs();
  setModerationLoadingState();

  $("#userDrawer").classList.add("open");
  $("#userEmptyPage").hidden = true;
  document.body.classList.add("user-record-open");
  $("#drawerBackdrop").classList.add("open");
  $("#userDrawer").setAttribute("aria-hidden","false");

  try{
    $("#loadState").textContent = "جاري تحميل التفاصيل…";
    await loadUserDetail(id);
    $("#loadState").textContent = "متصل بـ Supabase";
  }catch(error){
    console.error("ADMIN USER DETAIL:", error);
    if(!selected || String(selected.id) !== String(id)) return;
    fillDetail({
      user:u, control:u, stats:u.stats || {}, medals:[], owned_medals:[], audit_logs:[], warnings:[]
    });
    setModerationErrorState("تعذر تحميل تفاصيل المستخدم");
    showToast(error.message || "تعذر تحميل تفاصيل المستخدم");
  }
}

function closeDrawer(){
  detailRequestVersion++;
  moderationRequestVersion++;
  $("#userDrawer").classList.remove("open");
  $("#userEmptyPage").hidden = false;
  document.body.classList.remove("user-record-open");
  $("#drawerBackdrop").classList.remove("open");
  $("#userDrawer").setAttribute("aria-hidden","true");
  selected = null;
  selectedDetail = null;
  selectedCommunityReport = null;
  renderUsers();
}


function reportStatusLabel(value){return ({pending:"قيد الانتظار",reviewing:"قيد المراجعة",resolved:"تمت المعالجة",dismissed:"مرفوض"})[value]||value||"—";}
function reportPriorityLabel(value){return ({normal:"عادية",high:"عالية",urgent:"عاجلة"})[value]||value||"—";}
function reportStatusClass(value){return ["pending","reviewing","resolved","dismissed"].includes(String(value||""))?String(value):"";}
function reportSafeUrl(value){const url=String(value||"").trim();return /^https?:\/\//i.test(url)?url:"";}
function setWorkspace(name){
  activeWorkspace=name==="reports"?"reports":"members";
  const reportsMode=activeWorkspace==="reports";
  $$("#workspaceTabs [data-workspace]").forEach(button=>{
    button.classList.toggle("active",button.dataset.workspace===activeWorkspace);
    button.setAttribute("aria-pressed",button.dataset.workspace===activeWorkspace?"true":"false");
  });
  $("#usersToolbar").hidden=reportsMode;
  $("#membersWorkspace").hidden=reportsMode;
  $("#reportsWorkspace").hidden=!reportsMode;
  $("#workspaceHeading").textContent=reportsMode?"صندوق البلاغات":"مكتبة المستخدمين";
  $("#workspaceDescription").textContent=reportsMode?"مراجعة البلاغات وفتح صفحة العضو المستهدف لاتخاذ الإجراء.":"إدارة الحسابات والبلاغات والقيود من مكان واحد.";
}
function renderCommunityReportStats(stats={}){
  $("#reportsStatTotal").textContent=Number(stats.total??communityReports.length).toLocaleString("ar");
  $("#reportsStatPending").textContent=Number(stats.pending??communityReports.filter(r=>r.status==="pending").length).toLocaleString("ar");
  $("#reportsStatReviewing").textContent=Number(stats.reviewing??communityReports.filter(r=>r.status==="reviewing").length).toLocaleString("ar");
  $("#reportsStatResolved").textContent=Number(stats.resolved??communityReports.filter(r=>r.status==="resolved").length).toLocaleString("ar");
  $("#reportsStatHigh").textContent=Number(stats.highPriority??communityReports.filter(r=>["high","urgent"].includes(r.priority)&&!["resolved","dismissed"].includes(r.status)).length).toLocaleString("ar");
  $("#workspaceReportCount").textContent=communityReports.filter(r=>!["resolved","dismissed"].includes(r.status)).length.toLocaleString("ar");
}
function filteredCommunityReports(){
  const query=($("#reportSearch")?.value||"").trim().toLowerCase();
  return communityReports.filter(report=>{
    if(activeReportStatus!=="all"&&report.status!==activeReportStatus)return false;
    if(activeReportPriority!=="all"&&report.priority!==activeReportPriority)return false;
    if(!query)return true;
    return [report.reporterName,report.reporterUsername,report.reporterEmail,report.targetUserName,report.targetUserEmail,report.messageText,report.reasonLabel,report.details,report.adminNotes].join(" ").toLowerCase().includes(query);
  });
}
function renderCommunityReports(){
  const list=$("#communityReportsList");if(!list)return;
  const rows=filteredCommunityReports().sort((a,b)=>(new Date(b.createdAt||0).getTime()||0)-(new Date(a.createdAt||0).getTime()||0));
  $("#reportsResultCount").textContent=rows.length.toLocaleString("ar")+" بلاغ";
  if(!rows.length){list.innerHTML='<div class="report-empty-state"><span class="material-icons-round">flag</span><b>لا توجد بلاغات مطابقة</b><small>غيّر البحث أو حالة البلاغ أو الأولوية.</small></div>';return;}
  list.innerHTML=rows.map(report=>{
    const message=String(report.messageText||"").trim()||(report.messageImageUrl?"صورة مرفقة":report.messageFileUrl?"ملف مرفق":"رسالة بلا نص");
    const status=reportStatusClass(report.status),priority=String(report.priority||"normal");
    return '<article class="community-report-row"><div class="community-report-copy">'+
      '<div class="community-report-top"><strong>'+esc(report.reasonLabel||"بلاغ مجتمع")+'</strong><time>'+esc(fmt(report.createdAt))+'</time></div>'+
      '<div class="community-report-people">المبلّغ: <b>'+esc(report.reporterName||"عضو")+'</b> · العضو المستهدف: <b>'+esc(report.targetUserName||"عضو")+'</b></div>'+
      '<div class="community-report-message">'+esc(message.slice(0,240))+'</div>'+
      '<div class="community-report-badges"><span class="report-chip '+status+'">'+esc(reportStatusLabel(report.status))+'</span><span class="report-chip '+esc(priority)+'">الأولوية: '+esc(reportPriorityLabel(priority))+'</span><span class="report-chip">تكرار الرسالة: '+esc(report.duplicateCount||1)+'</span></div>'+
      '</div><button class="report-open-record" type="button" data-open-report="'+esc(report.id)+'">فتح ملف العضو</button></article>';
  }).join("");
}
async function loadCommunityReports(){
  const state=$("#reportsLoadState");if(state)state.textContent="جارٍ تحديث البلاغات...";
  try{
    const data=await api("/api/admin/community-reports?limit=2000");
    communityReports=Array.isArray(data.reports)?data.reports:[];
    renderCommunityReportStats(data.stats||{});renderCommunityReports();
    if(selected){
      renderMemberReports(selected);
      if(selectedCommunityReport){
        selectedCommunityReport=communityReports.find(r=>String(r.id)===String(selectedCommunityReport.id))||null;
        if(selectedCommunityReport)openMemberReportDetails(selectedCommunityReport.id);else closeMemberReportDetails();
      }
    }
    if(state)state.textContent="متصل · "+communityReports.length.toLocaleString("ar")+" بلاغ";
  }catch(error){
    if(state)state.textContent="تعذر تحميل البلاغات";
    if(error?.code==="AUTH_REQUIRED"){showToast(error.message||"انتهت جلسة الإدارة");return;}
    if(!communityReports.length)$("#communityReportsList").innerHTML='<div class="report-empty-state"><span class="material-icons-round">error_outline</span><b>'+esc(error.message||"تعذر تحميل البلاغات")+'</b><small>تحقق من اتصال لوحة الإدارة بالخادم.</small></div>';
    console.error("ADMIN COMMUNITY REPORTS:",error);
  }
}
function renderMemberReports(user){
  const list=$("#memberReportsList");if(!list)return;
  const uid=String(user?.id||user?.uid||"");
  const linked=communityReports.filter(r=>String(r.targetUserId||"")===uid||String(r.reporterId||"")===uid);
  const received=linked.filter(r=>String(r.targetUserId||"")===uid);
  const sent=linked.filter(r=>String(r.reporterId||"")===uid);
  $("#memberReportsCount").textContent=linked.length.toLocaleString("ar");
  const rows=activeMemberReportKind==="received"?received:activeMemberReportKind==="sent"?sent:linked;
  if(!rows.length){list.innerHTML='<div class="placeholder">'+(activeMemberReportKind==="received"?"لا توجد بلاغات تستهدف هذا العضو.":activeMemberReportKind==="sent"?"لم يرسل هذا العضو بلاغات.":"لا توجد بلاغات مرتبطة بهذا الحساب.")+'</div>';return;}
  list.innerHTML=rows.slice().sort((a,b)=>(new Date(b.createdAt||0).getTime()||0)-(new Date(a.createdAt||0).getTime()||0)).map(report=>{
    const receivedByCurrent=String(report.targetUserId||"")===uid,status=reportStatusClass(report.status);
    const relation=receivedByCurrent?"بلاغ وارد على العضو":"بلاغ أرسله العضو";
    return '<button type="button" class="member-report-row" data-member-report-id="'+esc(report.id)+'"><span><strong>'+esc(report.reasonLabel||"بلاغ")+' · '+esc(relation)+'</strong><small>'+esc(receivedByCurrent?"المبلّغ: "+(report.reporterName||"عضو"):"المستخدم المستهدف: "+(report.targetUserName||"عضو"))+' · '+esc(fmt(report.createdAt))+'</small><span class="community-report-badges"><span class="report-chip '+status+'">'+esc(reportStatusLabel(report.status))+'</span><span class="report-chip '+esc(report.priority||"normal")+'">'+esc(reportPriorityLabel(report.priority))+'</span></span></span><span class="material-icons-round">chevron_left</span></button>';
  }).join("");
}
function closeMemberReportDetails(){selectedCommunityReport=null;$("#memberReportDetails").hidden=true;}
function openMemberReportDetails(reportId){
  const report=communityReports.find(item=>String(item.id)===String(reportId));if(!report)return;
  selectedCommunityReport=report;$("#memberReportDetails").hidden=false;
  $("#memberReportTitle").textContent="بلاغ: "+(report.reasonLabel||"المجتمع");
  $("#memberReportReporter").textContent=(report.reporterName||"عضو")+(report.reporterUsername?" · @"+report.reporterUsername:"");
  $("#memberReportTarget").textContent=report.targetUserName||"عضو";
  $("#memberReportDate").textContent=fmt(report.createdAt);
  $("#memberReportDuplicates").textContent=String(report.duplicateCount||1);
  $("#memberReportReason").textContent=report.reasonLabel||"—";
  $("#memberReportPriorityBadge").textContent="الأولوية: "+reportPriorityLabel(report.priority);
  $("#memberReportPriorityBadge").className="badge "+String(report.priority||"normal");
  $("#memberReportStatusBadge").textContent=reportStatusLabel(report.status);
  $("#memberReportStatusBadge").className="badge "+reportStatusClass(report.status);
  $("#memberReportExtra").textContent=report.details||"لا توجد تفاصيل إضافية.";
  $("#memberReportMessageDate").textContent=report.messageCreatedAt?"وقت إرسال الرسالة: "+fmt(report.messageCreatedAt):"";
  $("#memberReportMessageText").textContent=String(report.messageText||"").trim()||(report.messageImageUrl?"صورة مرفقة":report.messageFileUrl?"ملف مرفق":"رسالة بلا نص");
  const imageUrl=reportSafeUrl(report.messageImageUrl),image=$("#memberReportMessageImage");image.hidden=!imageUrl;if(imageUrl)image.src=imageUrl;else image.removeAttribute("src");
  const fileUrl=reportSafeUrl(report.messageFileUrl),file=$("#memberReportMessageFile");file.hidden=!fileUrl;
  if(fileUrl){file.href=fileUrl;file.textContent="فتح الملف المرفق: "+(report.messageFileName||"ملف");}else{file.removeAttribute("href");file.textContent="";}
  $("#memberReportMessageDeleted").hidden=!report.messageDeleted;
  $("#memberReportStatusSelect").value=["pending","reviewing","resolved","dismissed"].includes(report.status)?report.status:"pending";
  $("#memberReportPrioritySelect").value=["normal","high","urgent"].includes(report.priority)?report.priority:"normal";
  $("#memberReportNotes").value=report.adminNotes||"";
  $("#deleteMemberReportedMessage").hidden=!report.messageId||Boolean(report.messageDeleted);
  $("#openMemberReportTarget").hidden=!report.targetUserId||String(report.targetUserId)===String(selected?.id||selected?.uid||"");
}
async function openReportFromQueue(reportId){
  const report=communityReports.find(item=>String(item.id)===String(reportId));if(!report){showToast("البلاغ لم يعد موجوداً في السجل");return;}
  const targetId=String(report.targetUserId||"");if(!targetId){showToast("لا يوجد حساب مستهدف مرتبط بهذا البلاغ");return;}
  const user=users.find(item=>String(item.id||item.uid)===targetId);if(!user){showToast("تعذر العثور على حساب العضو المستهدف في قائمة الحسابات");return;}
  setWorkspace("members");await openDrawer(targetId);openMemberReportDetails(reportId);
  $("#detailReportsSection")?.scrollIntoView({behavior:"smooth",block:"start"});
}
async function saveCurrentCommunityReport(){
  if(!selectedCommunityReport)return;
  const reportId=String(selectedCommunityReport.id),button=$("#saveMemberReport");button.disabled=true;
  try{
    await api("/api/admin/community-reports/"+encodeURIComponent(reportId),{method:"PATCH",body:JSON.stringify({status:$("#memberReportStatusSelect").value,priority:$("#memberReportPrioritySelect").value,adminNotes:$("#memberReportNotes").value})});
    showToast("تم حفظ قرار البلاغ في سجل الإدارة");await loadCommunityReports();
    if(selectedCommunityReport)openMemberReportDetails(reportId);
  }catch(error){showToast(error.message||"تعذر حفظ قرار البلاغ");}
  finally{button.disabled=false;}
}
async function deleteCurrentReportedMessage(){
  if(!selectedCommunityReport?.messageId)return;
  if(!confirm("حذف الرسالة المبلّغ عنها؟ سيتم الاحتفاظ بسجل البلاغ وتحديث حالته إلى تمت المعالجة."))return;
  const reportId=String(selectedCommunityReport.id),button=$("#deleteMemberReportedMessage");button.disabled=true;
  try{
    await api("/api/admin/community-reports/"+encodeURIComponent(reportId)+"/message",{method:"DELETE"});
    showToast("تم حذف الرسالة وحفظ أثر الإجراء");await loadCommunityReports();
    if(selected)await loadUserDetail(selected.id||selected.uid);
    openMemberReportDetails(reportId);
  }catch(error){showToast(error.message||"تعذر حذف الرسالة المبلّغ عنها");}
  finally{button.disabled=false;}
}

async function loadUsers(){
  $("#loadState").textContent = "جاري التحميل…";

  try{
    const data = await api("/api/admin/users");
    users = Array.isArray(data.users) ? data.users : [];
    renderStats(data.stats);
    renderUsers();
    $("#loadState").textContent = "متصل بـ Supabase";
  }catch(error){
    if(error?.code === "AUTH_REQUIRED"){
      showToast("انتهت جلسة الإدارة، سيتم الرجوع إلى لوحة التحكم");
      setTimeout(() => { location.href = "/admin"; }, 900);
      return;
    }

    users = [];
    renderStats({
      total_users:0,new_today:0,verified:0,banned:0,active_now:0
    });
    renderUsers();
    $("#loadState").textContent = "تعذر الاتصال";
    showToast(error.message || "تعذر تحميل المستخدمين");
    console.error("ADMIN USERS:", error);
  }
}

async function action(endpoint, body, msg, method = "PATCH"){
  try{
    await api(endpoint, {
      method,
      body:JSON.stringify(body || {})
    });

    showToast(msg);

    // Refresh the list once, then refresh the open detail once.
    await loadUsers();

    if(selected){
      await loadUserDetail(selected.id);
    }
  }catch(error){
    showToast(error.message || "تعذر تنفيذ الإجراء");
    console.error("ADMIN ACTION:", error);
  }
}

async function medalAction(method, endpoint, body = null){
  if(!endpoint){
    showToast("عنوان العملية غير صالح");
    return;
  }

  try{
    await api(endpoint, {
      method,
      body:body ? JSON.stringify(body) : undefined
    });

    showToast(method === "POST" ? "تمت إضافة الميدالية" : "تمت إزالة الميدالية");

    if(selected){
      await loadUserDetail(selected.id);
    }
  }catch(error){
    showToast(error.message || "تعذر تحديث الميدالية");
    throw error;
  }
}

function addDrawerJumpHandlers(){
  const targetMap = {
    account:"#detailAccountSection",
    security:"#detailSecuritySection",
    medals:"#detailMedalsSection",
    audit:"#detailAuditSection",
    reports:"#detailReportsSection"
  };

  $$("[data-drawer-jump]").forEach(button => {
    button.addEventListener("click", () => {
      const target = document.querySelector(targetMap[button.dataset.drawerJump]);
      target?.scrollIntoView({behavior:"smooth", block:"start"});
    });
  });
}

/* ---------- Ban helpers ---------- */

const BAN_DURATION_TO_MS = {
  "1h": 1 * 60 * 60 * 1000,
  "6h": 6 * 60 * 60 * 1000,
  "24h": 24 * 60 * 60 * 1000,
  "3d": 3 * 24 * 60 * 60 * 1000,
  "7d": 7 * 24 * 60 * 60 * 1000,
  "30d": 30 * 24 * 60 * 60 * 1000
};

function localDateTimeValue(date){
  const d = new Date(date);
  if(Number.isNaN(d.getTime())) return "";

  const pad = n => String(n).padStart(2,"0");
  return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function setBanFields(banUntil){
  const durationEl = $("#banDuration");
  const customWrap = $("#customBanDateWrap");
  const customEl = $("#customBanDate");

  if(!durationEl) return;

  durationEl.value = "";
  if(customWrap) customWrap.hidden = true;
  if(customEl) customEl.value = "";

  if(!banUntil) return;

  const d = new Date(banUntil);
  if(Number.isNaN(d.getTime()) || d.getTime() <= Date.now()) return;

  // The DB stores the real timestamp. The select stores a duration token,
  // so an existing ban is represented as custom to avoid pretending that
  // an arbitrary remaining time equals one of the fixed options.
  durationEl.value = "custom";
  if(customWrap) customWrap.hidden = false;
  if(customEl) customEl.value = localDateTimeValue(d);
}

function getTemporaryBanUntil(){
  const duration = $("#banDuration")?.value || "";
  const customValue = $("#customBanDate")?.value || "";

  if(duration === "custom"){
    if(!customValue){
      showToast("حدد تاريخ ووقت انتهاء الحظر المخصص");
      return null;
    }

    const date = new Date(customValue);
    if(Number.isNaN(date.getTime())){
      showToast("تاريخ الحظر المخصص غير صالح");
      return null;
    }

    if(date.getTime() <= Date.now()){
      showToast("يجب أن يكون انتهاء الحظر في المستقبل");
      return null;
    }

    return date.toISOString();
  }

  const ms = BAN_DURATION_TO_MS[duration];
  if(!ms){
    showToast("حدد مدة الحظر");
    return null;
  }

  return new Date(Date.now() + ms).toISOString();
}

function updateCustomBanVisibility(){
  const durationEl = $("#banDuration");
  const wrap = $("#customBanDateWrap");
  if(!durationEl || !wrap) return;
  wrap.hidden = durationEl.value !== "custom";
}

/* ---------- Warning history ---------- */

function warningLevelLabel(level){
  return `التحذير ${Number(level) || 0}`;
}

function renderWarningHistory(warnings){
  const existing = document.querySelector("#warningHistoryAdmin");
  existing?.remove();

  const anchor = document.querySelector("#auditLog");
  if(!anchor) return;

  const box = document.createElement("section");
  box.id = "warningHistoryAdmin";
  box.style.cssText = [
    "margin-top:16px",
    "padding:14px",
    "border:1px solid #edf0f4",
    "border-radius:14px",
    "background:#fff"
  ].join(";");

  const rows = Array.isArray(warnings) ? warnings : [];

  box.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:10px">
      <strong>⚠️ سجل التحذيرات</strong>
      <span style="font-size:12px;color:#8791a2">${rows.length} تحذير</span>
    </div>
    ${
      rows.length
      ? rows.map(w => `
        <div style="padding:10px 0;border-bottom:1px solid #f0f2f5">
          <div style="display:flex;justify-content:space-between;gap:8px">
            <strong>${esc(warningLevelLabel(w.level))}</strong>
            <small style="color:#8791a2">${esc(fmt(w.created_at))}</small>
          </div>
          <div style="margin-top:5px;color:#5f6878;font-size:13px">${esc(w.reason || "بدون سبب")}</div>
          <div style="margin-top:5px;white-space:pre-wrap;color:#7c8595;font-size:13px">${esc(w.message || "")}</div>
          <small style="display:block;margin-top:6px;color:${w.acknowledged ? "#168bf0" : "#a06a00"}">
            ${w.acknowledged ? "تمت القراءة" : "بانتظار قراءة المستخدم"}
          </small>
        </div>
      `).join("")
      : '<div style="color:#8791a2;font-size:13px">لا توجد تحذيرات لهذا المستخدم.</div>'
    }
  `;

  anchor.parentNode.insertBefore(box, anchor);
}

function closeWarningModal(){
  document.querySelector("#adminWarningModal")?.remove();
}

function openWarningModal(user){
  closeWarningModal();

  const current = Number(user?.warning_level || 0);
  const next = current + 1;

  if(next > 3){
    showToast("المستخدم وصل بالفعل إلى التحذير الثالث");
    return;
  }

  const modal = document.createElement("div");
  modal.id = "adminWarningModal";
  modal.dir = "rtl";
  modal.className = "admin-overlay";
  modal.innerHTML = `
    <div class="admin-dialog">
      <div class="admin-dialog-head">
        <div>
          <span class="eyebrow">MODERATION</span>
          <h3>إرسال التحذير ${next}</h3>
        </div>
        <button type="button" class="dialog-close" id="closeWarningModal">×</button>
      </div>

      <label style="display:block;margin-bottom:10px">
        سبب التحذير
        <input id="warningReasonInput" style="width:100%;margin-top:5px" placeholder="سبب التحذير">
      </label>

      <label style="display:block;margin-bottom:10px">
        الرسالة
        <textarea id="warningMessageInput" rows="5" style="width:100%;margin-top:5px" placeholder="الرسالة التي ستصل للمستخدم"></textarea>
      </label>

      <div style="display:flex;gap:8px;justify-content:flex-start">
        <button type="button" class="primary-btn" id="sendWarningModal">إرسال التحذير</button>
        <button type="button" class="secondary-btn" id="cancelWarningModal">إلغاء</button>
      </div>
    </div>
  `;

  document.body.appendChild(modal);

  const close = () => closeWarningModal();
  $("#closeWarningModal").onclick = close;
  $("#cancelWarningModal").onclick = close;

  modal.addEventListener("click", e => {
    if(e.target === modal) close();
  });

  $("#sendWarningModal").onclick = async () => {
    const reason = $("#warningReasonInput").value.trim();
    const message = $("#warningMessageInput").value.trim();

    if(!reason){
      showToast("اكتب سبب التحذير");
      return;
    }

    if(!message){
      showToast("اكتب الرسالة التي ستصل للمستخدم");
      return;
    }

    const button = $("#sendWarningModal");
    button.disabled = true;
    button.textContent = "جاري الإرسال…";

    try{
      await api(`/api/admin/users/${encodeURIComponent(user.id)}/warning`, {
        method:"POST",
        body:JSON.stringify({
          level:next,
          reason,
          message
        })
      });

      closeWarningModal();
      showToast(`تم إرسال التحذير ${next} للمستخدم`);

      await loadUsers();
      if(selected) await loadUserDetail(selected.id);
    }catch(error){
      button.disabled = false;
      button.textContent = "إرسال التحذير";
      showToast(error.message || "تعذر إرسال التحذير");
    }
  };
}


/* ---------- Independent server-enforced moderation ---------- */
const MODERATION_KEYS = {
  Community: {until:"communityBanUntil", permanent:"communityBanPermanent", reason:"communityBanReason", active:"communityBanned"},
  Chat: {until:"communityChatFreezeUntil", permanent:"communityChatFreezePermanent", reason:"communityChatFreezeReason", active:"chatFrozen"},
  Voice: {until:"communityVoiceFreezeUntil", permanent:"communityVoiceFreezePermanent", reason:"communityVoiceFreezeReason", active:"voiceFrozen"},
  Video: {until:"videoChatBanUntil", permanent:"videoChatBanPermanent", reason:"videoChatBanReason", active:"videoChatBanned"},
  Publish: {until:"publishBanUntil", permanent:"publishBanPermanent", reason:"publishBanReason", active:"publishBanned"},
  Comments: {until:"commentsBanUntil", permanent:"commentsBanPermanent", reason:"commentsBanReason", active:"commentsBanned"}
};
function localModDateValue(value){
  const d = new Date(value);
  if(!Number.isFinite(d.getTime())) return "";
  const pad=n=>String(n).padStart(2,"0");
  return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
function asBool(value){
  if(typeof value === "string") return ["true","1","yes","active","banned","permanent"].includes(value.trim().toLowerCase());
  return value === true || value === 1;
}
function resetModerationInputs(){
  for(const key of Object.keys(MODERATION_KEYS)){
    const durationEl=$(`#modDuration${key}`), untilEl=$(`#modUntil${key}`), reasonEl=$(`#modReason${key}`), wrap=$(`#modCustomWrap${key}`);
    if(durationEl) durationEl.value="24h";
    if(untilEl) untilEl.value="";
    if(reasonEl) reasonEl.value="";
    if(wrap) wrap.hidden=true;
  }
}
function setModerationLoadingState(){
  for(const key of Object.keys(MODERATION_KEYS)){
    const state=$(`#modState${key}`), meta=$(`#modMeta${key}`);
    if(state){state.textContent="جارٍ التحميل";state.className="badge";}
    if(meta) meta.textContent="يتم تحميل حالة هذا القيد…";
  }
}
function setModerationErrorState(message="تعذر تحميل حالة الحظر"){
  for(const key of Object.keys(MODERATION_KEYS)){
    const state=$(`#modState${key}`), meta=$(`#modMeta${key}`);
    if(state){state.textContent="تعذر التحميل";state.className="badge banned";}
    if(meta) meta.textContent=message;
  }
}
function renderModerationState(control){
  for(const [key,fields] of Object.entries(MODERATION_KEYS)){
    const active = asBool(control?.[fields.active]);
    const until = control?.[fields.until] || null;
    const permanent = asBool(control?.[fields.permanent]);
    const state = $(`#modState${key}`), meta = $(`#modMeta${key}`);
    if(state){state.textContent=active?(permanent?"حظر دائم":"محظور حتى انتهاء المدة"):"غير محظور";state.className=`badge ${active?"banned":""}`;}
    if(meta){
      const reason=control?.[fields.reason] ? `السبب: ${control[fields.reason]}` : "بدون سبب مسجل";
      meta.textContent=active ? `${permanent?"لا ينتهي تلقائياً":`ينتهي: ${fmt(until)}`} · ${reason}` : "لا يوجد قيد نشط على هذه الوظيفة.";
    }
    const durationEl=$(`#modDuration${key}`), untilEl=$(`#modUntil${key}`), reasonEl=$(`#modReason${key}`), wrap=$(`#modCustomWrap${key}`);
    if(reasonEl) reasonEl.value=control?.[fields.reason] || "";
    if(durationEl){
      if(active && permanent) durationEl.value="permanent";
      else if(active && until){durationEl.value="custom"; if(untilEl)untilEl.value=localModDateValue(until);}
      else if(!active) durationEl.value="24h";
    }
    if(wrap && durationEl) wrap.hidden=durationEl.value!=="custom";
  }
}
async function loadModerationState(uid){
  const requestedUid=String(uid);
  const version=++moderationRequestVersion;
  resetModerationInputs();
  setModerationLoadingState();
  try{
    const result=await api(`/api/community/admin-moderation/${encodeURIComponent(requestedUid)}`);
    if(version!==moderationRequestVersion || !selected || String(selected.id || selected.uid)!==requestedUid) return;
    const raw=result.moderation || result.control || {};
    const moderation={...raw};
    const aliases={
      communityBanned:["community_ban","community_banned"],communityBanUntil:["community_ban_until"],communityBanPermanent:["community_ban_permanent"],communityBanReason:["community_ban_reason"],
      chatFrozen:["chat_freeze","chat_frozen","community_chat_freeze"],communityChatFreezeUntil:["community_chat_freeze_until"],communityChatFreezePermanent:["community_chat_freeze_permanent"],communityChatFreezeReason:["community_chat_freeze_reason"],
      voiceFrozen:["voice_freeze","voice_frozen","community_voice_freeze"],communityVoiceFreezeUntil:["community_voice_freeze_until"],communityVoiceFreezePermanent:["community_voice_freeze_permanent"],communityVoiceFreezeReason:["community_voice_freeze_reason"],
      videoChatBanned:["video_chat_ban","video_chat_banned"],videoChatBanUntil:["video_chat_ban_until"],videoChatBanPermanent:["video_chat_ban_permanent"],videoChatBanReason:["video_chat_ban_reason"],
      publishBanned:["publish_ban","publish_banned"],publishBanUntil:["publish_ban_until"],publishBanPermanent:["publish_ban_permanent"],publishBanReason:["publish_ban_reason"],
      commentsBanned:["comments_ban","comments_banned"],commentsBanUntil:["comments_ban_until"],commentsBanPermanent:["comments_ban_permanent"],commentsBanReason:["comments_ban_reason"]
    };
    for(const [target,sources] of Object.entries(aliases)) if(moderation[target]===undefined){const source=sources.find(k=>raw[k]!==undefined);if(source)moderation[target]=raw[source];}
    for(const key of Object.keys(MODERATION_KEYS)){const f=MODERATION_KEYS[key]; if(moderation[f.active]!==undefined) moderation[f.active]=asBool(moderation[f.active]);if(moderation[f.permanent]!==undefined)moderation[f.permanent]=asBool(moderation[f.permanent]);}
    renderModerationState(moderation);
  }catch(error){
    if(version===moderationRequestVersion && selected && String(selected.id || selected.uid)===requestedUid){
      setModerationErrorState(error.message || "تعذر تحميل حالة الحظر");
      console.error("MODERATION STATE LOAD:",error);
    }
    throw error;
  }
}
$$(".mod-duration").forEach(el=>{
  el.addEventListener("change",()=>{
    const key=el.id.replace("modDuration","");
    const wrap=$(`#modCustomWrap${key}`);
    if(wrap)wrap.hidden=el.value!=="custom";
  });
});
$$(".mod-apply").forEach(button=>{
  button.addEventListener("click",async()=>{
    if(!selected)return;
    const targetUid=String(selected.id || selected.uid || "");
    const key=button.dataset.key;
    const actionName=button.dataset.action;
    const duration=$(`#modDuration${key}`)?.value || "";
    const reason=$(`#modReason${key}`)?.value.trim() || "";
    let until=null;
    if(duration==="custom"){
      const value=$(`#modUntil${key}`)?.value || "";
      const d=new Date(value);
      if(!value || !Number.isFinite(d.getTime()) || d.getTime()<=Date.now()){
        showToast("حدد تاريخ ووقتًا مستقبليًا صالحًا");return;
      }
      until=d.toISOString();
    }
    if(!confirm("تأكيد تطبيق هذا القيد فقط؟ القيود الأخرى لن تتغير."))return;
    await runModerationAction(targetUid,actionName,{duration,until,reason});
  });
});
$$(".mod-clear").forEach(button=>{
  button.addEventListener("click",async()=>{
    if(!selected)return;
    const targetUid=String(selected.id || selected.uid || "");
    if(!confirm("فك هذا القيد فقط؟ لن تتغير القيود الأخرى."))return;
    await runModerationAction(targetUid,button.dataset.action,{reason:""});
  });
});
async function runModerationAction(targetUid,actionName,body){
  if(!targetUid)return;
  try{
    await api(`/api/admin/community-moderation/${encodeURIComponent(targetUid)}`,{
      method:"PATCH",body:JSON.stringify({action:actionName,...body})
    });
    showToast("تم تحديث القيد المحدد");
    await loadUsers();
    if(selected && String(selected.id || selected.uid)===targetUid){
      await loadUserDetail(targetUid);
      await loadModerationState(targetUid);
    }
  }catch(error){showToast(error.message || "تعذر تحديث القيد");console.error("MODERATION ACTION:",error);}
}

/* ---------- UI events ---------- */

$("#refreshUsers").onclick = ()=>{loadUsers();loadCommunityReports();};
$("#workspaceTabs")?.addEventListener("click",event=>{
  const button=event.target.closest("[data-workspace]");if(!button)return;
  if(button.dataset.workspace==="reports"&&selected)closeDrawer();
  setWorkspace(button.dataset.workspace);
});
$("#refreshCommunityReports")?.addEventListener("click",loadCommunityReports);
$("#reportSearch")?.addEventListener("input",renderCommunityReports);
$("#reportStatusFilters")?.addEventListener("click",event=>{
  const button=event.target.closest("[data-report-status]");if(!button)return;
  activeReportStatus=button.dataset.reportStatus;
  $$("#reportStatusFilters [data-report-status]").forEach(item=>item.classList.toggle("active",item===button));
  renderCommunityReports();
});
$("#reportPriorityFilter")?.addEventListener("change",event=>{activeReportPriority=event.target.value;renderCommunityReports();});
$("#communityReportsList")?.addEventListener("click",event=>{
  const button=event.target.closest("[data-open-report]");if(button)openReportFromQueue(button.dataset.openReport);
});
$("#memberReportFilters")?.addEventListener("click",event=>{
  const button=event.target.closest("[data-member-report-kind]");if(!button)return;
  activeMemberReportKind=button.dataset.memberReportKind;
  $$("#memberReportFilters [data-member-report-kind]").forEach(item=>item.classList.toggle("active",item===button));
  renderMemberReports(selected);
});
$("#memberReportsList")?.addEventListener("click",event=>{
  const button=event.target.closest("[data-member-report-id]");if(button)openMemberReportDetails(button.dataset.memberReportId);
});
$("#closeMemberReport")?.addEventListener("click",closeMemberReportDetails);
$("#saveMemberReport")?.addEventListener("click",saveCurrentCommunityReport);
$("#deleteMemberReportedMessage")?.addEventListener("click",deleteCurrentReportedMessage);
$("#openMemberReportTarget")?.addEventListener("click",async()=>{
  const targetId=String(selectedCommunityReport?.targetUserId||"");if(!targetId)return;
  const reportId=String(selectedCommunityReport.id),user=users.find(item=>String(item.id||item.uid)===targetId);
  if(!user){showToast("تعذر العثور على العضو المستهدف");return;}
  await openDrawer(targetId);openMemberReportDetails(reportId);
  $("#detailReportsSection")?.scrollIntoView({behavior:"smooth",block:"start"});
});
$("#closeDrawer").onclick = closeDrawer;
$("#drawerBackdrop").onclick = closeDrawer;

$("#userSearch").oninput=()=>{currentPage=1;renderUsers();};
$("#prevUsers")?.addEventListener("click",()=>{currentPage=Math.max(1,currentPage-1);renderUsers();});
$("#nextUsers")?.addEventListener("click",()=>{currentPage++;renderUsers();});
document.addEventListener("keydown",event=>{if(event.key==="Escape"&&selected)closeDrawer();});

$("#filters").addEventListener("click", e => {
  const button = e.target.closest(".filter");
  if(!button) return;

  activeFilter = button.dataset.filter;
  currentPage = 1;
  $$(".filter").forEach(x => x.classList.remove("active"));
  button.classList.add("active");
  renderUsers();
});

$("#copyUid").onclick = async () => {
  if(!selected) return;

  try{
    await navigator.clipboard.writeText(selected.uid || selected.id);
    showToast("تم نسخ UID");
  }catch{
    showToast("تعذر نسخ UID");
  }
};

$("#toggleVerify").onclick = async () => {
  if(!selected) return;

  const next = !selected.is_verified;
  const label = next ? "توثيق الحساب" : "إلغاء التوثيق";

  if(!confirm(`هل تريد ${label}؟`)) return;

  await action(
    `/api/admin/users/${encodeURIComponent(selected.id)}/verification`,
    {verified:next},
    next ? "تم توثيق الحساب" : "تم إلغاء التوثيق"
  );
};

$("#saveRole").onclick = async () => {
  if(!selected) return;

  const role = $("#roleSelect").value;
  if(!confirm(`تغيير دور المستخدم إلى ${role.toUpperCase()}؟`)) return;

  await action(
    `/api/admin/users/${encodeURIComponent(selected.id)}/control`,
    {role},
    "تم تحديث الدور"
  );
};

$("#saveNotes").onclick = async () => {
  if(!selected) return;

  await action(
    `/api/admin/users/${encodeURIComponent(selected.id)}/control`,
    {admin_notes:$("#adminNotes").value},
    "تم حفظ الملاحظات"
  );
};

$("#temporaryBan").onclick = async () => {
  if(!selected) return;

  const banUntil = getTemporaryBanUntil();
  if(!banUntil) return;

  const reason = $("#actionReason").value.trim();

  if(!confirm("هل تريد تنفيذ الحظر المؤقت؟")) return;

  await action(
    `/api/admin/users/${encodeURIComponent(selected.id)}/control`,
    {
      status:"banned",
      ban_type:"temporary",
      ban_reason:reason,
      ban_until:banUntil
    },
    "تم تنفيذ الحظر المؤقت"
  );
};

$("#permanentBan").onclick = async () => {
  if(!selected) return;

  const reason = $("#actionReason").value.trim();
  if(!confirm("تحذير: هل تريد تنفيذ الحظر الدائم؟")) return;

  await action(
    `/api/admin/users/${encodeURIComponent(selected.id)}/control`,
    {
      status:"banned",
      ban_type:"permanent",
      ban_reason:reason,
      ban_until:null,
      clear_ban_until:true
    },
    "تم تنفيذ الحظر الدائم"
  );
};

$("#unbanUser").onclick = async () => {
  if(!selected) return;
  if(!confirm("هل تريد إلغاء حظر المستخدم؟")) return;

  await action(
    `/api/admin/users/${encodeURIComponent(selected.id)}/control`,
    {
      status:"active",
      ban_type:null,
      ban_reason:null,
      ban_until:null
    },
    "تم إلغاء الحظر"
  );
};

$("#warnUser").onclick=()=>{if(!selected)return;openWarningModal(selected);};
$("#disableAccount")?.addEventListener("click",async()=>{
  if(!selected||isBanned(selected)||selected.status==="disabled")return;
  if(!confirm("تعطيل هذا الحساب؟ لن يتمكن صاحبه من تسجيل الدخول حتى إعادة التفعيل."))return;
  await action("/api/admin/users/"+encodeURIComponent(selected.id||selected.uid)+"/control",{status:"disabled"},"تم تعطيل الحساب");
});
$("#enableAccount")?.addEventListener("click",async()=>{
  if(!selected||selected.status!=="disabled")return;
  if(!confirm("إعادة تفعيل الحساب والسماح بتسجيل الدخول؟"))return;
  await action("/api/admin/users/"+encodeURIComponent(selected.id||selected.uid)+"/control",{status:"active"},"تمت إعادة تفعيل الحساب");
});

$("#banDuration")?.addEventListener("change", updateCustomBanVisibility);

$("#addMedal").onclick = () => {
  if(!selected || !selectedDetail) return;

  const selectedUid = String(selected.uid || selected.id || "").trim();
  if(!selectedUid){
    showToast("تعذر تحديد UID المستخدم");
    return;
  }

  const catalog = Array.isArray(selectedDetail.medals)
    ? selectedDetail.medals
    : [];

  const owned = Array.isArray(selectedDetail.owned_medals)
    ? selectedDetail.owned_medals
    : [];

  const ownedKeys = new Set(owned.map(medalKey).filter(Boolean));

  const available = catalog.filter(m => {
    const key = String(m.key || m.medal_key || "");
    return key && !ownedKeys.has(key);
  });

  if(!available.length){
    showToast("المستخدم يمتلك جميع الميداليات المتاحة");
    return;
  }

  document.querySelector("#adminMedalPicker")?.remove();

  const modal = document.createElement("div");
  modal.id = "adminMedalPicker";
  modal.className = "admin-overlay";
  modal.innerHTML = `
    <div class="admin-dialog">
      <div class="admin-dialog-head">
        <div>
          <span class="eyebrow">REWARDS</span>
          <h3>إضافة ميدالية</h3>
        </div>
        <button type="button" class="dialog-close" id="closeMedalPicker">×</button>
      </div>
      <div class="medal-picker-list">
        ${available.map(m => {
          const key = String(m.key || m.medal_key || "");
          return `
            <button type="button" class="medal-picker-item" data-medal-key="${esc(key)}">
              <span class="medal-picker-icon">${esc(m.icon || "🏅")}</span>
              <span>
                <strong>${esc(m.title || key)}</strong>
                <small>${esc(m.description || "")}</small>
              </span>
              <span class="material-icons-round">add</span>
            </button>`;
        }).join("")}
      </div>
    </div>
  `;

  document.body.appendChild(modal);

  const close = () => modal.remove();
  $("#closeMedalPicker").onclick = close;
  modal.addEventListener("click", e => {
    if(e.target === modal) close();
  });

  modal.querySelectorAll("[data-medal-key]").forEach(btn => {
    btn.addEventListener("click", async () => {
      const key = btn.dataset.medalKey;
      btn.disabled = true;

      try{
        const uid = String(selectedUid || selected.uid || selected.id || "").trim();
        const medalKeyValue = String(key || "").trim();

        if(!uid){
          throw new Error("تعذر تحديد UID المستخدم");
        }

        if(!medalKeyValue){
          throw new Error("تعذر تحديد مفتاح الميدالية");
        }

        await medalAction(
          "POST",
          `/api/admin/users/${encodeURIComponent(uid)}/medals`,
          {
            uid,
            medal_key: medalKeyValue
          }
        );
        close();
      }catch{
        btn.disabled = false;
      }
    });
  });
};

$("#resetMedals").onclick = async () => {
  if(!selected) return;

  const owned = Array.isArray(selectedDetail?.owned_medals)
    ? selectedDetail.owned_medals
    : [];

  const keys = owned.map(medalKey).filter(Boolean);

  if(!keys.length){
    showToast("لا توجد ميداليات لإزالتها");
    return;
  }

  if(!confirm(`سيتم إزالة ${keys.length} ميدالية من المستخدم. هل تريد المتابعة؟`)) return;

  try{
    for(const key of keys){
      await api(
        `/api/admin/users/${encodeURIComponent(selected.id)}/medals/${encodeURIComponent(key)}`,
        {method:"DELETE"}
      );
    }

    showToast("تمت إعادة ضبط الميداليات");
    await loadUserDetail(selected.id);
  }catch(error){
    showToast(error.message || "تعذر إعادة ضبط الميداليات");
  }
};

addDrawerJumpHandlers();
loadUsers();
loadCommunityReports();
