import { supabase } from "./supabase.js";

document.addEventListener("DOMContentLoaded", async () => {
  const $ = selector => document.querySelector(selector);
  const feed = $("#supportMessages");
  const form = $("#supportComposer");
  const input = $("#supportMessage");
  const fileInput = $("#supportFiles");
  const sendButton = $("#supportSend");
  const preview = $("#attachmentPreview");
  const notice = $("#supportNotice");
  const imageViewer = $("#imageViewer");
  const viewerImage = $("#viewerImage");
  const viewerCaption = $("#viewerCaption");
  let session = null;
  let conversation = null;
  let messages = [];
  let pendingFiles = [];
  let refreshTimer = null;
  let realtimeChannel = null;
  let busy = false;
  let aiTyping = false;

  function toast(message){
    notice.textContent = String(message || "");
    notice.classList.add("show");
    clearTimeout(toast.timer);
    toast.timer = setTimeout(()=>notice.classList.remove("show"),2800);
  }
  function bytes(value){
    const size = Number(value || 0);
    if(size < 1024) return size + " B";
    if(size < 1024*1024) return (size/1024).toFixed(1) + " KB";
    return (size/(1024*1024)).toFixed(1) + " MB";
  }
  function escapeLabel(value){
    return String(value || "").replace(/[<>]/g,"");
  }
  async function token(){
    if(!session){
      const result = await supabase.auth.getSession();
      session = result.data && result.data.session ? result.data.session : null;
    }
    return session && session.access_token ? session.access_token : "";
  }
  async function api(url,options){
    const accessToken = await token();
    const headers = Object.assign({},(options && options.headers) || {});
    if(accessToken) headers.Authorization = "Bearer " + accessToken;
    if(options && options.body && !(options.body instanceof FormData)) headers["Content-Type"] = "application/json";
    const response = await fetch(url,Object.assign({cache:"no-store"},options || {},{headers}));
    const data = await response.json().catch(()=>({}));
    if(!response.ok) throw new Error(data.message || "تعذر تنفيذ الطلب");
    return data;
  }
  function openImage(url,name){
    if(!url) return;
    viewerImage.src = url;
    viewerCaption.textContent = name || "مرفق من المحادثة";
    imageViewer.classList.add("open");
    imageViewer.setAttribute("aria-hidden","false");
    document.body.style.overflow = "hidden";
  }
  function closeImage(){
    imageViewer.classList.remove("open");
    imageViewer.setAttribute("aria-hidden","true");
    viewerImage.removeAttribute("src");
    document.body.style.overflow = "";
  }
  $("#closeImageViewer").addEventListener("click",closeImage);
  imageViewer.addEventListener("click",event=>{if(event.target === imageViewer) closeImage();});
  document.addEventListener("keydown",event=>{if(event.key === "Escape") closeImage();});

  function render(){
    feed.replaceChildren();
    if(!messages.length){
      const empty = document.createElement("div");
      empty.className = "empty-thread";
      const icon = document.createElement("div");
      icon.className = "empty-thread-icon";
      const iconName = document.createElement("span");
      iconName.className = "material-icons-round";
      iconName.textContent = "mark_chat_unread";
      icon.appendChild(iconName);
      const title = document.createElement("strong");
      title.textContent = "المحادثة تبدأ من هنا";
      const description = document.createElement("p");
      description.textContent = "أرسل تفاصيل المشكلة أو الفكرة وأرفق صورة، وسيرشدك مساعد WallpaperHub الذكي هنا مباشرة.";
      empty.append(icon,title,description);
      feed.appendChild(empty);
      if(aiTyping){
        const typing = document.createElement("article");
        typing.className = "message-row assistant ai-typing";
        const bubble = document.createElement("div");
        bubble.className = "message-bubble";
        bubble.textContent = "يكتب لك مساعد WallpaperHub الذكي…";
        typing.appendChild(bubble);
        feed.appendChild(typing);
      }
      return;
    }
    messages.forEach(message=>{
      const role = String(message.sender_role || "user");
      const mine = role === "user" && String(message.sender_id) === String(session.user.id);
      const row = document.createElement("article");
      row.className = "message-row" + (mine ? " mine" : role === "assistant" ? " assistant" : "");
      const meta = document.createElement("div");
      meta.className = "message-meta";
      const sender = document.createElement("strong");
      sender.textContent = mine ? "أنت" : role === "assistant" ? "مساعد WallpaperHub الذكي" : role === "owner" ? "مالك الموقع" : "عضو";
      const date = document.createElement("span");
      date.textContent = message.created_at ? new Date(message.created_at).toLocaleString("ar-MA",{dateStyle:"medium",timeStyle:"short"}) : "";
      meta.append(sender,date);
      const bubble = document.createElement("div");
      bubble.className = "message-bubble";
      bubble.textContent = message.ai_reply_status === "generating" ? "أراجع رسالتك الآن وأجهّز لك التوجيه المناسب…" : (message.message || (message.attachments && message.attachments.length ? "تم إرفاق ملفات." : ""));
      row.append(meta,bubble);
      if(Array.isArray(message.attachments) && message.attachments.length){
        const attachments = document.createElement("div");
        attachments.className = "message-attachments";
        message.attachments.forEach(file=>{
          if(file.fileType && file.fileType.startsWith("image/")){
            const button = document.createElement("button");
            button.type = "button";
            button.className = "message-image-open";
            button.setAttribute("aria-label","فتح الصورة " + escapeLabel(file.fileName));
            const image = document.createElement("img");
            image.src = file.url || "";
            image.alt = escapeLabel(file.fileName);
            image.loading = "lazy";
            button.appendChild(image);
            button.addEventListener("click",()=>openImage(file.url,file.fileName));
            attachments.appendChild(button);
          }else{
            const link = document.createElement("a");
            link.className = "message-file-open";
            link.href = file.url || "#";
            link.target = "_blank";
            link.rel = "noopener noreferrer";
            const icon = document.createElement("span");
            icon.className = "material-icons-round";
            icon.textContent = file.fileType === "application/pdf" ? "picture_as_pdf" : "description";
            const label = document.createElement("span");
            label.textContent = escapeLabel(file.fileName) + " · " + bytes(file.fileSize);
            link.append(icon,label);
            attachments.appendChild(link);
          }
        });
        row.appendChild(attachments);
      }
      const time = document.createElement("div");
      time.className = "message-time";
      time.textContent = "";
      row.appendChild(time);
      feed.appendChild(row);
    });
    if(aiTyping && !messages.some(message => message.sender_role === "assistant" && message.ai_reply_status === "generating")){
      const typing = document.createElement("article");
      typing.className = "message-row assistant ai-typing";
      const meta = document.createElement("div");
      meta.className = "message-meta";
      const sender = document.createElement("strong");
      sender.textContent = "مساعد WallpaperHub الذكي";
      meta.appendChild(sender);
      const bubble = document.createElement("div");
      bubble.className = "message-bubble";
      bubble.textContent = "يكتب لك رداً الآن…";
      typing.append(meta,bubble);
      feed.appendChild(typing);
    }
    feed.scrollTop = feed.scrollHeight;
  }
  function paintFiles(){
    preview.replaceChildren();
    preview.hidden = pendingFiles.length === 0;
    pendingFiles.forEach((file,index)=>{
      const chip = document.createElement("div");
      chip.className = file.type.startsWith("image/") ? "preview-chip" : "preview-file";
      if(file.type.startsWith("image/")){
        const image = document.createElement("img");
        image.src = URL.createObjectURL(file);
        image.alt = file.name;
        chip.appendChild(image);
      }else{
        const icon = document.createElement("span");
        icon.className = "material-icons-round";
        icon.textContent = file.type === "application/pdf" ? "picture_as_pdf" : "description";
        const label = document.createElement("span");
        label.textContent = file.name;
        chip.append(icon,label);
      }
      const remove = document.createElement("button");
      remove.type = "button";
      remove.title = "إزالة الملف";
      const removeIcon = document.createElement("span");
      removeIcon.className = "material-icons-round";
      removeIcon.textContent = "close";
      remove.appendChild(removeIcon);
      remove.addEventListener("click",()=>{
        pendingFiles.splice(index,1);
        paintFiles();
      });
      chip.appendChild(remove);
      preview.appendChild(chip);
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
    const combined = pendingFiles.concat(incoming);
    let total = 0;
    combined.forEach(file=>{
      if(!allowed.has(file.type)) throw new Error("نوع الملف غير مدعوم. اختر صورة أو PDF أو TXT.");
      if(file.size > 4*1024*1024) throw new Error("حجم الملف الواحد يجب ألا يتجاوز 4MB.");
      total += file.size;
    });
    if(total > 12*1024*1024) throw new Error("إجمالي حجم المرفقات يجب ألا يتجاوز 12MB.");
  }
  fileInput.addEventListener("change",()=>{
    const incoming = Array.from(fileInput.files || []);
    try{
      validateFiles(incoming);
      pendingFiles.push(...incoming);
      paintFiles();
    }catch(error){toast(error.message);}
    fileInput.value = "";
  });
  input.addEventListener("input",()=>$("#messageCounter").textContent = input.value.length + " / 3000");

  async function loadMessages(){
    const data = await api("/api/community/appeals");
    if(data.isOwner){
      location.replace("/admin/contact-inbox.html");
      return;
    }
    messages = data.messages || [];
    conversation = data.conversation || null;
    const status = conversation && conversation.status ? conversation.status : "open";
    const statusLabel = status === "resolved" ? "تم حل الطلب" : (status === "waiting_user" ? "بانتظار ردك" : "مفتوحة");
    $("#supportStatus").textContent = statusLabel;
    $("#threadSubtitle").textContent = conversation ? "موضوع: " + (conversation.subject || "طلب دعم") : "رسائلك لا يراها إلا أنت وفريق الإدارة";
    if(conversation){
      $("#supportIntro").hidden = true;
    }
    render();
  }
  function requestAiReply(messageId){
    if(!messageId) return;
    aiTyping = true;
    render();
    api("/api/community/appeals/ai-reply",{
      method:"POST",
      body:JSON.stringify({messageId})
    }).then(async()=>{
      await loadMessages();
    }).catch(error=>{
      toast(error.message || "وصلت رسالتك، لكن المساعد غير متاح الآن. سيتابع المالك المحادثة.");
    }).finally(()=>{
      aiTyping = false;
      loadMessages().catch(()=>render());
    });
  }

  async function markContactRead(){
    try{
      const result = await api("/api/section-badges/contact/read",{method:"PATCH"});
      if(result.success && typeof window.refreshWallpaperHubSectionBadges === "function") window.refreshWallpaperHubSectionBadges();
    }catch(error){console.warn("CONTACT READ STATE:",error.message || error);}
  }

  form.addEventListener("submit",async event=>{
    event.preventDefault();
    if(busy) return;
    const message = input.value.trim();
    if(!message && !pendingFiles.length){toast("اكتب رسالة أو أرفق صورة توضح المشكلة.");return;}
    busy = true;
    sendButton.disabled = true;
    sendButton.querySelector("span:last-child").textContent = "جارٍ الإرسال";
    try{
      const attachments = [];
      for(const file of pendingFiles){
        attachments.push({name:file.name,dataUrl:await readAsDataUrl(file)});
      }
      const payload = {
        message,
        attachments,
        category:$("#supportCategory").value,
        subject:$("#supportSubject").value.trim()
      };
      const result = await api("/api/community/appeals",{
        method:"POST",body:JSON.stringify(payload)
      });
      if(result.message) messages.push(result.message);
      const sentMessageId = result.message && result.message.id;
      input.value = "";
      $("#messageCounter").textContent = "0 / 3000";
      pendingFiles = [];
      paintFiles();
      if(!conversation) $("#supportIntro").hidden = true;
      render();
      toast("وصلت رسالتك. مساعد WallpaperHub الذكي سيرشدك الآن.");
      await loadMessages();
      requestAiReply(sentMessageId);
    }catch(error){toast(error.message || "تعذر إرسال الرسالة.");}
    finally{
      busy = false;
      sendButton.disabled = false;
      sendButton.querySelector("span:last-child").textContent = "إرسال الرسالة";
    }
  });

  $("#refreshSupport").addEventListener("click",async()=>{
    try{await loadMessages();await markContactRead();toast("تم تحديث المحادثة");}
    catch(error){toast(error.message);}
  });

  try{
    const auth = await supabase.auth.getSession();
    session = auth.data && auth.data.session ? auth.data.session : null;
    if(!session){
      $("#supportStatus").textContent = "يلزم تسجيل الدخول";
      feed.replaceChildren();
      const box = document.createElement("div");
      box.className = "auth-required";
      const title = document.createElement("strong");
      title.textContent = "سجّل الدخول لفتح محادثة الدعم";
      const text = document.createElement("p");
      text.textContent = "المحادثات والمرفقات محفوظة بشكل خاص داخل حسابك.";
      const link = document.createElement("a");
      link.href = "/profile.html";
      link.textContent = "الذهاب إلى تسجيل الدخول";
      box.append(title,text,link);
      feed.appendChild(box);
      form.hidden = true;
      $("#supportIntro").hidden = true;
      return;
    }
    await loadMessages();
    await markContactRead();
    realtimeChannel = supabase.channel("support-user-" + session.user.id)
      .on("postgres_changes",{
        event:"INSERT",schema:"public",table:"community_appeal_messages",
        filter:"conversation_user_id=eq." + session.user.id
      },()=>loadMessages().catch(()=>{}))
      .subscribe();
    refreshTimer = setInterval(()=>{
      if(document.visibilityState === "visible") loadMessages().catch(()=>{});
    },12000);
    document.addEventListener("visibilitychange",()=>{
      if(document.visibilityState === "visible"){loadMessages().catch(()=>{});markContactRead();}
    });
  }catch(error){
    $("#supportStatus").textContent = "تعذر الاتصال";
    toast(error.message || "تعذر تحميل الدعم.");
  }
  window.addEventListener("beforeunload",()=>{
    if(refreshTimer) clearInterval(refreshTimer);
    if(realtimeChannel) supabase.removeChannel(realtimeChannel);
  });
});