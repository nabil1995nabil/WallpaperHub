(() => {
  "use strict";
  const $=id=>document.getElementById(id);
  let events=[],proposals=[],challenges=[],activeAttendeeEvent=null;
  function getAccessToken(){
    for(let i=0;i<localStorage.length;i++){
      const key=localStorage.key(i);if(!key||!key.includes("auth-token"))continue;
      try{const v=JSON.parse(localStorage.getItem(key)||"{}");if(v.access_token)return v.access_token;}catch(_){}
    }
    return "";
  }
  async function api(url,options={}){
    const token=getAccessToken();if(!token)throw new Error("سجّل الدخول بحساب الإدارة أولاً.");
    const headers={"Authorization":"Bearer "+token,"Accept":"application/json",...(options.headers||{})};
    if(options.body!==undefined)headers["Content-Type"]="application/json";
    const response=await fetch(url,{...options,headers,cache:"no-store"});
    const data=await response.json().catch(()=>({}));
    if(!response.ok||data.success===false)throw new Error(data.message||"تعذر تنفيذ العملية.");
    return data;
  }
  function toast(message){
    const node=$("adminToast");node.textContent=message;node.classList.add("show");
    clearTimeout(toast.timer);toast.timer=setTimeout(()=>node.classList.remove("show"),3200);
  }
  function node(tag,cls,text){
    const el=document.createElement(tag);if(cls)el.className=cls;if(text!==undefined)el.textContent=String(text);return el;
  }
  function statusLabel(status){return ({published:"منشورة",draft:"مسودة",cancelled:"ملغاة",pending:"قيد المراجعة",changes_requested:"تحتاج تعديلاً",approved:"مقبولة",rejected:"مرفوضة",active:"نشطة",completed:"منتهية",attended:"حضر",registered:"مسجّل",waiting:"قائمة الانتظار",promoted:"تمت الترقية"})[status]||status;}
  function dateLabel(value){const d=new Date(value);return Number.isNaN(d.getTime())?"—":d.toLocaleString("ar-MA",{dateStyle:"medium",timeStyle:"short"});}
  async function loadAll(){
    $("refreshAll").disabled=true;
    try{
      const [overview,p,e,ch]=await Promise.all([
        api("/api/admin/events/overview"),api("/api/admin/event-proposals"),
        api("/api/admin/events"),api("/api/admin/challenges")
      ]);
      proposals=Array.isArray(p)?p:[];events=Array.isArray(e)?e:[];challenges=Array.isArray(ch)?ch:[];
      $("statEvents").textContent=overview.events??0;$("statPublished").textContent=overview.published??0;
      $("statRegistrations").textContent=overview.registrations??0;$("statPending").textContent=overview.pendingProposals??0;
      $("statChallenges").textContent=overview.activeChallenges??0;$("statPoints").textContent=Number(overview.pointsAwarded||0).toFixed(2);
      $("proposalBadge").textContent=overview.pendingProposals??0;
      $("lastUpdated").textContent="آخر تحديث: "+new Date().toLocaleTimeString("ar-MA");
      renderProposals();renderEvents();renderChallenges();
    }catch(error){toast(error.message||"تعذر تحميل بيانات المركز.");}
    finally{$("refreshAll").disabled=false;}
  }
  function renderProposals(){
    $("proposalCount").textContent=proposals.length+" اقتراح";
    const host=$("proposalList");host.replaceChildren();
    if(!proposals.length){host.append(node("div","empty-state","لا توجد اقتراحات من الأعضاء حالياً."));return;}
    proposals.forEach(item=>{
      const card=node("article","proposal-card"),head=node("div","proposal-card-head"),copy=node("div");
      copy.append(node("h3","",item.title),node("div","proposal-meta","رقم "+item.id+" · "+dateLabel(item.created_at)+" · "+statusLabel(item.status)));
      head.append(copy,node("span","status-pill status-"+item.status,statusLabel(item.status)));card.append(head);
      const data=item.proposal_data||{};
      const details=[data.event_type,data.format,data.city,data.venue_name,data.starts_at?dateLabel(data.starts_at):"",data.description].filter(Boolean).join(" · ");
      card.append(node("p","proposal-data",details||"لم يضف العضو تفاصيل إضافية."));
      if(item.review_note)card.append(node("p","proposal-meta","ملاحظة المراجعة: "+item.review_note));
      if(item.resulting_event_id){
        const link=node("a","outline-btn","فتح الفعالية "+item.resulting_event_id);
        link.href="/events.html?id="+encodeURIComponent(item.resulting_event_id);link.target="_blank";link.rel="noopener";
        card.append(link);
      }
      if(["pending","changes_requested"].includes(item.status)){
        const note=node("textarea","proposal-note");note.placeholder="ملاحظة للإدارة أو للعضو (اختياري)";
        const actions=node("div","proposal-actions");
        [["approve","موافقة ونشر","approve"],["changes_requested","طلب تعديل","request"],["reject","رفض","reject"]].forEach(([action,label,cls])=>{
          const btn=node("button","action-btn "+cls,label);btn.type="button";
          btn.addEventListener("click",()=>reviewProposal(item.id,action,note.value,btn));actions.append(btn);
        });
        card.append(note,actions);
      }
      host.append(card);
    });
  }
  async function reviewProposal(id,action,note,button){
    button.disabled=true;
    try{await api("/api/admin/event-proposals/"+id+"/review",{method:"POST",body:JSON.stringify({action,review_note:note})});toast(action==="approve"?"تمت الموافقة ونشر الفعالية.":"تم حفظ قرار المراجعة.");await loadAll();}
    catch(error){toast(error.message||"تعذرت مراجعة الاقتراح.");button.disabled=false;}
  }
  function renderEvents(){
    const host=$("eventList");host.replaceChildren();
    if(!events.length){host.append(node("div","empty-state","لا توجد فعاليات في الأرشيف بعد."));return;}
    events.forEach(item=>{
      const row=node("article","event-row"),main=node("div","event-main");
      main.append(node("h3","",item.title),node("div","event-meta",statusLabel(item.status)+" · "+dateLabel(item.starts_at)+" · "+(item.organizer_type==="member"?"من تنظيم عضو":"فعالية رسمية")+" · "+Number(item.registered_count||0)+" تسجيل"));
      const action=node("div","inline-actions"),att=node("button","outline-btn","المشاركون");
      att.type="button";att.addEventListener("click",()=>loadAttendees(item));
      const open=node("a","ghost-btn","صفحة الفعالية");open.href="/events.html?id="+encodeURIComponent(item.id);open.target="_blank";open.rel="noopener";
      action.append(att,open);row.append(main,action);host.append(row);
    });
  }
  async function loadAttendees(event){
    activeAttendeeEvent=event;$("attendeesPanel").hidden=false;
    $("attendeesTitle").textContent="المشاركون · "+event.title;$("attendeesSubtitle").textContent="تُعرض بيانات التسجيل والإجابات وحالة الحضور.";
    $("attendeesList").replaceChildren(node("p","loading","جارٍ تحميل المشاركين…"));
    try{
      const rows=await api("/api/admin/events/"+event.id+"/registrations");
      $("attendeesList").replaceChildren();
      if(!rows.length){$("attendeesList").append(node("div","empty-state","لا توجد تسجيلات لهذه الفعالية."));return;}
      rows.forEach(item=>{
        const row=node("div","attendee-row");
        row.append(node("strong","",item.display_name||"عضو"),node("span","status-pill",""+statusLabel(item.status)));
        row.append(node("span","",dateLabel(item.created_at)));
        const answers=item.registration_answers&&Object.keys(item.registration_answers).length?JSON.stringify(item.registration_answers):"لا توجد إجابات إضافية";
        row.append(node("span","",answers));$("attendeesList").append(row);
      });
      $("downloadAttendees").onclick=()=>downloadCsv(event,rows);
    }catch(error){$("attendeesList").replaceChildren(node("div","empty-state",error.message||"تعذر تحميل قائمة المشاركين."));}
  }
  function downloadCsv(event,rows){
    const quote=v=>'"'+String(v??"").replace(/"/g,'""')+'"';
    const data=[["user_id","display_name","status","created_at","registration_answers"],...rows.map(r=>[r.user_id,r.display_name,r.status,r.created_at,JSON.stringify(r.registration_answers||{})])];
    const csv="\uFEFF"+data.map(row=>row.map(quote).join(",")).join("\r\n");
    const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));
    const a=document.createElement("a");a.href=url;a.download="wallpaperhub-event-"+event.id+"-participants.csv";a.click();URL.revokeObjectURL(url);
  }
  function renderChallenges(){
    const host=$("challengeList");host.replaceChildren();
    if(!challenges.length){host.append(node("div","empty-state","لم يتم إنشاء تحديات بعد. فعّل التحدي من نموذج إنشاء الفعالية."));return;}
    challenges.forEach(challenge=>{
      const card=node("article","challenge-card"),head=node("div","challenge-card-head"),copy=node("div");
      copy.append(node("h3","",challenge.title),node("div","challenge-meta","فعالية #"+challenge.event_id+" · "+dateLabel(challenge.starts_at)+" → "+dateLabel(challenge.ends_at)));
      head.append(copy,node("span","status-pill status-"+challenge.status,statusLabel(challenge.status)));card.append(head);
      const action=node("div","challenge-actions"),open=node("a","outline-btn","فتح صفحة التحدي");
      open.href="/events.html?id="+challenge.event_id;open.target="_blank";open.rel="noopener";
      const participants=node("button","action-btn","عرض المشاركين والفائزين");participants.type="button";
      const list=node("div","challenge-participants");list.hidden=true;
      participants.addEventListener("click",()=>loadChallengeParticipants(challenge.id,list,participants));
      action.append(open,participants);card.append(action,list);host.append(card);
    });
  }
  async function loadChallengeParticipants(challengeId,host,button){
    if(!host.hidden){host.hidden=true;return;}
    host.hidden=false;host.replaceChildren(node("p","loading","جارٍ تحميل المشاركين…"));button.disabled=true;
    try{
      const result=await api("/api/admin/challenges/"+challengeId+"/entries");
      host.replaceChildren();
      if(!(result.participants||[]).length){host.append(node("p","empty-state","لا توجد مشاركات مقبولة في هذا التحدي بعد."));return;}
      result.participants.forEach((participant,index)=>{
        const row=node("div","challenge-participant-row"),copy=node("div");
        copy.append(node("strong","",participant.display_name||"عضو"),node("small","",participant.entries+" مشاركة · "+(Number(participant.points||0)+Number(participant.score||0))+" نقطة"));
        const actions=node("div","challenge-participant-actions");
        const copyId=node("button","copy-id-btn","نسخ معرف الحساب");copyId.type="button";
        copyId.addEventListener("click",()=>navigator.clipboard?.writeText(participant.user_id).then(()=>toast("تم نسخ معرف الحساب.")).catch(()=>toast(participant.user_id)));
        const award=node("button","action-btn approve","منح جائزة");award.type="button";
        award.addEventListener("click",()=>awardWinner(challengeId,participant.user_id,award,index+1));
        actions.append(copyId,award);row.append(copy,actions);host.append(row);
      });
      const challenge=challenges.find(item=>Number(item.id)===Number(challengeId));
      if(["judges","hybrid"].includes(challenge?.scoring_method)){
        const section=node("section","challenge-scoring-section");
        section.append(node("h4","","تقييم المشاركات"));
        (result.entries||[]).forEach(entry=>{
          const row=node("div","challenge-score-row"),copy=node("div");
          copy.append(node("strong","",entry.display_name+" · "+entry.task_title),
            node("small","",entry.source_type+" · "+dateLabel(entry.created_at)+" · "+Number(entry.points_awarded||0)+" نقطة تلقائية"));
          const actions=node("div","challenge-score-actions");
          const score=node("span","challenge-score-value",Number(entry.score||0)+" درجة");
          const button=node("button","action-btn","تقييم");button.type="button";
          button.addEventListener("click",async()=>{
            const value=window.prompt("الدرجة من 0 إلى 10000:",String(entry.score||0));
            if(value===null)return;
            const scoreValue=Number(value);
            if(!Number.isFinite(scoreValue)||scoreValue<0||scoreValue>10000)return toast("الدرجة غير صالحة.");
            const note=window.prompt("ملاحظة للمراجعة (اختياري):",entry.review_note||"")||"";
            button.disabled=true;
            try{
              await api("/api/admin/challenges/"+challengeId+"/entries/"+entry.id+"/score",{
                method:"POST",body:JSON.stringify({score:scoreValue,review_note:note})
              });
              entry.score=scoreValue;entry.review_note=note;score.textContent=scoreValue+" درجة";
              toast("تم حفظ تقييم المشاركة.");
            }catch(error){toast(error.message||"تعذر حفظ التقييم.");}
            finally{button.disabled=false;}
          });
          actions.append(score,button);row.append(copy,actions);section.append(row);
        });
        host.append(section);
      }
    }catch(error){host.replaceChildren(node("p","empty-state",error.message||"تعذر تحميل المشاركين."));}
    finally{button.disabled=false;}
  }
  async function awardWinner(challengeId,userId,button,suggestedRank){
    const rank=Number(window.prompt("ترتيب الفائز؟",String(suggestedRank||1)));
    if(!Number.isInteger(rank)||rank<1)return toast("ترتيب الفوز غير صالح.");
    const prize=window.prompt("اسم الجائزة؟","المركز "+rank);
    const points=Number(window.prompt("كم نقطة تُضاف إلى رصيد الفائز؟",rank===1?"20":rank===2?"10":"5"));
    if(!Number.isFinite(points)||points<0)return toast("قيمة النقاط غير صالحة.");
    button.disabled=true;
    try{
      await api("/api/admin/challenges/"+challengeId+"/winners",{method:"POST",body:JSON.stringify({user_id:userId,rank,prize_label:prize,points})});
      toast("تم تسجيل الجائزة وإضافة نقاطها.");await loadAll();
    }catch(error){toast(error.message||"تعذرت إضافة الجائزة.");button.disabled=false;}
  }
  let html5QrCode=null,qrScannerPromise=null;
  function loadHtml5QrCode(){
    if(window.Html5Qrcode)return Promise.resolve(window.Html5Qrcode);
    if(qrScannerPromise)return qrScannerPromise;
    qrScannerPromise=new Promise((resolve,reject)=>{
      const script=document.createElement("script");
      script.src="https://cdn.jsdelivr.net/npm/html5-qrcode@2.3.8/html5-qrcode.min.js";
      script.async=true;
      script.onload=()=>window.Html5Qrcode?resolve(window.Html5Qrcode):reject(new Error("مكتبة قراءة QR غير متاحة."));
      script.onerror=()=>{qrScannerPromise=null;reject(new Error("تعذر تحميل قارئ QR."));};
      document.head.appendChild(script);
    });
    return qrScannerPromise;
  }
  async function startQrCamera(){
    const panel=$("qrScannerPanel");panel.hidden=false;
    try{
      const Reader=await loadHtml5QrCode();
      html5QrCode=new Reader("qrScannerViewport",{verbose:false});
      await html5QrCode.start({facingMode:"environment"},{fps:10,qrbox:{width:230,height:230}},
        async decoded=>{
          $("checkInToken").value=decoded;
          await stopQrCamera();
          toast("تمت قراءة رمز التذكرة. اضغط تأكيد الحضور.");
          $("checkInToken").focus();
        });
    }catch(error){
      await stopQrCamera();
      toast(error.message||"تعذر تشغيل الكاميرا. يمكنك لصق رمز التذكرة يدوياً.");
    }
  }
  async function stopQrCamera(){
    $("qrScannerPanel").hidden=true;
    if(html5QrCode){
      try{if(html5QrCode.isScanning)await html5QrCode.stop();await html5QrCode.clear();}catch(_error){}
      html5QrCode=null;
    }
  }

  async function checkIn(event){
    event.preventDefault();const submit=$("checkInSubmit");submit.disabled=true;
    $("checkInResult").textContent="جارٍ التحقق من التذكرة…";
    try{
      const eventId=Number($("checkInEventId").value),token=$("checkInToken").value.trim();
      const result=await api("/api/admin/events/"+eventId+"/check-in",{method:"POST",body:JSON.stringify({token})});
      $("checkInResult").textContent=result.message||"تم تأكيد الحضور."; $("checkInToken").value="";
      toast(result.message||"تم تأكيد الحضور.");await loadAll();
    }catch(error){$("checkInResult").textContent=error.message||"تعذر تأكيد الحضور.";}
    finally{submit.disabled=false;}
  }
  document.querySelectorAll("[data-panel]").forEach(btn=>btn.addEventListener("click",()=>{
    document.querySelectorAll("[data-panel]").forEach(x=>x.classList.toggle("active",x===btn));
    document.querySelectorAll(".workspace-panel").forEach(x=>x.classList.toggle("active",x.id==="panel-"+btn.dataset.panel));
  }));
  $("refreshAll").addEventListener("click",loadAll);$("refreshChallenges").addEventListener("click",loadAll);
  $("closeAttendees").addEventListener("click",()=>{$("attendeesPanel").hidden=true;activeAttendeeEvent=null;});
  $("checkInForm").addEventListener("submit",checkIn);
  $("startQrCamera").addEventListener("click",startQrCamera);
  $("stopQrCamera").addEventListener("click",stopQrCamera);
  window.addEventListener("pagehide",()=>{stopQrCamera().catch(()=>{});});
  loadAll();
})();