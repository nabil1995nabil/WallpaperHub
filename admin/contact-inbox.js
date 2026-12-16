import { supabase } from "../supabase.js";

document.addEventListener("DOMContentLoaded",async()=>{
  const $ = selector => document.querySelector(selector);
  const picker = $("#conversationSelect");
  const feed = $("#adminMessages");
  const composer = $("#adminComposer");
  const replyInput = $("#adminReply");
  const filesInput = $("#adminFiles");
  const filePreview = $("#adminAttachmentPreview");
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
  let queueTimer = null;
  let threadTimer = null;
  let queueChannel = null;
  let threadChannel = null;
  let sending = false;
  let loadingThread = false;

  function toast(message){
    toastBox.textContent = String(message || "");
    toastBox.classList.add("show");
    clearTimeout(toast.timer);
    toast.timer = setTimeout(()=>toastBox.classList.remove("show"),3000);
  }
  function bytes(value){
    const size=Number(value||0);
    if(size<1024)return size+" B";
    if(size<1024*1024)return (size/1024).toFixed(1)+" KB";
    return (size/(1024*1024)).toFixed(1)+" MB";
  }
  function dateLabel(value){
    if(!value)return "";
    const date=new Date(value);
    return Number.isNaN(date.getTime())?"":date.toLocaleString("ar-MA",{dateStyle:"medium",timeStyle:"short"});
  }
  async function getToken(){
    if(!session){
      const auth=await supabase.auth.getSession();
      session=auth.data&&auth.data.session?auth.data.session:null;
    }
    return session&&session.access_token?session.access_token:"";
  }
  async function api(url,options={}){
    const accessToken=await getToken();
    const headers=Object.assign({},options.headers||{});
    if(accessToken)headers.Authorization="Bearer "+accessToken;
    if(options.body&&!(options.body instanceof FormData))headers["Content-Type"]="application/json";
    const response=await fetch(url,Object.assign({cache:"no-store"},options,{headers}));
    const data=await response.json().catch(()=>({}));
    if(!response.ok)throw new Error(data.message||"تعذر تنفيذ الطلب");
    return data;
  }
  function initials(name){
    const value=String(name||"WH").trim();
    return value.slice(0,2).toUpperCase();
  }
  function setAvatar(target,item){
    target.replaceChildren();
    if(item&&item.avatar_url){
      const image=document.createElement("img");
      image.src=item.avatar_url;
      image.alt="";
      image.onerror=()=>{target.textContent=initials(item.full_name);};
      target.appendChild(image);
    }else target.textContent=initials(item&&item.full_name);
  }
  function showEmpty(title,description){
    feed.replaceChildren();
    const box=document.createElement("div");
    box.className="empty-state";
    const icon=document.createElement("span");
    icon.className="material-icons-round";
    icon.textContent="chat_bubble_outline";
    const strong=document.createElement("strong");
    strong.textContent=title;
    const text=document.createElement("p");
    text.textContent=description;
    box.append(icon,strong,text);
    feed.appendChild(box);
  }
  function renderPicker(){
    const previous=active&&active.user_id?String(active.user_id):picker.value;
    picker.replaceChildren();
    if(!conversations.length){
      const option=document.createElement("option");
      option.value="";
      option.textContent="لا توجد محادثات بعد";
      picker.appendChild(option);
      return;
    }
    conversations.forEach(item=>{
      const option=document.createElement("option");
      option.value=String(item.user_id);
      option.textContent=(item.owner_unread?"● ":"")+(item.full_name||"عضو")+(item.username?" · @"+item.username:"");
      picker.appendChild(option);
    });
    picker.value=conversations.some(item=>String(item.user_id)===previous)?previous:String(conversations[0].user_id);
  }
  function updateIdentity(){
    if(!active){
      $("#activeName").textContent="اختر محادثة";
      $("#activeUsername").textContent="رسائل الدعم الخاصة";
      $("#activeAvatar").textContent="WH";
      return;
    }
    $("#activeName").textContent=active.full_name||"عضو";
    $("#activeUsername").textContent=active.username?"@"+active.username:"محادثة خاصة";
    setAvatar($("#activeAvatar"),active);
  }
  function openImage(url,name){
    if(!url)return;
    viewerImage.src=url;
    viewerCaption.textContent=name||"صورة مرفقة";
    viewer.classList.add("open");
    viewer.setAttribute("aria-hidden","false");
    document.body.style.overflow="hidden";
  }
  function closeImage(){
    viewer.classList.remove("open");
    viewer.setAttribute("aria-hidden","true");
    viewerImage.removeAttribute("src");
    document.body.style.overflow="";
  }
  $("#closeAdminImage").addEventListener("click",closeImage);
  viewer.addEventListener("click",event=>{if(event.target===viewer)closeImage();});
  document.addEventListener("keydown",event=>{if(event.key==="Escape")closeImage();});

  function renderMessages(){
    feed.replaceChildren();
    if(!messages.length){
      showEmpty("المحادثة تبدأ من هنا","ستظهر رسائل العضو وردود المساعد الذكي هنا. ويمكنك التدخل والرد بنفسك.");
      return;
    }
    messages.forEach(message=>{
      const role=String(message.sender_role||"user");
      const mine=role==="owner"&&String(message.sender_id)===String(session.user.id);
      const row=document.createElement("article");
      row.className="admin-message"+(mine?" mine":role==="assistant"?" assistant":"");
      if(message.ai_reply_status==="generating")row.classList.add("generating");
      const meta=document.createElement("div");
      meta.className="admin-message-meta";
      const sender=document.createElement("strong");
      sender.textContent=role==="assistant"?"المساعد الذكي":mine?"أنت · المالك":"العضو";
      const date=document.createElement("span");
      date.textContent=dateLabel(message.created_at);
      meta.append(sender,date);
      const bubble=document.createElement("div");
      bubble.className="admin-message-bubble";
      bubble.textContent=message.ai_reply_status==="generating"?"المساعد يكتب رداً للعضو…":(message.message||"تم إرفاق ملفات.");
      row.append(meta,bubble);

      if(Array.isArray(message.attachments)&&message.attachments.length){
        const attachments=document.createElement("div");
        attachments.className="admin-attachments";
        message.attachments.forEach(file=>{
          if(file.fileType&&file.fileType.startsWith("image/")){
            const button=document.createElement("button");
            button.type="button";
            button.className="admin-thumb";
            const image=document.createElement("img");
            image.src=file.url||"";
            image.alt=file.fileName||"صورة مرفقة";
            image.loading="lazy";
            button.appendChild(image);
            button.addEventListener("click",()=>openImage(file.url,file.fileName));
            attachments.appendChild(button);
          }else{
            const link=document.createElement("a");
            link.className="admin-file-link";
            link.href=file.url||"#";
            link.target="_blank";
            link.rel="noopener noreferrer";
            const icon=document.createElement("span");
            icon.className="material-icons-round";
            icon.textContent=file.fileType==="application/pdf"?"picture_as_pdf":"description";
            const label=document.createElement("span");
            label.textContent=String(file.fileName||"مرفق")+" · "+bytes(file.fileSize);
            link.append(icon,label);
            attachments.appendChild(link);
          }
        });
        row.appendChild(attachments);
      }
      feed.appendChild(row);
    });
    feed.scrollTop=feed.scrollHeight;
  }
  async function loadThread(){
    if(!active||loadingThread)return;
    loadingThread=true;
    try{
      const data=await api("/api/community/appeals?user="+encodeURIComponent(active.user_id));
      messages=data.messages||[];
      if(data.conversation)active=Object.assign({},active,data.conversation);
      renderMessages();
      updateIdentity();
    }finally{loadingThread=false;}
  }
  async function loadQueue(){
    const data=await api("/api/admin/contact-support");
    conversations=data.conversations||[];
    renderPicker();
    if(!conversations.length){
      active=null;
      messages=[];
      updateIdentity();
      showEmpty("لا توجد محادثات بعد","ستظهر هنا أول رسالة يرسلها أحد الأعضاء إلى الدعم.");
      return;
    }
    const next=conversations.find(item=>active&&String(item.user_id)===String(active.user_id))||conversations[0];
    const changed=!active||String(active.user_id)!==String(next.user_id);
    active=next;
    picker.value=String(active.user_id);
    updateIdentity();
    if(changed)await loadThread();
  }
  async function openConversation(userId){
    const next=conversations.find(item=>String(item.user_id)===String(userId));
    if(!next)return;
    active=next;
    picker.value=String(userId);
    messages=[];
    updateIdentity();
    showEmpty("جارٍ تحميل المحادثة…","يتم جلب الرسائل والمرفقات بأمان.");
    await loadThread();
    if(threadChannel){await supabase.removeChannel(threadChannel);threadChannel=null;}
    threadChannel=supabase.channel("support-owner-thread-"+userId)
      .on("postgres_changes",{event:"INSERT",schema:"public",table:"community_appeal_messages",filter:"conversation_user_id=eq."+userId},()=>loadThread().catch(()=>{}))
      .on("postgres_changes",{event:"UPDATE",schema:"public",table:"community_appeal_messages",filter:"conversation_user_id=eq."+userId},()=>loadThread().catch(()=>{}))
      .subscribe();
  }
  picker.addEventListener("change",()=>openConversation(picker.value).catch(error=>toast(error.message)));

  function paintFiles(){
    filePreview.replaceChildren();
    filePreview.hidden=pendingFiles.length===0;
    pendingFiles.forEach((file,index)=>{
      const item=document.createElement("div");
      item.className=file.type.startsWith("image/")?"admin-preview-item":"admin-preview-file";
      if(file.type.startsWith("image/")){
        const image=document.createElement("img");
        image.src=URL.createObjectURL(file);
        image.alt=file.name;
        item.appendChild(image);
      }else{
        const icon=document.createElement("span");
        icon.className="material-icons-round";
        icon.textContent=file.type==="application/pdf"?"picture_as_pdf":"description";
        const label=document.createElement("span");
        label.textContent=file.name;
        item.append(icon,label);
      }
      const remove=document.createElement("button");
      remove.type="button";
      const close=document.createElement("span");
      close.className="material-icons-round";
      close.textContent="close";
      remove.appendChild(close);
      remove.addEventListener("click",()=>{pendingFiles.splice(index,1);paintFiles();});
      item.appendChild(remove);
      filePreview.appendChild(item);
    });
  }
  function readAsDataUrl(file){
    return new Promise((resolve,reject)=>{
      const reader=new FileReader();
      reader.onload=()=>resolve(String(reader.result||""));
      reader.onerror=()=>reject(new Error("تعذر قراءة الملف "+file.name));
      reader.readAsDataURL(file);
    });
  }
  function validateFiles(incoming){
    const allowed=new Set(["image/jpeg","image/png","image/webp","image/gif","application/pdf","text/plain"]);
    if(pendingFiles.length+incoming.length>4)throw new Error("يمكنك إرفاق 4 ملفات كحد أقصى.");
    let total=0;
    pendingFiles.concat(incoming).forEach(file=>{
      if(!allowed.has(file.type))throw new Error("نوع الملف غير مدعوم.");
      if(file.size>4*1024*1024)throw new Error("حجم الملف الواحد يجب ألا يتجاوز 4MB.");
      total+=file.size;
    });
    if(total>12*1024*1024)throw new Error("إجمالي المرفقات يجب ألا يتجاوز 12MB.");
  }
  filesInput.addEventListener("change",()=>{
    const incoming=Array.from(filesInput.files||[]);
    try{validateFiles(incoming);pendingFiles.push(...incoming);paintFiles();}
    catch(error){toast(error.message);}
    filesInput.value="";
  });
  composer.addEventListener("submit",async event=>{
    event.preventDefault();
    if(!active||sending)return;
    const message=replyInput.value.trim();
    if(!message&&!pendingFiles.length){toast("اكتب الرد أو أرفق ملفاً.");return;}
    sending=true;
    sendButton.disabled=true;
    try{
      const attachments=[];
      for(const file of pendingFiles)attachments.push({name:file.name,dataUrl:await readAsDataUrl(file)});
      const data=await api("/api/community/appeals",{
        method:"POST",
        body:JSON.stringify({conversationUserId:active.user_id,message,attachments})
      });
      replyInput.value="";
      pendingFiles=[];
      paintFiles();
      toast("تم إرسال ردك إلى العضو.");
      await loadQueue();
      await loadThread();
    }catch(error){toast(error.message);}
    finally{sending=false;sendButton.disabled=false;}
  });
  $("#refreshQueue").addEventListener("click",()=>loadQueue().then(()=>loadThread()).then(()=>toast("تم تحديث المحادثة")).catch(error=>toast(error.message)));

  try{
    const auth=await supabase.auth.getSession();
    session=auth.data&&auth.data.session?auth.data.session:null;
    if(!session){toast("سجّل الدخول بحساب مالك الموقع.");setTimeout(()=>location.replace("/admin"),900);return;}
    await loadQueue();
    queueChannel=supabase.channel("support-owner-conversations")
      .on("postgres_changes",{event:"INSERT",schema:"public",table:"community_appeal_messages"},async()=>{await loadQueue();if(active)await loadThread();})
      .on("postgres_changes",{event:"UPDATE",schema:"public",table:"community_appeal_messages"},()=>{if(active)loadThread().catch(()=>{});})
      .subscribe();
    queueTimer=setInterval(()=>{if(document.visibilityState==="visible")loadQueue().then(()=>active&&loadThread()).catch(()=>{});},18000);
    threadTimer=setInterval(()=>{if(document.visibilityState==="visible"&&active)loadThread().catch(()=>{});},9000);
    document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible"){loadQueue().then(()=>active&&loadThread()).catch(()=>{});}});
  }catch(error){toast(error.message||"تعذر فتح المحادثة.");}
  window.addEventListener("beforeunload",()=>{
    if(queueTimer)clearInterval(queueTimer);
    if(threadTimer)clearInterval(threadTimer);
    if(queueChannel)supabase.removeChannel(queueChannel);
    if(threadChannel)supabase.removeChannel(threadChannel);
  });
});