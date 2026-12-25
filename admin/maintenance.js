import { supabase } from "../supabase.js";

document.addEventListener("DOMContentLoaded", async () => {
  const $ = id => document.getElementById(id);
  const toast = $("maintenance-toast");
  const saveButton = $("save-maintenance");
  const sendButton = $("send-maintenance-notice");
  const sendNowButton = $("send-maintenance-notice-now");
  const queueContainer = $("maintenance-notice-queue");
  const pageControls = $("page-controls");
  const noticeTargetType = $("notice-target-type");
  const noticePageWrap = $("notice-page-wrap");
  const noticeTargetPage = $("notice-target-page");

  let session = null;
  let pages = [];
  let savedSettings = null;
  let settingsLoaded = false;
  if (saveButton) saveButton.disabled = true;

  function showToast(message, isError = false) {
    if (!toast) return;
    toast.textContent = String(message || "");
    toast.classList.toggle("error", Boolean(isError));
    toast.classList.add("show");
    clearTimeout(showToast.timer);
    showToast.timer = setTimeout(() => toast.classList.remove("show"), 3500);
  }

  function setResult(message, isError = false) {
    const node = $("notice-result");
    if (!node) return;
    node.textContent = String(message || "");
    node.classList.toggle("error", Boolean(isError));
  }

  function localDateTime(value) {
    if (!value) return "";
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) return "";
    return new Date(date.getTime() - date.getTimezoneOffset() * 60000)
      .toISOString().slice(0, 16);
  }

  function toIso(value) {
    const text = String(value || "").trim();
    if (!text) return null;
    const date = new Date(text);
    return Number.isFinite(date.getTime()) ? date.toISOString() : null;
  }

  function stateText(state, fallback) {
    return ({
      active: "نشطة الآن",
      scheduled: "مجدولة",
      ended: "انتهت",
      off: fallback || "غير مفعّلة"
    })[state] || fallback || "غير مفعّلة";
  }

  function setPill(id, state, fallback, danger = false) {
    const node = $(id);
    if (!node) return;
    node.textContent = stateText(state, fallback);
    node.className = "state-pill" +
      (state === "active" ? " active" :
       state === "scheduled" ? " scheduled" :
       state === "ended" ? " ended" :
       danger ? " danger" : "");
  }

  function renderOverview(settings) {
    const site = settings?.site || {};
    const server = settings?.server || {};
    const activePages = (settings?.pageRules || []).filter(rule => rule.active).length;
    const selectedPages = (settings?.pageRules || []).filter(rule => rule.enabled).length;

    $("site-status").textContent = stateText(site.state, "يعمل");
    $("site-status-detail").textContent = site.active
      ? (site.endsAt ? "الصيانة تنتهي في " + new Date(site.endsAt).toLocaleString("ar-MA") : "إيقاف يدوي حتى إعادة التشغيل")
      : site.state === "scheduled" ? "تم تحديد موعد مستقبلي للصيانة" : "متاح للمستخدمين";

    $("server-status").textContent = stateText(server.state, "يعمل");
    $("server-status-detail").textContent = server.active
      ? "واجهات API العامة متوقفة للمستخدمين"
      : server.state === "scheduled" ? "سيتم إيقاف خدمات الخادم في الموعد" : "خدمات الخادم متاحة";

    $("pages-status").textContent = activePages.toLocaleString("ar") + " نشطة";
    $("page-rule-count").textContent = selectedPages.toLocaleString("ar") + " صفحة محددة";

    setPill("site-window-state", site.state, "غير مفعّل");
    setPill("server-window-state", server.state, "يعمل", true);
  }

  function renderPageControls(ruleRows = []) {
    const rules = new Map((Array.isArray(ruleRows) ? ruleRows : []).map(rule => [String(rule.path), rule]));
    pageControls.replaceChildren();

    if (!pages.length) {
      const empty = document.createElement("div");
      empty.className = "loading-panel";
      empty.textContent = "لم تصل قائمة الصفحات من الخادم.";
      pageControls.appendChild(empty);
      return;
    }

    const fragment = document.createDocumentFragment();
    pages.forEach(page => {
      const rule = rules.get(page.path) || {};
      const card = document.createElement("article");
      card.className = "page-control-card" + (rule.enabled ? " is-enabled" : "");
      card.dataset.page = page.path;

      const head = document.createElement("div");
      head.className = "page-control-head";

      const name = document.createElement("div");
      name.className = "page-control-name";
      const title = document.createElement("strong");
      title.textContent = page.label;
      const pathNode = document.createElement("code");
      pathNode.textContent = "/" + page.path;
      name.append(title, pathNode);

      const toggleLabel = document.createElement("label");
      const toggle = document.createElement("input");
      toggle.type = "checkbox";
      toggle.checked = rule.enabled === true;
      toggle.dataset.role = "enabled";
      const toggleText = document.createElement("span");
      toggleText.textContent = "إيقاف الصفحة";
      toggleLabel.append(toggle, toggleText);
      head.append(name, toggleLabel);

      const fields = document.createElement("div");
      fields.className = "page-control-fields";

      const makeInput = (labelText, fieldName, type, value, maxLength) => {
        const label = document.createElement("label");
        label.append(document.createTextNode(labelText));
        const input = document.createElement(type === "textarea" ? "textarea" : "input");
        if (type !== "textarea") input.type = type;
        if (maxLength) input.maxLength = maxLength;
        input.dataset.field = fieldName;
        if (type === "datetime-local") input.value = localDateTime(value);
        else input.value = String(value || "");
        label.appendChild(input);
        return label;
      };

      fields.append(
        makeInput("بداية الصيانة", "startsAt", "datetime-local", rule.startsAt),
        makeInput("النهاية المتوقعة", "endsAt", "datetime-local", rule.endsAt),
        makeInput("رسالة تظهر في الصفحة", "message", "textarea",
          rule.message || "هذه الصفحة متوقفة مؤقتاً لأعمال الصيانة.", 700)
      );

      toggle.addEventListener("change", () => {
        card.classList.toggle("is-enabled", toggle.checked);
        updateSelectedPageCount();
      });

      card.append(head, fields);
      fragment.appendChild(card);
    });

    pageControls.appendChild(fragment);
    updateSelectedPageCount();
  }

  function updateSelectedPageCount() {
    const count = pageControls.querySelectorAll('[data-role="enabled"]:checked').length;
    $("page-rule-count").textContent = count.toLocaleString("ar") + " صفحة محددة";
  }

  function fillNoticePageChoices() {
    noticeTargetPage.replaceChildren();
    pages.forEach(page => {
      const option = document.createElement("option");
      option.value = page.path;
      option.textContent = page.label;
      noticeTargetPage.appendChild(option);
    });
    noticePageWrap.hidden = noticeTargetType.value !== "page";
  }

  async function requireOwnerSession() {
    const result = await supabase.auth.getSession();
    if (result.error || !result.data?.session?.user) {
      location.replace("/admin");
      return null;
    }

    const current = result.data.session;
    const response = await fetch("/api/admin/me", {
      headers: { Authorization: "Bearer " + current.access_token },
      cache: "no-store"
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data.isSiteOwner !== true) {
      location.replace("/admin");
      return null;
    }
    return current;
  }

  async function api(url, options = {}) {
    if (!session?.access_token) throw new Error("انتهت جلسة المالك. أعد تسجيل الدخول.");
    const headers = new Headers(options.headers || {});
    headers.set("Authorization", "Bearer " + session.access_token);
    if (options.body !== undefined && !headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }

    const response = await fetch(url, {
      ...options,
      headers,
      cache: "no-store",
      credentials: "same-origin"
    });
    const raw = await response.text();
    let data = {};
    try { data = raw ? JSON.parse(raw) : {}; }
    catch { data = { message: raw }; }

    if (!response.ok) {
      throw new Error(data.message || data.error || ("HTTP " + response.status));
    }
    return data;
  }

  async function loadSettings() {
    const refresh = $("refresh-maintenance");
    if (refresh) {
      refresh.disabled = true;
      refresh.textContent = "جارٍ التحديث…";
    }
    try {
      const result = await api("/api/admin/maintenance");
      if (!result.success) throw new Error(result.message || "تعذر تحميل إعدادات الصيانة.");
      pages = Array.isArray(result.pages) ? result.pages : [];
      savedSettings = result.settings || {};
      const site = savedSettings.site || {};
      const server = savedSettings.server || {};

      $("site-enabled").checked = site.enabled === true;
      $("site-title").value = site.title || "صيانة مجدولة";
      $("site-start").value = localDateTime(site.startsAt);
      $("site-end").value = localDateTime(site.endsAt);
      $("site-message").value = site.message || "نعمل على تحسين WallpaperHub. سنعود إليكم قريباً.";

      $("server-paused").checked = server.paused === true;
      $("server-start").value = localDateTime(server.startsAt);
      $("server-end").value = localDateTime(server.endsAt);

      renderPageControls(savedSettings.pageRules || []);
      renderOverview(savedSettings);
      fillNoticePageChoices();
      settingsLoaded = true;
      if (saveButton) saveButton.disabled = false;
      showToast("تم تحديث حالة الصيانة.");
      return true;
    } catch (error) {
      settingsLoaded = false;
      if (saveButton) saveButton.disabled = true;
      console.error("MAINTENANCE SETTINGS LOAD ERROR:", error);
      showToast(error.message || "تعذر تحميل إعدادات الصيانة.", true);
      return false;
    } finally {
      if (refresh) {
        refresh.disabled = false;
        refresh.textContent = "↻ تحديث الحالة";
      }
    }
  }

  function collectPageRules() {
    return [...pageControls.querySelectorAll(".page-control-card")].map(card => ({
      path: card.dataset.page,
      enabled: card.querySelector('[data-role="enabled"]')?.checked === true,
      startsAt: toIso(card.querySelector('[data-field="startsAt"]')?.value),
      endsAt: toIso(card.querySelector('[data-field="endsAt"]')?.value),
      message: card.querySelector('[data-field="message"]')?.value || ""
    }));
  }

  function validateWindows(windows) {
    for (const [label, startText, endText] of windows) {
      const start = startText ? new Date(startText).getTime() : null;
      const end = endText ? new Date(endText).getTime() : null;
      if (startText && !Number.isFinite(start)) throw new Error("وقت بداية " + label + " غير صالح.");
      if (endText && !Number.isFinite(end)) throw new Error("وقت نهاية " + label + " غير صالح.");
      if (start !== null && end !== null && end <= start) {
        throw new Error("يجب أن يكون وقت نهاية " + label + " بعد البداية.");
      }
    }
  }

  async function saveSettings() {
    if (!settingsLoaded) { showToast("انتظر تحميل الإعدادات الحالية قبل الحفظ.", true); return; }
    const turningOn = $("site-enabled").checked || $("server-paused").checked ||
      collectPageRules().some(rule => rule.enabled);
    if (turningOn && !confirm("تنبيه: ستفعّل الصيانة وقد يتوقف الموقع أو صفحات منه عن المستخدمين. هل أنت متأكد؟")) return;
    saveButton.disabled = true;
    saveButton.textContent = "جارٍ حفظ الإعدادات…";
    try {
      const siteStarts = toIso($("site-start").value);
      const siteEnds = toIso($("site-end").value);
      const serverStarts = toIso($("server-start").value);
      const serverEnds = toIso($("server-end").value);
      const pageRules = collectPageRules();

      validateWindows([
        ["الموقع", $("site-start").value, $("site-end").value],
        ["الخادم", $("server-start").value, $("server-end").value],
        ...pageRules.map(rule => [rule.path, rule.startsAt, rule.endsAt])
      ]);

      const result = await api("/api/admin/maintenance", {
        method: "PUT",
        body: JSON.stringify({
          siteEnabled: $("site-enabled").checked,
          siteStartsAt: siteStarts,
          siteEndsAt: siteEnds,
          siteTitle: $("site-title").value.trim(),
          siteMessage: $("site-message").value.trim(),
          serverPaused: $("server-paused").checked,
          serverStartsAt: serverStarts,
          serverEndsAt: serverEnds,
          pageRules
        })
      });
      if (!result.success) throw new Error(result.message || "تعذر حفظ الإعدادات.");
      savedSettings = result.settings || {};
      renderOverview(savedSettings);
      showToast("تم حفظ إعدادات الصيانة وتطبيقها على الخادم.");
    } catch (error) {
      console.error("MAINTENANCE SAVE ERROR:", error);
      showToast(error.message || "تعذر حفظ الإعدادات.", true);
    } finally {
      saveButton.disabled = !settingsLoaded;
      saveButton.innerHTML = 'حفظ وتطبيق الإعدادات <span>↗</span>';
    }
  }

  function formatQueueDate(value) {
    if (!value) return "غير محدد";
    const date = new Date(value);
    return Number.isFinite(date.getTime())
      ? new Intl.DateTimeFormat("ar-MA", { dateStyle:"medium", timeStyle:"short" }).format(date)
      : "غير محدد";
  }

  function queueStatusText(status) {
    return ({
      scheduled:"بانتظار موعد الإرسال",
      sending:"جارٍ الإرسال",
      sent:"تم الإرسال",
      failed:"فشل الإرسال",
      cancelled:"تم الإلغاء"
    })[String(status||"")] || "حالة غير معروفة";
  }

  function renderNoticeQueue(rows) {
    queueContainer.replaceChildren();
    if (!rows.length) {
      const empty=document.createElement("div");
      empty.className="loading-panel";
      empty.textContent="لا توجد إشعارات صيانة محفوظة حالياً.";
      queueContainer.appendChild(empty);
      return;
    }
    const fragment=document.createDocumentFragment();
    rows.forEach(item=>{
      const row=document.createElement("article");
      row.className="maintenance-queue-item";
      const target=item.target_type==="page"
        ?(pages.find(page=>page.path===item.target_page)?.label||item.target_page)
        :"الموقع بالكامل";
      const details=document.createElement("div");
      details.className="queue-item-main";
      const title=document.createElement("strong");
      title.textContent=item.title||"صيانة مجدولة";
      const meta=document.createElement("small");
      meta.textContent=target+" · موعد الإرسال: "+formatQueueDate(item.scheduled_at);
      const message=document.createElement("p");
      message.textContent=item.message||"";
      details.append(title,meta,message);

      const state=document.createElement("span");
      state.className="queue-status "+String(item.status||"");
      state.textContent=queueStatusText(item.status);

      const metrics=document.createElement("small");
      metrics.className="queue-item-metrics";
      metrics.textContent="المستلمون: "+Number(item.recipients_count||0).toLocaleString("ar")+
        " · الإشعارات الداخلية: "+Number(item.inserted_count||0).toLocaleString("ar")+
        " · تنبيهات الهاتف: "+Number(item.push_sent||0).toLocaleString("ar");
      const actions=document.createElement("div");
      actions.className="queue-item-actions";
      if(item.status==="scheduled"){
        const cancel=document.createElement("button");
        cancel.type="button";cancel.textContent="إلغاء الجدولة";
        cancel.addEventListener("click",()=>cancelScheduledNotice(item.id,cancel));
        actions.appendChild(cancel);
      }else if(item.status==="failed"){
        const retry=document.createElement("button");
        retry.type="button";retry.textContent="إعادة المحاولة";
        retry.addEventListener("click",()=>retryScheduledNotice(item.id,retry));
        actions.appendChild(retry);
      }
      if(item.error_message){
        const error=document.createElement("small");
        error.className="queue-item-error";
        error.textContent="تفاصيل: "+item.error_message;
        details.appendChild(error);
      }
      const side=document.createElement("div");
      side.className="queue-item-side";
      side.append(state,metrics,actions);
      row.append(details,side);
      fragment.appendChild(row);
    });
    queueContainer.appendChild(fragment);
  }

  async function loadNoticeQueue() {
    const button=$("refresh-notice-queue");
    if(button){button.disabled=true;button.textContent="جارٍ التحديث…";}
    try{
      const result=await api("/api/admin/maintenance/notices");
      renderNoticeQueue(Array.isArray(result.notices)?result.notices:[]);
    }catch(error){
      queueContainer.innerHTML='<div class="queue-error">'+String(error.message||"تعذر تحميل السجل.")+'</div>';
    }finally{
      if(button){button.disabled=false;button.textContent="↻ تحديث السجل";}
    }
  }

  async function cancelScheduledNotice(id,button){
    button.disabled=true;
    try{
      await api("/api/admin/maintenance/notices/"+encodeURIComponent(id)+"/cancel",{method:"PATCH",body:"{}"});
      showToast("تم إلغاء إشعار الصيانة المجدول.");
      await loadNoticeQueue();
    }catch(error){showToast(error.message||"تعذر إلغاء الإشعار.",true);button.disabled=false;}
  }

  async function retryScheduledNotice(id,button){
    button.disabled=true;
    try{
      await api("/api/admin/maintenance/notices/"+encodeURIComponent(id)+"/retry",{method:"POST",body:"{}"});
      showToast("أُعيدت جدولة الإشعار الفاشل.");
      await loadNoticeQueue();
    }catch(error){showToast(error.message||"تعذر إعادة المحاولة.",true);button.disabled=false;}
  }

  async function submitNotice(sendNow=false,event=null) {
    if(event)event.preventDefault();
    if(!sendNow&&!$("maintenance-notice-form").reportValidity())return;
    sendButton.disabled=true;
    sendNowButton.disabled=true;
    sendButton.textContent=sendNow?"جارٍ الإرسال...":"جارٍ حفظ الجدولة...";
    sendNowButton.textContent="جارٍ التنفيذ...";
    setResult("");

    try{
      const startsText=$("notice-start").value;
      const endsText=$("notice-end").value;
      validateWindows([["الإشعار",startsText,endsText]]);
      const targetType=noticeTargetType.value==="page"?"page":"all";
      const scheduledAt=sendNow?new Date().toISOString():toIso($("notice-scheduled").value);
      if(!scheduledAt)throw new Error("حدد وقت إرسال الإشعار.");
      const payload={
        targetType,
        targetPage:targetType==="page"?noticeTargetPage.value:"",
        title:$("notice-title").value.trim(),
        message:$("notice-message").value.trim(),
        scheduledAt,
        maintenanceStartsAt:toIso(startsText),
        maintenanceEndsAt:toIso(endsText),
        sendPush:$("notice-push").checked
      };
      if(!payload.title||!payload.message)throw new Error("عنوان الإشعار ونصه مطلوبان.");
      await api("/api/admin/maintenance/notices",{method:"POST",body:JSON.stringify(payload)});
      const resultText=sendNow
        ?"أُضيف الإشعار إلى قائمة الإرسال الفوري؛ سيعالجه المجدول في الدورة القادمة."
        :"تم حفظ إشعار الصيانة وسيُرسل تلقائياً في الموعد المحدد.";
      setResult(resultText);
      showToast(sendNow?"تمت إضافة الإشعار للإرسال.":"تمت جدولة إشعار الصيانة.");
      await loadNoticeQueue();
    }catch(error){
      console.error("MAINTENANCE NOTICE SCHEDULE ERROR:",error);
      setResult(error.message||"تعذر حفظ إشعار الصيانة.",true);
      showToast(error.message||"تعذر جدولة الإشعار.",true);
    }finally{
      sendButton.disabled=false;
      sendNowButton.disabled=false;
      sendButton.innerHTML='جدولة الإشعار <span>↗</span>';
      sendNowButton.innerHTML='إرسال الآن <span>↗</span>';
    }
  }

  try {
    session = await requireOwnerSession();
    if (!session) return;
    $("refresh-maintenance").addEventListener("click", loadSettings);
    saveButton.addEventListener("click", saveSettings);
    $("maintenance-notice-form").addEventListener("submit", event=>submitNotice(false,event));
    sendNowButton.addEventListener("click",()=>submitNotice(true));
    $("refresh-notice-queue").addEventListener("click",loadNoticeQueue);
    noticeTargetType.addEventListener("change", fillNoticePageChoices);
    $("notice-scheduled").value=localDateTime(new Date(Date.now()+5*60000).toISOString());
    await loadSettings();
    await loadNoticeQueue();
  } catch (error) {
    console.error("MAINTENANCE ADMIN INIT ERROR:", error);
    showToast(error.message || "تعذر تشغيل مركز الصيانة.", true);
  }
});
