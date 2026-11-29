import { supabase } from "../supabase.js";

document.addEventListener("DOMContentLoaded", async () => {
  const $ = id => document.getElementById(id);
  const form = $("create-ad-form");
  const adsContainer = $("ads-container");
  const publishBtn = $("publish-btn");
  const fileInput = $("ad-file");
  const fileNamePreview = $("file-preview-name");
  const titleInput = $("ad-title");
  const contentInput = $("ad-content");
  const categoryInput = $("ad-category");
  const imageInput = $("ad-image");
  const sendPushInput = $("ad-send-push");
  const eventFields = $("event-fields");
  const eventInputs = {
    type:$("event-type"), format:$("event-format"), start:$("event-start"), end:$("event-end"),
    venue:$("event-venue"), city:$("event-city"), country:$("event-country"),
    latitude:$("event-latitude"), longitude:$("event-longitude"), capacity:$("event-capacity"),
    onlineUrl:$("event-online-url"), registrationUrl:$("event-registration-url"),
    status:$("event-status"), registrationOpen:$("event-registration-open"), featured:$("event-featured"),
    waitlistEnabled:$("event-waitlist-enabled"), reminderHours:$("event-reminder-hours"), questions:$("event-registration-questions"),
    challengeEnabled:$("event-challenge-enabled"), challengeEnd:$("event-challenge-end"), challengePoints:$("event-challenge-points"), challengeMax:$("event-challenge-max")
  };

  let session = null;
  let announcements = [];
  let uploadedImage = "";
  let editingAnnouncementId = null;
  let editingAnnouncementKind = "announcement";
  let activeSearch = "";
  let activeCategory = "all";
  let activeSort = "newest";

  const categoryLabels = {
    admin: "إعلان عام",
    update: "تحديث جديد",
    event: "فعالية"
  };

  function esc(value) {
    return String(value ?? "").replace(/[&<>"']/g, ch => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;"
    }[ch]));
  }

  function safeImage(value) {
    const url = String(value || "").trim();
    if (/^https?:\/\//i.test(url)) return url;
    if (/^data:image\/(?:png|jpe?g|webp|gif);base64,/i.test(url)) return url;
    return "";
  }

  function message(text, isError = false) {
    const toast = $("ad-toast");
    if (!toast) return;
    toast.textContent = text || "";
    toast.classList.toggle("error", Boolean(isError));
  }

  function formatDate(value) {
    if (!value) return "التاريخ غير متاح";
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) return String(value);
    return new Intl.DateTimeFormat("ar-MA", {
      dateStyle: "medium",
      timeStyle: "short"
    }).format(date);
  }

  async function requireAdminSession() {
    const result = await supabase.auth.getSession();
    if (result.error || !result.data?.session) {
      location.href = "/profile.html";
      return null;
    }
    const current = result.data.session;
    const response = await fetch("/api/admin/me", {
      headers: { Authorization: "Bearer " + current.access_token },
      cache: "no-store"
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.isAdmin) {
      location.href = "/profile.html";
      return null;
    }
    return current;
  }

  async function api(url, options = {}) {
    if (!session?.access_token) throw new Error("انتهت جلسة الإدارة. أعد تسجيل الدخول.");
    const headers = new Headers(options.headers || {});
    headers.set("Authorization", "Bearer " + session.access_token);
    if (options.body !== undefined && !headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }
    const response = await fetch(url, { ...options, headers, cache: "no-store" });
    const raw = await response.text();
    let data = {};
    try { data = raw ? JSON.parse(raw) : {}; } catch { data = { message: raw }; }
    if (!response.ok) throw new Error(data.message || data.error || ("HTTP " + response.status));
    return data;
  }

  function updateStats() {
    $("stat-total").textContent = announcements.length.toLocaleString("ar");
    $("stat-views").textContent = announcements.reduce((sum, ad) => sum + Number(ad.views || 0), 0).toLocaleString("ar");
    $("stat-interactions").textContent = announcements.reduce((sum, ad) => sum + Number(ad.likes || (ad.__kind === "event" ? ad.registered_count : 0) || 0), 0).toLocaleString("ar");
  }

  function setEventFieldsVisible() {
    const visible = categoryInput.value === "event";
    eventFields.hidden = !visible;
    Object.values(eventInputs).forEach(input => { if (input) input.disabled = !visible; });
    eventInputs.start.required = visible;
    if (editingAnnouncementId === null) {
      publishBtn.innerHTML = visible ? 'نشر الفعالية <span>↗</span>' : 'نشر الإعلان <span>↗</span>';
    }
  }

  function localDateTimeInput(value) {
    if (!value) return "";
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) return "";
    return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0,16);
  }

  const eventCityCoordinates = {
    "الدار البيضاء":[33.5731,-7.5898], "الرباط":[34.0209,-6.8416], "فاس":[34.0331,-5.0003],
    "مراكش":[31.6295,-7.9811], "طنجة":[35.7595,-5.8340], "أكادير":[30.4278,-9.5981],
    "مكناس":[33.8935,-5.5473], "وجدة":[34.6814,-1.9086], "تطوان":[35.5889,-5.3626],
    "القنيطرة":[34.2610,-6.5802], "بني ملال":[32.3373,-6.3498], "العيون":[27.1536,-13.2033],
    "الناظور":[35.1681,-2.9335], "الصويرة":[31.5085,-9.7595], "شفشاون":[35.1688,-5.2636]
  };

  eventInputs.city.addEventListener("change", () => {
    const point = eventCityCoordinates[eventInputs.city.value.trim()];
    if (!point) return;
    eventInputs.latitude.value = point[0];
    eventInputs.longitude.value = point[1];
    if (!eventInputs.country.value.trim()) eventInputs.country.value = "المغرب";
  });

  function filteredAnnouncements() {
    const query = activeSearch.trim().toLowerCase();
    const rows = announcements.filter(ad => {
      const type = String(ad.type || ad.category || "admin");
      if (activeCategory !== "all" && type !== activeCategory) return false;
      if (!query) return true;
      return [ad.title, ad.content, type, ad.id].join(" ").toLowerCase().includes(query);
    });
    rows.sort((a, b) => {
      if (activeSort === "views") return Number(b.views || 0) - Number(a.views || 0);
      if (activeSort === "likes") return Number(b.likes || 0) - Number(a.likes || 0);
      const aDate = new Date(a.created_at || a.date || 0).getTime() || 0;
      const bDate = new Date(b.created_at || b.date || 0).getTime() || 0;
      return activeSort === "oldest" ? aDate - bDate : bDate - aDate;
    });
    return rows;
  }

  function makeAdCard(ad) {
    const item = document.createElement("article");
    item.className = "ad-item";
    item.dataset.id = String(ad.id);
    const image = safeImage(ad.image);
    if (image) {
      const img = document.createElement("img");
      img.className = "ad-thumb";
      img.loading = "lazy";
      img.alt = "";
      img.src = image;
      img.onerror = () => { img.replaceWith(makeThumbPlaceholder()); };
      item.appendChild(img);
    } else {
      item.appendChild(makeThumbPlaceholder());
    }

    const details = document.createElement("div");
    details.className = "ad-details";
    const meta = document.createElement("div");
    meta.className = "ad-meta";
    const badge = document.createElement("span");
    badge.className = "ad-badge";
    const adType = ad.__kind === "event" ? "event" : String(ad.type || ad.category || "admin");
    badge.textContent = adType === "event"
      ? "فعالية · " + ({published:"منشورة",draft:"مسودة",cancelled:"ملغاة"}[ad.status] || "فعالية")
      : (categoryLabels[adType] || "إعلان");
    const date = document.createElement("time");
    date.className = "ad-date";
    date.textContent = formatDate(ad.created_at || ad.date);
    meta.append(badge, date);
    const title = document.createElement("h3");
    title.textContent = ad.title || "بدون عنوان";
    const body = document.createElement("p");
    body.textContent = ad.__kind === "event"
      ? [ad.summary || ad.description, formatDate(ad.starts_at), [ad.city,ad.country].filter(Boolean).join(" · ")].filter(Boolean).join("  |  ")
      : (ad.content || "");
    const metrics = document.createElement("div");
    metrics.className = "ad-metrics";
    metrics.textContent = ad.__kind === "event"
      ? "◉ " + Number(ad.views || 0).toLocaleString("ar") + " مشاهدة   ·   ✦ " + Number(ad.registered_count || 0).toLocaleString("ar") + " مسجل"
      : "◉ " + Number(ad.views || 0).toLocaleString("ar") + " مشاهدة   ·   ♥ " + Number(ad.likes || 0).toLocaleString("ar") + " تفاعل";
    details.append(meta, title, body, metrics);
    item.appendChild(details);

    const actions = document.createElement("div");
    actions.className = "ad-actions";
    const edit = document.createElement("button");
    edit.className = "action-btn edit";
    edit.type = "button";
    edit.textContent = "✎ تعديل";
    edit.addEventListener("click", () => editAdvertisement(ad));
    const remove = document.createElement("button");
    remove.className = "action-btn delete";
    remove.type = "button";
    remove.textContent = ad.__kind === "event" ? "⌫ حذف الفعالية" : "⌫ حذف الإعلان";
    remove.addEventListener("click", () => deleteAdvertisement(ad.id, ad.title, remove, ad.__kind || "announcement"));
    actions.append(edit, remove);
    if (ad.__kind === "event") {
      const attendees = document.createElement("button");
      attendees.className = "action-btn attendees";
      attendees.type = "button";
      attendees.textContent = "↓ قائمة الحضور";
      attendees.addEventListener("click", () => downloadEventAttendees(ad));
      actions.appendChild(attendees);
    }
    item.appendChild(actions);
    return item;
  }

  function makeThumbPlaceholder() {
    const box = document.createElement("div");
    box.className = "ad-thumb-empty";
    box.textContent = "WH";
    return box;
  }

  function renderAds() {
    const rows = filteredAnnouncements();
    $("ads-result-count").textContent = rows.length.toLocaleString("ar") + " إعلان";
    adsContainer.replaceChildren();
    if (!rows.length) {
      const empty = document.createElement("div");
      empty.className = "archive-empty";
      empty.textContent = announcements.length ? "لا توجد إعلانات مطابقة للبحث أو التصنيف." : "لا توجد إعلانات منشورة حالياً.";
      adsContainer.appendChild(empty);
    } else {
      const fragment = document.createDocumentFragment();
      rows.forEach(ad => fragment.appendChild(makeAdCard(ad)));
      adsContainer.appendChild(fragment);
    }
    updateStats();
  }

  async function loadAds() {
    const refresh = $("ad-refresh-list");
    if (refresh) {
      refresh.disabled = true;
      refresh.textContent = "جارٍ التحديث…";
    }
    adsContainer.innerHTML = '<div class="archive-loading">جارٍ تحديث أرشيف الإعلانات...</div>';
    try {
      const [adData,eventData] = await Promise.all([
        api("/api/admin/announcements", { method: "GET" }),
        api("/api/admin/events", { method: "GET" })
      ]);
      const ads = Array.isArray(adData) ? adData : [];
      const events = (Array.isArray(eventData) ? eventData : []).map(event => ({
        ...event, __kind:"event", type:"event", category:"event",
        image:event.cover_image || "", content:event.description || event.summary || "",
        date:event.created_at || event.starts_at, likes:event.registered_count || 0
      }));
      announcements = [...ads.map(ad => ({...ad,__kind:"announcement"})), ...events];
      renderAds();
    } catch (error) {
      console.error("ANNOUNCEMENT LOAD ERROR:", error);
      adsContainer.innerHTML = '<div class="archive-error">' + esc(error.message || "تعذر تحميل الإعلانات") + '</div>';
      message(error.message || "تعذر تحميل الأرشيف", true);
    } finally {
      if (refresh) {
        refresh.disabled = false;
        refresh.textContent = "↻ تحديث الأرشيف";
      }
    }
  }

  function updateCounts() {
    $("title-count").textContent = titleInput.value.length.toLocaleString("ar") + " / 140";
    $("content-count").textContent = contentInput.value.length.toLocaleString("ar") + " / 6000";
  }

  function renderPreview() {
    $("preview-title").textContent = titleInput.value.trim() || "عنوان الإعلان سيظهر هنا";
    $("preview-category").textContent = categoryLabels[categoryInput.value] || "إعلان عام";
    if (categoryInput.value === "event" && eventInputs.start.value) {
      $("preview-date").textContent = formatDate(new Date(eventInputs.start.value).toISOString());
    }
    $("preview-content").textContent = contentInput.value.trim() || "اكتب نص الإعلان ليظهر هنا داخل معاينة الجريدة. يمكنك مراجعة العنوان والصورة والنص قبل النشر.";
    $("preview-date").textContent = "الآن";
    const image = safeImage(uploadedImage || imageInput.value);
    const imageWrap = $("preview-image-wrap");
    const empty = $("preview-no-image");
    if (image) {
      $("preview-image").src = image;
      imageWrap.hidden = false;
      empty.hidden = true;
    } else {
      $("preview-image").removeAttribute("src");
      imageWrap.hidden = true;
      empty.hidden = false;
    }
    updateCounts();
  }

  function resetEditor() {
    form.reset();
    editingAnnouncementId = null;
    editingAnnouncementKind = "announcement";
    categoryInput.disabled = false;
    uploadedImage = "";
    fileInput.value = "";
    fileNamePreview.textContent = "لم يتم اختيار صورة";
    publishBtn.disabled = false;
    publishBtn.innerHTML = 'نشر الإعلان <span>↗</span>';
    $("ad-cancel-edit").hidden = true;
    $("ad-editor-state").innerHTML = '<span class="editor-state-dot"></span> إعلان جديد — جاهز للتحرير';
    sendPushInput.checked = true;
    setEventFieldsVisible();
    renderPreview();
    message("");
  }

  function editAdvertisement(ad) {
    editingAnnouncementId = ad.id;
    editingAnnouncementKind = ad.__kind === "event" ? "event" : "announcement";
    titleInput.value = ad.title || "";
    categoryInput.value = editingAnnouncementKind === "event" ? "event" : (ad.type || ad.category || "admin");
    categoryInput.disabled = true;
    contentInput.value = editingAnnouncementKind === "event" ? (ad.description || ad.summary || "") : (ad.content || "");
    const currentImage = safeImage(editingAnnouncementKind === "event" ? ad.cover_image : ad.image);
    imageInput.value = currentImage.startsWith("http") ? currentImage : "";
    uploadedImage = currentImage.startsWith("data:image/") ? currentImage : "";
    fileInput.value = "";
    fileNamePreview.textContent = uploadedImage ? "الصورة الحالية محفوظة مع المحتوى" : (imageInput.value ? "سيُستخدم رابط الصورة الحالي" : "لا توجد صورة مرفقة");
    sendPushInput.checked = false;
    if (editingAnnouncementKind === "event") {
      eventInputs.type.value = ad.event_type || "community";
      eventInputs.format.value = ad.format || "in_person";
      eventInputs.start.value = localDateTimeInput(ad.starts_at);
      eventInputs.end.value = localDateTimeInput(ad.ends_at);
      eventInputs.venue.value = ad.venue_name || "";
      eventInputs.city.value = ad.city || "";
      eventInputs.country.value = ad.country || "المغرب";
      eventInputs.latitude.value = ad.latitude ?? "";
      eventInputs.longitude.value = ad.longitude ?? "";
      eventInputs.capacity.value = ad.capacity ?? "";
      eventInputs.onlineUrl.value = ad.online_url || "";
      eventInputs.registrationUrl.value = ad.registration_url || "";
      eventInputs.status.value = ad.status || "draft";
      eventInputs.registrationOpen.checked = ad.registration_open !== false;
      eventInputs.featured.checked = ad.featured === true;
      eventInputs.waitlistEnabled.checked = ad.waitlist_enabled !== false;
      eventInputs.reminderHours.value = ad.reminder_hours || 36;
      eventInputs.questions.value = JSON.stringify(ad.registration_questions || [],null,2);
      eventInputs.challengeEnabled.checked = ad.event_type === "challenge" || ad.event_type === "contest" || Boolean(ad.challenge);
      eventInputs.challengeEnd.value = localDateTimeInput(ad.challenge?.ends_at || ad.ends_at || "");
      eventInputs.challengePoints.value = ad.challenge?.tasks?.find(task=>task.task_type==="wallpaper_publish")?.points ?? 3;
      eventInputs.challengeMax.value = ad.challenge?.max_submissions_per_user || 3;
    }
    publishBtn.innerHTML = editingAnnouncementKind === "event" ? 'حفظ تعديل الفعالية <span>✓</span>' : 'حفظ تعديل الإعلان <span>✓</span>';
    $("ad-cancel-edit").hidden = false;
    $("ad-editor-state").innerHTML = '<span class="editor-state-dot"></span> وضع التعديل — ' + (editingAnnouncementKind === "event" ? "الفعالية رقم " : "الإعلان رقم ") + esc(ad.id);
    setEventFieldsVisible();
    renderPreview();
    $("create-ad-form").scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function deleteAdvertisement(id, title, button, kind = "announcement") {
    const label = title ? ' "' + title + '"' : "";
    const isEvent = kind === "event";
    if (!window.confirm((isEvent ? "حذف الفعالية" : "حذف الإعلان") + label + " نهائياً؟" + (isEvent ? " سيتم حذف سجلات التسجيل معها." : ""))) return;
    button.disabled = true;
    const original = button.textContent;
    button.textContent = "جارٍ الحذف…";
    try {
      const endpoint = (isEvent ? "/api/admin/events/" : "/api/admin/announcements/") + encodeURIComponent(id);
      await api(endpoint, { method: "DELETE" });
      announcements = announcements.filter(ad => !(String(ad.id) === String(id) && (ad.__kind || "announcement") === kind));
      if (String(editingAnnouncementId) === String(id)) resetEditor();
      renderAds();
      message(isEvent ? "تم حذف الفعالية وسجلاتها." : "تم حذف الإعلان من قاعدة البيانات.");
    } catch (error) {
      console.error("CONTENT DELETE ERROR:", error);
      message(error.message || "تعذر حذف المحتوى", true);
      button.disabled = false;
      button.textContent = original;
    }
  }

  async function downloadEventAttendees(event) {
    if (!event?.id) return;
    message("جارٍ تجهيز قائمة الحضور…");
    try {
      const rows = await api("/api/admin/events/" + encodeURIComponent(event.id) + "/registrations", { method:"GET" });
      const safeCell = value => {
        let text = String(value ?? "");
        if (text && "=+-@\t\r".includes(text[0])) text = "'" + text;
        return '"' + text.replace(/"/g,'""') + '"';
      };
      const statusLabel = { registered:"مسجل", cancelled:"ملغى", attended:"حضر" };
      const csv = [
        ["الاسم","حالة التسجيل","تاريخ التسجيل"].map(safeCell).join(","),
        ...(rows || []).map(row => [row.display_name,statusLabel[row.status] || row.status,formatDate(row.created_at)].map(safeCell).join(","))
      ].join("\r\n");
      const blob = new Blob(["\uFEFF",csv],{type:"text/csv;charset=utf-8"});
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "wallpaperhub-event-" + event.id + "-attendees.csv";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url),1500);
      message("تم تجهيز قائمة الحضور: " + Number(rows?.length || 0).toLocaleString("ar") + " سجل.");
    } catch (error) {
      message(error.message || "تعذر تحميل قائمة الحضور.",true);
    }
  }

  fileInput?.addEventListener("change", () => {
    const file = fileInput.files?.[0];
    uploadedImage = "";
    if (!file) {
      fileNamePreview.textContent = "لم يتم اختيار صورة";
      renderPreview();
      return;
    }
    if (!file.type.startsWith("image/")) {
      fileInput.value = "";
      fileNamePreview.textContent = "الملف المختار ليس صورة صالحة";
      message("اختر ملف صورة فقط.", true);
      renderPreview();
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      fileInput.value = "";
      fileNamePreview.textContent = "الصورة تتجاوز الحد المسموح (5 MB)";
      message("حجم الصورة يجب ألا يتجاوز 5 ميغابايت.", true);
      renderPreview();
      return;
    }
    fileNamePreview.textContent = "جارٍ قراءة: " + file.name;
    const reader = new FileReader();
    reader.onload = event => {
      uploadedImage = String(event.target?.result || "");
      fileNamePreview.textContent = "تم اختيار: " + file.name;
      renderPreview();
    };
    reader.onerror = () => message("تعذرت قراءة الصورة المختارة.", true);
    reader.readAsDataURL(file);
  });

  [titleInput, contentInput, categoryInput, imageInput, ...Object.values(eventInputs).filter(input => input && input.type !== "checkbox")].forEach(input => {
    input.addEventListener("input", () => { setEventFieldsVisible(); renderPreview(); });
    input.addEventListener("change", () => { setEventFieldsVisible(); renderPreview(); });
  });
  eventInputs.registrationOpen.addEventListener("change", renderPreview);
  eventInputs.featured.addEventListener("change", renderPreview);

  form.addEventListener("submit", async event => {
    event.preventDefault();
    setEventFieldsVisible();
    if (!form.reportValidity()) return;
    const title = titleInput.value.trim();
    const category = categoryInput.value;
    const content = contentInput.value.trim();
    const image = uploadedImage || imageInput.value.trim();
    if (!title || !content) {
      message("أدخل العنوان والمحتوى أولاً.", true);
      return;
    }
    if (image && !safeImage(image)) {
      message("رابط الصورة يجب أن يبدأ بـ https:// أو http://.", true);
      return;
    }

    const editing = editingAnnouncementId !== null;
    const isEvent = editing ? editingAnnouncementKind === "event" : category === "event";
    let payload;
    if (isEvent) {
      const startsAt = new Date(eventInputs.start.value);
      const endsAt = eventInputs.end.value ? new Date(eventInputs.end.value) : null;
      if (!Number.isFinite(startsAt.getTime())) return message("حدد تاريخ ووقت بداية الفعالية.",true);
      if (endsAt && (!Number.isFinite(endsAt.getTime()) || endsAt < startsAt)) return message("تاريخ النهاية يجب أن يكون بعد البداية.",true);
      const lat = eventInputs.latitude.value.trim();
      const lng = eventInputs.longitude.value.trim();
      if ((lat && !lng) || (!lat && lng)) return message("أدخل إحداثيي الخريطة معاً.",true);
      payload = {
        title,
        description:content,
        summary:content.slice(0,260),
        cover_image:image,
        event_type:eventInputs.type.value,
        format:eventInputs.format.value,
        starts_at:startsAt.toISOString(),
        ends_at:endsAt ? endsAt.toISOString() : null,
        timezone:"Africa/Casablanca",
        venue_name:eventInputs.venue.value.trim(),
        city:eventInputs.city.value.trim(),
        country:eventInputs.country.value.trim() || "المغرب",
        latitude:lat ? Number(lat) : null,
        longitude:lng ? Number(lng) : null,
        capacity:eventInputs.capacity.value.trim() ? Number(eventInputs.capacity.value) : null,
        online_url:eventInputs.onlineUrl.value.trim(),
        registration_url:eventInputs.registrationUrl.value.trim(),
        status:eventInputs.status.value,
        registration_open:Boolean(eventInputs.registrationOpen.checked),
        featured:Boolean(eventInputs.featured.checked),
        waitlist_enabled:Boolean(eventInputs.waitlistEnabled.checked),
        reminder_hours:Number(eventInputs.reminderHours.value||36),
        registration_questions:(()=>{
          const raw=eventInputs.questions.value.trim();
          if(!raw)return [];
          let questions;
          try{questions=JSON.parse(raw);}catch(_error){throw new Error("صيغة أسئلة التسجيل JSON غير صحيحة.");}
          if(!Array.isArray(questions)||questions.length>12)throw new Error("أسئلة التسجيل يجب أن تكون قائمة لا تتجاوز 12 سؤالاً.");
          return questions;
        })(),
        challenge:{
          enabled:Boolean(eventInputs.challengeEnabled.checked),
          ends_at:eventInputs.challengeEnd.value?new Date(eventInputs.challengeEnd.value).toISOString():null,
          max_submissions_per_user:Number(eventInputs.challengeMax.value||3),
          scoring_method:"hybrid",
          tasks:[
            {task_type:"wallpaper_publish",title:"نشر خلفية مقبولة",points:Number(eventInputs.challengePoints.value||0),max_per_user:Number(eventInputs.challengeMax.value||3),max_per_day:Number(eventInputs.challengeMax.value||3)},
            {task_type:"forum_message",title:"مساهمة مفيدة في مجتمع الفعالية",points:0.5,max_per_user:5,max_per_day:2},
            {task_type:"event_attendance",title:"حضور الفعالية",points:2,max_per_user:1,max_per_day:1},
            {task_type:"wallpaper_like",title:"التفاعل مع أعمال المشاركين",points:0.25,max_per_user:10,max_per_day:5},
            {task_type:"wallpaper_comment",title:"التعليق المفيد على أعمال المشاركين",points:0.1,max_per_user:10,max_per_day:3}
          ]
        },
        sendPush:Boolean(sendPushInput.checked)
      };
    } else {
      payload = { title, category, content, image, sendPush:Boolean(sendPushInput.checked) };
    }

    publishBtn.disabled = true;
    publishBtn.textContent = isEvent
      ? (editing ? "جارٍ حفظ الفعالية…" : "جارٍ نشر الفعالية…")
      : (editing ? "جارٍ حفظ التعديلات…" : "جارٍ نشر الإعلان…");
    try {
      const url = isEvent
        ? (editing ? "/api/admin/events/" + encodeURIComponent(editingAnnouncementId) : "/api/admin/events")
        : (editing ? "/api/admin/notifications/" + encodeURIComponent(editingAnnouncementId) : "/api/admin/announcements");
      await api(url, {
        method: editing ? "PUT" : "POST",
        body: JSON.stringify(payload)
      });
      message(isEvent
        ? (editing ? "تم حفظ تعديلات الفعالية." : (payload.status === "draft" ? "تم حفظ الفعالية كمسودة." : "تم نشر الفعالية في أطلس العالم."))
        : (editing ? "تم حفظ تعديلات الإعلان." : "تم نشر الإعلان وحفظه."));
      resetEditor();
      await loadAds();
    } catch (error) {
      console.error("ANNOUNCEMENT / EVENT SAVE ERROR:", error);
      message(error.message || "تعذر حفظ المحتوى", true);
      publishBtn.disabled = false;
      publishBtn.innerHTML = editing
        ? (isEvent ? 'حفظ تعديل الفعالية <span>✓</span>' : 'حفظ التعديل <span>✓</span>')
        : (isEvent ? 'نشر الفعالية <span>↗</span>' : 'نشر الإعلان <span>↗</span>');
    }
  });

  $("ad-cancel-edit").addEventListener("click", resetEditor);
  $("ad-preview-jump").addEventListener("click", () => $("ad-preview").scrollIntoView({ behavior: "smooth", block: "start" }));
  $("ad-refresh-list").addEventListener("click", loadAds);
  $("ad-search").addEventListener("input", event => { activeSearch = event.target.value; renderAds(); });
  $("ads-category-filter").addEventListener("change", event => { activeCategory = event.target.value; renderAds(); });
  $("ads-sort").addEventListener("change", event => { activeSort = event.target.value; renderAds(); });

  session = await requireAdminSession();
  if (!session) return;
  resetEditor();
  if (new URLSearchParams(location.search).get("type") === "event") {
    categoryInput.value = "event";
    setEventFieldsVisible();
    renderPreview();
  }
  await loadAds();
});