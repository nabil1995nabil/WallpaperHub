import { supabase } from "./supabase.js";

document.addEventListener("DOMContentLoaded", () => {
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];

  let currentUser = null;
  let notifications = [];
  let announcements = [];
  let realtimeChannel = null;
  let refreshTimer = null;
  let activeFilter = "all";
  let lastNotificationIds = new Set();
  let initialized = false;
  let audioUnlocked = false;
  let notificationLoadInFlight = false;
  let notificationLoadQueued = false;
  let notificationLoadQueuedCheckNew = false;
  let displayNotifications = [];
  let visibleLimit = 60;
  let renderQueued = false;
  let cachedSession = null;
  let cachedSessionAt = 0;
  let authUserId = null;
  let initialLoadStarted = false;
  let initialLoading = true;
  const NOTICE_CACHE_KEY = "wallpaperhub:notice-cache-v1";

  const audio = $("#notification-audio");
  function readWallpaperSettings(){
    try{return JSON.parse(localStorage.getItem("wallpaperSettings")||"{}");}
    catch(_){return {};}
  }
  const initialWallpaperSettings=readWallpaperSettings();
  const savedSound = typeof initialWallpaperSettings.notificationSound==="boolean"
    ? initialWallpaperSettings.notificationSound
    : localStorage.getItem("notificationSound") !== "off";
  const savedAuto = typeof initialWallpaperSettings.autoUpdate==="boolean"
    ? initialWallpaperSettings.autoUpdate
    : localStorage.getItem("notificationAutoRefresh") !== "off";

  const settings = {
    sound: savedSound,
    auto: savedAuto
  };

  function escapeHTML(value) {
    return String(value ?? "")
      .replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;")
      .replace(/"/g,"&quot;").replace(/'/g,"&#039;");
  }

  function formatMentionText(text) {
    return escapeHTML(text).replace(/(@[\w\u0600-\u06FF]+)/g,'<span class="mention-tag">$1</span>');
  }

  function wallpaperUrl(id) {
    const v = String(id ?? "").trim();
    return v ? `wallpaper.html?id=${encodeURIComponent(v)}` : "";
  }

  // UID public profile links follow profile.js convention.
  function profileUrl(uid) {
    const v = String(uid ?? "").trim();
    return v ? `profile.html?uid=${encodeURIComponent(v)}` : "";
  }

  function notificationActorId(notif) {
    return String(
      notif?.actorId ?? notif?.actor_id ??
      notif?.followerId ?? notif?.follower_id ??
      notif?.fromUserId ?? notif?.from_user_id ??
      notif?.fromUser ?? notif?.from_user ??
      notif?.userId ?? notif?.user_id ?? ""
    ).trim();
  }

  function isFollowNotification(notif) {
    return ["follow", "user_follow", "new_follower", "new_follow", "follow_user", "user_followed"]
      .includes(String(notif?.type || "").toLowerCase());
  }

  function communityUrl(messageId) {
    const id = String(messageId ?? "").trim();
    return id ? `community.html?message=${encodeURIComponent(id)}` : "community.html";
  }

  function notificationTarget(notif) {
    const type = String(notif?.type || "");
    if (type === "community_support_user_message") {
      const targetUser = notificationActorId(notif);
      return targetUser ? `community-appeal.html?user=${encodeURIComponent(targetUser)}` : "community-appeal.html";
    }
    if (["community_moderation","community_appeal_update","community_support_owner_reply","community_support_ai_reply"].includes(type)) return "community-appeal.html";
    if (type.startsWith("community_")) return communityUrl(notif.communityMessageId || notif.community_message_id || notif.messageId || "");
    if (isFollowNotification(notif)) return profileUrl(notificationActorId(notif));
    if (notif?.wallpaperId || notif?.wallpaper_id) return wallpaperUrl(notif.wallpaperId || notif.wallpaper_id);
    return "notifications.html";
  }

  function showToast(message) {
    const t = $("#toast");
    t.textContent = message;
    t.classList.add("show");
    clearTimeout(showToast.timer);
    showToast.timer = setTimeout(() => t.classList.remove("show"), 2200);
  }

  function setConnection(online, text) {
    $("#live-dot").classList.toggle("offline", !online);
    $("#connection-text").textContent = text;
    $("#last-updated").textContent = online ? "متصل الآن" : "غير متصل";
  }

  function unlockAudio() {
    if (audioUnlocked || !audio) return;
    audio.volume = 0.65;
    audio.play().then(() => {
      audio.pause();
      audio.currentTime = 0;
      audioUnlocked = true;
    }).catch(() => {});
  }

  ["click","touchstart","keydown"].forEach(evt => document.addEventListener(evt, unlockAudio, {once:true, passive:true}));

  async function playNotificationSound() {
    if (!settings.sound || !audio) return;
    try {
      audio.currentTime = 0;
      await audio.play();
    } catch {
      // Browser autoplay policy can block playback until user interaction.
    }
  }

  function isUnread(n) { return !n.is_read && !n.read; }
  function typeCategory(type) {
    const value = String(type || "").toLowerCase();
    if (["wallpaper_like","comment_like"].includes(value)) return "like";
    if (["wallpaper_comment","comment_reply"].includes(value)) return "comment";
    if (["wallpaper_mention","community_mention"].includes(value)) return "mention";
    if (["follow","user_follow","new_follower","new_follow","follow_user","user_followed"].includes(value)) return "follow";
    if (value === "new_wallpaper") return "wallpaper";
    if (value === "site_maintenance") return "admin";
    if (value.startsWith("community_")) return "community";
    if (["account_verified","account_unverified","account_banned","account_unbanned","account_disabled","account_enabled","role_changed","admin_warning","medal_awarded","medal_removed","content_removed"].includes(value)) return "account";
    return "other";
  }

  function searchable(n) {
    return `${n.userName||n.user_name||n.actorName||""} ${n.title||""} ${n.content||n.message||""} ${n.commentText||n.comment_text||""} ${n.wallpaperTitle||""} ${n.type||""}`.toLowerCase();
  }

  function renderNotificationCard(notif) {
    const type = String(notif.type || "");
    const wallpaperId = escapeHTML(notif.wallpaperId || "");
    const wallpaperTitle = escapeHTML(notif.wallpaperTitle || "الخلفية");
    const avatar = escapeHTML(notif.avatar || "assets/images/user.png");
    const content = escapeHTML(notif.content || "");
    const commentText = escapeHTML(notif.commentText || "");
    const date = escapeHTML(notif.date || "الآن");
    const userName = escapeHTML(type === "content_removed" || type === "site_maintenance" ? "إدارة WallpaperHub" : (notif.userName || "مستخدم"));

    let category, badge, indicator, quote = "";
    if (type === "wallpaper_like") { category="like"; badge="❤️"; indicator="like-indicator"; }
    else if (type === "comment_like") { category="like"; badge="❤️"; indicator="like-indicator"; quote=`<div class="comment-quote">"${commentText}"</div>`; }
    else if (type === "wallpaper_comment") { category="comment"; badge="💬"; indicator=""; quote=`<div class="comment-quote">💬 ${commentText || "تعليق جديد"}</div>`; }
    else if (type === "wallpaper_mention") { category="mention"; badge="@"; indicator="mention-indicator"; quote=`<div class="comment-quote mention-comment">💬 ${formatMentionText(notif.commentText || "تمت الإشارة إليك في تعليق")}</div>`; }
    else if (type === "site_maintenance") {
      category="admin"; badge="🛠️"; indicator="";
      quote=`<div class="comment-quote">${escapeHTML("إشعار رسمي بخصوص أعمال الصيانة في WallpaperHub.")}</div>`;
    }
    else if (type === "content_removed") {
      category="account"; badge="🛡️"; indicator="";
      const rawMessage=String(notif.content || notif.message || "");
      const reasonMatch=rawMessage.match(/سبب:\s*\(([^)]*)\)/);
      quote=reasonMatch
        ? `<div class="comment-quote moderation-reason-line"><span>سبب:</span> <mark class="moderation-reason-highlight">(${escapeHTML(reasonMatch[1])})</mark></div>`
        : "";
    }
    else {
      category = typeCategory(type);
      const labels = {
        new_wallpaper:["wallpaper","🖼️","خلفية جديدة"],
        site_maintenance:["admin","🛠️","إشعار صيانة من WallpaperHub"],
        comment_reply:["comment","↩️","رد على تعليقك"],
        account_verified:["account","✓","تم توثيق حسابك"],
        account_unverified:["account","⚠️","تحديث حالة التوثيق"],
        account_banned:["account","⛔","تم حظر حسابك"],
        account_unbanned:["account","✓","تم إلغاء حظر حسابك"],
        account_disabled:["account","⛔","تم تعطيل حسابك"],
        account_enabled:["account","✓","تم تفعيل حسابك"],
        role_changed:["account","🛡️","تحديث صلاحيات الحساب"],
        admin_warning:["account","⚠️","تحذير من الإدارة"],
        content_removed:["account","🛡️","تم حذف محتوى لمخالفته إرشادات المجتمع"],
        medal_awarded:["account","🏅","ميدالية جديدة"],
        medal_removed:["account","🏅","تحديث الميداليات"],
        new_follower:["follow","＋","متابع جديد"]
      };
      const fallback = labels[type] || ["other","🔔","إشعار جديد"];
      category = fallback[0]; badge = fallback[1]; indicator = "";
      quote = (notif.commentText || notif.wallpaperTitle)
        ? `<div class="comment-quote">${escapeHTML(notif.commentText || notif.wallpaperTitle)}</div>`
        : "";
    }

    const contentHTML = type === "content_removed"
      ? escapeHTML(String(notif.content || notif.message || "تم حذف منشور من قبل الإدارة.").split(/\r?\n/)[0])
      : type === "site_maintenance"
        ? content
        : type === "wallpaper_mention"
        ? formatMentionText(content || "أشار إليك في تعليق")
        : (content || (type==="wallpaper_comment" ? "علق على خلفيتك" : type==="comment_like" ? "أعجب بتعليقك" : "أعجب بخلفيتك"));

    const rawMaintenanceTarget=String(notif.maintenanceTarget||notif.maintenance_target||"").trim();
    const maintenanceTarget=/^\/(?:[A-Za-z0-9._-]+\/?)*$/.test(rawMaintenanceTarget)
      ?rawMaintenanceTarget:"";
    const maintenanceAction=type==="site_maintenance"&&maintenanceTarget
      ?`<button type="button" class="notification-maintenance-btn" data-maintenance-target="${escapeHTML(maintenanceTarget)}">فتح الصفحة المتأثرة</button>`
      :"";

    return {
      category,
      html: `
        <div class="card-side-indicator ${indicator}"></div>
        <div class="avatar-container">
          <img src="${avatar}" class="avatar" loading="lazy" decoding="async" width="48" height="48" onerror="this.src='assets/images/user.png'">
          <span class="type-badge ${category==="like"?"like":category==="comment"?"comment-badge":"mention-badge"}">${badge}</span>
        </div>
        <div class="notif-body">
          <p class="notif-text"><strong>${userName}</strong> ${contentHTML}</p>
          ${quote}
          ${wallpaperId ? `<button type="button" class="notification-wallpaper-btn" data-wallpaper-id="${wallpaperId}">
            <span class="material-icons" style="vertical-align:middle;font-size:15px">wallpaper</span>
            فتح الخلفية
            <span>${wallpaperTitle}</span>
          </button>` : ""}
          ${maintenanceAction}
          <div class="notif-meta">${date}</div>
        </div>
        <button class="card-check-read" type="button" title="تحديد كمقروء" aria-label="تحديد كمقروء">
          <span class="material-icons">done</span>
        </button>`
    };
  }




  function renderFollowNotification(notif) {
    if (!isFollowNotification(notif)) return null;
    const actorId = notificationActorId(notif);
    const target = profileUrl(actorId);
    const userName = escapeHTML(notif.userName || notif.user_name || notif.actorName || notif.actor_name || "مستخدم");
    const avatar = escapeHTML(notif.avatar || notif.avatarUrl || notif.avatar_url || "assets/images/user.png");
    const date = escapeHTML(notif.date || notif.created_at || "الآن");
    const content = escapeHTML(notif.content || notif.message || "بدأ بمتابعتك على WallpaperHub");
    const targetAttr = escapeHTML(target);
    return {
      category: "follow",
      html: `
        <div class="card-side-indicator follow-indicator"></div>
        <button type="button" class="follow-avatar-button" data-profile-target="${targetAttr}" ${target ? "" : "disabled"} aria-label="فتح ملف ${userName}">
          <div class="avatar-container">
            <img src="${avatar}" class="avatar" loading="lazy" decoding="async" width="48" height="48" onerror="this.src='assets/images/user.png'">
            <span class="type-badge follow-badge">＋</span>
          </div>
        </button>
        <div class="notif-body">
          <button type="button" class="follow-user-link" data-profile-target="${targetAttr}" ${target ? "" : "disabled"}><strong>${userName}</strong></button>
          <p class="notif-text">${content}</p>
          <button type="button" class="follow-open-profile" data-profile-target="${targetAttr}" ${target ? "" : "disabled"}>
            <span class="material-icons">account_circle</span>
            فتح الملف الشخصي
            <span class="material-icons follow-open-arrow">arrow_back</span>
          </button>
          <div class="notif-meta">${date}</div>
        </div>
        <button class="card-check-read" type="button" title="تحديد كمقروء" aria-label="تحديد كمقروء"><span class="material-icons">done</span></button>`
    };
  }

  const SUPPORT_NOTIFICATION_TYPES=new Set([
    "community_appeal_update","community_support_user_message",
    "community_support_owner_reply","community_support_ai_reply","community_support_escalation"
  ]);

  function collapseSupportNotifications(source){
    const rows=Array.isArray(source)?source:[];
    const groups=new Map();
    const others=[];
    rows.forEach(row=>{
      const type=String(row.type||"");
      if(!SUPPORT_NOTIFICATION_TYPES.has(type)){others.push(row);return;}
      const ownerSide=type==="community_support_user_message"||
        type==="community_support_escalation"||
        (type==="community_support_ai_reply"&&Boolean(notificationActorId(row)));
      const conversationUserId=ownerSide
        ?notificationActorId(row)
        :String(currentUser?.id||row.recipientUID||"");
      const groupKey=ownerSide
        ?"owner:"+String(conversationUserId||"unknown")
        :"member:"+String(conversationUserId||"current");
      if(!groups.has(groupKey)) groups.set(groupKey,[]);
      groups.get(groupKey).push(row);
    });

    const collapsed=[];
    groups.forEach((groupRows,groupKey)=>{
      const ordered=groupRows.slice().sort((a,b)=>
        new Date(a.created_at||0).getTime()-new Date(b.created_at||0).getTime()
      );
      const latest=ordered[ordered.length-1];
      const ownerSide=groupKey.startsWith("owner:");
      const conversationUserId=ownerSide?groupKey.slice(6):String(currentUser?.id||latest.recipientUID||"");
      const count=groupRows.length;
      const userMessages=groupRows.filter(row=>String(row.type||"")==="community_support_user_message").length;
      const aiReplies=groupRows.filter(row=>String(row.type||"")==="community_support_ai_reply").length;
      const ownerReplies=groupRows.filter(row=>String(row.type||"")==="community_support_owner_reply").length;
      const escalations=groupRows.filter(row=>String(row.type||"")==="community_support_escalation").length;
      const unread=groupRows.some(isUnread);
      const actorRow=ownerSide?ordered.slice().reverse().find(row=>row.userName||row.avatar)||latest:latest;
      let summary="";
      if(ownerSide){
        summary=userMessages>1
          ?"أرسل العضو "+userMessages+" رسائل جديدة إلى فريق الدعم."
          :userMessages===1
            ?"أرسل العضو رسالة جديدة إلى فريق الدعم."
            :"يوجد تحديث جديد في محادثة الدعم.";
        if(aiReplies) summary+=" وردّ المساعد الذكي على المحادثة "+aiReplies+" "+(aiReplies===1?"مرة.":"مرات.");
        if(escalations) summary+=" طلبات تدخل الإدارة: "+escalations+".";
      }else{
        const parts=[];
        if(aiReplies) parts.push(aiReplies+" ردود من المساعد الذكي");
        if(ownerReplies) parts.push(ownerReplies+" ردود من فريق الدعم");
        if(!parts.length) parts.push(count+" تحديثات في المحادثة");
        summary="لديك تحديث في محادثة الدعم: "+parts.join(" و ")+".";
      }
      collapsed.push({
        ...latest,
        type:"community_support_thread",
        title:"تحديث في محادثة الدعم",
        content:summary,
        message:summary,
        userName:ownerSide?(actorRow.userName||"عضو"):"فريق دعم WallpaperHub",
        avatar:ownerSide?(actorRow.avatar||"assets/images/user.png"):"",
        supportGroup:true,
        supportGroupRole:ownerSide?"owner":"member",
        supportConversationUserId:conversationUserId,
        supportCount:count,
        supportUserMessageCount:userMessages,
        supportAiReplyCount:aiReplies,
        supportOwnerReplyCount:ownerReplies,
        supportEscalationCount:escalations,
        supportNotificationIds:[...new Set(groupRows.map(row=>String(row.id||"")).filter(Boolean))],
        is_read:!unread,
        read:!unread
      });
    });
    return [...others,...collapsed].sort((a,b)=>
      new Date(b.created_at||0).getTime()-new Date(a.created_at||0).getTime()
    );
  }

  function renderCommunityNotification(notif) {
    const type=String(notif.type||"");
    if(!type.startsWith("community_")) return null;

    const supportGroup=notif.supportGroup===true;
    const supportOwnerSide=supportGroup&&String(notif.supportGroupRole||"")==="owner";
    const userMessage=type==="community_support_user_message";
    const ownerReply=type==="community_support_owner_reply";
    const aiReply=type==="community_support_ai_reply";
    const escalation=type==="community_support_escalation";
    const supportNotice=supportGroup||userMessage||ownerReply||aiReply||escalation;
    const appeal=type==="community_moderation"||type==="community_appeal_update"||supportNotice;
    const supportCount=supportGroup
      ?Math.max(1,Number(notif.supportCount)||1)
      :aiReply?Math.max(1,Number(notif.supportCount)||1):1;

    let icon="forum",badge="💬",title="إشعار من المجتمع",action="فتح المحادثة";
    let supportTone=type==="community_appeal_update"?"green":escalation?"orange":"";
    if(supportGroup){
      icon=supportOwnerSide?"forum":"smart_toy";
      badge=supportCount>1?String(supportCount):"●";
      supportTone=supportOwnerSide?"blue":"yellow";
      title=supportOwnerSide
        ?(Number(notif.supportUserMessageCount)>1
          ?"أرسل "+Number(notif.supportUserMessageCount)+" رسائل جديدة إلى فريق الدعم"
          :"أرسل رسالة جديدة إلى فريق الدعم")
        :"تحديث جديد في محادثة الدعم";
      action=supportOwnerSide?"فتح محادثة العضو":"فتح المحادثة";
    }else if(type==="community_message_reply"){icon="reply";badge="↩️";title="رد على رسالتك في المجتمع";action="عرض الرد";}
    else if(type==="community_mention"){icon="alternate_email";badge="@";title="تمت الإشارة إليك في المجتمع";action="عرض الإشارة";}
    else if(type==="community_message_reaction"){icon="add_reaction";badge="✨";title="تفاعل مع رسالتك";action="عرض الرسالة";}
    else if(type==="community_moderation"){icon="gavel";badge="⚠️";title="إجراء إداري بخصوص المجتمع";action="مراجعة القرار والتواصل";}
    else if(type==="community_appeal_update"){icon="support_agent";badge="💬";title="رد من فريق الدعم";action="متابعة المحادثة";}
    else if(userMessage){icon="mark_chat_unread";badge="●";supportTone="blue";title="أرسل رسالة جديدة إلى فريق الدعم";action="فتح المحادثة";}
    else if(ownerReply){icon="support_agent";badge="●";supportTone="green";title="أرسل رداً على محادثتك";action="متابعة المحادثة";}
    else if(aiReply){icon="smart_toy";badge=supportCount>1?String(supportCount):"●";supportTone="yellow";title=supportCount>1?"أرسل "+supportCount+" ردود على محادثتك":"أرسل رداً على محادثتك";action="فتح الرد";}
    else if(escalation){icon="priority_high";badge="⚑";title="العضو يطلب تدخل الإدارة";action="مراجعة المحادثة";}

    const cardText=escapeHTML(supportGroup
      ?notif.content||"يوجد تحديث جديد في محادثة الدعم."
      :aiReply&&supportCount>1
        ?"وصلك "+supportCount+" ردود من مساعد الذكاء الاصطناعي في محادثتك."
        :notif.content||notif.message||title);
    const avatar=escapeHTML(notif.avatar||"assets/images/user.png");
    const userName=escapeHTML(supportGroup
      ?(supportOwnerSide?notif.userName||"عضو":"مساعد WallpaperHub وفريق الدعم")
      :aiReply?"مساعد الذكاء الاصطناعي":escalation?"نظام دعم WallpaperHub":notif.userName||(appeal?"فريق الدعم":"عضو المجتمع"));
    const date=escapeHTML(notif.date||"الآن");
    const target=supportGroup
      ?(supportOwnerSide&&notif.supportConversationUserId
        ?"community-appeal.html?user="+encodeURIComponent(notif.supportConversationUserId)
        :"community-appeal.html")
      :escalation
        ?(notificationActorId(notif)?"community-appeal.html?user="+encodeURIComponent(notificationActorId(notif)):"community-appeal.html")
        :appeal?"community-appeal.html":communityUrl(notif.communityMessageId||notif.community_message_id||notif.messageId||"");
    const accent=supportTone==="blue"?"#3184f6":supportTone==="green"?"#16a36b":supportTone==="yellow"?"#e5ad22":supportTone==="orange"?"#e05b45":appeal?"#ef795c":"#5967ef";
    const avatarMarkup=(supportGroup&&!supportOwnerSide)||aiReply
      ?'<div class="avatar ai-support-avatar"><span class="material-icons">smart_toy</span></div>'
      :'<img src="'+avatar+'" class="avatar" loading="lazy" decoding="async" width="48" height="48" onerror="this.src=\'assets/images/user.png\'">';
    return {
      category:"community",
      html:`
        <div class="card-side-indicator" style="background:${accent}"></div>
        <div class="avatar-container">
          ${avatarMarkup}
          <span class="type-badge ${appeal?"admin":"comment-badge"} ${supportNotice?"support-"+supportTone:""} ${(supportGroup||aiReply)&&supportCount>1?"support-count":""}">${badge}</span>
        </div>
        <div class="notif-body">
          <p class="notif-text"><strong>${userName}</strong> ${escapeHTML(title)}</p>
          <div class="comment-quote ${appeal?"":"mention-comment"}">${cardText}</div>
          <button type="button" class="community-open-btn ${appeal?"community-appeal-btn":""} ${supportNotice?"support-"+supportTone:""}" data-community-target="${escapeHTML(target)}">
            <span>${escapeHTML(action)}</span><span class="material-icons">${icon}</span>
          </button>
          <div class="notif-meta">${date}</div>
        </div>
        <button class="card-check-read" type="button" title="تحديد كمقروء" aria-label="تحديد كمقروء"><span class="material-icons">done</span></button>`
    };
  }

  function scheduleRender() {
    if (renderQueued) return;
    renderQueued = true;
    requestAnimationFrame(() => { renderQueued = false; render(); });
  }

  function refreshDisplayCache() {
    displayNotifications = collapseSupportNotifications(notifications).map(n => ({
      ...n,
      _category: typeCategory(n.type),
      _search: searchable(n)
    }));
  }

  function render() {
    const feed = $("#userNotificationsFeed");
    const annFeed = $("#announcementsFeed");
    const empty = $("#empty-state");
    const loadMore = $("#load-more-btn");
    const q = ($("#notification-search").value || "").trim().toLowerCase();
    feed.setAttribute("aria-busy", "false");

    const filtered = displayNotifications.filter(n => {
      const okFilter = activeFilter === "all" || (activeFilter === "unread" ? isUnread(n) : n._category === activeFilter);
      return okFilter && (!q || n._search.includes(q));
    });

    const frag = document.createDocumentFragment();
    let shown = 0;
    for (const n of filtered.slice(0, visibleLimit)) {
      const rendered = isFollowNotification(n)
        ? renderFollowNotification(n)
        : String(n.type || "").startsWith("community_")
          ? renderCommunityNotification(n)
          : renderNotificationCard(n);
      if (!rendered) continue;
      const card = document.createElement("article");
      card.className = `notif-card ${isUnread(n) ? "unread" : ""} ${rendered.category === "community" ? "community-notification" : ""}`;
      card.dataset.notificationId = String(n.id || "");
      if(n.supportGroup===true&&Array.isArray(n.supportNotificationIds)&&n.supportNotificationIds.length){
        card.dataset.notificationGroup="support_thread";
        card.dataset.notificationIds=n.supportNotificationIds.join(",");
        card.dataset.supportGroupRole=String(n.supportGroupRole||"");
        card.dataset.conversationUserId=String(n.supportConversationUserId||"");
      }
      card.dataset.category = rendered.category;
      card.dataset.wallpaperId = String(n.wallpaperId || "");
      card.dataset.profileUid = notificationActorId(n);
      card.innerHTML = rendered.html;
      frag.appendChild(card);
      shown++;
    }
    if (!(initialLoading && !displayNotifications.length)) feed.replaceChildren(frag);
    if (loadMore) loadMore.hidden = filtered.length <= visibleLimit;

    const annFrag = document.createDocumentFragment();
    const showAnnouncements = activeFilter === "all" || activeFilter === "admin";
    if (showAnnouncements && !q) {
      announcements.forEach(ad => {
        const card = document.createElement("article");
        card.className = "notif-card admin-post";
        card.dataset.category = "admin";
        card.innerHTML = `
          <div class="card-side-indicator" style="background:#7c3aed"></div>
          <div class="admin-header">
            <div class="avatar-container">
              <div class="avatar gold-border admin-avatar">📢</div>
              <span class="type-badge admin">📢</span>
            </div>
            <div class="admin-info">
              <div class="admin-name">WallpaperHub <span class="verified-badge">✓</span></div>
              <span class="time">${escapeHTML(ad.date || "الآن")}</span>
            </div>
          </div>
          <div class="broadcast-content">
            <h3 class="post-title">${escapeHTML(ad.title || "إعلان")}</h3>
            <p class="post-text">${escapeHTML(ad.content || "")}</p>
            ${ad.image ? `<div class="post-media-container"><img src="${escapeHTML(ad.image)}" class="post-image" loading="lazy" decoding="async"></div>` : ""}
          </div>
          <div class="admin-actions">
            <button type="button" class="copy-announcement"><span class="material-icons">content_copy</span> نسخ النص</button>
          </div>`;
        annFrag.appendChild(card);
        shown++;
      });
    }
    annFeed.replaceChildren(annFrag);

    updateUnread();
    empty.hidden = shown !== 0 || initialLoading;
    if (!shown) {
      $("#empty-title").textContent = q ? "لا توجد نتائج" : activeFilter === "unread" ? "أنت على اطلاع كامل" : "لا توجد إشعارات";
      $("#empty-text").textContent = q ? "جرّب كلمة أخرى أو امسح البحث." : "عندما يصلك شيء جديد، سيظهر هنا.";
    }
  }

  function updateUnread() {
    const count = displayNotifications.filter(isUnread).length;
    $("#unread-count").textContent = String(count);
    $("#unread-tab-count").textContent = String(count);
    $("#header-summary").textContent = count ? `لديك ${count} إشعار غير مقروء` : "أنت على اطلاع بكل جديد";
  }

  async function getSession() {
    if (cachedSession && Date.now() - cachedSessionAt < 30000) return cachedSession;
    const {data,error} = await supabase.auth.getSession();
    if (error) throw error;
    cachedSession = data?.session || null;
    cachedSessionAt = Date.now();
    return cachedSession;
  }

  function saveNoticeCache() {
    try {
      if (!currentUser?.id) return;
      sessionStorage.setItem(NOTICE_CACHE_KEY, JSON.stringify({
        userId: currentUser.id,
        notifications: notifications.slice(0, 80),
        announcements: announcements.slice(0, 10),
        at: Date.now()
      }));
    } catch (_) {}
  }

  function restoreNoticeCache(userId) {
    try {
      const raw = sessionStorage.getItem(NOTICE_CACHE_KEY);
      if (!raw) return false;
      const cached = JSON.parse(raw);
      if (!cached || cached.userId !== userId || Date.now() - cached.at > 10 * 60 * 1000) return false;
      notifications = Array.isArray(cached.notifications) ? cached.notifications : [];
      announcements = Array.isArray(cached.announcements) ? cached.announcements : [];
      lastNotificationIds = new Set(notifications.map(n => String(n.id || "")).filter(Boolean));
      refreshDisplayCache();
      render();
      return notifications.length > 0;
    } catch (_) { return false; }
  }

  async function loadAnnouncements() {
    if(readWallpaperSettings().updatesNotify===false){
      announcements=[];
      scheduleRender();
      return true;
    }
    try {
      const r = await fetch("/api/announcements", {cache:"no-store"});
      if (!r.ok) throw new Error("ANNOUNCEMENTS_API");
      const data = await r.json();
      announcements = Array.isArray(data) ? data : [];
      setConnection(true, "متصل ومزامن");
      saveNoticeCache();
      scheduleRender();
      return true;
    } catch (e) {
      console.warn("ANNOUNCEMENTS ERROR:", e);
      return false;
    }
  }

  async function loadUserNotifications({checkNew=true}={}) {
    if(notificationLoadInFlight){
      notificationLoadQueued=true;
      notificationLoadQueuedCheckNew=notificationLoadQueuedCheckNew||Boolean(checkNew);
      return false;
    }
    notificationLoadInFlight=true;
    try {
      if(readWallpaperSettings().notifications===false || readWallpaperSettings().notificationsEnabled===false){
        notifications=[];
        lastNotificationIds=new Set();
        refreshDisplayCache();
        render();
        setConnection(false,"مركز الإشعارات متوقف من الإعدادات");
        return true;
      }
      const session=await getSession();
      currentUser=session?.user||null;
      if (currentUser && !initialized && !notifications.length) restoreNoticeCache(currentUser.id);
      if(!currentUser){
        notifications=[];
        lastNotificationIds=new Set();
        refreshDisplayCache();
        render();
        setConnection(false,"سجل الدخول لرؤية إشعاراتك");
        return true;
      }

      const r=await fetch("/api/notifications",{
        cache:"no-store",
        headers:{Authorization:`Bearer ${session.access_token}`}
      });
      if(!r.ok) throw new Error(`NOTIFICATIONS_API_${r.status}`);
      const data=await r.json();
      const next=Array.isArray(data)?data:[];
      const nextIds=new Set(next.map(n=>String(n.id||"")).filter(Boolean));

      if(checkNew&&initialized){
        const fresh=next.filter(n=>n.id&&!lastNotificationIds.has(String(n.id)));
        if(fresh.length){
          const freshDisplay=collapseSupportNotifications(fresh);
          await playNotificationSound();
          showToast(freshDisplay.length===1
            ?"🔔 وصل إشعار جديد"
            :"🔔 وصل "+freshDisplay.length+" إشعارات جديدة");
          window.dispatchEvent(new CustomEvent("wallpaperhub:notifications-updated"));
        }
      }

      notifications=next;
      lastNotificationIds=nextIds;
      initialized=true;
      refreshDisplayCache();
      saveNoticeCache();
      setConnection(true,"مزامنة مباشرة");
      render();
      return true;
    }catch(error){
      console.error("USER NOTIFICATIONS ERROR:",error);
      setConnection(false,"تعذر مزامنة الإشعارات");
      if(!notifications.length){refreshDisplayCache();render();}
      return false;
    }finally{
      if(initialLoading){initialLoading=false;scheduleRender();}
      notificationLoadInFlight=false;
      if(notificationLoadQueued){
        const queuedCheckNew=notificationLoadQueuedCheckNew;
        notificationLoadQueued=false;
        notificationLoadQueuedCheckNew=false;
        Promise.resolve().then(()=>loadUserNotifications({checkNew:queuedCheckNew}));
      }
    }
  }
  function markRead(card) {
    const id = String(card?.dataset?.notificationId || "").trim();
    if (!id || !card.classList.contains("unread")) return Promise.resolve();
    const groupedSupport=card.dataset.notificationGroup==="support_thread";
    const groupedIds=new Set(String(card.dataset.notificationIds||"").split(",").filter(Boolean));
    // Optimistic: update the UI now, sync in background (keepalive survives navigation).
    notifications.forEach(item=>{
      if(groupedSupport ? groupedIds.has(String(item.id)) : String(item.id)===id){item.is_read=true;item.read=true;}
    });
    refreshDisplayCache();
    card.classList.remove("unread");
    updateUnread();
    saveNoticeCache();
    window.dispatchEvent(new CustomEvent("wallpaperhub:notifications-updated"));
    return (async () => {
      try {
        const session = await getSession();
        if (!session?.access_token) return;
        const endpoint=groupedSupport
          ?"/api/notifications/support/read"
          :`/api/notifications/${encodeURIComponent(id)}/read`;
        const headers={Authorization:`Bearer ${session.access_token}`};
        const options={method:"PATCH",cache:"no-store",headers,keepalive:true};
        if(groupedSupport){
          headers["Content-Type"]="application/json";
          options.body=JSON.stringify(
            card.dataset.supportGroupRole==="owner"&&card.dataset.conversationUserId
              ?{conversationUserId:card.dataset.conversationUserId}:{}
          );
        }
        const r=await fetch(endpoint,options);
        if(!r.ok) throw new Error("READ_API");
      } catch(e) { console.warn("MARK READ ERROR:",e); }
    })();
  }

  async function markAllRead() {
    if (!currentUser) return;
    const session = await getSession();
    if (!session?.access_token) return;
    const btn = $("#mark-all-btn");
    btn.disabled = true;
    const previous = notifications.map(n=>({n,is_read:n.is_read,read:n.read}));
    notifications.forEach(n=>{n.is_read=true;n.read=true;});
    refreshDisplayCache();
    render();
    try {
      const headers={Authorization:`Bearer ${session.access_token}`};
      const [r, supportResponse] = await Promise.all([
        fetch("/api/section-badges/notice/read",{method:"PATCH",cache:"no-store",headers}),
        fetch("/api/notifications/support/read",{method:"PATCH",cache:"no-store",
          headers:{...headers,"Content-Type":"application/json"},body:"{}"})
      ]);
      if (!r.ok) throw new Error("READ_ALL_NOTICE_API");
      if(!supportResponse.ok) throw new Error("READ_ALL_SUPPORT_NOTIFICATIONS");
      saveNoticeCache();
      window.dispatchEvent(new CustomEvent("wallpaperhub:notifications-updated"));
      showToast("✓ تم تحديد الإشعارات والإعلانات كمقروءة");
    } catch(e) {
      previous.forEach(({n,is_read,read})=>{n.is_read=is_read;n.read=read;});
      refreshDisplayCache();
      render();
      console.error("MARK ALL READ ERROR:",e);
      showToast("تعذر تحديث الإشعارات");
    } finally { btn.disabled=false; }
  }

  function updateSettingUI() {
    const soundToggle = $("#sound-toggle");
    const autoRefreshToggle = $("#auto-refresh-toggle");
    if (soundToggle) soundToggle.checked = settings.sound;
    if (autoRefreshToggle) autoRefreshToggle.checked = settings.auto;
  }

  function setupRealtime() {
    if (realtimeChannel) supabase.removeChannel(realtimeChannel);
    clearInterval(refreshTimer);
    if (!currentUser) return;

    realtimeChannel = supabase.channel(`notifications-ui-${currentUser.id}`)
      .on("postgres_changes", {
        event:"INSERT",schema:"public",table:"notifications",
        filter:`user_id=eq.${currentUser.id}`
      }, async payload => {
        await loadUserNotifications({checkNew:true});
      })
      .subscribe(status => {
        if (status === "SUBSCRIBED") setConnection(true,"متصل لحظياً");
      });

    if (settings.auto) {
      refreshTimer=setInterval(() => {
        if (document.visibilityState === "visible") loadUserNotifications({checkNew:true});
      },30000);
    }
  }

  // Filters
  $$(".tab-btn").forEach(tab => tab.addEventListener("click", () => {
    $$(".tab-btn").forEach(t=>t.classList.remove("active"));
    tab.classList.add("active");
    activeFilter=tab.dataset.filter;
    visibleLimit=60;
    scheduleRender();
  }));

  let searchTimer=null;
  $("#notification-search").addEventListener("input", () => {
    $("#clear-search").classList.toggle("visible", !!$("#notification-search").value);
    visibleLimit=60;
    clearTimeout(searchTimer);
    searchTimer=setTimeout(scheduleRender,120);
  });
  $("#load-more-btn")?.addEventListener("click",()=>{visibleLimit+=60;scheduleRender();});
  $("#clear-search").addEventListener("click",()=>{ $("#notification-search").value=""; $("#clear-search").classList.remove("visible"); visibleLimit=60; scheduleRender(); });

  $("#mark-all-btn").addEventListener("click",markAllRead);
  const refreshButton = $("#refresh-btn");
  refreshButton.addEventListener("click", async () => {
    if (refreshButton.disabled) return;
    refreshButton.disabled = true;
    refreshButton.setAttribute("aria-busy", "true");
    try {
      const [announcementsOk, notificationsOk] = await Promise.all([
        loadAnnouncements(), loadUserNotifications({checkNew:false})
      ]);
      showToast(announcementsOk && notificationsOk ? "تم تحديث الإشعارات" : "تعذر تحديث بعض الإشعارات");
    } catch (error) {
      console.error("MANUAL NOTICE REFRESH ERROR:", error);
      showToast("تعذر تحديث الإشعارات");
    } finally {
      refreshButton.disabled = false;
      refreshButton.setAttribute("aria-busy", "false");
    }
  });
  $("#empty-refresh").addEventListener("click",()=>$("#refresh-btn").click());

  document.addEventListener("click", async e => {
    const profileBtn = e.target.closest("[data-profile-target]");
    if (profileBtn) {
      const card = profileBtn.closest(".notif-card");
      const target = String(profileBtn.dataset.profileTarget || "").trim();
      if (target) {
        void markRead(card);
        location.href = target;
      }
      return;
    }

    const communityBtn=e.target.closest(".community-open-btn");
    if (communityBtn) {
      const card=communityBtn.closest(".notif-card");
      void markRead(card);
      location.href=communityBtn.dataset.communityTarget || "community.html";
      return;
    }
    const maintenanceBtn=e.target.closest(".notification-maintenance-btn");
    if(maintenanceBtn){
      const card=maintenanceBtn.closest(".notif-card");
      void markRead(card);
      location.href=maintenanceBtn.dataset.maintenanceTarget||"/";
      return;
    }
    const wallpaperBtn=e.target.closest(".notification-wallpaper-btn");
    if (wallpaperBtn) {
      const card=wallpaperBtn.closest(".notif-card");
      void markRead(card);
      const url=wallpaperUrl(wallpaperBtn.dataset.wallpaperId);
      if(url) location.href=url;
      return;
    }
    const readBtn=e.target.closest(".card-check-read");
    if (readBtn) { e.stopPropagation(); void markRead(readBtn.closest(".notif-card")); scheduleRender(); return; }
    const card=e.target.closest("#userNotificationsFeed .notif-card");
    if(card && e.target.closest(".notif-body")) void markRead(card);

    const copy=e.target.closest(".copy-announcement");
    if(copy) {
      const card=copy.closest(".admin-post");
      const text=card.querySelector(".post-text")?.textContent || "";
      try { await navigator.clipboard.writeText(text); showToast("تم نسخ نص الإعلان"); } catch {}
    }
  });

  // Settings
  const settingsPanel = $("#settings-panel");
  const settingsButton = $("#settings-btn");
  const closeSettingsButton = $("#close-settings");
  let focusBeforeSettings = null;

  function openSettings() {
    focusBeforeSettings = document.activeElement;
    settingsPanel.hidden = false;
    settingsButton.setAttribute("aria-expanded", "true");
    closeSettingsButton.focus();
  }

  function closeSettings() {
    settingsPanel.hidden = true;
    settingsButton.setAttribute("aria-expanded", "false");
    if (focusBeforeSettings && document.contains(focusBeforeSettings)) focusBeforeSettings.focus();
  }

  settingsButton.addEventListener("click", openSettings);
  closeSettingsButton.addEventListener("click", closeSettings);
  settingsPanel.addEventListener("click", event => {
    if (event.target === settingsPanel) closeSettings();
  });
  settingsPanel.addEventListener("keydown", event => {
    if (event.key !== "Tab") return;
    const focusable = [...settingsPanel.querySelectorAll('button:not([disabled]),a[href],input:not([disabled]),[tabindex]:not([tabindex="-1"])')]
      .filter(element => element.getClientRects().length);
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && !settingsPanel.hidden) closeSettings();
  });

  $("#sound-toggle").addEventListener("change",e=>{
    settings.sound=e.target.checked;
    localStorage.setItem("notificationSound",settings.sound?"on":"off");
    const prefs=readWallpaperSettings();prefs.notificationSound=!!settings.sound;
    localStorage.setItem("wallpaperSettings",JSON.stringify(prefs));
    window.dispatchEvent(new CustomEvent("wallpaperhub:settings-updated",{detail:{settings:prefs,source:"local-change"}}));
    updateSettingUI();
    if(settings.sound) { unlockAudio(); showToast("🔊 تم تفعيل صوت الإشعار"); }
  });
  $("#auto-refresh-toggle").addEventListener("change",e=>{
    settings.auto=e.target.checked;
    localStorage.setItem("notificationAutoRefresh",settings.auto?"on":"off");
    const prefs=readWallpaperSettings();prefs.autoUpdate=!!settings.auto;
    localStorage.setItem("wallpaperSettings",JSON.stringify(prefs));
    window.dispatchEvent(new CustomEvent("wallpaperhub:settings-updated",{detail:{settings:prefs,source:"local-change"}}));
    setupRealtime();
    showToast(settings.auto?"تم تفعيل التحديث التلقائي":"تم إيقاف التحديث الاحتياطي");
  });

  document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible") loadUserNotifications({checkNew:false});});

  window.addEventListener("wallpaperhub:settings-loaded",()=>{
    const prefs=readWallpaperSettings();
    settings.sound=prefs.notificationSound!==false;
    settings.auto=prefs.autoUpdate!==false;
    updateSettingUI();
    void loadAnnouncements();
    void loadUserNotifications({checkNew:false});
    setupRealtime();
  });

  // Auth + initial load (single pass; onAuthStateChange INITIAL_SESSION is deduped)
  initialLoadStarted=true;
  void loadAnnouncements();
  getSession().then(async session=>{
    currentUser=session?.user||null;
    authUserId=currentUser?.id||null;
    if(currentUser) restoreNoticeCache(currentUser.id);
    await loadUserNotifications({checkNew:false});
    setupRealtime();
    updateSettingUI();
  }).catch(e=>console.error("NOTICE AUTH ERROR:",e));

  supabase.auth.onAuthStateChange(async (event,session)=>{
    const nextUserId=session?.user?.id||null;
    cachedSession=session||null;
    cachedSessionAt=Date.now();
    if(event==="INITIAL_SESSION" && initialLoadStarted) return;
    if(nextUserId===authUserId && event!=="SIGNED_OUT") return;
    authUserId=nextUserId;
    currentUser=session?.user||null;
    initialized=false;
    notifications=[]; announcements=[];
    refreshDisplayCache();
    try{sessionStorage.removeItem(NOTICE_CACHE_KEY);}catch(_){}
    if(realtimeChannel) supabase.removeChannel(realtimeChannel);
    clearInterval(refreshTimer);
    void loadAnnouncements();
    await loadUserNotifications({checkNew:false});
    setupRealtime();
  });
});
