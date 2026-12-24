(()=>{
  "use strict";
  const $=selector=>document.querySelector(selector);
  const palettes={
    violet:{name:"بنفسجي",colors:["#17113f","#5d35b6","#d86bb0","#cbb4ff","#fff2ff"]},
    ocean:{name:"محيطي",colors:["#052c43","#126a9f","#77d4dc","#a6f4fa","#e9ffff"]},
    sunset:{name:"غروب",colors:["#4b1e56","#bb477c","#ffb66f","#ffe0a7","#fff4df"]},
    forest:{name:"غابة",colors:["#082d35","#1d806d","#b6d989","#c6f6d7","#f0ffe8"]},
    mono:{name:"هادئ",colors:["#1d2442","#56658c","#b7c0dc","#e1e8ff","#f5f7ff"]},
    rose:{name:"وردي",colors:["#50132f","#c13e78","#ffc0b8","#ffe0e7","#fff2f6"]},
    amber:{name:"ذهبي",colors:["#482509","#bd6f18","#ffd98a","#fff0bd","#fff8e7"]},
    ice:{name:"ثلجي",colors:["#132f55","#5798c9","#d8f1ff","#e1f8ff","#f1fbff"]},
    emerald:{name:"زمردي",colors:["#06372f","#118c75","#b9e8a8","#d2ffe0","#effff4"]}
  };
  const modes={lock:"شاشة القفل",home:"الشاشة الرئيسية",wallpaper:"الخلفية فقط"};
  const presets={aurora:"الشفق",mountain:"الجبال",waves:"الموج",minimal:"بسيط",geometry:"هندسي",dots:"نقاط",stripes:"خطوط"};
  let item=null,themeUrl="";
  function toast(message){const node=$("#creationToast");node.textContent=message;node.classList.add("show");clearTimeout(toast.timer);toast.timer=setTimeout(()=>node.classList.remove("show"),2800)}
  function safeUrl(value){try{const u=new URL(String(value||""));return u.protocol==="https:"?u.href:""}catch(_error){return ""}}
  function text(id,value){$(id).textContent=value||"—"}
  function categoryInfo(data){
    const c=data.config||{},mode=String(c.screenMode||"").toLowerCase();
    if(modes[mode])return modes[mode];
    const tool=String(c.tool||data.category||"").toLowerCase();
    if(tool==="lock")return modes.lock;
    if(["icons","theme","widget"].includes(tool))return modes.home;
    return modes.wallpaper;
  }
  function render(data){
    item=data;
    const c=data.config||{},palette=palettes[c.palette]||palettes.violet;
    const imageUrl=safeUrl(data.image_url);
    if(!imageUrl)throw new Error("صورة التصميم غير متاحة");
    $("#creationPreviewImage").src=imageUrl;
    if(c.maker3d&&c.maker3d.shape){ // animated preview with the exact maker engine + saved config
      const img=$("#creationPreviewImage"),cv=$("#m3Canvas"),badge=$("#creationAnimatedBadge");
      import("/studio-3d.js?v=20261224-maker3d-6").then(()=>{ if(window.WHMaker3D&&window.WHMaker3D.applyConfig(c.maker3d)){ img.hidden=true; cv.hidden=false; if(badge)badge.hidden=false; $("#creationResolution").textContent="WallpaperHub Studio · متحرك"; } }).catch(()=>{ /* static image stays */ });
    }
    const applyLink=$("#applyCreationTheme");
    if(applyLink)applyLink.href="/studio.html?import="+encodeURIComponent(data.id);
    $("#creationPreviewImage").alt=data.title||"إبداع من المجتمع";
    text("#creationTitle",data.title||"إبداع من المجتمع");
    text("#creationDescription",c.subtitle||"تصميم شاركه أحد أعضاء مجتمع WallpaperHub.");
    text("#creationKind",categoryInfo(data));text("#creationAuthor",(c.authorName||c.author||"عضو المجتمع"));loadSimilar(data);
    text("#creationDate",data.created_at?new Date(data.created_at).toLocaleDateString("ar-MA",{year:"numeric",month:"long",day:"numeric"}):"—");
    text("#creationPreset",presets[c.preset]||"تصميم مخصص");
    text("#creationPaletteName",palette.name);
    $("#creationBadges").replaceChildren();
    [categoryInfo(data),palette.name,c.maker3d?"خلفية متحركة":(c.preset?presets[c.preset]||"نمط مخصص":"نمط مخصص")].filter(Boolean).forEach(label=>{const b=document.createElement("span");b.className="creation-badge";b.textContent=label;$("#creationBadges").appendChild(b)});
    $("#creationColors").replaceChildren();
    palette.colors.forEach(color=>{const swatch=document.createElement("span");swatch.className="creation-color-swatch";swatch.style.background=color;swatch.title=color;swatch.setAttribute("aria-label",color);$("#creationColors").appendChild(swatch)});
    themeUrl=safeUrl(c.themeUrl);
    const themeButton=$("#downloadCreationTheme");
    themeButton.disabled=!themeUrl;
    $("#creationThemeNote").textContent=themeUrl?"حزمة ZIP جاهزة: الخلفية وتسع أيقونات PNG وملف معلومات.":"هذا التصميم نُشر قبل إضافة ملفات الثيم، لذلك لا يتوفر له ملف ZIP بعد.";
    $("#creationLoading").classList.add("hidden");
    $("#creationNotFound").classList.add("hidden");
    $("#creationDetail").classList.remove("hidden");
    document.title=(data.title||"إبداع من المجتمع")+" | WallpaperHub";
  }
  async function load(){
    const id=new URLSearchParams(location.search).get("id");
    if(!id||id.length>100){showNotFound();return}
    try{
      const configResponse=await fetch("/api/supabase/config",{cache:"no-store"});
      if(!configResponse.ok)throw new Error("تعذر الاتصال بقاعدة البيانات");
      const cfg=await configResponse.json(),base=String(cfg.url||"").replace(/\/+$/,""),key=String(cfg.anonKey||"");
      if(!base||!key)throw new Error("إعدادات قاعدة البيانات غير مكتملة");
      const query=new URLSearchParams({select:"id,title,category,config,image_url,wallpaper_url,user_id,created_at",id:"eq."+id,visibility:"eq.published",limit:"1"});
      const response=await fetch(base+"/rest/v1/studio_designs?"+query.toString(),{headers:{apikey:key,Authorization:"Bearer "+key,Accept:"application/json"},cache:"no-store"});
      if(!response.ok)throw new Error("تعذر تحميل التصميم");
      const rows=await response.json();
      if(!Array.isArray(rows)||!rows.length){showNotFound();return}
      render(rows[0]);
    }catch(error){console.error("COMMUNITY CREATION DETAIL:",error);showNotFound(error.message||"تعذر تحميل التصميم")}
  }
  function showNotFound(message){$("#creationLoading").classList.add("hidden");$("#creationDetail").classList.add("hidden");$("#creationNotFound").classList.remove("hidden");if(message)$("#creationNotFound p").textContent=message}
  async function downloadUrl(url,fileName,button){
    if(!url)return;
    const original=button.innerHTML;button.disabled=true;button.innerHTML='<span class="material-icons-round">sync</span><span>جاري تجهيز الملف...</span>';
    try{
      const response=await fetch(url,{mode:"cors",cache:"no-store"});
      if(!response.ok)throw new Error("download");
      const blob=await response.blob(),objectUrl=URL.createObjectURL(blob),link=document.createElement("a");
      link.href=objectUrl;link.download=fileName;document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(objectUrl),3000);toast("بدأ تنزيل الملف");
    }catch(_error){
      const link=document.createElement("a");link.href=url;link.target="_blank";link.rel="noopener noreferrer";link.download=fileName;document.body.appendChild(link);link.click();link.remove();toast("فتح رابط الملف؛ سيبدأ التنزيل حسب المتصفح");
    }finally{button.disabled=false;button.innerHTML=original}
  }
  $("#downloadCreationImage").addEventListener("click",()=>{if(item)downloadUrl(safeUrl(item.image_url),"wallpaperhub-creation.png",$("#downloadCreationImage"))});
  $("#downloadCreationTheme").addEventListener("click",()=>downloadUrl(themeUrl,"wallpaperhub-theme.zip",$("#downloadCreationTheme")));
  $("#copyCreationLink").addEventListener("click",async()=>{
    const value=location.href;
    try{await navigator.clipboard.writeText(value);toast("تم نسخ رابط الإبداع")}
    catch(_error){const input=document.createElement("textarea");input.value=value;document.body.appendChild(input);input.select();document.execCommand("copy");input.remove();toast("تم نسخ الرابط")}
  });

  function cleanWallpaperUrl(){const c=(item&&item.config)||{};return safeUrl(item&&item.wallpaper_url)||safeUrl(c.cleanWallpaperUrl)||safeUrl(c.backgroundUrl)||""}
  function authToken(){try{for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(k&&k.includes("auth-token")){const v=JSON.parse(localStorage.getItem(k)||"{}");if(v&&v.access_token)return v.access_token;if(v&&v.currentSession&&v.currentSession.access_token)return v.currentSession.access_token}}}catch(_e){}return ""}
  $("#activateTheme").addEventListener("click",()=>{
    const maker=item&&item.config&&item.config.maker3d;
    if(maker&&window.WallpaperHubAndroid&&typeof window.WallpaperHubAndroid.setLiveWallpaper==="function"){
      try{window.WallpaperHubAndroid.setLiveWallpaper(JSON.stringify(maker));toast("جارٍ تفعيل الخلفية الحية المتحركة…");return}catch(_e){}
    }
    if(maker)toast("هذا تصميم متحرك: افتحه في الاستوديو ليتحرك وتنزّل فيديوه، أو حدّث التطبيق للخلفية الحية");
    const url=cleanWallpaperUrl()||safeUrl(item&&item.image_url);
    if(!url){toast("الخلفية النظيفة غير متاحة لهذا التيم");return}
    if(!cleanWallpaperUrl())toast("تنبيه: هذا التيم قديم، قد تحتوي الصورة على ساعة وأيقونات");
    if(window.WallpaperHubAndroid){$("#activateTargets").hidden=false;return}
    downloadUrl(url,"wallpaperhub-theme-wallpaper.png",$("#activateTheme"));
  });
  document.querySelectorAll("#activateTargets button").forEach(btn=>btn.addEventListener("click",()=>{
    const url=cleanWallpaperUrl()||safeUrl(item&&item.image_url),target=btn.dataset.target;
    try{
      if(window.WallpaperHubAndroid&&typeof window.WallpaperHubAndroid.setWallpaperTarget==="function")window.WallpaperHubAndroid.setWallpaperTarget(url,target);
      else if(window.WallpaperHubAndroid&&window.WallpaperHubAndroid.setWallpaper)window.WallpaperHubAndroid.setWallpaper(url);
      toast("جاري تعيين الخلفية...");
    }catch(_e){toast("تعذر تعيين الخلفية من التطبيق")}
    $("#activateTargets").hidden=true;
  }));
  async function studioAction(path,confirmMsg){
    if(!item)return;const token=authToken();
    if(!token){toast("سجّل الدخول أولاً");return}
    if(confirmMsg&&!window.confirm(confirmMsg))return;
    try{
      const r=await fetch(path,{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify({id:item.id})});
      const out=await r.json().catch(()=>({}));
      if(!r.ok)throw new Error(out.message||"تعذر تنفيذ العملية");
      toast(out.message||"تمت العملية");
      if(path.includes("unpublish"))setTimeout(()=>location.href="/home.html#communityCreationsShowcase",900);
    }catch(e){toast(e.message||"تعذر تنفيذ العملية")}
  }
  $("#reportCreation").addEventListener("click",()=>studioAction("/api/studio/report","التبليغ عن هذا التيم؟"));
  $("#unpublishCreation").addEventListener("click",()=>studioAction("/api/studio/unpublish","إلغاء نشر هذا التيم؟"));
  // show unpublish if token exists (server enforces ownership)
  function isOwner(){try{const t=authToken();if(!t||!item)return false;const payload=JSON.parse(atob(t.split(".")[1].replace(/-/g,"+").replace(/_/g,"/")));return String(payload.sub||"")===String(item.user_id||"")}catch(_e){return false}}
  const ownerTimer=setInterval(()=>{if(item){clearInterval(ownerTimer);if(isOwner()){const u=$("#unpublishCreation");if(u)u.hidden=false}}},400);setTimeout(()=>clearInterval(ownerTimer),8000);
  $("#shareCreation").addEventListener("click",async()=>{const data={title:item?item.title:"WallpaperHub",text:"شوف هاد التيم في WallpaperHub",url:location.href};try{if(navigator.share)await navigator.share(data);else{await navigator.clipboard.writeText(location.href);toast("تم نسخ الرابط")}}catch(_e){}});
  async function loadSimilar(current){try{const cfgR=await fetch("/api/supabase/config",{cache:"no-store"});if(!cfgR.ok)return;const cfg=await cfgR.json(),base=String(cfg.url||"").replace(/\/+$/,""),key=String(cfg.anonKey||"");const q=new URLSearchParams({select:"id,title,image_url",visibility:"eq.published",id:"neq."+current.id,order:"created_at.desc",limit:"8"});const r=await fetch(base+"/rest/v1/studio_designs?"+q,{headers:{apikey:key,Authorization:"Bearer "+key}});if(!r.ok)return;const rows=await r.json();if(!Array.isArray(rows)||!rows.length)return;const grid=$("#creationSimilarGrid");grid.replaceChildren();rows.forEach(row=>{const img=safeUrl(row.image_url);if(!img)return;const a=document.createElement("a");a.href="/community-creation.html?id="+encodeURIComponent(row.id);const im=document.createElement("img");im.src=img;im.loading="lazy";im.alt=row.title||"";const sp=document.createElement("span");sp.textContent=row.title||"تيم";a.append(im,sp);grid.appendChild(a)});if(grid.children.length)$("#creationSimilar").classList.remove("hidden")}catch(_e){}}
  load();
})();