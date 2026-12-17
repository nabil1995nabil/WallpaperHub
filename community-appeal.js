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
  const submittingForms=new Set();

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

  async function copySupportProfileId(value){
    const text=String(value||"").trim();
    if(!text) return;
    try{
      if(navigator.clipboard?.writeText) await navigator.clipboard.writeText(text);
      else{
        const field=document.createElement("textarea");
        field.value=text;field.style.position="fixed";field.style.opacity="0";
        document.body.append(field);field.select();
        const copied=document.execCommand("copy");field.remove();
        if(!copied) throw new Error("COPY_FAILED");
      }
      toast("تم نسخ معرّف الحساب");
    }catch(error){toast("تعذر نسخ المعرّف");}
  }

  function addSupportFormField(container,labelText,value,options={}){
    const label=document.createElement("label");label.className="support-form-field";
    const title=document.createElement("span");title.textContent=labelText;
    const field=options.multiline?document.createElement("textarea"):document.createElement("input");
    if(!options.multiline) field.type=options.type||"text";
    if(options.multiline) field.rows=2;
    field.value=String(value??"");
    field.maxLength=options.maxLength||120;field.autocomplete=options.autocomplete||"off";
    field.readOnly=Boolean(options.readOnly);field.required=Boolean(options.required);
    if(options.readOnly) field.classList.add("readonly");
    if(options.formId!==undefined){
      field.dataset.supportFormId=String(options.formId);
      field.dataset.supportFormField=String(options.fieldKey||"");
    }
    label.append(title,field);container.append(label);return field;
  }

  function formatBanDurationValue(fields){
    const type=String(fields?.banType||"").toLowerCase();
    if(type==="permanent") return "حظر دائم";
    const base=String(fields?.banDuration||"حظر مؤقت");
    const until=String(fields?.banUntil||"").trim();
    if(type==="temporary"&&until){
      const date=new Date(until);
      if(!Number.isNaN(date.getTime())){
        let formatted="";
        try{formatted=new Intl.DateTimeFormat("ar-MA",{dateStyle:"medium",timeStyle:"short"}).format(date);}
        catch(_error){formatted=date.toLocaleString("ar");}
        const remaining=date.getTime()-Date.now();
        if(remaining>0){
          const days=Math.floor(remaining/86400000);
          const hours=Math.floor((remaining%86400000)/3600000);
          const minutes=Math.floor((remaining%3600000)/60000);
          const parts=[];
          if(days) parts.push(days+" "+(days===1?"يوم":"أيام"));
          if(hours) parts.push(hours+" "+(hours===1?"ساعة":"ساعات"));
          if(!days&&!hours) parts.push(Math.max(1,minutes)+" "+(minutes===1?"دقيقة":"دقائق"));
          return base+" — المتبقي "+parts.join(" و ")+" — ينتهي في "+formatted;
        }
        return base+" — انتهت المدة في "+formatted;
      }
    }
    return base;
  }

  function captureSupportFormDrafts(){
    const drafts=new Map();
    feed.querySelectorAll(".support-form-card[data-form-id]").forEach(card=>{
      const values={};
      card.querySelectorAll("[data-support-form-field]").forEach(field=>{
        values[field.dataset.supportFormField]=field.value;
      });
      drafts.set(String(card.dataset.formId),values);
    });
    const active=document.activeElement;
    let focused=null;
    if(active&&active.dataset?.supportFormId&&active.dataset?.supportFormField){
      focused={
        formId:String(active.dataset.supportFormId),
        fieldKey:String(active.dataset.supportFormField),
        start:null,end:null,direction:"none"
      };
      try{
        focused.start=active.selectionStart;
        focused.end=active.selectionEnd;
        focused.direction=active.selectionDirection||"none";
      }catch(_error){}
    }
    return {
      drafts,focused,scrollTop:feed.scrollTop,
      wasAtBottom:feed.scrollHeight-feed.clientHeight-feed.scrollTop<48
    };
  }

  function renderBanAppealForm(message,wrap,draftFields={}){
    const data=message.message_data&&typeof message.message_data==="object"?message.message_data:{};
    const fields=data.fields&&typeof data.fields==="object"?data.fields:{};
    const value=key=>Object.prototype.hasOwnProperty.call(draftFields,key)?draftFields[key]:fields[key];
    const completed=String(data.status||"pending")==="submitted";
    const card=document.createElement("section");card.className="support-form-card";
    card.dataset.formId=String(message.id);
    const heading=document.createElement("div");heading.className="support-form-heading";
    const icon=document.createElement("span");icon.className="material-icons-round";icon.textContent="fact_check";
    const title=document.createElement("strong");title.textContent="استمارة مراجعة الحظر";
    heading.append(icon,title);
    const description=document.createElement("p");description.className="support-form-description";
    description.textContent="راجع معلومات حسابك وأكمل البيانات المطلوبة لإرسال طلب المراجعة لفريق الدعم.";
    card.append(heading,description);

    const grid=document.createElement("div");grid.className="support-form-fields";
    const formId=String(message.id);
    const fullName=addSupportFormField(grid,"الاسم الكامل",value("fullName"),{maxLength:120,autocomplete:"name",required:true,readOnly:isOwner||completed,formId,fieldKey:"fullName"});
    const username=addSupportFormField(grid,"اسم المستخدم",value("username"),{maxLength:80,autocomplete:"username",required:true,readOnly:isOwner||completed,formId,fieldKey:"username"});
    const email=addSupportFormField(grid,"البريد الإلكتروني",value("email"),{type:"email",maxLength:254,autocomplete:"email",required:true,readOnly:isOwner||completed,formId,fieldKey:"email"});
    const profileId=addSupportFormField(grid,"معرّف الحساب (UID)",value("profileId"),{maxLength:64,readOnly:true,formId,fieldKey:"profileId"});
    const banDuration=addSupportFormField(grid,"مدة الحظر المسجلة",formatBanDurationValue(fields),{maxLength:180,readOnly:true,formId,fieldKey:"banDuration"});
    const banReason=addSupportFormField(grid,"سبب الحظر المسجل",value("banReason"),{maxLength:500,readOnly:true,multiline:true,formId,fieldKey:"banReason"});
    card.append(grid);

    const actions=document.createElement("div");actions.className="support-form-id-actions";
    const hint=document.createElement("span");hint.textContent="هذا المعرّف مرتبط بحسابك ولا يمكن تغييره.";
    const copy=document.createElement("button");copy.type="button";copy.className="support-form-copy";
    const copyIcon=document.createElement("span");copyIcon.className="material-icons-round";copyIcon.textContent="content_copy";
    copy.append(copyIcon,document.createTextNode("نسخ المعرّف"));
    copy.addEventListener("click",()=>copySupportProfileId(profileId.value));
    actions.append(hint,copy);card.append(actions);

    const footer=document.createElement("div");footer.className="support-form-footer";
    const status=document.createElement("span");
    status.className="support-form-status "+(completed?"submitted":"pending");
    status.textContent=completed?"تم إرسال الاستمارة":"بانتظار تعبئة الاستمارة";
    footer.append(status);
    if(!isOwner&&!completed){
      const submit=document.createElement("button");submit.type="button";submit.className="support-form-submit";submit.textContent="إرسال الاستمارة";
      submit.addEventListener("click",async()=>{
        const formId=Number(message.id);
        if(!Number.isSafeInteger(formId)||formId<=0||submittingForms.has(formId)) return;
        const values={fullName:fullName.value.trim(),username:username.value.trim().replace(/^@/,""),email:email.value.trim()};
        if(!values.fullName||!values.username||!values.email){toast("أكمل الاسم واسم المستخدم والبريد الإلكتروني");return;}
        if(!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(values.email)){toast("تحقق من صحة البريد الإلكتروني");return;}
        submittingForms.add(formId);submit.disabled=true;submit.textContent="جارٍ الإرسال...";
        try{
          const result=await api("/api/community/appeals/form-submission",{
            method:"POST",headers:{"Content-Type":"application/json"},
            body:JSON.stringify({formMessageId:formId,formData:values})
          });
          if(result.duplicate){toast("تم إرسال هذه الاستمارة من قبل");await load();return;}
          if(result.formMessage){
            const index=items.findIndex(item=>String(item.id)===String(formId));
            if(index>=0) items[index]=result.formMessage;
          }
          if(result.message) items.push(result.message);
          if(result.reply) items.push(result.reply);
          render();toast("تم إرسال الاستمارة إلى فريق الدعم");
        }catch(error){toast(error.message||"تعذر إرسال الاستمارة");submit.disabled=false;submit.textContent="إعادة المحاولة";}
        finally{submittingForms.delete(formId);}
      });
      footer.append(submit);
    }else if(isOwner&&!completed){
      const waiting=document.createElement("span");waiting.className="support-form-owner-hint";waiting.textContent="بانتظار العضو لإكمال البيانات";footer.append(waiting);
    }
    card.append(footer);wrap.append(card);
  }

  function renderBanAppealSubmission(message,wrap){
    const data=message.message_data&&typeof message.message_data==="object"?message.message_data:{};
    const fields=data.fields&&typeof data.fields==="object"?data.fields:{};
    const card=document.createElement("section");
    card.className="support-form-submission";
    const heading=document.createElement("strong");
    heading.textContent="استمارة مراجعة الحظر — تم الإرسال";
    const note=document.createElement("p");
    note.textContent="وصلت بيانات العضو إلى فريق الدعم.";
    const details=document.createElement("dl");
    details.className="support-form-summary";
    [
      ["الاسم الكامل",fields.fullName],
      ["اسم المستخدم",fields.username],
      ["البريد الإلكتروني",fields.email],
      ["معرّف الحساب",fields.profileId],
      ["مدة الحظر",formatBanDurationValue(fields)],
      ["سبب الحظر",fields.banReason]
    ].forEach(([label,value])=>{
      const row=document.createElement("div");
      const dt=document.createElement("dt");dt.textContent=label;
      const dd=document.createElement("dd");dd.textContent=String(value||"—");
      row.append(dt,dd);details.append(row);
    });
    const copy= document.createElement("button");
    copy.type="button";copy.className="support-form-copy";
    const copyIcon=document.createElement("span");
    copyIcon.className="material-icons-round";copyIcon.textContent="content_copy";
    copy.append(copyIcon,document.createTextNode("نسخ معرّف الحساب"));
    copy.addEventListener("click",()=>copySupportProfileId(fields.profileId));
    card.append(heading,note,details,copy);
    wrap.append(card);
  }

  function render(){
    const snapshot=captureSupportFormDrafts();
    feed.replaceChildren();
    if(!items.length){
      const empty=document.createElement("div");empty.className="empty-conversation";feed.append(empty);return;
    }
    items.forEach(message=>{
      const role=["user","owner","assistant"].includes(String(message.sender_role||""))?String(message.sender_role):"user";
      const sameSender=String(message.sender_id)===String(session?.user?.id);
      const mine=sameSender&&(role==="user"||(isOwner&&role==="owner"));
      const wrap=document.createElement("article");wrap.className="appeal-message sender-"+role+(mine?" mine":"");
      const sender=document.createElement("span");sender.className="sender sender-"+role;
      sender.textContent=role==="assistant"?"مساعد الذكاء الاصطناعي":role==="owner"?(mine?"أنت":"فريق الدعم"):(mine?"أنت":"العضو");
      if(message.message){
        const bubble=document.createElement("div");bubble.className="bubble";bubble.textContent=String(message.message);wrap.append(sender,bubble);
      }else wrap.append(sender);
      const messageType=String(message.message_type||"text");
      if(messageType==="form"&&String(message.message_data?.formType||"")==="ban_appeal"){
        renderBanAppealForm(message,wrap,snapshot.drafts.get(String(message.id))||{});
      }else if(messageType==="form_submission"&&String(message.message_data?.formType||"")==="ban_appeal") renderBanAppealSubmission(message,wrap);
      addMessageImages(wrap,message.attachments);
      const time=document.createElement("span");time.className="time";
      time.textContent=message.created_at?new Date(message.created_at).toLocaleString("ar"):"الآن";
      wrap.append(time);feed.append(wrap);
    });
    if(snapshot.wasAtBottom) feed.scrollTop=feed.scrollHeight;
    else feed.scrollTop=snapshot.scrollTop;
    if(snapshot.focused){
      const target=Array.from(feed.querySelectorAll("[data-support-form-field]")).find(field=>
        String(field.dataset.supportFormId)===snapshot.focused.formId&&
        String(field.dataset.supportFormField)===snapshot.focused.fieldKey
      );
      if(target&&!target.readOnly){
        try{target.focus({preventScroll:true});}
        catch(_error){target.focus();}
        if(snapshot.focused.start!==null&&snapshot.focused.end!==null){
          try{target.setSelectionRange(snapshot.focused.start,snapshot.focused.end,snapshot.focused.direction);}
          catch(_error){}
        }
      }
    }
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