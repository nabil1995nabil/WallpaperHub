import { supabase } from "../supabase.js";

document.addEventListener("DOMContentLoaded",async()=>{
  const $ = selector => document.querySelector(selector);
  const queue = $("#conversationQueue");
  const feed = $("#adminMessages");
  const composer = $("#adminComposer");
  const replyInput = $("#adminReply");
  const filesInput = $("#adminFiles");
  const filePreview = $("#adminAttachmentPreview");
  const aiButton = $("#generateAiDraft");
  const sendButton = $("#sendAdminReply");
  const toastBox = $("#inboxToast");
  const viewer = $("#adminImageViewer");
  const viewerImage = $("#adminViewerImage");
  const viewerCaption = $("#adminViewerCaption");
  let session = null;
  let conversations = [];
  let active = null;
  let messages = [];
  let pendingFiles = [];
  let filter = "all";
  let queueTimer = null;
  let threadTimer = null;
  let queueChannel = null;
  let threadChannel = null;
  let sending = false;
  let loadingAi = false;

  function toast(message){
    toastBox.textContent = String(message || "");
    toastBox.classList.add("show");
    clearTimeout(toast.timer);
    toast.timer = setTimeout(()=>toastBox.classList.remove("show"),2800);
  }
  function bytes(value){
    const size = Number(value || 0);
    if(size < 1024) return size + " B";
    if(size < 1024*1024) return (size/1024).toFixed(1) + " KB";
    return (size/(1024*1024)).toFixed(1) + " MB";
  }
  function labelCategory(value){
    const labels = {technical:"مشكلة تقنية",account:"الحساب وتسجيل الدخول",wallpaper:"الخلفيات والتحميل",idea:"اقتراح أو فكرة",report:"إبلاغ عن محتوى",general:"استفسار عام",other:"موضوع آخر"};
    return labels[value] || "استفسار عام";
  }
  function statusLabel(value){
    const labels = {open:"مفتوحة",waiting_user:"بانتظار العضو",resolved:"تم حلها"};
    return labels[value] || "مفتوحة";
  }
  function dateLabel(value){
    if(!value) return "—";
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString("ar-MA",{dateStyle:"medium",timeStyle:"short"});
  }
  async function getToken(){
    if(!session){
      const auth = await supabase.auth.getSession();
      session = auth.data && auth.data.session ? auth.data.session : null;
    }
    return session && session.access_token ? session.access_token : "";
  }
  async function api(url,options){
    const accessToken = await getToken();
    const headers = Object.assign({},(options && options.headers) || {});
    if(accessToken) headers.Authorization = "Bearer " + accessToken;
    if(options && options.body && !(options.body instanceof FormData)) headers["Content-Type"] = "application/json";
    const response = await fetch(url,Object.assign({cache:"no-store"},options || {},{headers}));
    const data = await response.json().catch(()=>({}));
    if(!response.ok) throw new Error(data.message || "تعذر تنفيذ الطلب");
    return data;
  }
  function initials(name){
    const value = String(name || "WH").trim();
    return value.slice(0,2).toUpperCase();
  }
  function avatarElement(target,conversation){
    target.replaceChildren();
    if(conversation && conversation.avatar_url){
      const image = document.createElement("img");
      image.src = conversation.avatar_url;
      image.alt = "";
      image.onerror = ()=>{target.textContent = initials(conversation.full_name);};
      target.appendChild(image);
    }else target.textContent = initials(conversation && conversation.full_name);
  }
  function filteredConversations(){
    const query = $("#queueSearch").value.trim().toLowerCase();
    return conversations.filter(item=>{
      if(filter === "unread" && !item.owner_unread) return false;
      if(["open","waiting_user","resolved"].includes(filter) && item.status !== filter) return false;
      if(!query) return true;
      const haystack = [item.full_name,item.username,item.subject,item.last_message_preview,item.user_id].join(" ").toLowerCase();
      return haystack.includes(query);
    });
  }
  function renderQueue(){
    queue.replaceChildren();
    const rows = filteredConversations();
    $("#totalThreads").textContent = String(conversations.length);
    $("#unreadThreads").textContent = String(conversations.filter(item=>item.owner_unread).length);
    if(!rows.length){
      const empty = document.createElement("div");
      empty.className = "queue-empty";
      const icon = document.createElement("span");
      icon.className = "material-icons-round";
      icon.textContent = "inbox";
      const label = document.createElement("span");
      label.textContent = conversations.length ? "لا توجد محادثات مطابقة" : "لا توجد محادثات حتى الآن";
      empty.append(icon,label);
      queue.appendChild(empty);
      return;
    }
    rows.forEach(item=>{
      const button = document.createElement("button");
      button.type = "button";
      button.className = "queue-item" + (active && active.user_id === item.user_id ? " active" : "");
      const avatar = document.createElement("div");
      avatar.className = "queue-avatar";
      avatarElement(avatar,item);
      const copy = document.createElement("div");
      copy.className = "queue-item-copy";
      const top = document.createElement("div");
      top.className = "queue-item-top";
      const name = document.createElement("strong");
      name.textContent = item.full_name || "عضو";
      const category = document.createElement("small");
      category.textContent = labelCategory(item.category);
      top.append(name,category);
      const preview = document.createElement("p");
      preview.textContent = item.last_message_preview || item.subject || "محادثة جديدة";
      copy.append(top,preview);
      const side = document.createElement("div");
      side.className = "queue-item-side";
      const time = document.createElement("time");
      time.textContent = item.last_message_at ? new Date(item.last_message_at).toLocaleTimeString("ar-MA",{hour:"2-digit",minute:"2-digit"}) : "";
      side.appendChild(time);
      if(item.owner_unread){
        const dot = document.createElement("span");
        dot.className = "unread-dot";
        side.appendChild(dot);
      }
      button.append(avatar,copy,side);
      button.addEventListener("click",()=>openConversation(item.user_id));
      queue.appendChild(button);
    });
  }
  function updateDetails(){
    const visible = Boolean(active);
    $("#detailsEmpty").hidden = visible;
    $("#detailsContent").hidden = !visible;
    $("#noConversation").hidden = visible;
    $("#activeConversation").hidden = !visible;
    if(!active) return;
    avatarElement($("#detailsAvatar"),active);
    $("#detailsName").textContent = active.full_name || "عضو";
    $("#detailsUid").textContent = "UID: " + active.user_id;
    $("#detailsCategory").textContent = labelCategory(active.category);
    $("#detailsCreated").textContent = dateLabel(active.created_at);
    $("#detailsUpdated").textContent = dateLabel(active.last_message_at || active.updated_at);
    $("#conversationStatus").value = active.status || "open";
    $("#conversationPriority").value = active.priority || "normal";
    $("#activeName").textContent = active.full_name || "عضو";
    $("#activeUsername").textContent = active.username ? "@" + active.username : "محادثة خاصة";
    $("#activeSubject").textContent = active.subject || "طلب دعم";
    $("#activeCategory").textContent = labelCategory(active.category);
    const badge = $("#activeStatusBadge");
    badge.className = "status-badge " + (active.status || "open");
    badge.textContent = statusLabel(active.status);
    avatarElement($("#activeAvatar"),active);
  }
  function openImage(url,name){
    if(!url) return;
    viewerImage.src = url;
    viewerCaption.textContent = name || "صورة مرفقة";
    viewer.classList.add("open");
    viewer.setAttribute("aria-hidden","false");
    document.body.style.overflow = "hidden";
  }
  function closeImage(){
    viewer.classList.remove("open");
    viewer.setAttribute("aria-hidden","true");
    viewerImage.removeAttribute("src");
    document.body.style.overflow = "";
  }
  $("#closeAdminImage").addEventListener("click",closeImage);
  viewer.addEventListener("click",event=>{if(event.target === viewer) closeImage();});
  document.addEventListener("keydown",event=>{if(event.key === "Escape") closeImage();});

  function renderMessages(){
    feed.replaceChildren();
    if(!messages.length){
      const empty = document.createElement("div");
      empty.className = "admin-empty-thread";
      empty.textContent = "لم يرسل العضو رسالة بعد. يمكنك بدء المحادثة بالرد عليه.";
      feed.appendChild(empty);
      return;
    }
    messages.forEach(message=>{
      const mine = String(message.sender_id) === String(session.user.id);
      const row = document.createElement("article");
      row.className = "admin-message" + (mine ? " mine" : "");
      const meta = document.createElement("div");
      meta.className = "admin-message-meta";
      const sender = document.createElement("strong");
      sender.textContent = mine ? "أنت · الإدارة" : "العضو";
      const date = document.createElement("span");
      date.textContent = dateLabel(message.created_at);
      meta.append(sender,date);
      const bubble = document.createElement("div");
      bubble.className = "admin-message-bubble";
      bubble.textContent = message.message || (message.attachments && message.attachments.length ? "تم إرفاق ملفات." : "");
      row.append(meta,bubble);
      if(Array.isArray(message.attachments) && message.attachments.length){
        const attachments = document.createElement("div");
        attachments.className = "admin-attachments";
        message.attachments.forEach(file=>{
          if(file.fileType && file.fileType.startsWith("image/")){
            const button = document.createElement("button");
            button.type = "button";
            button.className = "admin-thumb";
            const image = document.createElement("img");
            image.src = file.url || "";
            image.alt = file.fileName || "صورة مرفقة";
            image.loading = "lazy";
            button.appendChild(image);
            button.addEventListener("click",()=>openImage(file.url,file.fileName));
            attachments.appendChild(button);
          }else{
            const link = document.createElement("a");
            link.className = "admin-file-link";
            link.href = file.url || "#";
            link.target = "_blank";
            link.rel = "noopener noreferrer";
            const icon = document.createElement("span");
            icon.className = "material-icons-round";
            icon.textContent = file.fileType === "application/pdf" ? "picture_as_pdf" : "description";
            const label = document.createElement("span");
            label.textContent = String(file.fileName || "مرفق") + " · " + bytes(file.fileSize);
            link.append(icon,label);
            attachments.appendChild(link);
          }
        });
        row.appendChild(attachments);
      }
      feed.appendChild(row);
    });
    feed.scrollTop = feed.scrollHeight;
  }
  async function loadQueue(){
    const data = await api("/api/admin/contact-support");
    conversations = data.conversations || [];
    if(active){
      const refreshed = conversations.find(item=>item.user_id === active.user_id);
      if(refreshed) active = refreshed;
      else active = null;
    }
    renderQueue();
    updateDetails();
    if(!active && conversations.length) await openConversation(conversations[0].user_id,false);
  }
  async function loadThread(){
    if(!active) return;
    const userId = active.user_id;
    const data = await api("/api/community/appeals?user=" + encodeURIComponent(userId));
    messages = data.messages || [];
    if(data.conversation) active = Object.assign({},active,data.conversation);
    renderMessages();
    updateDetails();
  }
  async function openConversation(userId,subscribe){
    const item = conversations.find(row=>row.user_id === userId);
    if(!item) return;
    active = item;
    messages = [];
    renderQueue();
    updateDetails();
    feed.replaceChildren();
    const loading = document.createElement("div");
    loading.className = "admin-empty-thread";
    loading.textContent = "جارٍ تحميل المحادثة…";
    feed.appendChild(loading);
    try{
      await loadThread();
      await loadQueue();
    }catch(error){toast(error.message);}
    if(threadChannel){await supabase.removeChannel(threadChannel);threadChannel = null;}
    if(subscribe !== false){
      threadChannel = supabase.channel("support-admin-" + userId)
        .on("postgres_changes",{
          event:"INSERT",schema:"public",table:"community_appeal_messages",
          filter:"conversation_user_id=eq." + userId
        },()=>loadThread().catch(()=>{}))
        .subscribe();
    }
  }
  function paintPendingFiles(){
    filePreview.replaceChildren();
    filePreview.hidden = pendingFiles.length === 0;
    pendingFiles.forEach((file,index)=>{
      const item = document.createElement("div");
      item.className = file.type.startsWith("image/") ? "admin-preview-item" : "admin-preview-file";
      if(file.type.startsWith("image/")){
        const image = document.createElement("img");
        image.src = URL.createObjectURL(file);
        image.alt = file.name;
        item.appendChild(image);
      }else{
        const icon = document.createElement("span");
        icon.className = "material-icons-round";
        icon.textContent = file.type === "application/pdf" ? "picture_as_pdf" : "description";
        const label = document.createElement("span");
        label.textContent = file.name;
        item.append(icon,label);
      }
      const remove = document.createElement("button");
      remove.type = "button";
      const icon = document.createElement("span");
      icon.className = "material-icons-round";
      icon.textContent = "close";
      remove.appendChild(icon);
      remove.addEventListener("click",()=>{
        pendingFiles.splice(index,1);
        paintPendingFiles();
      });
      item.appendChild(remove);
      filePreview.appendChild(item);
    });
  }
  function readAsDataUrl(file){
    return new Promise((resolve,reject)=>{
      const reader = new FileReader();
      reader.onload = ()=>resolve(String(reader.result || ""));
      reader.onerror = ()=>reject(new Error("تعذر قراءة الملف " + file.name));
      reader.readAsDataURL(file);
    });
  }
  function validateFiles(incoming){
    const allowed = new Set(["image/jpeg","image/png","image/webp","image/gif","application/pdf","text/plain"]);
    if(pendingFiles.length + incoming.length > 4) throw new Error("يمكنك إرفاق 4 ملفات كحد أقصى.");
    let total = 0;
    pendingFiles.concat(incoming).forEach(file=>{
      if(!allowed.has(file.type)) throw new Error("نوع الملف غير مدعوم.");
      if(file.size > 4*1024*1024) throw new Error("حجم الملف الواحد يجب ألا يتجاوز 4MB.");
      total += file.size;
    });
    if(total > 12*1024*1024) throw new Error("إجمالي المرفقات يجب ألا يتجاوز 12MB.");
  }
  filesInput.addEventListener("change",()=>{
    const incoming = Array.from(filesInput.files || []);
    try{validateFiles(incoming);pendingFiles.push(...incoming);paintPendingFiles();}
    catch(error){toast(error.message);}
    filesInput.value = "";
  });
  composer.addEventListener("submit",async event=>{
    event.preventDefault();
    if(!active || sending) return;
    const message = replyInput.value.trim();
    if(!message && !pendingFiles.length){toast("اكتب الرد أو أرفق ملفاً.");return;}
    sending = true;
    sendButton.disabled = true;
    try{
      const attachments = [];
      for(const file of pendingFiles) attachments.push({name:file.name,dataUrl:await readAsDataUrl(file)});
      const data = await api("/api/community/appeals",{
        method:"POST",
        body:JSON.stringify({conversationUserId:active.user_id,message,attachments})
      });
      if(data.message) messages.push(data.message);
      replyInput.value = "";
      pendingFiles = [];
      paintPendingFiles();
      renderMessages();
      toast("تم إرسال الرد إلى العضو.");
      await loadQueue();
      await loadThread();
    }catch(error){toast(error.message);}
    finally{sending = false;sendButton.disabled = false;}
  });
  async function updateConversation(field,value){
    if(!active) return;
    const payload = {};
    payload[field] = value;
    try{
      await api("/api/admin/contact-support/" + encodeURIComponent(active.user_id),{
        method:"PATCH",body:JSON.stringify(payload)
      });
      active[field] = value;
      conversations = conversations.map(item=>item.user_id === active.user_id ? Object.assign({},item,payload) : item);
      updateDetails();
      renderQueue();
      toast("تم تحديث بيانات المحادثة.");
    }catch(error){toast(error.message);}
  }
  $("#conversationStatus").addEventListener("change",event=>updateConversation("status",event.target.value));
  $("#conversationPriority").addEventListener("change",event=>updateConversation("priority",event.target.value));
  aiButton.addEventListener("click",async()=>{
    if(!active || loadingAi) return;
    loadingAi = true;
    aiButton.disabled = true;
    aiButton.querySelector("span:last-child").textContent = "يكتب المسودة…";
    try{
      const data = await api("/api/admin/contact-support/" + encodeURIComponent(active.user_id) + "/ai-draft",{method:"POST",body:"{}"});
      replyInput.value = data.draft || "";
      $("#aiDraftInfo").hidden = false;
      $("#aiSummary").textContent = data.summary || "هذه مسودة مقترحة؛ راجعها قبل الإرسال.";
      $("#aiNextStep").textContent = data.next_step || "تأكد من صحة أي تفاصيل أو خطوات قبل الإرسال.";
      replyInput.focus();
      toast("جهّز المساعد مسودة الرد. راجعها قبل الإرسال.");
    }catch(error){toast(error.message);}
    finally{
      loadingAi = false;
      aiButton.disabled = false;
      aiButton.querySelector("span:last-child").textContent = "اقتراح رد";
    }
  });
  $("#refreshQueue").addEventListener("click",()=>loadQueue().then(()=>toast("تم تحديث صندوق الوارد")).catch(error=>toast(error.message)));
  $("#refreshThread").addEventListener("click",()=>loadThread().then(()=>toast("تم تحديث المحادثة")).catch(error=>toast(error.message)));
  $("#queueSearch").addEventListener("input",renderQueue);
  $("#queueFilters").addEventListener("click",event=>{
    const button = event.target.closest("[data-filter]");
    if(!button) return;
    filter = button.dataset.filter;
    $("#queueFilters").querySelectorAll("button").forEach(item=>item.classList.toggle("active",item === button));
    renderQueue();
  });

  try{
    const auth = await supabase.auth.getSession();
    session = auth.data && auth.data.session ? auth.data.session : null;
    if(!session){
      toast("سجّل الدخول بحساب مالك الموقع.");
      setTimeout(()=>location.replace("/admin"),900);
      return;
    }
    await loadQueue();
    queueChannel = supabase.channel("support-admin-inbox")
      .on("postgres_changes",{
        event:"INSERT",schema:"public",table:"community_appeal_messages"
      },()=>loadQueue().catch(()=>{}))
      .subscribe();
    queueTimer = setInterval(()=>{if(document.visibilityState === "visible") loadQueue().catch(()=>{});},20000);
    threadTimer = setInterval(()=>{if(document.visibilityState === "visible" && active) loadThread().catch(()=>{});},15000);
    document.addEventListener("visibilitychange",()=>{
      if(document.visibilityState === "visible"){loadQueue().catch(()=>{});if(active) loadThread().catch(()=>{});}
    });
  }catch(error){toast(error.message || "تعذر فتح صندوق الدعم.");}
  window.addEventListener("beforeunload",()=>{
    if(queueTimer) clearInterval(queueTimer);
    if(threadTimer) clearInterval(threadTimer);
    if(queueChannel) supabase.removeChannel(queueChannel);
    if(threadChannel) supabase.removeChannel(threadChannel);
  });
});