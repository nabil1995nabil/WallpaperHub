import { supabase } from "./supabase.js";

document.addEventListener("DOMContentLoaded",()=>{
  const $=selector=>document.querySelector(selector);
  const feed=$("#appeal-messages");
  const form=$("#appeal-form");
  const input=$("#appeal-message");
  const filesInput=$("#appeal-files");
  const sendButton=$("#appeal-send");
  const attachButton=$("#attach-image");
  const preview=$("#attachment-preview");
  const viewer=$("#image-viewer");
  const viewerImage=$("#image-viewer-image");
  const viewerClose=$("#image-viewer-close");
  const toastBox=$("#appeal-toast");
  const aiToggle=$("#ai-toggle");
  const aiToggleLabel=$("#ai-toggle-label");
  const ownerSelect=$("#owner-conversation");

  let session=null;
  let isOwner=false;
  let aiEnabled=true;
  let targetConversationId="";
  let items=[];
  let pendingFiles=[];
  let channel=null;
  let timer=null;
  let sending=false;
  let loading=false;

  function toast(message){
    toastBox.textContent=String(message||"");
    toastBox.classList.add("show");
    clearTimeout(toast.timer);
    toast.timer=setTimeout(()=>toastBox.classList.remove("show"),2400);
  }

  function paintAiToggle(){
    aiToggle.hidden=!isOwner;
    aiToggle.setAttribute("aria-pressed",String(aiEnabled));
    aiToggle.classList.toggle("enabled",aiEnabled);
    aiToggle.querySelector(".material-icons-round").textContent=aiEnabled?"pause_circle":"auto_awesome";
    aiToggleLabel.textContent=aiEnabled?"إيقاف الذكاء الاصطناعي":"تشغيل الذكاء الاصطناعي";
  }

  async function authHeaders(){
    if(!session){
      const result=await supabase.auth.getSession();
      session=result.data?.session||null;
    }
    return session?.access_token?{Authorization:"Bearer "+session.access_token}:{};
  }

  async function api(url,options={}){
    const headers={...(await authHeaders()),...(options.headers||{})};
    const response=await fetch(url,{...options,headers,cache:"no-store"});
    const data=await response.json().catch(()=>({}));
    if(!response.ok) throw new Error(data.message||"تعذر الاتصال");
    return data;
  }

  async function markContactRead(){
    try{
      const result=await api("/api/section-badges/contact/read",{method:"PATCH"});
      if(result?.success&&typeof window.refreshWallpaperHubSectionBadges==="function"){
        window.refreshWallpaperHubSectionBadges();
      }
    }catch(error){
      console.warn("CONTACT READ STATE ERROR:",error?.message||error);
    }
  }

  function openImage(url){
    if(!url) return;
    viewerImage.src=url;
    viewer.hidden=false;
    document.body.style.overflow="hidden";
  }

  function closeImage(){
    viewer.hidden=true;
    viewerImage.removeAttribute("src");
    document.body.style.overflow="";
  }

  function addMessageImages(container,attachments){
    const images=(Array.isArray(attachments)?attachments:[])
      .filter(file=>String(file.fileType||"").startsWith("image/")&&file.url);
    if(!images.length) return;
    const strip=document.createElement("div");
    strip.className="message-images";
    images.forEach(file=>{
      const button=document.createElement("button");
      button.type="button";
      button.className="message-image";
      button.setAttribute("aria-label","فتح الصورة");
      const image=document.createElement("img");
      image.src=file.url;
      image.alt="";
      image.loading="lazy";
      button.append(image);
      button.addEventListener("click",()=>openImage(file.url));
      strip.append(button);
    });
    container.append(strip);
  }

  function render(){
    feed.replaceChildren();
    if(!items.length){
      const empty=document.createElement("div");
      empty.className="empty-conversation";
      feed.append(empty);
      return;
    }
    items.forEach(message=>{
      const role=["user","owner","assistant"].includes(String(message.sender_role||""))?String(message.sender_role):"user";
      const sameSender=String(message.sender_id)===String(session?.user?.id);
      const mine=sameSender&&(role==="user"||(isOwner&&role==="owner"));
      const wrap=document.createElement("article");
      wrap.className="appeal-message sender-"+role+(mine?" mine":"");

      const sender=document.createElement("span");
      sender.className="sender sender-"+role;
      sender.textContent=role==="assistant"?"مساعد الذكاء الاصطناعي":role==="owner"?(mine?"أنت":"فريق الدعم"):(mine?"أنت":"العضو");

      if(message.message){
        const bubble=document.createElement("div");
        bubble.className="bubble";
        bubble.textContent=String(message.message);
        wrap.append(sender,bubble);
      }else{
        wrap.append(sender);
      }

      addMessageImages(wrap,message.attachments);

      const time=document.createElement("span");
      time.className="time";
      time.textContent=message.created_at?new Date(message.created_at).toLocaleString("ar"):"الآن";
      wrap.append(time);
      feed.append(wrap);
    });
    feed.scrollTop=feed.scrollHeight;
  }

  async function load(){
    if(loading) return;
    loading=true;
    try{
      const requestedUser=new URL(location.href).searchParams.get("user")||"";
      const data=await api("/api/community/appeals"+(requestedUser?"?user="+encodeURIComponent(requestedUser):""));
      isOwner=Boolean(data.isOwner);
      targetConversationId=isOwner?requestedUser:"";
      if(isOwner){
        aiEnabled=data.aiEnabled!==false;
        paintAiToggle();
        ownerSelect.hidden=false;
        ownerSelect.replaceChildren();
        const placeholder=document.createElement("option");
        placeholder.value="";
        placeholder.textContent="اختر محادثة";
        ownerSelect.append(placeholder);
        (Array.isArray(data.conversations)?data.conversations:[]).forEach(conversation=>{
          const option=document.createElement("option");
          option.value=String(conversation.user_id);
          option.textContent="عضو "+String(conversation.user_id).slice(0,8);
          ownerSelect.append(option);
        });
        ownerSelect.value=targetConversationId;
        form.hidden=!targetConversationId;
      }else{
        ownerSelect.hidden=true;
        aiToggle.hidden=true;
        form.hidden=false;
      }
      items=Array.isArray(data.messages)?data.messages:[];
      render();
      if(!isOwner&&document.visibilityState==="visible") await markContactRead();
    }catch(error){
      if(!items.length){
        const empty=document.createElement("div");
        empty.className="empty-conversation";
        empty.textContent=error.message;
        feed.replaceChildren(empty);
      }
    }finally{
      loading=false;
    }
  }

  function revokePendingUrls(){
    pendingFiles.forEach(file=>{
      if(file.previewUrl) URL.revokeObjectURL(file.previewUrl);
    });
  }

  function renderPending(){
    preview.replaceChildren();
    preview.hidden=pendingFiles.length===0;
    pendingFiles.forEach((file,index)=>{
      const tile=document.createElement("div");
      tile.className="pending-image";
      const image=document.createElement("img");
      image.src=file.previewUrl;
      image.alt="";
      const remove=document.createElement("button");
      remove.type="button";
      remove.setAttribute("aria-label","إزالة الصورة");
      const icon=document.createElement("span");
      icon.className="material-icons-round";
      icon.textContent="close";
      remove.append(icon);
      remove.addEventListener("click",()=>{
        URL.revokeObjectURL(file.previewUrl);
        pendingFiles.splice(index,1);
        renderPending();
      });
      tile.append(image,remove);
      preview.append(tile);
    });
  }

  function validateAndAddFiles(fileList){
    const incoming=Array.from(fileList||[]);
    const allowed=new Set(["image/jpeg","image/png","image/webp","image/gif"]);
    if(pendingFiles.length+incoming.length>4) throw new Error("يمكن إرفاق 4 صور كحد أقصى.");
    const total=pendingFiles.reduce((sum,file)=>sum+file.size,0);
    let incomingTotal=0;
    incoming.forEach(file=>{
      if(!allowed.has(String(file.type||"").toLowerCase())) throw new Error("يسمح بالصور فقط بصيغ JPG وPNG وWebP وGIF.");
      if(file.size>4*1024*1024) throw new Error("حجم الصورة الواحدة يجب ألا يتجاوز 4MB.");
      incomingTotal+=file.size;
    });
    if(total+incomingTotal>12*1024*1024) throw new Error("إجمالي الصور يجب ألا يتجاوز 12MB.");
    incoming.forEach(file=>{
      pendingFiles.push({file,size:file.size,name:file.name,type:file.type,previewUrl:URL.createObjectURL(file)});
    });
    renderPending();
  }

  function readAsDataUrl(file){
    return new Promise((resolve,reject)=>{
      const reader=new FileReader();
      reader.onload=()=>resolve(String(reader.result||""));
      reader.onerror=()=>reject(new Error("تعذر قراءة الصورة."));
      reader.readAsDataURL(file);
    });
  }

  async function submit(event){
    event.preventDefault();
    if(sending) return;
    const message=input.value.trim();
    if(!message&&!pendingFiles.length) return;
    sending=true;
    sendButton.disabled=true;
    attachButton.disabled=true;
    try{
      const attachments=[];
      for(const file of pendingFiles){
        attachments.push({name:file.name,dataUrl:await readAsDataUrl(file.file)});
      }
      const payload={message,attachments};
      if(isOwner){
        if(!targetConversationId) throw new Error("حدد محادثة العضو أولاً");
        payload.conversationUserId=targetConversationId;
      }
      const data=await api("/api/community/appeals",{
        method:"POST",
        headers:{"Content-Type":"application/json"},
        body:JSON.stringify(payload)
      });
      if(data.message) items.push(data.message);
      if(data.reply) items.push(data.reply);
      input.value="";
      revokePendingUrls();
      pendingFiles=[];
      renderPending();
      render();
      toast("تم الإرسال");
      await markContactRead();
    }catch(error){
      toast(error.message);
    }finally{
      sending=false;
      sendButton.disabled=false;
      attachButton.disabled=false;
      filesInput.value="";
    }
  }

  filesInput.addEventListener("change",()=>{
    try{validateAndAddFiles(filesInput.files);}
    catch(error){toast(error.message);}
    filesInput.value="";
  });
  attachButton.addEventListener("click",()=>filesInput.click());
  form.addEventListener("submit",submit);
  $("#refresh-appeal").addEventListener("click",load);
  ownerSelect.addEventListener("change",()=>{
    const url=new URL(location.href);
    if(ownerSelect.value) url.searchParams.set("user",ownerSelect.value);
    else url.searchParams.delete("user");
    history.replaceState({},"",url);
    targetConversationId=ownerSelect.value;
    load();
  });
  aiToggle.addEventListener("click",async()=>{
    if(!isOwner||aiToggle.disabled) return;
    aiToggle.disabled=true;
    try{
      const result=await api("/api/community/appeals/ai",{
        method:"PATCH",
        headers:{"Content-Type":"application/json"},
        body:JSON.stringify({enabled:!aiEnabled,conversationUserId:targetConversationId||""})
      });
      aiEnabled=Boolean(result.aiEnabled);
      paintAiToggle();
      if(!aiEnabled) toast("تم إيقاف الذكاء الاصطناعي");
      else if(result.retry?.sent) toast("تم تشغيل المساعد وإرسال الرد على آخر رسالة");
      else if(result.retry?.attempted) toast("تم تشغيل المساعد، لكن خدمة الرد ما زالت غير متاحة. يمكنك إعادة المحاولة.");
      else toast("تم تشغيل الذكاء الاصطناعي");
    }catch(error){
      toast(error.message);
    }finally{
      aiToggle.disabled=false;
    }
  });
  viewerClose.addEventListener("click",closeImage);
  viewer.addEventListener("click",event=>{if(event.target===viewer) closeImage();});
  document.addEventListener("keydown",event=>{if(event.key==="Escape"&&!viewer.hidden) closeImage();});
  document.addEventListener("visibilitychange",()=>{
    if(document.visibilityState==="visible"){
      load();
      if(!isOwner) markContactRead();
    }
  });

  supabase.auth.getSession().then(async result=>{
    session=result.data?.session||null;
    if(!session){
      const empty=document.createElement("div");
      empty.className="empty-conversation";
      empty.textContent="سجّل الدخول";
      feed.replaceChildren(empty);
      form.hidden=true;
      return;
    }
    await load();
    const userId=session.user.id;
    const watchedConversation=isOwner&&targetConversationId?targetConversationId:userId;
    channel=supabase.channel("support-chat-"+watchedConversation)
      .on("postgres_changes",{
        event:"INSERT",schema:"public",table:"community_appeal_messages",
        filter:"conversation_user_id=eq."+watchedConversation
      },()=>load())
      .subscribe();
    timer=setInterval(()=>{
      if(document.visibilityState==="visible") load();
    },12000);
  }).catch(()=>toast("تعذر التحقق من الجلسة"));

  window.addEventListener("beforeunload",()=>{
    clearInterval(timer);
    revokePendingUrls();
    if(channel) supabase.removeChannel(channel);
  });
});