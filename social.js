(() => {
  "use strict";

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

  const STORAGE_HIDDEN_POSTS = "wallpaperhub_social_hidden_posts_v1";
  const STORAGE_HIDDEN_USERS = "wallpaperhub_social_hidden_users_v1";

  const S = {
    db: null,
    user: null,
    canModerateSocialPosts: false,
    profile: { name: "عضو WallpaperHub", avatar: "" },
    posts: [],
    offset: 0,
    limit: 10,
    more: true,
    loading: false,
    publishing: false,
    composerKind: "post",
    visibility: "public",
    sharedPostUnavailable: false,
    pollStats: new Map(),
    file: null,
    previewUrl: "",
    likes: new Set(),
    saves: new Set(),
    followStates: new Map(),
    commentsOpen: new Set(),
    commentCache: new Map(),
    hiddenPosts: readSet(STORAGE_HIDDEN_POSTS),
    hiddenUsers: readSet(STORAGE_HIDDEN_USERS),
    stories: [],
    storyGroups: [],
    storyGroupIndex: 0,
    storyIndex: 0,
    storyTimer: null,
    storyStart: 0,
    storyDuration: 5000,
    storyPaused: false,
    storyTouchX: 0,
    storyIgnoreClick: false,
    storyClickSuppressTimer: null,
    pendingEditId: null,
    pendingDeleteId: null,
    pendingReportId: null
  };

  const feed = $("#feed");
  const postModal = $("#postModal");
  const postText = $("#postText");
  const postMediaInput = $("#postMediaInput");
  const publishButton = $("#publishPost");
  const pollQuestionInput = $("#pollQuestion");
  const pollStartInput = $("#pollStartAt");
  const pollEndInput = $("#pollEndAt");
  let pollScheduleTimer = null;

  function readSet(key) {
    try {
      const value = JSON.parse(localStorage.getItem(key) || "[]");
      return new Set(Array.isArray(value) ? value.map(String) : []);
    } catch (_) {
      return new Set();
    }
  }

  function saveSet(key, value) {
    try { localStorage.setItem(key, JSON.stringify(Array.from(value))); } catch (error) {
      console.warn("SOCIAL LOCAL PREFERENCE SAVE:", error);
    }
  }

  function escapeHtml(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, character => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[character]));
  }

  function safeMediaUrl(value) {
    const url = String(value || "").trim();
    return /^(https?:\/\/|\/)/i.test(url) ? url : "";
  }

  function initials(name) {
    return String(name || "ع").trim().slice(0, 1) || "ع";
  }

  function avatarMarkup(url, name, className) {
    const image = safeMediaUrl(url);
    return '<div class="' + (className || "avatar") + '">' +
      (image ? '<img src="' + escapeHtml(image) + '" alt="" loading="lazy" referrerpolicy="no-referrer">' : escapeHtml(initials(name))) +
      "</div>";
  }

  function toast(message) {
    const node = $("#toast");
    if (!node) return;
    node.textContent = String(message || "");
    node.classList.add("show");
    window.clearTimeout(toast.timer);
    toast.timer = window.setTimeout(() => node.classList.remove("show"), 2800);
  }

  function openDialog(id) {
    const dialog = $("#" + id);
    if (!dialog) return;
    dialog.classList.remove("hidden");
    dialog.setAttribute("aria-hidden", "false");
    document.body.classList.add("dialog-open");
  }

  function closeDialog(id) {
    const dialog = $("#" + id);
    if (!dialog) return;
    dialog.classList.add("hidden");
    dialog.setAttribute("aria-hidden", "true");
    if (!$(".dialog-backdrop:not(.hidden)") && $("#storyViewer").classList.contains("hidden")) {
      document.body.classList.remove("dialog-open");
    }
  }

  function closeAllPostMenus() {
    $$(".post-menu").forEach(menu => menu.classList.add("hidden"));
    $$(".post-more[aria-expanded='true']").forEach(button => button.setAttribute("aria-expanded", "false"));
  }

  function formatAgo(value) {
    const timestamp = new Date(value).getTime();
    const difference = Date.now() - timestamp;
    if (!Number.isFinite(difference) || difference < 60000) return "الآن";
    if (difference < 3600000) return "قبل " + Math.floor(difference / 60000) + " د";
    if (difference < 86400000) return "قبل " + Math.floor(difference / 3600000) + " س";
    return new Date(value).toLocaleDateString("ar-MA", { day: "numeric", month: "short" });
  }

  function localDateTimeValue(date) {
    const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
    return local.toISOString().slice(0, 16);
  }

  function syncPollEndMinimum() {
    if (!pollEndInput) return;
    const now = new Date();
    now.setSeconds(0, 0);
    const start = pollStartInput && pollStartInput.value ? new Date(pollStartInput.value) : now;
    const baseline = Number.isFinite(start.getTime()) && start > now ? start : now;
    pollEndInput.min = localDateTimeValue(new Date(baseline.getTime() + 60000));
  }

  function setDefaultPollSchedule() {
    if (!pollStartInput || !pollEndInput) return;
    const start = new Date();
    start.setSeconds(0, 0);
    pollStartInput.value = localDateTimeValue(start);
    pollEndInput.value = localDateTimeValue(new Date(start.getTime() + 24 * 60 * 60 * 1000));
    syncPollEndMinimum();
  }

  function readPollSchedule() {
    const startValue = pollStartInput ? pollStartInput.value : "";
    const endValue = pollEndInput ? pollEndInput.value : "";
    if (!startValue || !endValue) return { valid: false, message: "حدد تاريخ ووقت بداية التصويت ونهايته" };
    const start = new Date(startValue);
    const end = new Date(endValue);
    if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime())) {
      return { valid: false, message: "تاريخ أو وقت التصويت غير صالح" };
    }
    if (end.getTime() <= start.getTime()) {
      return { valid: false, message: "يجب أن يكون وقت النهاية بعد وقت البداية" };
    }
    if (end.getTime() <= Date.now()) {
      return { valid: false, message: "اختر وقت نهاية ما زال في المستقبل" };
    }
    return { valid: true, startsAt: start.toISOString(), endsAt: end.toISOString() };
  }

  function formatPollDate(value) {
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) return "";
    return date.toLocaleString("ar-MA", {
      day: "numeric", month: "short", year: "numeric",
      hour: "2-digit", minute: "2-digit"
    });
  }

  function renderPollMarkup(post) {
    const id = String(post.id);
    const stats = S.pollStats.get(id) || { likes: 0, dislikes: 0, total: 0, myVote: null };
    const now = Date.now();
    const startTime = post.poll_starts_at ? new Date(post.poll_starts_at).getTime() : NaN;
    const endTime = post.poll_ends_at ? new Date(post.poll_ends_at).getTime() : NaN;
    const hasStart = Number.isFinite(startTime);
    const hasEnd = Number.isFinite(endTime);
    const upcoming = hasStart && now < startTime;
    const closed = hasEnd && now >= endTime;
    const canVote = !upcoming && !closed;
    const likePercent = stats.total ? Math.round(stats.likes / stats.total * 100) : 0;
    const dislikePercent = stats.total ? 100 - likePercent : 0;
    const stateLabel = upcoming ? "لم يبدأ" : closed ? "انتهى" : "مفتوح";
    const stateClass = upcoming ? "poll-status-upcoming" : closed ? "poll-status-closed" : "poll-status-open";
    const scheduleMarkup = hasStart || hasEnd
      ? '<div class="poll-schedule-meta">' +
        (hasStart ? '<span><b>البداية:</b> ' + escapeHtml(formatPollDate(post.poll_starts_at)) + '</span>' : '') +
        (hasEnd ? '<span><b>النهاية:</b> ' + escapeHtml(formatPollDate(post.poll_ends_at)) + '</span>' : '') +
        '</div>'
      : "";
    const actionsMarkup = canVote
      ? '<div class="social-poll-actions">' +
        '<button type="button" class="poll-vote-button poll-like ' + (stats.myVote === "like" ? "active" : "") + '" data-act="poll-vote" data-vote="like" aria-pressed="' + (stats.myVote === "like" ? "true" : "false") + '"><span class="material-icons-round">thumb_up_alt</span><span>إعجاب</span><b>' + escapeHtml(stats.likes || 0) + '</b></button>' +
        '<button type="button" class="poll-vote-button poll-dislike ' + (stats.myVote === "dislike" ? "active" : "") + '" data-act="poll-vote" data-vote="dislike" aria-pressed="' + (stats.myVote === "dislike" ? "true" : "false") + '"><span class="material-icons-round">thumb_down_alt</span><span>عدم إعجاب</span><b>' + escapeHtml(stats.dislikes || 0) + '</b></button>' +
        '</div>'
      : '<div class="poll-state-note">' + (upcoming ? "لم يبدأ استقبال الأصوات بعد" : "انتهى التصويت — النتائج النهائية") + '</div>';
    const helper = upcoming ? "يمكنك المشاركة عند بداية التصويت"
      : closed ? "تم إغلاق المشاركة، والنتائج ظاهرة للجميع"
      : stats.myVote ? 'اختيارك: ' + (stats.myVote === "like" ? "إعجاب" : "عدم إعجاب") + ' · اضغط مجدداً لإلغاء الصوت'
      : "صوت واحد لكل حساب · يمكنك تغيير اختيارك";
    return '<section class="social-poll-box" aria-label="التصويت">' +
      '<div class="social-poll-heading"><span class="material-icons-round">how_to_vote</span><b>' + escapeHtml(post.poll_question || "تصويت المجتمع") + '</b><span class="poll-live-label ' + stateClass + '">' + stateLabel + '</span></div>' +
      scheduleMarkup + actionsMarkup +
      '<div class="poll-results"><div class="poll-result-line"><span>الإعجاب</span><div class="poll-track"><i style="width:' + likePercent + '%"></i></div><b>' + likePercent + '%</b></div>' +
      '<div class="poll-result-line"><span>عدم الإعجاب</span><div class="poll-track dislike-track"><i style="width:' + dislikePercent + '%"></i></div><b>' + dislikePercent + '%</b></div></div>' +
      '<div class="poll-total"><span>' + escapeHtml(stats.total || 0) + ' صوت</span><span>' + escapeHtml(helper) + '</span></div></section>';
  }

  function schedulePollBoundaryRefresh() {
    if (pollScheduleTimer) window.clearTimeout(pollScheduleTimer);
    const now = Date.now();
    const boundaries = S.posts
      .filter(post => String(post.post_type || "post") === "poll")
      .flatMap(post => [post.poll_starts_at, post.poll_ends_at])
      .map(value => value ? new Date(value).getTime() : NaN)
      .filter(value => Number.isFinite(value) && value > now);
    if (!boundaries.length) return;
    const nextBoundary = Math.min(...boundaries);
    pollScheduleTimer = window.setTimeout(() => {
      S.posts.forEach(post => {
        if (String(post.post_type || "post") !== "poll") return;
        const card = document.getElementById("post-" + String(post.id));
        const oldPoll = card && card.querySelector(".social-poll-box");
        if (!oldPoll) return;
        const holder = document.createElement("template");
        holder.innerHTML = renderPollMarkup(post);
        const updatedPoll = holder.content.firstElementChild;
        if (updatedPoll) oldPoll.replaceWith(updatedPoll);
      });
      schedulePollBoundaryRefresh();
    }, Math.max(100, Math.min(2147483647, nextBoundary - Date.now() + 100)));
  }

  function updateProfile() {
    const metadata = S.user && S.user.user_metadata ? S.user.user_metadata : {};
    const name = metadata.full_name || metadata.name || metadata.user_name ||
      (S.user && S.user.email ? S.user.email.split("@")[0] : "") || "عضو WallpaperHub";
    const avatar = safeMediaUrl(metadata.avatar_url || metadata.picture || "");
    S.profile = { name: name, avatar: avatar };

    ["myAvatar", "modalAvatar", "storyAvatar"].forEach(id => {
      const node = $("#" + id);
      if (node) node.innerHTML = avatar
        ? '<img src="' + escapeHtml(avatar) + '" alt="">'
        : escapeHtml(initials(name));
    });
    if ($("#modalName")) $("#modalName").textContent = name;
    if ($("#storyAuthorName")) $("#storyAuthorName").textContent = name;

    const create = $("#openComposer");
    if (create) {
      create.disabled = !S.user;
      create.title = S.user ? "إنشاء منشور" : "سجّل الدخول للنشر";
    }
    if ($("#createStoryButton")) {
      const label = $("#createStoryButton b");
      if (label) label.textContent = S.user ? "إضافة قصة" : "سجّل الدخول";
    }
  }

  function showFeedState(title, message, actionText) {
    feed.innerHTML =
      '<div class="feed-state">' +
        '<span class="empty-state-icon"><span class="material-icons-round">dynamic_feed</span></span>' +
        '<b>' + escapeHtml(title) + "</b>" +
        '<p>' + escapeHtml(message) + "</p>" +
        (actionText ? '<button type="button" data-feed-action="create">' + escapeHtml(actionText) + "</button>" : "") +
      "</div>";
  }

  function openCreatePost() {
    if (!S.user) {
      toast("سجّل الدخول أولاً حتى تتمكن من النشر");
      return;
    }
    S.composerKind = "post";
    setPostVisibility("public");
    if (pollQuestionInput) pollQuestionInput.value = "";
    setDefaultPollSchedule();
    setComposerKind("post");
    S.file = null;
    if (S.previewUrl) URL.revokeObjectURL(S.previewUrl);
    S.previewUrl = "";
    postMediaInput.value = "";
    $("#mediaPreview").innerHTML = "";
    $("#mediaPreview").classList.add("hidden");
    postText.value = "";
    $("#uploadStatus").classList.add("hidden");
    updatePublishState();
    updateProfile();
    openDialog("postModal");
    window.setTimeout(() => postText.focus(), 90);
  }

  function closeCreatePost() {
    closeDialog("postModal");
    S.file = null;
    if (S.previewUrl) URL.revokeObjectURL(S.previewUrl);
    S.previewUrl = "";
    postMediaInput.value = "";
    $("#mediaPreview").innerHTML = "";
    $("#mediaPreview").classList.add("hidden");
    postText.value = "";
    if (pollQuestionInput) pollQuestionInput.value = "";
    setComposerKind("post");
    setPostVisibility("public");
    updatePublishState();
  }

  function setComposerKind(kind) {
    S.composerKind = kind === "poll" ? "poll" : "post";
    const isPoll = S.composerKind === "poll";
    const switcher = $("#composerKindSwitch");
    if (switcher) {
      $$(".composer-kind-button", switcher).forEach(button => {
        const active = button.dataset.kind === S.composerKind;
        button.classList.toggle("active", active);
        button.setAttribute("aria-pressed", active ? "true" : "false");
      });
    }
    $("#pollQuestionBox").classList.toggle("hidden", !isPoll);
    $("#pollScheduleBox").classList.toggle("hidden", !isPoll);
    $("#composerTitle").textContent = isPoll ? "تصويت جديد" : "منشور جديد";
    publishButton.textContent = isPoll ? "نشر التصويت" : "نشر";
    $("#composerAttachmentsLabel").textContent = isPoll ? "الصورة المطلوبة للتصويت" : "أرفق شيئاً بمنشورك";
    $("#chooseImage").classList.toggle("hidden", isPoll);
    $("#chooseWallpaperLabel").textContent = isPoll ? "صورة التصويت" : "خلفية";
    postText.placeholder = isPoll ? "أضف وصفاً قصيراً للتصويت (اختياري)…" : "ما الذي تود مشاركته مع المجتمع؟";
    updatePublishState();
  }

  function setPostVisibility(value) {
    const modes = {
      public: "يمكن لأي زائر مشاهدة هذا المنشور.",
      followers: "سيظهر فقط للأعضاء الذين يتابعون حسابك.",
      private: "لن يظهر المنشور إلا لك، ولن يصل إشعار للآخرين."
    };
    const mode = Object.prototype.hasOwnProperty.call(modes, value) ? value : "public";
    S.visibility = mode;
    $$(".visibility-option").forEach(button => {
      const active = button.dataset.visibility === mode;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", active ? "true" : "false");
    });
    const hint = $("#postVisibilityHint");
    if (hint) hint.textContent = modes[mode];
  }

  function updatePublishState() {
    const isPoll = S.composerKind === "poll";
    const schedule = isPoll ? readPollSchedule() : null;
    const ready = isPoll
      ? Boolean(pollQuestionInput && pollQuestionInput.value.trim().length >= 6 && S.file && schedule.valid)
      : Boolean(postText.value.trim() || S.file);
    publishButton.disabled = S.publishing || !S.user || !ready;
  }

  function previewPostMedia(file) {
    const box = $("#mediaPreview");
    if (S.previewUrl) URL.revokeObjectURL(S.previewUrl);
    S.previewUrl = URL.createObjectURL(file);
    box.innerHTML = file.type.startsWith("video/")
      ? '<video controls playsinline src="' + S.previewUrl + '"></video>'
      : '<img src="' + S.previewUrl + '" alt="معاينة الصورة">';
    const remove = document.createElement("button");
    remove.type = "button";
    remove.textContent = "×";
    remove.setAttribute("aria-label", "إزالة الصورة");
    remove.addEventListener("click", () => {
      S.file = null;
      postMediaInput.value = "";
      if (S.previewUrl) URL.revokeObjectURL(S.previewUrl);
      S.previewUrl = "";
      box.replaceChildren();
      box.classList.add("hidden");
      updatePublishState();
    });
    box.append(remove);
    box.classList.remove("hidden");
    updatePublishState();
  }

  async function normalizeSocialImageForModeration(file) {
    if (!file || String(file.type || "").toLowerCase() !== "image/avif") return file;
    if (typeof createImageBitmap !== "function") {
      throw new Error("هذا الهاتف لا يدعم تحويل AVIF إلى WebP. اختر JPG أو PNG أو WebP حتى نستطيع فحص الصورة قبل النشر.");
    }
    let bitmap = null;
    try {
      bitmap = await createImageBitmap(file);
      const canvas = document.createElement("canvas");
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const context = canvas.getContext("2d", {alpha:false});
      if (!context) throw new Error("تعذر تجهيز الصورة للفحص.");
      context.drawImage(bitmap, 0, 0);
      const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/webp", 0.92));
      if (!blob || blob.type !== "image/webp") throw new Error("تعذر تحويل الصورة إلى WebP.");
      const baseName = String(file.name || "image").replace(/\.[^.]+$/, "");
      return new File([blob], baseName + ".webp", {type:"image/webp", lastModified:Date.now()});
    } finally {
      if (bitmap && typeof bitmap.close === "function") bitmap.close();
    }
  }

  async function uploadPostMedia(file) {
    if (!S.user) throw new Error("سجّل الدخول أولاً قبل رفع الصورة");
    const uploadFile = await normalizeSocialImageForModeration(file);
    const mimeType = String(uploadFile && uploadFile.type || "").toLowerCase();
    if (!["image/jpeg", "image/png", "image/webp", "image/avif"].includes(mimeType)) {
      throw new Error("صيغة الصورة غير مدعومة. استخدم JPG أو PNG أو WEBP أو AVIF.");
    }

    const sessionResult = await S.db.auth.getSession();
    const accessToken = sessionResult?.data?.session?.access_token;
    if (!accessToken) throw new Error("انتهت جلسة الدخول. سجّل الدخول مجدداً.");

    const signatureResponse = await fetch("/api/publish/media-signature", {
      method: "POST",
      cache: "no-store",
      headers: {
        Authorization: "Bearer " + accessToken,
        "Content-Type": "application/json",
        Accept: "application/json"
      },
      body: JSON.stringify({ mimeType })
    });
    const auth = await signatureResponse.json().catch(() => ({}));
    if (!signatureResponse.ok || !auth.success || !auth.signature || !auth.token || !auth.publicKey || !auth.expire) {
      throw new Error(auth.message || "تعذر الحصول على تصريح رفع الصورة من الخادم.");
    }

    const extension = ({
      "image/jpeg":"jpg","image/png":"png","image/webp":"webp","image/avif":"avif"
    })[mimeType] || "jpg";
    const fileName = "social-post-" + Date.now() + "." + extension;
    const safeUserId = String(S.user.id).replace(/[^a-zA-Z0-9_-]/g, "");
    const form = new FormData();
    form.append("file", uploadFile, fileName);
    form.append("fileName", fileName);
    form.append("publicKey", auth.publicKey);
    form.append("signature", auth.signature);
    form.append("expire", String(auth.expire));
    form.append("token", auth.token);
    form.append("folder", "wallpaperhub/social/posts/" + safeUserId);
    form.append("useUniqueFileName", "true");
    form.append("isPrivateFile", S.visibility === "public" ? "false" : "true");

    const status = $("#uploadStatusText") || $("#uploadStatus");
    if (status) status.textContent = "تم تأمين الرفع — جارٍ إرسال الصورة إلى ImageKit…";

    return await new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", "https://upload.imagekit.io/api/v1/files/upload", true);
      xhr.timeout = 120000;
      xhr.upload.onprogress = event => {
        if (event.lengthComputable && status) {
          const percent = Math.min(100, Math.round(event.loaded / event.total * 100));
          status.textContent = "جارٍ رفع الصورة إلى ImageKit… " + percent + "%";
        }
      };
      xhr.onload = () => {
        let result = {};
        try { result = JSON.parse(xhr.responseText || "{}"); } catch (_) {}
        if (xhr.status >= 200 && xhr.status < 300 && result.url) {
          try {
            const uploaded = new URL(result.url);
            const expected = new URL(auth.urlEndpoint || "https://ik.imagekit.io");
            if (uploaded.protocol !== "https:" || uploaded.hostname !== expected.hostname) {
              reject(new Error("أعاد مخزن الصور رابطاً غير متوقع، لم يتم نشر المنشور."));
              return;
            }
          } catch (_) {
            reject(new Error("رابط الصورة الذي أعاده مخزن الصور غير صالح."));
            return;
          }
          if (status) status.textContent = "تم رفع الصورة بنجاح — جارٍ حفظ المنشور…";
          resolve({url:result.url,mimeType});
          return;
        }
        reject(new Error(result.message || result.help || "رفض ImageKit رفع الصورة (HTTP " + xhr.status + ")."));
      };
      xhr.onerror = () => reject(new Error("فشل الاتصال بخدمة رفع الصور. تحقق من الإنترنت ثم أعد المحاولة."));
      xhr.ontimeout = () => reject(new Error("استغرق رفع الصورة وقتاً طويلاً. جرّب صورة أصغر أو أعد المحاولة."));
      xhr.onabort = () => reject(new Error("تم إلغاء رفع الصورة."));
      xhr.send(form);
    });
  }
  async function publishPost() {
    if (!S.user) {
      toast("سجّل الدخول أولاً");
      return;
    }
    const body = postText.value.trim();
    const file = S.file;
    const isPoll = S.composerKind === "poll";
    const pollQuestion = pollQuestionInput ? pollQuestionInput.value.trim() : "";
    const pollSchedule = isPoll ? readPollSchedule() : null;
    if (isPoll && (pollQuestion.length < 6 || pollQuestion.length > 180 || !file)) {
      toast("اكتب سؤال التصويت وأرفق صورة الخلفية");
      return;
    }
    if (isPoll && !pollSchedule.valid) {
      toast(pollSchedule.message);
      return;
    }
    if (!isPoll && !body && !file) return;
    if (body.length > 3000) {
      toast("الحد الأقصى للنص 3000 حرف");
      return;
    }
    if (file && file.size > 80 * 1024 * 1024) {
      toast("الحد الأقصى لحجم الصورة 80MB");
      return;
    }

    S.publishing = true;
    updatePublishState();
    $("#uploadStatus").classList.remove("hidden");
    try {
      let mediaUrl = null;
      let mediaType = null;
      if (file) {
        const uploadedMedia = await uploadPostMedia(file);
        mediaUrl = uploadedMedia.url;
        mediaType = uploadedMedia.mimeType;
      }
      let publishedPost;
      if (isPoll) {
        const sessionResult = await S.db.auth.getSession();
        const token = sessionResult?.data?.session?.access_token;
        if (!token) throw new Error("انتهت الجلسة. سجّل الدخول مجدداً.");
        const response = await fetch("/api/social/polls", {
          method: "POST",
          headers: { Authorization: "Bearer " + token, "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({
            pollQuestion, body, mediaUrl, mediaType,
            pollStartsAt: pollSchedule.startsAt,
            pollEndsAt: pollSchedule.endsAt,
            visibility: S.visibility
          })
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok || payload.success !== true || !payload.post) throw new Error(payload.message || "تعذر نشر التصويت");
        publishedPost = payload.post;
        S.pollStats.set(String(publishedPost.id), payload.pollStats || { postId: String(publishedPost.id), likes: 0, dislikes: 0, total: 0, myVote: null });
      } else {
        const sessionResult = await S.db.auth.getSession();
        const token = sessionResult?.data?.session?.access_token;
        if (!token) throw new Error("انتهت الجلسة. سجّل الدخول مجدداً.");
        const response = await fetch("/api/social/posts", {
          method: "POST",
          headers: { Authorization: "Bearer " + token, "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({ body, mediaUrl, mediaType, visibility: S.visibility })
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok || payload.success !== true || !payload.post) throw new Error(payload.message || "تعذر نشر المنشور");
        publishedPost = payload.post;
      }
      await loadSocialPrivateMediaUrls([publishedPost]);
      S.posts.unshift(publishedPost);
      S.offset = S.posts.length;
      S.likes.delete(String(publishedPost.id));
      S.saves.delete(String(publishedPost.id));
      closeCreatePost();
      renderFeed();
      toast(isPoll ? "تم نشر التصويت حسب إعداد الخصوصية الذي اخترته" : "تم نشر منشورك حسب إعداد الخصوصية الذي اخترته");
    } catch (error) {
      console.error("PUBLISH SOCIAL POST:", error);
      toast(error.message || "تعذر نشر المنشور حالياً");
    } finally {
      S.publishing = false;
      $("#uploadStatus").classList.add("hidden");
      updatePublishState();
    }
  }

  async function loadSocialModerationPermission(accessToken) {
    S.canModerateSocialPosts = false;
    if (!S.user || !accessToken) return false;
    try {
      const response = await fetch("/api/admin/me", {
        headers: { Authorization: "Bearer " + accessToken, Accept: "application/json" },
        cache: "no-store"
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || payload.success !== true) return false;
      S.canModerateSocialPosts = Boolean(
        payload.canModerateSocialPosts || payload.isSiteOwner || payload.isAdmin
      );
      return S.canModerateSocialPosts;
    } catch (error) {
      console.warn("SOCIAL MODERATION PERMISSION:", error?.message || error);
      return false;
    }
  }

  function menuButton(label, icon, action, danger) {
    return '<button type="button" role="menuitem" data-menu-action="' + action + '"' +
      (danger ? ' class="danger-menu-action"' : "") + '>' +
      '<span class="material-icons-round">' + icon + "</span><span>" + label + "</span></button>";
  }

  function postMenuMarkup(post, own, hasText) {
    const canDelete = own || S.canModerateSocialPosts;
    let html = '<div class="post-menu hidden" role="menu">';
    if (own) html += menuButton("تعديل نص المنشور", "edit", "edit", false);
    html += menuButton("نسخ رابط المنشور", "link", "share", false);
    if (hasText) html += menuButton("نسخ نص المنشور", "content_copy", "copy-text", false);
    html += '<div class="post-menu-divider"></div>';
    html += menuButton("إخفاء هذا المنشور", "visibility_off", "hide-post", false);
    if (!own) html += menuButton("إخفاء منشورات هذا العضو", "person_off", "hide-author", false);
    if (!own) html += menuButton("الإبلاغ عن المنشور", "flag", "report", false);
    if (canDelete) {
      html += '<div class="post-menu-divider"></div>';
      html += menuButton(own ? "حذف المنشور" : "حذف منشور العضو", "delete_outline", "delete", true);
    }
    return html + "</div>";
  }

  function socialFollowButtonMarkup(userId,own){
    const uid=String(userId||"");
    if(!uid||own||! /^[0-9a-f-]{36}$/i.test(uid))return "";
    const state=S.followStates.get(uid)||{},following=Boolean(state.is_following),allowed=state.can_follow!==false||following;
    const label=following?"إلغاء المتابعة":"متابعة";
    return '<button type="button" class="social-follow-button '+(following?"is-following":"")+'" data-act="follow-user" data-user-id="'+escapeHtml(uid)+'" aria-label="'+label+'" title="'+(allowed?label:"صاحب الحساب لا يستقبل متابعات")+'" aria-pressed="'+(following?"true":"false")+'"'+(allowed?"":" disabled")+'><span class="material-icons-round" aria-hidden="true">'+(following?"check":"person_add_alt_1")+'</span></button>';
  }
  function updateSocialFollowButton(button){
    if(!button)return;
    const uid=String(button.dataset.userId||""),state=S.followStates.get(uid)||{},following=Boolean(state.is_following),allowed=state.can_follow!==false||following;
    button.classList.toggle("is-following",following);
    button.innerHTML='<span class="material-icons-round" aria-hidden="true">'+(following?"check":"person_add_alt_1")+'</span>';
    button.setAttribute("aria-label",following?"إلغاء المتابعة":"متابعة");
    button.setAttribute("aria-pressed",following?"true":"false");
    button.title=allowed?(following?"إلغاء المتابعة":"متابعة"):"صاحب الحساب لا يستقبل متابعات";
    button.disabled=!allowed;
  }
  async function loadSocialFollowStates(rows){
    const ids=[...new Set((rows||[]).map(row=>String(row?.user_id||"")).filter(uid=>uid&&uid!==String(S.user?.id||"")&&/^[0-9a-f-]{36}$/i.test(uid)))];
    if(!ids.length)return;
    try{
      const session=await S.db.auth.getSession(),token=session?.data?.session?.access_token||"",headers={Accept:"application/json"};
      if(token)headers.Authorization="Bearer "+token;
      const response=await fetch("/api/users/follow-states?ids="+encodeURIComponent(ids.slice(0,50).join(",")),{headers,cache:"no-store"});
      const payload=await response.json().catch(()=>({}));
      if(!response.ok||payload.success!==true)throw new Error(payload.message||"تعذر تحميل حالة المتابعة");
      (payload.states||[]).forEach(item=>S.followStates.set(String(item.user_id),item));
    }catch(error){console.warn("SOCIAL FOLLOW STATES:",error?.message||error);}
  }
  async function toggleSocialFollow(uid,button){
    uid=String(uid||"");
    if(!S.user){toast("سجّل الدخول أولاً لمتابعة الأعضاء");return;}
    if(!uid||uid===String(S.user.id)||!button||button.disabled)return;
    button.disabled=true;
    try{
      const session=await S.db.auth.getSession(),token=session?.data?.session?.access_token;
      if(!token)throw new Error("انتهت الجلسة. سجّل الدخول مجدداً.");
      const response=await fetch("/api/users/"+encodeURIComponent(uid)+"/follow",{method:"POST",headers:{Authorization:"Bearer "+token,Accept:"application/json","Content-Type":"application/json"},body:"{}"});
      const payload=await response.json().catch(()=>({}));
      if(!response.ok||payload.success!==true)throw new Error(payload.message||"تعذرت متابعة العضو");
      const item=S.followStates.get(uid)||{};
      item.user_id=uid;item.is_following=Boolean(payload.is_following);item.can_follow=true;S.followStates.set(uid,item);
      $$(".social-follow-button").filter(node=>String(node.dataset.userId)===uid).forEach(updateSocialFollowButton);
      window.dispatchEvent(new CustomEvent("wallpaperhub:follow-changed",{detail:{userId:uid,isFollowing:item.is_following}}));
      toast(item.is_following?"أصبحت تتابع هذا العضو":"تم إلغاء المتابعة");
    }catch(error){toast(error.message||"تعذرت متابعة العضو");updateSocialFollowButton(button);}
  }

  function renderCommentItems(postId) {
    const comments = S.commentCache.get(String(postId));
    if (!Array.isArray(comments) || !comments.length) {
      return '<div class="comment-empty">لا توجد تعليقات بعد. كن أول من يشارك رأيه.</div>';
    }
    return comments.map(comment=>{
      const own=Boolean(S.user&&String(comment.user_id)===String(S.user.id));
      const followButton=socialFollowButtonMarkup(comment.user_id,own);
      return '<div class="comment-item">' +
        avatarMarkup(comment.author_avatar,comment.author_name,"avatar") +
        '<div class="comment-bubble"><div class="comment-author-line"><b>'+escapeHtml(comment.author_name||"عضو")+'</b>'+followButton+'</div>' +
        "<p>"+escapeHtml(comment.body||"")+"</p></div>" +
      "</div>";
    }).join("");
  }

  function renderPost(post) {
    const id = String(post.id);
    const own = Boolean(S.user && String(post.user_id) === String(S.user.id));
    const liked = S.likes.has(id);
    const saved = S.saves.has(id);
    const commentsOpen = S.commentsOpen.has(id);
    const isPoll = String(post.post_type || "post") === "poll";
    const pollStats = S.pollStats.get(id) || { likes: 0, dislikes: 0, total: 0, myVote: null };
    const text = String(post.body || "");
    const visibility = String(post.visibility || "public");
    const mediaSource = visibility === "public" ? post.media_url : post.display_media_url;
    const url = safeMediaUrl(mediaSource);
    const isVideo = String(post.media_type || "").toLowerCase().startsWith("video/");
    let media = "";
    if (url && isVideo) {
      media = '<video class="post-media post-media-video" src="' + escapeHtml(url) + '" controls playsinline preload="metadata"></video>';
    } else if (url) {
      media = '<img class="post-media post-media-image" src="' + escapeHtml(url) +
        '" alt="صورة نشرها ' + escapeHtml(post.author_name || "عضو") +
        '" loading="lazy" decoding="async" referrerpolicy="no-referrer">';
    }
    const pollMarkup = isPoll ? renderPollMarkup(post) : "";
    return '<article class="post-card ' + (isPoll ? "is-poll-post" : "") + '" id="post-' + escapeHtml(id) + '" data-id="' + escapeHtml(id) + '">' +
      '<header class="post-head">' +
        avatarMarkup(post.author_avatar, post.author_name, "avatar") +
        '<div class="post-author"><div class="post-author-heading"><strong>' + escapeHtml(post.author_name || "عضو WallpaperHub") + "</strong>" + socialFollowButtonMarkup(post.user_id,own) + "</div>" +
          '<span class="post-meta"><span>' + escapeHtml(formatAgo(post.created_at)) + '</span><span>·</span>' +
          (String(post.visibility || "public") === "followers"
            ? '<span class="post-visibility-tag"><span class="material-icons-round">group</span> للمتابعين</span>'
            : String(post.visibility || "public") === "private" && own
              ? '<span class="post-visibility-tag is-private"><span class="material-icons-round">lock</span> أنا فقط</span>'
              : '<span class="material-icons-round">public</span><span>عام</span>') +
          (isPoll ? '<span class="poll-meta-tag">تصويت</span>' : '') + '</span>' +
        "</div>" +
        '<div class="post-more-wrap">' +
          '<button class="post-more" type="button" data-act="more" aria-label="خيارات المنشور" aria-expanded="false"><span class="material-icons-round">more_horiz</span></button>' +
          postMenuMarkup(post, own, Boolean(text.trim())) +
        "</div>" +
      "</header>" +
      (text.trim() ? '<div class="post-text">' + escapeHtml(text) + "</div>" : "") +
      media +
      pollMarkup +
      '<div class="post-stats">' + (isPoll
        ? '<span><span class="material-icons-round">how_to_vote</span>' + escapeHtml(pollStats.total || 0) + ' تصويت</span>'
        : '<span><span class="material-icons-round">favorite</span>' + escapeHtml(Number(post.like_count || 0)) + " إعجاب</span>") +
        '<span>' + escapeHtml(Number(post.comment_count || 0)) + " تعليق</span></div>" +
      '<div class="post-actions">' +
        (isPoll ? "" : '<button type="button" class="post-action ' + (liked ? "active" : "") + '" data-act="like" aria-pressed="' + (liked ? "true" : "false") + '">' +
          '<span class="material-icons-round">' + (liked ? "favorite" : "favorite_border") + "</span><span>" + (liked ? "أعجبني" : "إعجاب") + "</span></button>") +
        '<button type="button" class="post-action ' + (commentsOpen ? "active" : "") + '" data-act="comment" aria-expanded="' + (commentsOpen ? "true" : "false") + '">' +
          '<span class="material-icons-round">chat_bubble_outline</span><span>تعليق</span></button>' +
        '<button type="button" class="post-action ' + (saved ? "active" : "") + '" data-act="save" aria-pressed="' + (saved ? "true" : "false") + '">' +
          '<span class="material-icons-round">' + (saved ? "bookmark" : "bookmark_border") + "</span><span>" + (saved ? "محفوظ" : "حفظ") + "</span></button>" +
      "</div>" +
      '<section class="comment-area ' + (commentsOpen ? "" : "hidden") + '">' +
        '<div class="comment-list">' + renderCommentItems(id) + "</div>" +
        '<form class="comment-form"><input name="comment" maxlength="1000" placeholder="' + (S.user ? "اكتب تعليقاً لطيفاً…" : "سجّل الدخول حتى تتمكن من التعليق") + '"' + (S.user ? "" : " disabled") + ' autocomplete="off">' +
        '<button type="submit" aria-label="إرسال التعليق"' + (S.user ? "" : " disabled") + '><span class="material-icons-round">send</span></button></form>' +
      "</section>" +
    "</article>";
  }
  function renderFeed() {
    const requestedPostId = getRequestedPostId();
    const posts = S.posts.filter(post => {
      const isRequestedPost = requestedPostId && String(post.id) === requestedPostId;
      return Boolean(isRequestedPost) ||
        (!S.hiddenPosts.has(String(post.id)) && !S.hiddenUsers.has(String(post.user_id)));
    });
    const unavailableNotice = S.sharedPostUnavailable
      ? '<div class="shared-post-notice" role="status"><span class="material-icons-round" aria-hidden="true">info</span><div><b>هذا المنشور غير متاح</b><small>قد يكون خاصاً، أو محذوفاً، أو لا تملك صلاحية مشاهدته.</small></div></div>'
      : "";
    feed.setAttribute("aria-busy", "false");
    if (!posts.length) {
      if (S.posts.length && (S.hiddenPosts.size || S.hiddenUsers.size)) {
        showFeedState("لا توجد منشورات ظاهرة", "أخفيت بعض المنشورات على هذا الجهاز. يمكنك إظهارها من جديد.", "إظهار المنشورات المخفية");
        const action = $('[data-feed-action="create"]', feed);
        if (action) {
          action.dataset.feedAction = "clear-hidden";
          action.textContent = "إظهار المنشورات المخفية";
        }
      } else {
        showFeedState("البداية من هنا", "لا توجد منشورات في الخلاصة حالياً. كن أول من يشارك شيئاً مع المجتمع.", S.user ? "إنشاء أول منشور" : "");
      }
      if (unavailableNotice) feed.insertAdjacentHTML("afterbegin", unavailableNotice);
    } else {
      feed.innerHTML = unavailableNotice + posts.map(renderPost).join("");
    }

    $("#loadMore").classList.toggle("hidden", !S.more);
    const restoreButton = $("#restoreHiddenPosts");
    if (restoreButton) restoreButton.classList.toggle("hidden", !S.hiddenPosts.size && !S.hiddenUsers.size);
    schedulePollBoundaryRefresh();
  }

  async function loadFeed(reset) {
    if (!S.db || S.loading) return;
    const shouldReset = Boolean(reset);
    if (shouldReset) {
      sharedPostLoaded = false;
      sharedPostScrollPending = hasRequestedPostLink();
      S.sharedPostUnavailable = false;
      S.posts = [];
      S.offset = 0;
      S.more = true;
      S.likes.clear();
      S.saves.clear();
      S.pollStats.clear();
      S.commentCache.clear();
      S.commentsOpen.clear();
      feed.innerHTML = '<div class="feed-state loading-state"><span class="loader-dot"></span> يتم تجهيز الخلاصة…</div>';
      feed.setAttribute("aria-busy", "true");
    }
    if (!S.more) return;

    S.loading = true;
    $("#loadMore").classList.add("hidden");
    try {
      if (shouldReset) await loadSharedPostFromUrl();
      const requestedPosts = shouldReset ? S.posts.slice() : [];
      const result = await S.db.from("social_posts")
        .select("id,user_id,author_name,author_avatar,body,media_url,media_type,created_at,like_count,comment_count,is_deleted,post_type,poll_question,poll_starts_at,poll_ends_at,visibility")
        .eq("is_deleted", false)
        .order("created_at", { ascending: false })
        .range(S.offset, S.offset + S.limit - 1);
      if (result.error) throw result.error;
      const rows = result.data || [];
      if (shouldReset) {
        S.posts = rows.slice();
        requestedPosts.forEach(sharedPost => {
          if (!S.posts.some(item => String(item.id) === String(sharedPost.id))) {
            S.posts.unshift(sharedPost);
          }
        });
      } else {
        S.posts = S.posts.concat(rows);
      }
      S.offset += rows.length;
      S.more = rows.length === S.limit;

      if (S.user && rows.length) {
        const ids = rows.map(post => post.id);
        const results = await Promise.all([
          S.db.from("social_post_likes").select("post_id").eq("user_id", S.user.id).in("post_id", ids),
          S.db.from("social_post_saves").select("post_id").eq("user_id", S.user.id).in("post_id", ids)
        ]);
        if (results[0].error) throw results[0].error;
        if (results[1].error) throw results[1].error;
        (results[0].data || []).forEach(item => S.likes.add(String(item.post_id)));
        (results[1].data || []).forEach(item => S.saves.add(String(item.post_id)));
      }

      await loadSocialPrivateMediaUrls(S.posts);
      await loadSocialFollowStates(S.posts);
      await loadPollStats(S.posts);
      renderFeed();
      scrollToRequestedPost();
    } catch (error) {
      console.error("LOAD SOCIAL FEED:", error);
      const requestedPostId = getRequestedPostId();
      const requestedPost = requestedPostId
        ? S.posts.find(post => String(post.id) === requestedPostId)
        : null;
      if (requestedPost) {
        try {
          await loadSocialPrivateMediaUrls([requestedPost]);
          await loadSocialFollowStates([requestedPost]);
          await loadPollStats([requestedPost]);
          renderFeed();
          scrollToRequestedPost();
        } catch (sharedPostError) {
          console.warn("SHARED POST FALLBACK:", sharedPostError);
          feed.setAttribute("aria-busy", "false");
          feed.innerHTML = '<div class="feed-state"><b>تم العثور على المنشور لكن تعذر تجهيز كل تفاصيله</b><p>تحقق من اتصالك ثم أعد تحميل الصفحة.</p><button type="button" data-feed-action="reload">إعادة المحاولة</button></div>';
        }
      } else {
        feed.setAttribute("aria-busy", "false");
        feed.innerHTML = '<div class="feed-state"><span class="empty-state-icon"><span class="material-icons-round">cloud_off</span></span><b>تعذر تحميل الخلاصة</b><p>' +
          escapeHtml(error.message || "تحقق من اتصالك بالإنترنت ثم حاول مرة أخرى.") +
          '</p><button type="button" data-feed-action="reload">إعادة المحاولة</button></div>';
      }
    } finally {
      S.loading = false;
      $("#loadMore").classList.toggle("hidden", !S.more);
    }
  }

  async function loadSocialPrivateMediaUrls(posts) {
    const privatePosts = (posts || []).filter(post =>
      post && String(post.visibility || "public") !== "public" && post.media_url
    );
    if (!privatePosts.length) return;

    privatePosts.forEach(post => { post.display_media_url = ""; });
    try {
      const session = await S.db.auth.getSession();
      const token = session?.data?.session?.access_token;
      if (!token) throw new Error("لا توجد جلسة لتجهيز صور المنشورات الخاصة.");

      const ids = [...new Set(privatePosts.map(post => String(post.id)))].slice(0, 50);
      const response = await fetch("/api/social/media-urls", {
        method: "POST",
        cache: "no-store",
        headers: {
          Authorization: "Bearer " + token,
          "Content-Type": "application/json",
          Accept: "application/json"
        },
        body: JSON.stringify({ ids })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || payload.success !== true || !payload.mediaUrls) {
        throw new Error(payload.message || "تعذر تجهيز صور المنشورات الخاصة.");
      }
      privatePosts.forEach(post => {
        const signedUrl = payload.mediaUrls[String(post.id)];
        post.display_media_url = typeof signedUrl === "string" ? signedUrl : "";
      });
    } catch (error) {
      // Fail closed: text remains visible to an authorized viewer, but no public
      // ImageKit URL is used as a fallback for a followers-only/private asset.
      privatePosts.forEach(post => { post.display_media_url = ""; });
      console.warn("SOCIAL PRIVATE MEDIA URL LOAD:", error?.message || error);
    }
  }

  async function loadPollStats(posts) {
    const ids = [...new Set((posts || []).filter(post => String(post.post_type || "post") === "poll").map(post => String(post.id)))];
    if (!ids.length) return;
    try {
      const session = await S.db.auth.getSession();
      const token = session?.data?.session?.access_token;
      const headers = { Accept: "application/json" };
      if (token) headers.Authorization = "Bearer " + token;
      const response = await fetch("/api/social/polls/stats?ids=" + encodeURIComponent(ids.slice(0, 50).join(",")), { headers, cache: "no-store" });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || payload.success !== true) throw new Error(payload.message || "تعذر تحميل الأصوات");
      (payload.polls || []).forEach(item => S.pollStats.set(String(item.postId), item));
    } catch (error) {
      console.warn("SOCIAL POLL STATS LOAD:", error?.message || error);
    }
  }

  async function votePoll(post, choice, button) {
    if (!S.user) {
      toast("سجّل الدخول أولاً للمشاركة في التصويت");
      return;
    }
    const id = String(post.id);
    const card = button.closest("[data-id]");
    const buttons = card ? $$(".poll-vote-button", card) : [button];
    buttons.forEach(node => { node.disabled = true; });
    try {
      const session = await S.db.auth.getSession();
      const token = session?.data?.session?.access_token;
      if (!token) throw new Error("انتهت الجلسة. سجّل الدخول مجدداً.");
      const response = await fetch("/api/social/polls/" + encodeURIComponent(id) + "/vote", {
        method: "POST",
        headers: { Authorization: "Bearer " + token, "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ vote: choice })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || payload.success !== true) throw new Error(payload.message || "تعذر حفظ صوتك");
      S.pollStats.set(id, payload.pollStats);
      renderFeed();
    } catch (error) {
      toast(error.message || "تعذر حفظ صوتك");
      buttons.forEach(node => { node.disabled = false; });
    }
  }

  let sharedPostLoaded = false;
  let sharedPostScrollPending = false;

  function getRequestedPostId() {
    const params = new URLSearchParams(window.location.search || "");
    let value = String(params.get("post") || "").trim();
    if (!value) {
      const match = String(window.location.hash || "").match(/^#post-(.+)$/i);
      if (match) {
        try { value = decodeURIComponent(match[1]); } catch (_) { value = match[1]; }
      }
    }
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value) ? value : "";
  }

  function hasRequestedPostLink() {
    const params = new URLSearchParams(window.location.search || "");
    return params.has("post") || /^#post-/i.test(String(window.location.hash || ""));
  }

  function scrollToRequestedPost() {
    if (!sharedPostScrollPending) return;
    sharedPostScrollPending = false;
    const postId = getRequestedPostId();
    if (!postId) return;

    let attempts = 0;
    const findAndScroll = () => {
      const card = document.getElementById("post-" + postId);
      if (card) {
        card.scrollIntoView({ behavior: "smooth", block: "start" });
        card.classList.add("shared-post-focus");
        window.setTimeout(() => card.classList.remove("shared-post-focus"), 4200);
        return;
      }
      if (attempts++ < 12) window.setTimeout(findAndScroll, 100);
    };
    window.requestAnimationFrame(() => window.requestAnimationFrame(findAndScroll));
  }

  async function loadSharedPostFromUrl() {
    if (sharedPostLoaded || !S.db || !hasRequestedPostLink()) return;
    sharedPostLoaded = true;
    const postId = getRequestedPostId();
    sharedPostScrollPending = Boolean(postId);
    if (!postId) {
      S.sharedPostUnavailable = true;
      return;
    }

    if (S.posts.some(post => String(post.id) === String(postId))) return;
    try {
      const result = await S.db.from("social_posts")
        .select("id,user_id,author_name,author_avatar,body,media_url,media_type,created_at,like_count,comment_count,is_deleted,post_type,poll_question,poll_starts_at,poll_ends_at,visibility")
        .eq("id", postId)
        .eq("is_deleted", false)
        .maybeSingle();
      if (result.error) throw result.error;
      if (result.data) {
        S.posts.unshift(result.data);
      } else {
        S.sharedPostUnavailable = true;
      }
    } catch (error) {
      S.sharedPostUnavailable = true;
      console.warn("SHARED POST LOAD:", error);
    }
  }

  function closePostMenu(card) {
    if (!card) return;
    const menu = $(".post-menu", card);
    const trigger = $(".post-more", card);
    if (menu) menu.classList.add("hidden");
    if (trigger) trigger.setAttribute("aria-expanded", "false");
  }

  function togglePostMenu(card) {
    const menu = $(".post-menu", card);
    const trigger = $(".post-more", card);
    if (!menu || !trigger) return;
    const willOpen = menu.classList.contains("hidden");
    closeAllPostMenus();
    if (willOpen) {
      menu.classList.remove("hidden");
      trigger.setAttribute("aria-expanded", "true");
    }
  }

  function findPost(id) {
    return S.posts.find(post => String(post.id) === String(id));
  }

  async function copyText(value, successMessage) {
    const text = String(value || "");
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
      } else {
        const field = document.createElement("textarea");
        field.value = text;
        field.style.position = "fixed";
        field.style.opacity = "0";
        document.body.append(field);
        field.select();
        const ok = document.execCommand("copy");
        field.remove();
        if (!ok) throw new Error("تعذر نسخ النص");
      }
      toast(successMessage || "تم النسخ");
    } catch (error) {
      toast("تعذر النسخ من المتصفح");
    }
  }

  async function sharePost(post) {
    const link = new URL("https://wallpaperhub-morocco.vercel.app/social");
    link.searchParams.set("post", String(post.id));
    await copyText(link.toString(), "تم نسخ رابط المنشور");
  }

  function openEditPost(post) {
    if (!S.user || String(post.user_id) !== String(S.user.id)) {
      toast("يمكنك تعديل منشوراتك فقط");
      return;
    }
    S.pendingEditId = String(post.id);
    $("#editPostText").value = String(post.body || "");
    closeAllPostMenus();
    openDialog("editPostModal");
    window.setTimeout(() => $("#editPostText").focus(), 80);
  }

  async function savePostEdit(event) {
    event.preventDefault();
    const post = findPost(S.pendingEditId);
    if (!post || !S.user || String(post.user_id) !== String(S.user.id)) {
      toast("تعذر التحقق من ملكية المنشور");
      closeDialog("editPostModal");
      return;
    }
    const body = $("#editPostText").value.trim();
    if (body.length > 3000) {
      toast("الحد الأقصى للنص 3000 حرف");
      return;
    }
    if (!body && !post.media_url) {
      toast("لا يمكن ترك المنشور فارغاً");
      return;
    }

    const button = $("#savePostEdit");
    button.disabled = true;
    button.textContent = "جارٍ الحفظ…";
    try {
      const sessionResult = await S.db.auth.getSession();
      const token = sessionResult?.data?.session?.access_token;
      if (!token) throw new Error("انتهت الجلسة. سجّل الدخول مجدداً.");
      const response = await fetch("/api/social/posts/" + encodeURIComponent(post.id), {
        method: "PATCH",
        headers: { Authorization: "Bearer " + token, "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ body })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || payload.success !== true || !payload.post) throw new Error(payload.message || "لم يتم تعديل المنشور");
      post.body = payload.post.body;
      closeDialog("editPostModal");
      S.pendingEditId = null;
      renderFeed();
      toast("تم تعديل المنشور بنجاح");
    } catch (error) {
      console.error("EDIT SOCIAL POST:", error);
      toast(error.message || "تعذر تعديل المنشور");
    } finally {
      button.disabled = false;
      button.textContent = "حفظ";
    }
  }

  function askDeletePost(post) {
    if (!S.user) {
      toast("سجّل الدخول أولاً");
      return;
    }
    const own = String(post.user_id) === String(S.user.id);
    if (!own && !S.canModerateSocialPosts) {
      toast("يمكنك حذف منشوراتك فقط");
      return;
    }
    S.pendingDeleteId = String(post.id);
    $("#deletePostTitle").textContent = own ? "حذف هذا المنشور؟" : "حذف منشور العضو؟";
    $("#deletePostDescription").textContent = own
      ? "سيُحذف المنشور من الخلاصة، وستُزال معه التفاعلات والتعليقات المرتبطة به. لا يمكن التراجع عن هذه الخطوة."
      : "سيُحذف منشور هذا العضو نهائياً، مع تعليقاته وإعجاباته ومحفوظاته وأصوات التصويت المرتبطة به. لا يمكن التراجع عن هذه الخطوة.";
    closeAllPostMenus();
    openDialog("deletePostModal");
  }

  async function deletePost() {
    const post = findPost(S.pendingDeleteId);
    const own = Boolean(post && S.user && String(post.user_id) === String(S.user.id));
    if (!post || !S.user || (!own && !S.canModerateSocialPosts)) {
      toast("تعذر التحقق من صلاحية حذف هذا المنشور");
      closeDialog("deletePostModal");
      return;
    }
    const button = $("#confirmDeletePost");
    button.disabled = true;
    button.textContent = "جارٍ الحذف…";
    try {
      const sessionResult = await S.db.auth.getSession();
      const accessToken = sessionResult?.data?.session?.access_token;
      if (!accessToken) throw new Error("انتهت جلسة تسجيل الدخول. سجّل الدخول مجدداً.");
      const response = await fetch("/api/social/posts/" + encodeURIComponent(post.id), {
        method: "DELETE",
        headers: {
          Authorization: "Bearer " + accessToken,
          Accept: "application/json"
        },
        cache: "no-store"
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || payload.success !== true) {
        throw new Error(payload.message || "تعذر حذف المنشور");
      }
      S.posts = S.posts.filter(item => String(item.id) !== String(post.id));
      S.likes.delete(String(post.id));
      S.saves.delete(String(post.id));
      S.commentCache.delete(String(post.id));
      S.commentsOpen.delete(String(post.id));
      closeDialog("deletePostModal");
      S.pendingDeleteId = null;
      renderFeed();
      toast(own ? "تم حذف منشورك" : "تم حذف منشور العضو بنجاح");
    } catch (error) {
      console.error("DELETE SOCIAL POST:", error);
      toast(error.message || "تعذر حذف المنشور");
    } finally {
      button.disabled = false;
      button.textContent = "حذف المنشور";
    }
  }

  function openReportPost(post) {
    if (!S.user) {
      toast("سجّل الدخول أولاً حتى تتمكن من الإبلاغ");
      return;
    }
    if (String(post.user_id) === String(S.user.id)) {
      toast("لا يمكنك الإبلاغ عن منشورك");
      return;
    }
    S.pendingReportId = String(post.id);
    closeAllPostMenus();
    $("#reportPostForm").reset();
    openDialog("reportPostModal");
  }

  async function submitPostReport(event) {
    event.preventDefault();
    if (!S.user) {
      toast("سجّل الدخول أولاً حتى تتمكن من الإبلاغ");
      return;
    }
    const post = findPost(S.pendingReportId);
    if (!post || String(post.user_id) === String(S.user.id)) {
      toast("هذا المنشور لم يعد متاحاً للإبلاغ");
      closeDialog("reportPostModal");
      return;
    }
    const reason = $("#reportReason").value;
    const details = $("#reportDetails").value.trim();
    if (!reason) {
      toast("اختر سبب الإبلاغ أولاً");
      return;
    }
    const fullReason = (reason + (details ? " — " + details : "")).slice(0, 500);
    const button = $("#submitPostReport");
    button.disabled = true;
    button.textContent = "جارٍ الإرسال…";
    try {
      const result = await S.db.from("social_post_reports").insert({
        post_id: post.id,
        reporter_id: S.user.id,
        reason: fullReason
      });
      if (result.error) {
        if (result.error.code === "23505") throw new Error("سبق أن أرسلت بلاغاً عن هذا المنشور");
        throw result.error;
      }
      closeDialog("reportPostModal");
      S.pendingReportId = null;
      toast("وصل بلاغك إلى فريق المراجعة، شكراً لتنبيهنا");
    } catch (error) {
      console.error("REPORT SOCIAL POST:", error);
      toast(error.message || "تعذر إرسال البلاغ");
    } finally {
      button.disabled = false;
      button.textContent = "إرسال";
    }
  }

  function handleMenuAction(action, post, card) {
    closePostMenu(card);
    if (!post) return;

    if (action === "edit") return openEditPost(post);
    if (action === "delete") return askDeletePost(post);
    if (action === "report") return openReportPost(post);
    if (action === "share") return sharePost(post);
    if (action === "copy-text") return copyText(post.body || "", "تم نسخ نص المنشور");
    if (action === "hide-post") {
      S.hiddenPosts.add(String(post.id));
      saveSet(STORAGE_HIDDEN_POSTS, S.hiddenPosts);
      renderFeed();
      toast("أخفيت هذا المنشور من خلاصة جهازك");
      return;
    }
    if (action === "hide-author") {
      S.hiddenUsers.add(String(post.user_id));
      saveSet(STORAGE_HIDDEN_USERS, S.hiddenUsers);
      renderFeed();
      toast("لن تظهر منشورات هذا العضو في خلاصتك على هذا الجهاز");
    }
  }

  async function toggleLike(post, card) {
    if (!S.user) {
      toast("سجّل الدخول أولاً حتى تتمكن من الإعجاب");
      return;
    }
    const id = String(post.id);
    const wasLiked = S.likes.has(id);
    try {
      if (wasLiked) {
        const result = await S.db.from("social_post_likes").delete()
          .eq("post_id", post.id).eq("user_id", S.user.id);
        if (result.error) throw result.error;
        S.likes.delete(id);
      } else {
        const result = await S.db.from("social_post_likes").insert({ post_id: post.id, user_id: S.user.id });
        if (result.error && result.error.code !== "23505") throw result.error;
        S.likes.add(id);
      }
      const count = await S.db.from("social_posts").select("like_count").eq("id", post.id).maybeSingle();
      if (!count.error && count.data) post.like_count = Number(count.data.like_count || 0);
      else post.like_count = Math.max(0, Number(post.like_count || 0) + (wasLiked ? -1 : 1));
      renderFeed();
    } catch (error) {
      console.error("TOGGLE SOCIAL LIKE:", error);
      toast(error.message || "تعذر تحديث الإعجاب");
    }
  }

  async function toggleSave(post) {
    if (!S.user) {
      toast("سجّل الدخول أولاً حتى تتمكن من حفظ المنشور");
      return;
    }
    const id = String(post.id);
    const wasSaved = S.saves.has(id);
    try {
      if (wasSaved) {
        const result = await S.db.from("social_post_saves").delete()
          .eq("post_id", post.id).eq("user_id", S.user.id);
        if (result.error) throw result.error;
        S.saves.delete(id);
        toast("أزيل المنشور من المحفوظات");
      } else {
        const result = await S.db.from("social_post_saves").insert({ post_id: post.id, user_id: S.user.id });
        if (result.error && result.error.code !== "23505") throw result.error;
        S.saves.add(id);
        toast("تم حفظ المنشور في محفوظاتك");
      }
      renderFeed();
    } catch (error) {
      console.error("TOGGLE SOCIAL SAVE:", error);
      toast(error.message || "تعذر تحديث المحفوظات");
    }
  }

  async function loadComments(post, card) {
    const id = String(post.id);
    if (S.commentCache.has(id)) {
      const list = $(".comment-list", card);
      if (list) list.innerHTML = renderCommentItems(id);
      return;
    }
    const list = $(".comment-list", card);
    if (list) list.innerHTML = '<div class="comment-empty">جارٍ تحميل التعليقات…</div>';
    try {
      const result = await S.db.from("social_post_comments")
        .select("id,user_id,author_name,author_avatar,body,created_at")
        .eq("post_id", post.id).eq("is_deleted", false)
        .order("created_at", { ascending: true }).limit(40);
      if (result.error) throw result.error;
      S.commentCache.set(id, result.data || []);
      await loadSocialFollowStates(result.data || []);
      const activeList = $("#post-" + CSS.escape(id) + " .comment-list");
      if (activeList) activeList.innerHTML = renderCommentItems(id);
    } catch (error) {
      console.error("LOAD SOCIAL COMMENTS:", error);
      if (list) list.innerHTML = '<div class="comment-empty">تعذر تحميل التعليقات. حاول مرة أخرى.</div>';
    }
  }

  async function submitComment(event) {
    if (!event.target.matches(".comment-form")) return;
    event.preventDefault();
    if (!S.user) {
      toast("سجّل الدخول أولاً حتى تتمكن من التعليق");
      return;
    }
    const card = event.target.closest("[data-id]");
    const post = card ? findPost(card.dataset.id) : null;
    const input = $('input[name="comment"]', event.target);
    const body = input ? input.value.trim() : "";
    if (!post || !body) return;
    if (body.length > 1000) {
      toast("الحد الأقصى للتعليق 1000 حرف");
      return;
    }
    const button = $("button[type='submit']", event.target);
    if (button) button.disabled = true;
    try {
      const sessionResult = await S.db.auth.getSession();
      const token = sessionResult?.data?.session?.access_token;
      if (!token) throw new Error("انتهت الجلسة. سجّل الدخول مجدداً.");
      const response = await fetch("/api/social/posts/" + encodeURIComponent(post.id) + "/comments", {
        method: "POST",
        headers: { Authorization: "Bearer " + token, "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ body })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || payload.success !== true || !payload.comment) throw new Error(payload.message || "تعذر نشر التعليق");
      const id = String(post.id);
      const comments = S.commentCache.get(id) || [];
      comments.push(payload.comment);
      S.commentCache.set(id, comments);
      post.comment_count = Number(post.comment_count || 0) + 1;
      S.commentsOpen.add(id);
      renderFeed();
      toast("تم نشر تعليقك");
    } catch (error) {
      console.error("ADD SOCIAL COMMENT:", error);
      toast(error.message || "تعذر نشر التعليق");
    } finally {
      if (button) button.disabled = false;
    }
  }

  function handleFeedClick(event) {
    const feedAction = event.target.closest("[data-feed-action]");
    if (feedAction) {
      const action = feedAction.dataset.feedAction;
      if (action === "create") openCreatePost();
      if (action === "reload") loadFeed(true);
      if (action === "clear-hidden") {
        S.hiddenPosts.clear();
        S.hiddenUsers.clear();
        saveSet(STORAGE_HIDDEN_POSTS, S.hiddenPosts);
        saveSet(STORAGE_HIDDEN_USERS, S.hiddenUsers);
        renderFeed();
        toast("أُعيد إظهار المنشورات المخفية");
      }
      return;
    }

    const menuAction = event.target.closest("[data-menu-action]");
    if (menuAction) {
      const card = menuAction.closest("[data-id]");
      const post = card ? findPost(card.dataset.id) : null;
      handleMenuAction(menuAction.dataset.menuAction, post, card);
      return;
    }

    const button = event.target.closest("[data-act]");
    if (!button) {
      if (!event.target.closest(".post-menu")) closeAllPostMenus();
      return;
    }
    const card = button.closest("[data-id]");
    if (!card) return;
    const post = findPost(card.dataset.id);
    if (!post) return;

    const action = button.dataset.act;
    if (action === "poll-vote") return votePoll(post, button.dataset.vote, button);
    if (action === "follow-user") return toggleSocialFollow(button.dataset.userId,button);
    if (action === "more") {
      togglePostMenu(card);
      return;
    }
    if (action === "like") return toggleLike(post, card);
    if (action === "save") return toggleSave(post);
    if (action === "comment") {
      if (!S.user) {
        toast("سجّل الدخول أولاً حتى تتمكن من التعليق");
        return;
      }
      const id = String(post.id);
      if (S.commentsOpen.has(id)) {
        S.commentsOpen.delete(id);
        renderFeed();
      } else {
        S.commentsOpen.add(id);
        renderFeed();
        const activeCard = $("#post-" + CSS.escape(id));
        if (activeCard) loadComments(post, activeCard);
      }
    }
  }

  function buildStoryGroups() {
    const groups = new Map();
    S.stories.forEach(story => {
      const key = String(story.user_id || story.author_name || "unknown");
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(story);
    });
    S.storyGroups = Array.from(groups.entries()).map(entry => {
      const items = entry[1].sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
      return {
        userId: entry[0],
        stories: items,
        latest: Math.max.apply(null, items.map(item => new Date(item.created_at || 0).getTime()))
      };
    }).sort((a, b) => b.latest - a.latest);
  }

  function renderStories() {
    const row = $("#storiesRow");
    if (!row) return;
    const createButton = $(".create-story", row);
    row.replaceChildren();
    if (createButton) row.append(createButton);
    if (createButton) {
      const label = $("b", createButton);
      if (label) label.textContent = S.user ? "إضافة قصة" : "تسجيل الدخول";
    }
    buildStoryGroups();
    if (!S.storyGroups.length) {
      const status = document.createElement("div");
      status.className = "story-status";
      status.textContent = S.user ? "كن أول من يشارك قصة اليوم" : "سجّل الدخول لإضافة قصة";
      row.append(status);
      return;
    }

    S.storyGroups.forEach((group, index) => {
      const story = group.stories[group.stories.length - 1];
      const button = document.createElement("button");
      button.type = "button";
      button.className = "story story-live";
      button.setAttribute("aria-label", "قصص " + (story.author_name || "عضو"));
      const url = safeMediaUrl(story.media_url);
      const media = String(story.media_type || "").startsWith("video/")
        ? '<video muted playsinline preload="none" src="' + escapeHtml(url) + '"></video>'
        : '<img src="' + escapeHtml(url) + '" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">';
      button.innerHTML =
        '<div class="storyphoto">' + media + "</div>" +
        '<span class="story-avatar-ring">' + avatarMarkup(story.author_avatar, story.author_name, "avatar") + "</span>" +
        "<b>" + escapeHtml(story.author_name || "عضو") +
        (group.stories.length > 1 ? " · " + group.stories.length : "") + "</b>";
      button.addEventListener("click", () => openStory(index));
      row.append(button);
    });
  }

  async function loadStories() {
    if (!S.db) return;
    try {
      const result = await S.db.from("social_stories")
        .select("id,user_id,author_name,author_avatar,media_url,media_type,created_at,expires_at")
        .gt("expires_at", new Date().toISOString())
        .order("created_at", { ascending: true }).limit(100);
      if (result.error) throw result.error;
      S.stories = result.data || [];
      renderStories();
    } catch (error) {
      console.error("LOAD SOCIAL STORIES:", error);
      const status = $("#storiesStatus");
      if (status) status.textContent = "تعذر تحميل القصص حالياً";
    }
  }

  function openStoryComposer() {
    if (!S.user) {
      toast("سجّل الدخول أولاً حتى تتمكن من إضافة قصة");
      return;
    }
    S.storyFile = null;
    $("#storyMediaInput").value = "";
    $("#storyMediaPreview").replaceChildren();
    $("#storyMediaPreview").classList.add("hidden");
    $("#publishStory").disabled = true;
    $("#storyUploadStatus").classList.add("hidden");
    updateProfile();
    openDialog("storyComposer");
  }

  function closeStoryComposer() {
    closeDialog("storyComposer");
    S.storyFile = null;
    $("#storyMediaInput").value = "";
    $("#storyMediaPreview").replaceChildren();
    $("#storyMediaPreview").classList.add("hidden");
  }

  async function publishStory() {
    if (!S.user || !S.storyFile) return;
    const file = S.storyFile;
    if (file.size > 80 * 1024 * 1024) {
      toast("الحد الأقصى لحجم القصة 80MB");
      return;
    }
    const button = $("#publishStory");
    button.disabled = true;
    $("#storyUploadStatus").classList.remove("hidden");
    try {
      const extension = (file.name.split(".").pop() || "bin").replace(/[^a-z0-9]/gi, "").slice(0, 8);
      const path = S.user.id + "/stories/" + Date.now() + "-" + crypto.randomUUID() + "." + extension;
      const upload = await S.db.storage.from("social-posts").upload(path, file, {
        contentType: file.type, upsert: false, cacheControl: "3600"
      });
      if (upload.error) throw upload.error;
      const publicUrl = S.db.storage.from("social-posts").getPublicUrl(path).data.publicUrl;
      const result = await S.db.from("social_stories").insert({
        user_id: S.user.id,
        author_name: S.profile.name,
        author_avatar: S.profile.avatar || null,
        media_url: publicUrl,
        media_type: file.type
      });
      if (result.error) throw result.error;
      closeStoryComposer();
      toast("تم نشر القصة، وستختفي بعد 24 ساعة");
      await loadStories();
    } catch (error) {
      console.error("PUBLISH STORY:", error);
      toast(error.message || "تعذر نشر القصة");
    } finally {
      $("#storyUploadStatus").classList.add("hidden");
      button.disabled = !S.storyFile;
    }
  }

  function stopStoryTimer() {
    if (S.storyTimer) window.clearInterval(S.storyTimer);
    S.storyTimer = null;
  }

  function closeStoryViewer() {
    stopStoryTimer();
    const video = $("#storyViewerMedia").querySelector("video");
    if (video) video.pause();
    $("#storyViewer").classList.add("hidden");
    $("#storyViewer").setAttribute("aria-hidden", "true");
    document.body.classList.remove("story-viewing");
    if (!$(".dialog-backdrop:not(.hidden)")) document.body.classList.remove("dialog-open");
  }

  function openStory(groupIndex, storyIndex) {
    if (!S.storyGroups.length) return;
    S.storyGroupIndex = Math.max(0, Math.min(groupIndex, S.storyGroups.length - 1));
    S.storyIndex = Math.max(0, Math.min(storyIndex || 0, S.storyGroups[S.storyGroupIndex].stories.length - 1));
    $("#storyViewer").classList.remove("hidden");
    $("#storyViewer").setAttribute("aria-hidden", "false");
    document.body.classList.add("story-viewing");
    showStory();
  }

  function showStory() {
    stopStoryTimer();
    const group = S.storyGroups[S.storyGroupIndex];
    const story = group && group.stories[S.storyIndex];
    if (!story) {
      closeStoryViewer();
      return;
    }
    $("#viewerAvatar").innerHTML = story.author_avatar
      ? '<img src="' + escapeHtml(safeMediaUrl(story.author_avatar)) + '" alt="">'
      : escapeHtml(initials(story.author_name));
    $("#viewerAuthor").textContent = story.author_name || "عضو WallpaperHub";
    $("#viewerTime").textContent = "القصة " + (S.storyIndex + 1) + " من " + group.stories.length;
    const url = safeMediaUrl(story.media_url);
    const media = $("#storyViewerMedia");
    const isVideo = String(story.media_type || "").startsWith("video/");
    media.innerHTML = isVideo
      ? '<video src="' + escapeHtml(url) + '" autoplay playsinline controls></video>'
      : '<img src="' + escapeHtml(url) + '" alt="قصة ' + escapeHtml(story.author_name || "عضو") + '">';
    const progress = $("#storyViewerProgress");
    progress.innerHTML = group.stories.map((item, index) =>
      '<span class="story-progress-segment"><i style="width:' + (index < S.storyIndex ? "100%" : "0%") + '"></i></span>'
    ).join("");
    const activeProgress = progress.children[S.storyIndex].firstElementChild;
    S.storyDuration = 5000;
    S.storyStart = Date.now();
    S.storyPaused = false;

    const video = media.querySelector("video");
    if (video) {
      video.onloadedmetadata = () => {
        if (Number.isFinite(video.duration) && video.duration > 0) {
          S.storyDuration = Math.max(3000, Math.min(video.duration * 1000, 60000));
          S.storyStart = Date.now();
        }
      };
      video.onended = nextStory;
    }

    S.storyTimer = window.setInterval(() => {
      if (S.storyPaused) return;
      const progressValue = Math.min(100, ((Date.now() - S.storyStart) / S.storyDuration) * 100);
      activeProgress.style.width = progressValue + "%";
      if (progressValue >= 100 && !video) nextStory();
    }, 60);
  }

  function nextStory() {
    const group = S.storyGroups[S.storyGroupIndex];
    if (group && S.storyIndex < group.stories.length - 1) {
      S.storyIndex += 1;
      showStory();
      return;
    }
    if (S.storyGroupIndex < S.storyGroups.length - 1) {
      S.storyGroupIndex += 1;
      S.storyIndex = 0;
      showStory();
      return;
    }
    closeStoryViewer();
  }

  function prevStory() {
    if (S.storyIndex > 0) {
      S.storyIndex -= 1;
      showStory();
      return;
    }
    if (S.storyGroupIndex > 0) {
      S.storyGroupIndex -= 1;
      S.storyIndex = S.storyGroups[S.storyGroupIndex].stories.length - 1;
      showStory();
      return;
    }
    S.storyStart = Date.now();
    S.storyIndex = 0;
    showStory();
  }

  function handleStoryMediaChange() {
    const file = $("#storyMediaInput").files && $("#storyMediaInput").files[0];
    if (!file) return;
    const allowed = ["image/jpeg", "image/png", "image/webp", "image/avif", "video/mp4", "video/webm", "video/quicktime"];
    if (!allowed.includes(file.type)) {
      $("#storyMediaInput").value = "";
      toast("اختر صورة أو فيديو بصيغة مدعومة");
      return;
    }
    if (file.size > 80 * 1024 * 1024) {
      $("#storyMediaInput").value = "";
      toast("الحد الأقصى لحجم القصة 80MB");
      return;
    }
    S.storyFile = file;
    const url = URL.createObjectURL(file);
    const preview = $("#storyMediaPreview");
    preview.innerHTML = file.type.startsWith("video/")
      ? '<video src="' + url + '" controls playsinline></video>'
      : '<img src="' + url + '" alt="معاينة القصة">';
    preview.classList.remove("hidden");
    $("#publishStory").disabled = false;
  }

  function setupEvents() {
    $("#openComposer").addEventListener("click", openCreatePost);
    $("#sidebarCreatePost").addEventListener("click", openCreatePost);
    $("#closeComposer").addEventListener("click", closeCreatePost);
    $("#publishPost").addEventListener("click", publishPost);
    postText.addEventListener("input", updatePublishState);
    if (pollQuestionInput) pollQuestionInput.addEventListener("input", updatePublishState);
    if (pollStartInput) pollStartInput.addEventListener("input", () => {
      syncPollEndMinimum();
      updatePublishState();
    });
    if (pollEndInput) pollEndInput.addEventListener("input", updatePublishState);
    $$(".composer-kind-button").forEach(button => button.addEventListener("click", () => setComposerKind(button.dataset.kind)));
    $$(".visibility-option").forEach(button => button.addEventListener("click", () => setPostVisibility(button.dataset.visibility)));
    $("#chooseImage").addEventListener("click", () => {
      postMediaInput.accept = "image/jpeg,image/png,image/webp,image/avif";
      postMediaInput.click();
    });
    $("#chooseWallpaper").addEventListener("click", () => {
      postMediaInput.accept = "image/jpeg,image/png,image/webp,image/avif";
      postMediaInput.click();
    });
    postMediaInput.addEventListener("change", () => {
      const file = postMediaInput.files && postMediaInput.files[0];
      if (!file) return;
      const allowed = ["image/jpeg", "image/png", "image/webp", "image/avif"];
      if (!allowed.includes(file.type)) {
        postMediaInput.value = "";
        toast("النشر متاح للصور فقط حالياً");
        return;
      }
      if (file.size > 80 * 1024 * 1024) {
        postMediaInput.value = "";
        toast("الحد الأقصى لحجم الصورة 80MB");
        return;
      }
      S.file = file;
      previewPostMedia(file);
    });

    feed.addEventListener("click", handleFeedClick);
    feed.addEventListener("submit", submitComment);
    document.addEventListener("click", event => {
      if (!event.target.closest(".post-more-wrap") && !event.target.closest(".post-menu")) closeAllPostMenus();
    });


    $("#loadMore").addEventListener("click", () => loadFeed(false));
    $("#restoreHiddenPosts").addEventListener("click", () => {
      S.hiddenPosts.clear();
      S.hiddenUsers.clear();
      saveSet(STORAGE_HIDDEN_POSTS, S.hiddenPosts);
      saveSet(STORAGE_HIDDEN_USERS, S.hiddenUsers);
      renderFeed();
      toast("أُعيد إظهار المنشورات المخفية");
    });
    $("#editPostForm").addEventListener("submit", savePostEdit);
    $("#confirmDeletePost").addEventListener("click", deletePost);
    $("#reportPostForm").addEventListener("submit", submitPostReport);

    $$("[data-close-dialog]").forEach(button => {
      button.addEventListener("click", () => closeDialog(button.dataset.closeDialog));
    });
    $$(".dialog-backdrop").forEach(backdrop => {
      backdrop.addEventListener("click", event => {
        if (event.target !== backdrop) return;
        if (backdrop.id === "postModal") closeCreatePost();
        else if (backdrop.id === "storyComposer") closeStoryComposer();
        else closeDialog(backdrop.id);
      });
    });

    $("#createStoryButton").addEventListener("click", openStoryComposer);
    $("#closeStoryComposer").addEventListener("click", closeStoryComposer);
    $("#publishStory").addEventListener("click", publishStory);
    $("#storyMediaInput").addEventListener("change", handleStoryMediaChange);
    $("#closeStoryViewer").addEventListener("click", closeStoryViewer);
    $("#nextStory").addEventListener("click", nextStory);
    $("#prevStory").addEventListener("click", prevStory);

    $("#storyViewer").addEventListener("click", event => {
      if (event.target.closest("button")) return;
      if (S.storyIgnoreClick) {
        S.storyIgnoreClick = false;
        window.clearTimeout(S.storyClickSuppressTimer);
        return;
      }
      const rect = $("#storyViewerMedia").getBoundingClientRect();
      if (event.clientX < rect.left + rect.width * .25) prevStory();
      else if (event.clientX > rect.left + rect.width * .75) nextStory();
      else {
        S.storyPaused = !S.storyPaused;
        const video = $("#storyViewerMedia").querySelector("video");
        if (video) {
          if (S.storyPaused) video.pause();
          else video.play().catch(() => {});
        }
      }
    });
    $("#storyViewer").addEventListener("touchstart", event => {
      S.storyTouchX = event.changedTouches[0].clientX;
    }, { passive: true });
    $("#storyViewer").addEventListener("touchend", event => {
      const difference = event.changedTouches[0].clientX - S.storyTouchX;
      if (Math.abs(difference) > 55) {
        S.storyIgnoreClick = true;
        window.clearTimeout(S.storyClickSuppressTimer);
        S.storyClickSuppressTimer = window.setTimeout(() => { S.storyIgnoreClick = false; }, 650);
        if (difference < 0) nextStory();
        else prevStory();
      }
    }, { passive: true });

    document.addEventListener("keydown", event => {
      if (event.key === "Escape") {
        closeAllPostMenus();
        if (!$("#storyViewer").classList.contains("hidden")) closeStoryViewer();
        else {
          const open = $(".dialog-backdrop:not(.hidden)");
          if (open) {
            if (open.id === "postModal") closeCreatePost();
            else if (open.id === "storyComposer") closeStoryComposer();
            else closeDialog(open.id);
          }
        }
      }
      if (!$("#storyViewer").classList.contains("hidden")) {
        if (event.key === "ArrowLeft") nextStory();
        if (event.key === "ArrowRight") prevStory();
      }
    });

    window.addEventListener("hashchange", () => {
      const id = getRequestedPostId();
      if (!id) return;
      const card = document.getElementById("post-" + id);
      if (card) card.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }

  async function initialize() {
    try {
      const response = await fetch("/api/supabase/config", { cache: "no-store" });
      if (!response.ok) throw new Error("تعذر الاتصال بإعدادات الحساب");
      const config = await response.json();
      if (!config || !config.url || !config.anonKey) throw new Error("إعدادات قاعدة البيانات غير مكتملة");

      S.db = window.supabase.createClient(config.url, config.anonKey);
      const session = await S.db.auth.getSession();
      const activeSession = session.data && session.data.session ? session.data.session : null;
      S.user = activeSession ? activeSession.user : null;
      updateProfile();
      await loadSocialModerationPermission(activeSession?.access_token || "");
      await Promise.all([loadFeed(true), loadStories()]);

      S.db.auth.onAuthStateChange((_event, newSession) => {
        S.user = newSession ? newSession.user : null;
        S.canModerateSocialPosts = false;
        S.likes.clear();
        S.saves.clear();
        S.pollStats.clear();
        S.followStates.clear();
        S.commentCache.clear();
        S.commentsOpen.clear();
        updateProfile();
        loadSocialModerationPermission(newSession?.access_token || "").then(() => loadFeed(true));
        loadStories();
      });
    } catch (error) {
      console.error("SOCIAL PAGE INITIALIZATION:", error);
      feed.setAttribute("aria-busy", "false");
      feed.innerHTML = '<div class="feed-state"><span class="empty-state-icon"><span class="material-icons-round">cloud_off</span></span><b>تعذر الاتصال بالخدمة</b><p>' +
        escapeHtml(error.message || "أعد تحميل الصفحة بعد التحقق من الاتصال.") +
        '</p><button type="button" data-feed-action="reload">إعادة المحاولة</button></div>';
    }
  }


  /* ===== Feed upgrades 2026-12-21: search, filters, share, double-tap like, trends ===== */
  (function feedUpgrades(){
    const feedEl=document.getElementById('feed'); if(!feedEl) return;
    const bar=document.createElement('div'); bar.className='feed-tools';
    bar.innerHTML='<label class="feed-search"><span class="material-icons-round">search</span><input id="feedSearch" type="search" placeholder="ابحث في المنشورات أو الأعضاء أو #وسم"></label>'+
      '<div class="feed-filters" role="group" aria-label="تصفية المنشورات">'+
      [['all','الكل'],['media','بالصور'],['poll','تصويت'],['saved','المحفوظة']].map(([k,l],i)=>'<button type="button" data-feed-filter="'+k+'" class="'+(i===0?'active':'')+'">'+l+'</button>').join('')+'</div>'+
      '<div class="feed-trends" id="feedTrends" hidden></div>';
    feedEl.parentNode.insertBefore(bar,feedEl);
    let filter='all',query='';
    function apply(){
      let visible=0;
      feedEl.querySelectorAll('.post-card').forEach(card=>{
        const text=card.textContent.toLowerCase();
        const isPoll=card.classList.contains('is-poll-post');
        const hasMedia=!!card.querySelector('.post-media');
        const isSaved=!!card.querySelector('[data-act="save"].active');
        let show=true;
        if(filter==='media')show=hasMedia;
        if(filter==='poll')show=isPoll;
        if(filter==='saved')show=isSaved;
        if(query&&!text.includes(query))show=false;
        card.style.display=show?'':'none'; if(show)visible++;
      });
      let empty=feedEl.querySelector('.feed-filter-empty');
      if(!visible&&feedEl.querySelector('.post-card')){
        if(!empty){empty=document.createElement('div');empty.className='feed-state feed-filter-empty';empty.textContent='لا توجد منشورات مطابقة لبحثك';feedEl.appendChild(empty)}
        empty.style.display='';
      }else if(empty)empty.style.display='none';
      // trending hashtags
      const tags={};
      feedEl.querySelectorAll('.post-text').forEach(t=>{(t.textContent.match(/#[\p{L}\p{N}_]+/gu)||[]).forEach(h=>tags[h]=(tags[h]||0)+1)});
      const top=Object.entries(tags).sort((a,b)=>b[1]-a[1]).slice(0,8);
      const trends=document.getElementById('feedTrends');
      if(top.length){trends.hidden=false;trends.innerHTML='<b>رائج:</b> '+top.map(([h])=>'<button type="button" data-tag="'+h+'">'+h+'</button>').join(' ');
        trends.querySelectorAll('[data-tag]').forEach(b=>b.onclick=()=>{document.getElementById('feedSearch').value=b.dataset.tag;query=b.dataset.tag.toLowerCase();apply()});
      }else trends.hidden=true;
      // share buttons
      feedEl.querySelectorAll('.post-card').forEach(card=>{
        const actions=card.querySelector('.post-actions');
        if(actions&&!actions.querySelector('[data-share-post]')){
          const b=document.createElement('button');b.type='button';b.className='post-action';b.dataset.sharePost=card.dataset.id||'';
          b.innerHTML='<span class="material-icons-round">share</span><span>مشاركة</span>';
          b.onclick=async()=>{
            const url=location.origin+'/social.html?post='+encodeURIComponent(card.dataset.id||'');
            try{ if(navigator.share) await navigator.share({title:'منشور WallpaperHub',url});
                 else { await navigator.clipboard.writeText(url); toast('تم نسخ رابط المنشور'); } }
            catch(e){ if(e&&e.name!=='AbortError') toast('تعذرت المشاركة'); }
          };
          actions.appendChild(b);
        }
      });
    }
    bar.querySelector('#feedSearch').addEventListener('input',e=>{query=e.target.value.trim().toLowerCase();apply()});
    bar.querySelectorAll('[data-feed-filter]').forEach(b=>b.onclick=()=>{
      filter=b.dataset.feedFilter;
      bar.querySelectorAll('[data-feed-filter]').forEach(x=>x.classList.toggle('active',x===b));
      apply();
    });
    new MutationObserver(()=>apply()).observe(feedEl,{childList:true});
    // double-tap media to like with heart burst
    let lastTap=0,lastCard=null;
    feedEl.addEventListener('pointerup',e=>{
      const media=e.target.closest('.post-media-image'); if(!media)return;
      const card=media.closest('.post-card'); const now=Date.now();
      if(card===lastCard&&now-lastTap<350){
        const heart=document.createElement('div');heart.className='heart-burst';heart.textContent='❤️';
        media.parentNode.style.position='relative';media.parentNode.appendChild(heart);
        setTimeout(()=>heart.remove(),800);
        const like=card.querySelector('[data-act="like"]');
        if(like&&!like.classList.contains('active'))like.click();
        lastTap=0;
      }else{lastTap=now;lastCard=card}
    });
    // back to top
    const top=document.createElement('button');top.type='button';top.className='back-to-top';top.setAttribute('aria-label','العودة للأعلى');
    top.innerHTML='<span class="material-icons-round">arrow_upward</span>';
    top.onclick=()=>window.scrollTo({top:0,behavior:'smooth'});
    document.body.appendChild(top);
    window.addEventListener('scroll',()=>top.classList.toggle('show',window.scrollY>700),{passive:true});
  })();

  setupEvents();
  initialize();
})();