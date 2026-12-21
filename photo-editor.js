(()=>{
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const c=$("#canvas"), x=c.getContext("2d"), file=$("#file"), stage=$("#stage"), toast=$("#toast");
const params=new URLSearchParams(window.location.search);
const requestedMode=params.get("mode");
const editorMode=["wallpaper","photo","video"].includes(requestedMode)?requestedMode:"photo";
const editorModeCopy={
 wallpaper:{label:"محرر الخلفيات",import:"استيراد خلفية",title:"جهّز خلفية هاتفك",description:"اختر صورة واضبطها على أبعاد الهاتف، ثم صدّرها بجودة عالية.",pick:"اختيار خلفية",video:"استيراد فيديو",formats:"JPG · PNG · WEBP · AVIF — أبعاد مقترحة 9:16"},
 photo:{label:"محرر الصور",import:"استيراد صورة",title:"ابدأ مشروعك الإبداعي",description:"استورد صورة، ثم استخدم أدوات الألوان والطبقات والنصوص والتأثيرات.",pick:"اختيار صورة",video:"استيراد فيديو",formats:"صور JPG · PNG · WEBP · AVIF"},
 video:{label:"محرر الفيديو",import:"استيراد فيديو",title:"أنشئ فيديوك بأسلوبك",description:"أضف مقطعاً أو عدة مقاطع، رتّبها على الخط الزمني ثم حرّرها وصدّرها.",pick:"اختيار فيديو",video:"إضافة عدة فيديوهات",formats:"MP4 · WEBM · MOV — يعتمد التشغيل والتصدير على دعم المتصفح"}
}[editorMode];
document.body.classList.add("editor-mode-"+editorMode);
file.accept=editorMode==="video"?"video/*,.mp4,.m4v,.mov,.webm":"image/*,.jpg,.jpeg,.png,.webp,.avif,.gif,.bmp,.heic,.heif";
$("#editorModeLabel").textContent=editorModeCopy.label;
$("#importLabel").textContent=editorModeCopy.import;
$("#emptyTitle").textContent=editorModeCopy.title;
$("#emptyDescription").textContent=editorModeCopy.description;
$("#pickEmptyLabel").textContent=editorModeCopy.pick;
$("#pickVideoLabel").textContent=editorModeCopy.video;
$("#emptyFormats").textContent=editorModeCopy.formats;
$$("[data-editor-mode-link]").forEach(link=>{
 const active=link.dataset.editorModeLink===editorMode;
 link.classList.toggle("active",active);
 if(active)link.setAttribute("aria-current","page");else link.removeAttribute("aria-current");
});
let img=null, zoom=1, ratio=editorMode==="wallpaper"?"9:16":"free", drawMode=null, history=[], hi=-1, draggingText=null, selectedElement=null, pointerDown=false, activeStickerTab="emoji", exportQuality=0.92;
let imageLoadToken=0;
const isImageFile=f=>Boolean(f&&((/^image\//i.test(f.type||"")&&!/svg/i.test(f.type||""))||/\.(jpe?g|png|webp|avif|gif|bmp|heic|heif)$/i.test(f.name||"")));
const isVideoFile=f=>Boolean(f&&((/^video\//i.test(f.type||""))||/\.(mp4|m4v|mov|webm|mkv|avi|3gp)$/i.test(f.name||"")));
const isAudioFile=f=>Boolean(f&&((/^audio\//i.test(f.type||""))||/\.(mp3|m4a|aac|wav|ogg|opus|flac)$/i.test(f.name||"")));
const activePointers=new Map(); let pinchStartDistance=0, pinchStartZoom=1, pinchActive=false, pinchStartSize=0;
let state={brightness:0,contrast:0,saturation:0,temperature:0,tint:0,fade:0,sharpness:0,opacity:100,vignette:0,glow:0,grain:0,blur:0,edge:0,filter:"none",rot:0,fh:1,fv:1,draw:[],texts:[],stickers:[],frame:"none",frameSize:0,background:"none"};

const defaults=()=>({brightness:0,contrast:0,saturation:0,temperature:0,tint:0,fade:0,sharpness:0,opacity:100,vignette:0,glow:0,grain:0,blur:0,edge:0,filter:"none",rot:0,fh:1,fv:1,draw:[],texts:[],stickers:[],frame:"none",frameSize:0,background:"none"});
const defs=["brightness","contrast","saturation","temperature","tint","fade","sharpness","opacity"];
const effects=["vignette","glow","grain"];
const lightDefs=[["brightness","☀️ السطوع",-100,100],["contrast","◐ التباين",-100,100],["saturation","🎨 التشبع",-100,100],["temperature","🌡️ الحرارة",-100,100],["tint","🟣 الصبغة",-100,100],["fade","🌫️ الباهت",-100,100],["sharpness","🔍 الحدة",-100,100],["opacity","💧 العتامة",10,100]];
const effectDefs=[["vignette","🌑 تظليل الأطراف",0,100],["glow","🌟 توهج",0,100],["grain","📼 حبيبات",0,100]];
const extraLight=[["exposure","☀️ Exposure",-100,100],["highlights","✨ Highlights",-100,100],["shadows","🌘 Shadows",-100,100],["clarity","◆ Clarity",-100,100]];
state.exposure=0;state.highlights=0;state.shadows=0;state.clarity=0;

function note(m){toast.textContent=m;toast.classList.add("show");clearTimeout(note.t);note.t=setTimeout(()=>toast.classList.remove("show"),1800)}
function hasImage(){if(!img&&!document.body.classList.contains("video-mode")){note("اختر صورة أو فيديو أولًا");return false}return true}
let renderFrameId=0;
function requestRender(){
  if(renderFrameId)return;
  renderFrameId=requestAnimationFrame(()=>{renderFrameId=0;render()});
}
function snap(){return{state:JSON.parse(JSON.stringify(state)),image:img,w:c.width,h:c.height}}
function save(){history=history.slice(0,hi+1);history.push(snap());if(history.length>8)history.shift();hi=history.length-1;buttons()}
function buttons(){$("#undo").disabled=hi<=0;$("#redo").disabled=hi>=history.length-1}
function restore(s){
  img=s.image||null;state=JSON.parse(JSON.stringify(s.state));c.width=s.w;c.height=s.h;c.hidden=!img;
  $("#emptyStage")?.classList.toggle("hidden",Boolean(img));$("#inlineControls")?.classList.toggle("has-image",Boolean(img));
  $("#info").textContent=img?(c.width+" × "+c.height+"px"):"لم يتم اختيار ملف";$("#sizeInfo").textContent=img?(c.width+" × "+c.height+"px"):"—";
  render();sync();if(img)fit();
}
function sync(){
  [...defs,...effects,...extraLight.map(a=>a[0])].forEach(k=>{const e=$("#"+k),v=$("#"+k+"V");if(e)e.value=state[k]??0;if(v)v.textContent=state[k]??0});
  $("#blur").value=state.blur;$("#blurV").textContent=state.blur;$("#edge").value=state.edge;$("#edgeV").textContent=state.edge;
  $("#frame").value=state.frameSize;$("#frameV").textContent=state.frameSize;
}
function fit(){if(!img||!c.width||!c.height)return;const r=stage.getBoundingClientRect();if(r.width<48||r.height<48)return;zoom=Math.max(.03,Math.min((r.width-40)/c.width,(r.height-40)/c.height,1));applyZoom()}
function applyZoom(){zoom=Math.max(.03,Math.min(5,zoom));c.style.width=Math.max(1,c.width*zoom)+"px";c.style.height=Math.max(1,c.height*zoom)+"px";$("#zoom").textContent=Math.round(zoom*100)+"%"}
function loadImageElement(file){
  return new Promise((resolve,reject)=>{
    const url=URL.createObjectURL(file),image=new Image();
    image.decoding="async";
    image.onload=()=>{URL.revokeObjectURL(url);resolve(image)};
    image.onerror=()=>{URL.revokeObjectURL(url);reject(new Error("تعذر قراءة الصورة في هذا المتصفح"))};
    image.src=url;
  });
}
async function load(f){
  if(!f)return;
  const request=++imageLoadToken;
  if(!isImageFile(f)){note("هذا الملف ليس صورة مدعومة. اختر JPG أو PNG أو WEBP أو AVIF");return}
  if(!f.size){note("ملف الصورة فارغ أو غير مكتمل");return}
  if(f.size>50*1024*1024){note("حجم الصورة كبير جدًا؛ اختر صورة أصغر من 50MB");return}
  const previousImage=img;
  note("جاري تحميل الصورة...");
  let decoded=null;
  try{
    if(typeof createImageBitmap==="function"){try{decoded=await createImageBitmap(f)}catch(_error){}}
    if(!decoded)decoded=await loadImageElement(f);
    if(request!==imageLoadToken){decoded.close?.();return}
    let sourceWidth=decoded.naturalWidth||decoded.width||0;
    let sourceHeight=decoded.naturalHeight||decoded.height||0;
    if(!sourceWidth||!sourceHeight)throw new Error("تعذر تحديد أبعاد الصورة");
    const scale=Math.min(1,5000/sourceWidth,5000/sourceHeight,Math.sqrt(8000000/(sourceWidth*sourceHeight)));
    let targetWidth=Math.max(1,Math.round(sourceWidth*scale));
    let targetHeight=Math.max(1,Math.round(sourceHeight*scale));
    if(scale<1&&typeof createImageBitmap==="function"){
      try{const smaller=await createImageBitmap(decoded,{resizeWidth:targetWidth,resizeHeight:targetHeight,resizeQuality:"high"});decoded.close?.();decoded=smaller;targetWidth=decoded.width;targetHeight=decoded.height}catch(_error){}
    }
    if(request!==imageLoadToken){decoded.close?.();return}
    c.width=targetWidth;c.height=targetHeight;
    img=decoded;if(previousImage&&previousImage!==decoded)previousImage.close?.();selectedElement=null;drawMode=null;draggingText=null;pointerDown=false;
    state=defaults();state.exposure=state.highlights=state.shadows=state.clarity=0;
    c.hidden=false;$("#inlineControls")?.classList.add("has-image");$("#emptyStage")?.classList.add("hidden");
    $("#info").textContent=c.width+" × "+c.height+"px";$("#sizeInfo").textContent=c.width+" × "+c.height+"px";
    history=[];hi=-1;render();save();fit();sync();
    note(scale<1?"تم تحميل الصورة مع تحسين حجمها للأداء":"تم تحميل الصورة بنجاح");
  }catch(error){
    if(request!==imageLoadToken)return;
    console.error("EDITOR IMAGE LOAD:",error);
    note(/heic|heif/i.test(f.name||"")?"هذا المتصفح لا يدعم صيغة HEIC؛ حوّل الصورة إلى JPG أو PNG":"تعذر فتح الصورة. جرّب صورة JPG أو PNG أو WEBP أخرى");
  }
}
function openEditorFilePicker(){
  if(!file)return note("تعذر الوصول إلى أداة اختيار الملفات");
  file.value="";
  // showPicker is the native path on modern mobile browsers; click is the fallback.
  if(typeof file.showPicker==="function"){
    try{file.showPicker();return;}catch(error){/* Continue with the compatible fallback. */}
  }
  file.click();
}
$("#pickTop")?.addEventListener("click",openEditorFilePicker);
$("#pickEmpty")?.addEventListener("keydown",event=>{
  if(event.key==="Enter"||event.key===" "){event.preventDefault();openEditorFilePicker();}
});
const toolNames={adjust:"الضبط",filters:"الفلاتر",transform:"القص والتحويل",text:"النصوص والعناوين",stickers:"الملصقات والإيموجي",draw:"الرسم",effects:"التأثيرات",light:"الإضاءة واللون",blur:"التمويه والتركيز",frame:"الإطار",background:"الخلفية",resize:"المقاس والتصدير",restore:"ترميم وتحسين"};
const inlineState={tool:"adjust",key:"brightness"};

const inlineLabels={
 brightness:["☀","السطوع",-100,100],contrast:["◐","التباين",-100,100],
 saturation:["◉","التشبع",-100,100],temperature:["🌡","الحرارة",-100,100],
 tint:["●","الصبغة",-100,100],fade:["◌","الباهت",-100,100],
 sharpness:["⌁","الحدة",-100,100],opacity:["◒","العتامة",10,100]
};
function inlineValue(k){return state[k]??0}
function inlineButton(label,value,active=false,icon=""){
 return `<button type="button" class="inline-option${active?" active":""}" data-inline-value="${value}">${icon?`<i>${icon}</i>`:""}${label}</button>`;
}
function setInlineToolActive(name){$$(".tool").forEach(b=>b.classList.toggle("active",b.dataset.tool===name))}
function inlineRender(name){
 const root=$("#inlineControls"),options=$("#inlineOptions"),actions=$("#inlineActions"),
 slider=$("#inlineSlider"),title=$("#inlineTitle"),kicker=$("#inlineKicker"),value=$("#inlineValue");
 if(!root)return;
 root.classList.remove("is-simple");options.innerHTML="";actions.innerHTML="";
 const setSlider=(key,label,min,max)=>{
   inlineState.key=key;title.textContent=label;slider.min=min;slider.max=max;slider.value=inlineValue(key);value.textContent=slider.value;
   slider.oninput=()=>{if(!hasImage())return;state[key]=+slider.value;value.textContent=slider.value;requestRender()};
   slider.onchange=save;
 };
 if(name==="adjust"){
   kicker.textContent="تعديل الصورة";
   options.innerHTML=Object.keys(inlineLabels).map(k=>{let a=inlineLabels[k];return inlineButton(a[1],k,k===inlineState.key,a[0])}).join("");
   options.querySelectorAll("[data-inline-value]").forEach(b=>b.onclick=()=>{
     inlineState.key=b.dataset.inlineValue;options.querySelectorAll(".inline-option").forEach(x=>x.classList.toggle("active",x===b));
     let a=inlineLabels[inlineState.key];setSlider(inlineState.key,a[1],a[2],a[3]);
   });
   if(!inlineLabels[inlineState.key])inlineState.key="brightness";let a=inlineLabels[inlineState.key];setSlider(inlineState.key,a[1],a[2],a[3]);return;
 }
 if(name==="filters"){
   kicker.textContent="الفلاتر";title.textContent="اختَر مظهرًا";value.textContent="";root.classList.add("is-simple");
   options.innerHTML=filterList.map(a=>inlineButton(a[1],a[0],state.filter===a[0])).join("");
   options.querySelectorAll("[data-inline-value]").forEach(b=>b.onclick=()=>{
     if(!hasImage())return;state.filter=b.dataset.inlineValue;options.querySelectorAll(".inline-option").forEach(x=>x.classList.toggle("active",x===b));
     render();save();note("تم تطبيق الفلتر");
   });return;
 }
 if(name==="transform"){
   kicker.textContent="القص والتحويل";title.textContent="تحويل سريع";value.textContent="";root.classList.add("is-simple");
   options.innerHTML=[["↺","يسار","rl"],["↻","يمين","rr"],["↔","قلب أفقي","fh"],["↕","قلب عمودي","fv"]].map(a=>inlineButton(a[1],a[2],false,a[0])).join("");
   actions.innerHTML=ratios.map(r=>`<button type="button" class="inline-action ${r===ratio?"primary":""}" data-inline-ratio="${r}">${r==="free"?"حر":r}</button>`).join("")+`<button type="button" class="inline-action primary" id="inlineCrop">تطبيق القص</button>`;
   options.querySelectorAll("[data-inline-value]").forEach(b=>b.onclick=()=>{if(!hasImage())return;let a=b.dataset.inlineValue;if(a==="rl"||a==="rr"){rotateImage(a==="rl"?-90:90);return}if(a==="fh")state.fh*=-1;if(a==="fv")state.fv*=-1;render();save();fit()});
   actions.querySelectorAll("[data-inline-ratio]").forEach(b=>b.onclick=()=>{ratio=b.dataset.inlineRatio;actions.querySelectorAll("[data-inline-ratio]").forEach(x=>x.classList.remove("primary"));b.classList.add("primary")});
   $("#inlineCrop").onclick=()=>$("#crop").click();return;
 }
 if(name==="draw"){
   kicker.textContent="الرسم";title.textContent="حجم الفرشاة";
   options.innerHTML=[["brush","🖌","فرشاة"],["eraser","⌫","ممحاة"],["marker","▰","هايلايتر"]].map(a=>inlineButton(a[2],a[0],drawMode===a[0],a[1])).join("");
   options.querySelectorAll("[data-inline-value]").forEach(b=>b.onclick=()=>{drawMode=drawMode===b.dataset.inlineValue?null:b.dataset.inlineValue;options.querySelectorAll(".inline-option").forEach(x=>x.classList.toggle("active",x.dataset.inlineValue===drawMode));title.textContent=drawMode==="eraser"?"حجم الممحاة":drawMode==="marker"?"حجم الهايلايتر":"حجم الفرشاة"});
   slider.min=1;slider.max=240;slider.value=$("#brush").value;value.textContent=slider.value;slider.oninput=()=>{$("#brush").value=slider.value;$("#brushV").textContent=slider.value;value.textContent=slider.value};slider.onchange=save;
   actions.innerHTML=`<button type="button" class="inline-action" id="inlineDrawColor">لون الفرشاة</button>`;$("#inlineDrawColor").onclick=()=>$("#drawColor").click();return;
 }
 if(name==="blur"){
   kicker.textContent="محو / تمويه";title.textContent="التمويه";
   options.innerHTML=[["blur","تمويه","◌"],["edge","توهج الحواف","✦"]].map(a=>inlineButton(a[1],a[0],a[0]==="blur",a[2])).join("");
   const apply=()=>{let k=inlineState.key==="edge"?"edge":"blur";inlineState.key=k;title.textContent=k==="edge"?"توهج الحواف":"التمويه";slider.min=0;slider.max=k==="edge"?100:24;slider.value=state[k]??0;value.textContent=slider.value;slider.oninput=()=>{state[k]=+slider.value;value.textContent=slider.value;requestRender()};slider.onchange=save};
   inlineState.key="blur";options.querySelectorAll("[data-inline-value]").forEach(b=>b.onclick=()=>{inlineState.key=b.dataset.inlineValue;options.querySelectorAll(".inline-option").forEach(x=>x.classList.toggle("active",x===b));apply()});apply();return;
 }
 if(name==="frame"){
   kicker.textContent="الإطار";title.textContent="سُمك الإطار";
   options.innerHTML=[["none","بدون"],["white","أبيض"],["black","أسود"],["neon","نيون"],["gradient","تدرج"],["polaroid","بولارويد"]].map(a=>inlineButton(a[1],a[0],state.frame===a[0])).join("");
   options.querySelectorAll("[data-inline-value]").forEach(b=>b.onclick=()=>{state.frame=b.dataset.inlineValue;options.querySelectorAll(".inline-option").forEach(x=>x.classList.toggle("active",x===b));render();save()});
   slider.min=0;slider.max=100;slider.value=state.frameSize;value.textContent=slider.value;slider.oninput=()=>{state.frameSize=+slider.value;value.textContent=slider.value;requestRender()};slider.onchange=save;return;
 }
 if(name==="stickers"){
   kicker.textContent="الملصقات";title.textContent=selectedElement?"حجم العنصر المحدد":"أضف ملصقًا";value.textContent="";root.classList.add("is-simple");
   const categories=[ ["emoji","وجوه"],["hands","أيدي"],["nature","طبيعة"],["love","حب"],["objects","أشياء"],["food","طعام"],["sport","رياضة"],["symbols","رموز"],["shapes","أشكال"],["badges","شعارات"] ];
   const stickerSets={
    emoji:"😀 😃 😄 😁 😆 😅 😂 🤣 🥲 🥹 😊 😇 🙂 🙃 😉 😌 😍 🥰 😘 😗 😙 😚 😋 😛 😜 🤪 🤨 🧐 🤓 😎 🥸 🤩 🥳 😏 😒 😞 😔 😟 😕 🙁 ☹️ 😣 😖 😫 😩 🥺 😢 😭 😤 😠 😡 🤬 🤯 😳 🥵 🥶 😱 😨 😰 😥 😓 🤗 🤔 🫣 🤭 🫢 🫡 🤫 🫠 🤥 😶 😐 😑 😬 🫨 🙄 😯 😦 😧 😮 😲 🥱 😴 🤤 😪 😵 🤐 🥴 🤢 🤮 🤧 😷 🤒 🤕 🤑 🤠 😈 👿 👹 👺 💀 ☠️ 👻 👽 👾 🤖 💩 🤡 👺" ,
    nature:"🌈 ☀️ 🌤️ ⛅ 🌥️ ☁️ 🌦️ 🌧️ ⛈️ 🌩️ 🌨️ ❄️ ☃️ ⛄ 🌬️ 💨 🌪️ 🌫️ 🌙 🌛 🌜 🌝 🌞 ⭐ 🌟 ✨ ⚡ 🔥 💧 💦 ☔ 🌊 🌍 🌎 🌏 🌕 🌖 🌗 🌘 🌑 🌒 🌓 🌔 🌱 🌿 ☘️ 🍀 🍃 🍂 🍁 🌵 🌴 🌳 🌲 🪴 🌷 🌹 🥀 🌺 🌸 🌼 🌻 💐 🪻 🦋 🐝 🐞 🐢 🐬 🐳 🐠 🐙 🦜 🦚 🦄 🐈 🐕 🐼 🦊 🐸 🐯 🦁 🐻 🐨 🐰 🦉 🦋",
    love:"❤️ 🩷 🧡 💛 💚 💙 🩵 💜 🤎 🖤 🩶 🤍 💔 ❤️‍🔥 ❤️‍🩹 ❣️ 💕 💞 💓 💗 💖 💘 💝 💟 💌 💋 💍 💎 🫶 🤝 🥰 😍 😘 💐 🌹 🌷 💑 💏",
    objects:"📱 💻 🖥️ ⌨️ 🖱️ 🎥 📷 📸 🎞️ 📺 🎧 🎤 🎼 🎹 🎸 🥁 🎮 🕹️ 💿 💾 🔋 🔌 💡 🔦 🕯️ 📚 📖 ✏️ 🖊️ 🖋️ 📝 📌 📍 ✂️ 🧷 🔒 🔑 🗝️ ⚙️ 🛠️ 🔨 🧲 🧰 🧪 🧬 🔭 🚀 🛸 ✈️ 🚗 🏎️ 🚲 🛵 🏆 🥇 🏅 🎖️ 🎁 🎈 🎉 🎊 🎀 🪄 🪩",
    food:"🍎 🍏 🍐 🍊 🍋 🍌 🍉 🍇 🍓 🫐 🍈 🍒 🍑 🥭 🍍 🥥 🥝 🍅 🫒 🥑 🍆 🥔 🥕 🌽 🌶️ 🫑 🥒 🥬 🥦 🧄 🧅 🍄 🥜 🌰 🍞 🥐 🥨 🧀 🥚 🍳 🧇 🥞 🧈 🍗 🍖 🌭 🍔 🍟 🍕 🫓 🥪 🥙 🌮 🌯 🫔 🥗 🥘 🍝 🍜 🍲 🍛 🍣 🍱 🥟 🍤 🍙 🍚 🍘 🍥 🥠 🥮 🍢 🍡 🍧 🍨 🍦 🥧 🧁 🍰 🎂 🍮 🍭 🍬 🍫 🍿 🍩 🍪 🥛 ☕ 🧋 🧃 🥤 🍵 🍶 🍺",
    symbols:"✨ 💫 ⭐ 🌟 ⚡ 🔥 💥 💯 ✅ ✔️ ☑️ ❌ ❎ ➕ ➖ ➗ ✖️ ♾️ 💲 💱 ™️ ©️ ®️ ⚠️ 🚫 ⛔ 🔞 🔰 ♻️ 🔱 ⚜️ 🔆 🔅 🔝 🔛 🔜 🔚 🔙 ⬆️ ⬇️ ⬅️ ➡️ ↗️ ↘️ ↙️ ↖️ 🔄 🔃 🔁 🔂 ▶️ ⏸️ ⏹️ ⏺️ ⏭️ ⏮️ 🔀 🔔 🔕 💤 🆕 🆒 🆓 🆙 🆗 🆘 🆔 🅰️ 🅱️ 🅾️ 🆎 🅿️ 🔴 🟠 🟡 🟢 🔵 🟣 ⚫ ⚪ 🟤 🔺 🔻 🔸 🔹 🔶 🔷",
    shapes:"◆ ◇ ● ○ ■ □ ▲ △ ▼ ▽ ★ ☆ ✦ ✧ ✚ ✕ ♡ ♥ ☾ ☀ ☁ ☂ ✓ ➜ ➤ ∞ @ # ❖ ❂ ❉ ❋ ❇ ❈ ✳ ✴ ✵ ✶ ✷ ✸ ✹ ✺ ✻ ✼ ✽ ✾ ✿ ❀ ❁ ❃ ❄ ❅ ❆ ⌁ ⌘ ⌖ ⌗ ⊕ ⊗ ⊙ ⊛ ⊞ ⊟ ⊠ ⊡ ◈ ◉ ◎ ◌ ◍ ◐ ◑ ◒ ◓ ◔ ◕",
    hands:"👍 👎 👌 🤌 🤏 ✌️ 🤞 🫰 🤟 🤘 🤙 👈 👉 👆 👇 ☝️ ✋ 🤚 🖐️ 🖖 👋 🤲 👐 🙌 👏 🤝 🙏 ✍️ 💅 🤳 💪 🦾 🦿 🦵 🦶 👂 🦻 👃 🧠 🫀 🫁 🦷 🦴 👀 👁️ 👅 👄 🫦",
    sport:"⚽ 🏀 🏈 ⚾ 🥎 🎾 🏐 🏉 🥏 🎱 🪀 🏓 🏸 🏒 🏑 🥍 🏏 🪃 🥅 ⛳ 🪁 🏹 🎣 🤿 🥊 🥋 🎽 🛹 🛼 🛷 ⛸️ 🥌 🎿 ⛷️ 🏂 🪂 🏋️ 🤼 🤸 🤺 🤾 🏌️ 🏇 🧘 🏄 🏊 🚣 🧗 🚵 🚴 🏆 🥇 🥈 🥉 🏅 🎖️ 🏵️ 🎗️ 🎫 🎟️ 🎪 🤹 🎭 🩰 🎨 🎬 🎤 🎧 🎼 🎹 🥁 🎷 🎺 🪗 🎸 🪕 🎻 🎲 ♟️ 🎯 🎳 🎮 🎰 🧩",
    badges:"SALE NEW HOT VIP LIVE PRO 2026 WOW LIMITED FREE TOP EDIT MOOD LOVE URBAN DREAM FOLLOW LIKE SHARE SUBSCRIBE OFFICIAL PREMIUM EXCLUSIVE TRENDING BEST PICK SPECIAL SALE 50% 70% OMG COOL NICE FRESH VIBE STYLE ART DESIGN DROP NOW ON AIR MADE WITH LOVE"
   };
   const chosen=activeStickerTab in stickerSets?activeStickerTab:"emoji";
   const set=stickerSets[chosen].split(/\s+/).filter(Boolean);
   actions.innerHTML=`<div class="sticker-categories">${categories.map(([k,l])=>`<button type="button" class="inline-action ${k===chosen?"primary":""}" data-sticker-category="${k}">${l}</button>`).join("")}</div><input class="sticker-search" id="stickerSearch" type="search" placeholder="ابحث عن ملصق أو رمز..." aria-label="البحث عن ملصق"><div class="sticker-grid" id="stickerGrid"></div><div class="sticker-edit-controls"><label>الحجم <input id="stickerSize" type="range" min="16" max="420" value="${selectedElement?.type==="sticker"?state.stickers[selectedElement.index]?.s||110:110}"></label><button type="button" class="inline-action" id="stickerRotate">تدوير 15°</button><button type="button" class="inline-action" id="stickerDelete">حذف المحدد</button></div>`;
   const grid=$("#stickerGrid");
   const renderGrid=(query="")=>{const q=query.trim().toLowerCase();const vals=set.filter(v=>!q||v.toLowerCase().includes(q));grid.innerHTML=vals.map((v,i)=>`<button type="button" class="sticker-pick" data-sticker-pick="${i}" aria-label="إضافة ${v}">${v}</button>`).join("");grid.querySelectorAll("[data-sticker-pick]").forEach((b,i)=>b.onclick=()=>addSticker(vals[i]));};
   renderGrid();$("#stickerSearch").oninput=e=>renderGrid(e.target.value);
   actions.querySelectorAll("[data-sticker-category]").forEach(b=>b.onclick=()=>{activeStickerTab=b.dataset.stickerCategory;inlineRender("stickers")});
   $("#stickerSize").oninput=e=>{if(!selectedElement||selectedElement.type!=="sticker")return;const o=state.stickers[selectedElement.index];if(o){o.s=+e.target.value;value.textContent=o.s;requestRender()}};$("#stickerSize").onchange=save;
   $("#stickerRotate").onclick=()=>{if(!selectedElement||selectedElement.type!=="sticker")return note("حدد ملصقًا من الصورة أولًا");const o=state.stickers[selectedElement.index];if(o){o.r=(o.r||0)+15;render();save()}};
   $("#stickerDelete").onclick=()=>{if(!selectedElement)return note("حدد عنصرًا من الصورة أولًا");if(selectedElement.type==="sticker")state.stickers.splice(selectedElement.index,1);else state.texts.splice(selectedElement.index,1);selectedElement=null;render();save();inlineRender("stickers")};
   actions.querySelector("#stickerSearch")?.focus({preventScroll:true});return;
 }
 if(name==="text"){
   kicker.textContent="النصوص";title.textContent=selectedElement?.type==="text"?"حجم النص المحدد":"حجم النص الجديد";
   actions.innerHTML=`<input id="inlineText" type="text" placeholder="اكتب النص هنا..." style="flex:1;min-width:140px;height:40px;border:1px solid #e0e2e7;border-radius:10px;padding:0 10px;outline:0"><button type="button" class="inline-action primary" id="inlineAddText">إضافة نص</button><button type="button" class="inline-action" id="inlineTextDelete">حذف المحدد</button><button type="button" class="inline-action" id="inlineTextRotate">تدوير 15°</button>`;
   const selectedText=selectedElement?.type==="text"?state.texts[selectedElement.index]:null;
   slider.min=8;slider.max=420;slider.value=selectedText?.s||(+$("#fontSize").value||56);value.textContent=slider.value;slider.oninput=()=>{const size=+slider.value;$("#fontSize").value=size;value.textContent=size;if(selectedElement?.type==="text"){const t=state.texts[selectedElement.index];if(t){t.s=size;requestRender()}}};slider.onchange=save;
   $("#inlineAddText").onclick=()=>{$("#text").value=$("#inlineText").value;addText()};
   $("#inlineTextDelete").onclick=()=>{if(!selectedElement)return note("حدد نصًا من الصورة أولًا");if(selectedElement.type==="text")state.texts.splice(selectedElement.index,1);else return note("العنصر المحدد ليس نصًا");selectedElement=null;render();save();inlineRender("text")};
   $("#inlineTextRotate").onclick=()=>{if(selectedElement?.type!=="text")return note("حدد نصًا من الصورة أولًا");const t=state.texts[selectedElement.index];if(t){t.r=(t.r||0)+15;render();save()}};return;
 }
  if(name==="light"){
    kicker.textContent="الإضاءة واللون";title.textContent="اختر الإعداد";value.textContent="";root.classList.add("is-simple");
    const keys=["exposure","highlights","shadows","clarity","temperature","tint"];
    options.innerHTML=keys.map(k=>inlineButton(({exposure:"التعريض",highlights:"الإضاءات",shadows:"الظلال",clarity:"الوضوح",temperature:"الحرارة",tint:"الصبغة"})[k],k,k===inlineState.key,"◉")).join("");
    const choose=key=>{inlineState.key=key;options.querySelectorAll(".inline-option").forEach(b=>b.classList.toggle("active",b.dataset.inlineValue===key));const labels={exposure:"التعريض",highlights:"الإضاءات",shadows:"الظلال",clarity:"الوضوح",temperature:"الحرارة",tint:"الصبغة"};setSlider(key,labels[key],-100,100)};
    options.querySelectorAll("[data-inline-value]").forEach(b=>b.onclick=()=>choose(b.dataset.inlineValue));
    choose(keys.includes(inlineState.key)?inlineState.key:"exposure");return;
  }
  if(name==="effects"){
    kicker.textContent="التأثيرات";title.textContent="تأثيرات جاهزة";value.textContent="";root.classList.add("is-simple");
    const presets=[["clean","طبيعي"],["cinema","سينمائي"],["bright","مشرق"],["moody","داكن"],["gold","ذهبي"],["ice","بارد"],["neon","نيون"],["film","فيلم"],["noir","أبيض وأسود"],["dream","حالم"],["poster","ملصق"],["soft","ناعم"]];
    options.innerHTML=presets.map(a=>inlineButton(a[1],a[0],false,"✧")).join("");
    options.querySelectorAll("[data-inline-value]").forEach(b=>b.onclick=()=>{if(!hasImage())return;const sets={clean:{brightness:4,contrast:3,saturation:4,fade:2},cinema:{contrast:24,saturation:10,temperature:8,vignette:22},bright:{brightness:18,contrast:4,saturation:10},moody:{brightness:-12,contrast:22,saturation:-8,vignette:30},gold:{temperature:28,tint:-4,saturation:12},ice:{temperature:-28,tint:18,saturation:-4},neon:{contrast:18,saturation:45,glow:18},film:{grain:28,fade:12,contrast:8},noir:{filter:"noir"},dream:{blur:3,glow:22,saturation:-10},poster:{contrast:35,saturation:30,sharpness:35},soft:{blur:4,glow:18,contrast:-5}};Object.assign(state,defaults(),sets[b.dataset.inlineValue]||{});state.exposure=state.highlights=state.shadows=state.clarity=0;sync();render();save();note("تم تطبيق التأثير")});return;
  }
  if(name==="background"){
    kicker.textContent="الخلفية";title.textContent="اختر خلفية";value.textContent="";root.classList.add("is-simple");
    const bgs=[["none","أصلية"],["white","أبيض"],["black","أسود"],["gradient","تدرج"],["grid","شبكة"],["dots","نقاط"]];
    options.innerHTML=bgs.map(a=>inlineButton(a[1],a[0],state.background===a[0],"▧")).join("");
    options.querySelectorAll("[data-inline-value]").forEach(b=>b.onclick=()=>{if(!hasImage())return;state.background=b.dataset.inlineValue;options.querySelectorAll(".inline-option").forEach(z=>z.classList.toggle("active",z===b));render();save();note("تم تغيير الخلفية")});return;
  }
  if(name==="resize"){
    kicker.textContent="المقاس والتصدير";title.textContent="أبعاد الصورة";value.textContent="";root.classList.add("is-simple");
    actions.innerHTML=`<label class="size-field">العرض<input id="inlineWidth" type="number" min="1" max="12000" value="${c.width||1080}"></label><label class="size-field">الارتفاع<input id="inlineHeight" type="number" min="1" max="12000" value="${c.height||1920}"></label><button type="button" class="inline-action primary" id="inlineResize">تطبيق المقاس</button><button type="button" class="inline-action" id="inlineReset">إعادة الضبط</button>`;
    $("#inlineResize").onclick=()=>{if(!hasImage())return;const w=+$("#inlineWidth").value,h=+$("#inlineHeight").value;if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||w>12000||h>12000)return note("أدخل أبعادًا بين 1 و12000 بكسل");$("#width").value=w;$("#height").value=h;$("#resize").click()};
    $("#inlineReset").onclick=()=>{if(!hasImage())return;state=defaults();state.exposure=state.highlights=state.shadows=state.clarity=0;render();save();sync();inlineRender("adjust");note("تمت إعادة ضبط التعديلات")};return;
  }
  if(name==="restore"){
    kicker.textContent="ترميم وتحسين";title.textContent="أدوات الصورة الذكية";value.textContent="";root.classList.add("is-simple");
    const modes=[["restore","ترميم صورة قديمة","🕰"],["color","استعادة الألوان","🎨"],["enhance","تحسين شامل","✨"],["bw","أبيض وأسود نظيف","◐"],["sepia","سيبيا دافئة","🟤"],["vivid","ألوان حية","🌈"]];
    options.innerHTML=modes.map(a=>inlineButton(a[1],a[0],false,a[2])).join("");
    options.querySelectorAll("[data-inline-value]").forEach(b=>b.onclick=async()=>{
      if(!hasImage())return;const mode=b.dataset.inlineValue;
      const t=document.createElement("canvas");t.width=c.width;t.height=c.height;const g=t.getContext("2d");g.drawImage(c,0,0);
      try{
        const id=g.getImageData(0,0,t.width,t.height),px=id.data;let mr=0,mg=0,mb=0,n=0;
        for(let i=0;i<px.length;i+=16){mr+=px[i];mg+=px[i+1];mb+=px[i+2];n++}
        mr/=n;mg/=n;mb/=n;const avg=(mr+mg+mb)/3;
        for(let i=0;i<px.length;i+=4){
          let r=px[i],gg=px[i+1],bb=px[i+2];
          if(mode==="restore"||mode==="color"){r*=avg/Math.max(1,mr);gg*=avg/Math.max(1,mg);bb*=avg/Math.max(1,mb)}
          const lum=.299*r+.587*gg+.114*bb;
          if(mode==="bw"){r=gg=bb=lum}
          else if(mode==="sepia"){const sr=.393*r+.769*gg+.189*bb,sg=.349*r+.686*gg+.168*bb,sb=.272*r+.534*gg+.131*bb;r=sr;gg=sg;bb=sb}
          else{const sat=mode==="vivid"?1.45:mode==="enhance"?1.25:1.18;r=lum+(r-lum)*sat;gg=lum+(gg-lum)*sat;bb=lum+(bb-lum)*sat}
          const con=mode==="restore"?1.22:1.12;r=(r-128)*con+128;gg=(gg-128)*con+128;bb=(bb-128)*con+128;
          px[i]=Math.max(0,Math.min(255,r));px[i+1]=Math.max(0,Math.min(255,gg));px[i+2]=Math.max(0,Math.min(255,bb));
        }
        g.putImageData(id,0,0);await replaceFromCanvas(t);note("تم تطبيق الترميم");
      }catch(e){note("تعذر الترميم على هذه الصورة")}
    });return;
  }
  kicker.textContent=toolNames[name]||"أدوات";title.textContent="أدوات";value.textContent="";root.classList.add("is-simple");
}
function openTool(name){inlineState.tool=name;setInlineToolActive(name);inlineRender(name)}
function closeTool(){$$(".tool").forEach(b=>b.classList.remove("active"));drawMode=null;$$("[data-draw]").forEach(b=>b.classList.remove("active"))}
$$(".tool").forEach(b=>b.onclick=()=>openTool(b.dataset.tool));

document.addEventListener("keydown",e=>{if(e.key==="Escape")closeTool()});

function makeRange(target,arr){if(!target)return;target.innerHTML=arr.map(([k,label,min,max])=>`<label class="range-row">${label}<b id="${k}V">${state[k]??0}</b><input id="${k}" type="range" min="${min}" max="${max}" value="${state[k]??0}"></label>`).join("")}
makeRange($("#adjusts"),lightDefs);makeRange($("#effects"),effectDefs);makeRange($("#lightControls"),extraLight);
[...defs,...effects,...extraLight.map(a=>a[0])].forEach(k=>{const e=$("#"+k);if(!e)return;e.oninput=()=>{state[k]=+e.value;$("#"+k+"V").textContent=e.value;requestRender()};e.onchange=save});

const filterList=[["none","أصلي","none"],["mono","Mono","grayscale(1)"],["warm","Warm","sepia(.35) saturate(1.3)"],["cool","Cool","hue-rotate(35deg) saturate(1.1)"],["vintage","Vintage","sepia(.45) contrast(.9)"],["dramatic","Dramatic","contrast(1.35) saturate(1.15)"],["fade","Fade","contrast(.82) saturate(.75)"],["invert","Invert","invert(1)"],["noir","Noir","grayscale(1) contrast(1.5)"],["dream","Dream","brightness(1.08) saturate(.78)"],["neon","Neon","saturate(1.7) contrast(1.15)"],["gold","Gold","sepia(.28) saturate(1.35)"],["ice","Ice","hue-rotate(160deg) saturate(.85)"],["matte","Matte","contrast(.9) saturate(.82)"],["pop","Pop","contrast(1.18) saturate(1.3)"],["film","Film","contrast(1.05) sepia(.12)"]];
$("#filters").innerHTML=filterList.map(a=>`<button data-filter="${a[0]}"><i style="filter:${a[2]}"></i><span>${a[1]}</span></button>`).join("");
$$("[data-filter]").forEach(b=>b.onclick=()=>{if(!hasImage())return;state.filter=b.dataset.filter;$$("[data-filter]").forEach(z=>z.classList.remove("active"));b.classList.add("active");render();save();note("تم تطبيق الفلتر")});

const ratios=["free","1:1","4:5","3:4","9:16","16:9","3:2","2:3"];
$("#ratios").innerHTML=ratios.map(r=>`<button data-ratio="${r}" class="${r==="free"?"active":""}">${r==="free"?"حر":r}</button>`).join("");
$$("[data-ratio]").forEach(b=>b.onclick=()=>{$$("[data-ratio]").forEach(z=>z.classList.remove("active"));b.classList.add("active");ratio=b.dataset.ratio});

$$("[data-act]").forEach(b=>b.onclick=()=>{if(!hasImage())return;const a=b.dataset.act;if(a==="rl"||a==="rr"){rotateImage(a==="rl"?-90:90);return}if(a==="fh")state.fh*=-1;if(a==="fv")state.fv*=-1;render();save();fit()});

function canvasImage(src){return new Promise((resolve,reject)=>{const q=new Image();q.onload=()=>resolve(q);q.onerror=()=>reject(new Error("تعذر تجهيز الصورة بعد التعديل"));q.src=src})}
async function replaceFromCanvas(t){
  try{
    const src=t.toDataURL("image/png"),q=await canvasImage(src);
    img=q;c.width=t.width;c.height=t.height;
    // Crop/resize already contain the current visual result, so flatten the edit state
    // to prevent filters and adjustments from being applied a second time.
    state=defaults();state.exposure=state.highlights=state.shadows=state.clarity=0;
    x.clearRect(0,0,c.width,c.height);x.drawImage(q,0,0);
    render();save();fit();sync();
  }catch(error){console.error("EDITOR CANVAS REPLACEMENT:",error);note("تعذر تطبيق القص أو تغيير الحجم؛ جرّب أبعادًا أصغر")}
}
$("#crop").onclick=async()=>{if(!hasImage()||ratio==="free")return note("اختر نسبة قص أولًا");let [rw,rh]=ratio.split(":").map(Number),cur=c.width/c.height,target=rw/rh,sw=c.width,sh=c.height;if(cur>target)sw=Math.round(c.height*target);else sh=Math.round(c.width/target);const sx=Math.round((c.width-sw)/2),sy=Math.round((c.height-sh)/2),t=document.createElement("canvas");t.width=sw;t.height=sh;t.getContext("2d").drawImage(c,sx,sy,sw,sh,0,0,sw,sh);await replaceFromCanvas(t);note("تم القص")};
$("#resize").onclick=async()=>{if(!hasImage())return;let w=+$("#width").value,h=+$("#height").value;if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||w>12000||h>12000)return note("أدخل أبعادًا صحيحة بين 1 و12000 بكسل");if(w*h>25000000)return note("الأبعاد كبيرة جدًا على ذاكرة الهاتف؛ اختر مجموعًا أقل من 25 مليون بكسل");const t=document.createElement("canvas");t.width=w;t.height=h;t.getContext("2d").drawImage(c,0,0,w,h);await replaceFromCanvas(t);note("تم تغيير الحجم")};
$$("[data-size]").forEach(b=>b.onclick=()=>{const [w,h]=b.dataset.size.split("x");$("#width").value=w;$("#height").value=h;note(`تم اختيار ${w} × ${h}`)});

function baseFilter(){let b=100+(state.brightness+state.exposure*.55+state.shadows*.18),co=100+(state.contrast+state.clarity*.45+state.highlights*.15+state.sharpness*.22),sa=100+state.saturation-state.fade*.15;let e="";switch(state.filter){case"mono":e+=" grayscale(1)";break;case"warm":e+=" sepia(.35) saturate(1.3)";break;case"cool":e+=" hue-rotate(35deg) saturate(1.1)";break;case"vintage":e+=" sepia(.45) contrast(.9)";break;case"dramatic":e+=" contrast(1.35) saturate(1.15)";break;case"fade":e+=" contrast(.82) saturate(.75)";break;case"invert":e+=" invert(1)";break;case"noir":e+=" grayscale(1) contrast(1.5)";break;case"dream":e+=" brightness(1.08) saturate(.78)";break;case"neon":e+=" saturate(1.7) contrast(1.15)";break;case"gold":e+=" sepia(.28) saturate(1.35)";break;case"ice":e+=" hue-rotate(160deg) saturate(.85)";break;case"matte":e+=" contrast(.9) saturate(.82)";break;case"pop":e+=" contrast(1.18) saturate(1.3)";break;case"film":e+=" contrast(1.05) sepia(.12)";break}return`brightness(${Math.max(0,b)}%) contrast(${Math.max(0,co)}%) saturate(${Math.max(0,sa)}%) hue-rotate(${state.tint/5}deg) opacity(${state.opacity}%)${e} blur(${state.blur/2}px)`}
function drawLayer(){state.draw.forEach(p=>{x.save();x.globalAlpha=p.o;x.globalCompositeOperation=p.m==="eraser"?"destination-out":"source-over";x.strokeStyle=p.c;x.lineWidth=p.s;x.lineCap="round";x.lineJoin="round";if(p.m==="marker")x.globalAlpha*=.25;x.beginPath();p.a.forEach((q,i)=>i?x.lineTo(q.x,q.y):x.moveTo(q.x,q.y));x.stroke();x.restore()})}
function textLayer(){state.texts.forEach(t=>{x.save();x.translate(t.x,t.y);x.rotate((t.r||0)*Math.PI/180);x.textAlign="center";x.textBaseline="middle";x.font=`${t.i?"italic ":""}${t.b?"bold ":""}${t.s}px ${t.f}`;if(t.shadow){x.shadowColor="#000b";x.shadowBlur=t.shadowBlur||10;x.shadowOffsetY=3}if(t.stroke>0){x.lineWidth=t.stroke;x.strokeStyle=t.sc||"#000";x.strokeText(t.t,0,0)}x.fillStyle=t.c;x.fillText(t.t,0,0);x.restore()})}
function stickerLayer(){state.stickers.forEach(s=>{x.save();x.translate(s.x,s.y);x.rotate((s.r||0)*Math.PI/180);x.globalAlpha=s.o??1;x.font=`${s.s}px Arial`;x.textAlign="center";x.textBaseline="middle";x.fillText(s.t,0,0);x.restore()})}
function render(){
 if(!img){if(document.body.classList.contains("video-mode"))videoDrawFrame();return}x.clearRect(0,0,c.width,c.height);
 if(state.background!=="none"){
  x.save();
  if(state.background==="black"){x.fillStyle="#050505";x.fillRect(0,0,c.width,c.height)}
  else if(state.background==="white"){x.fillStyle="#fff";x.fillRect(0,0,c.width,c.height)}
  else if(state.background==="gradient"){let g=x.createLinearGradient(0,0,c.width,c.height);g.addColorStop(0,"#6d5dfc");g.addColorStop(1,"#e85cf7");x.fillStyle=g;x.fillRect(0,0,c.width,c.height)}
  else if(state.background==="grid"){x.fillStyle="#151822";x.fillRect(0,0,c.width,c.height);x.strokeStyle="#ffffff18";for(let i=0;i<c.width;i+=50){x.beginPath();x.moveTo(i,0);x.lineTo(i,c.height);x.stroke()}for(let j=0;j<c.height;j+=50){x.beginPath();x.moveTo(0,j);x.lineTo(c.width,j);x.stroke()}}
  else if(state.background==="dots"){x.fillStyle="#12151c";x.fillRect(0,0,c.width,c.height);x.fillStyle="#ffffff20";for(let i=10;i<c.width;i+=28)for(let j=10;j<c.height;j+=28)x.fillRect(i,j,2,2)}
  x.restore();
 }
 const quarterTurn=Math.abs(Math.round(state.rot/90))%2===1,drawWidth=quarterTurn?c.height:c.width,drawHeight=quarterTurn?c.width:c.height;x.save();x.translate(c.width/2,c.height/2);x.scale(state.fh,state.fv);x.rotate(state.rot*Math.PI/180);x.filter=baseFilter();x.drawImage(img,-drawWidth/2,-drawHeight/2,drawWidth,drawHeight);x.restore();
 if(state.temperature){x.save();x.globalAlpha=Math.abs(state.temperature)/800;x.fillStyle=state.temperature>0?"#ff8a45":"#48aaff";x.fillRect(0,0,c.width,c.height);x.restore()}
 if(state.vignette){let g=x.createRadialGradient(c.width/2,c.height/2,Math.min(c.width,c.height)*.15,c.width/2,c.height/2,Math.max(c.width,c.height)*.72);g.addColorStop(0,"transparent");g.addColorStop(1,`rgba(0,0,0,${state.vignette/110})`);x.fillStyle=g;x.fillRect(0,0,c.width,c.height)}
 if(state.glow){x.save();x.globalAlpha=state.glow/280;x.filter=`blur(${state.glow/9}px)`;x.drawImage(c,0,0);x.restore()}
 if(state.edge){x.save();x.globalAlpha=state.edge/500;x.strokeStyle="#fff";x.lineWidth=state.edge/5;x.strokeRect(0,0,c.width,c.height);x.restore()}
 if(state.grain){
   const gKey=`${c.width}x${c.height}:${Math.round(state.grain/4)*4}`;
   if(render.grainKey!==gKey){
     const gc=document.createElement("canvas"),gx=gc.getContext("2d");
     const scale=Math.min(1,c.width/900,c.height/900);
     gc.width=Math.max(1,Math.floor(c.width*scale));gc.height=Math.max(1,Math.floor(c.height*scale));
     const count=Math.min(1800,Math.floor(gc.width*gc.height/450));
     gx.fillStyle="#fff";
     for(let i=0;i<count;i++)gx.fillRect(Math.random()*gc.width,Math.random()*gc.height,1,1);
     render.grainCanvas=gc;render.grainKey=gKey;
   }
   x.save();x.globalAlpha=Math.min(.22,state.grain/500);x.drawImage(render.grainCanvas,0,0,c.width,c.height);x.restore();
 }
 drawLayer();textLayer();stickerLayer();renderFrame();
}
function rotateImage(delta){const before=Math.abs(Math.round(state.rot/90))%2;state.rot=(state.rot+delta)%360;const after=Math.abs(Math.round(state.rot/90))%2;if(before!==after){const width=c.width;c.width=c.height;c.height=width}render();$("#info").textContent=c.width+" × "+c.height+"px";$("#sizeInfo").textContent=c.width+" × "+c.height+"px";save();fit()}
function renderFrame(){if(state.frame==="none"||state.frameSize<=0)return;const s=state.frameSize;x.save();x.lineWidth=s;if(state.frame==="white")x.strokeStyle="#fff";else if(state.frame==="black")x.strokeStyle="#000";else if(state.frame==="neon")x.strokeStyle="#a855f7";else if(state.frame==="gradient"){let g=x.createLinearGradient(0,0,c.width,c.height);g.addColorStop(0,"#7658ff");g.addColorStop(1,"#f35cf5");x.strokeStyle=g}else x.strokeStyle="#f7f3e8";x.strokeRect(s/2,s/2,c.width-s,c.height-s);if(state.frame==="polaroid"){x.fillStyle="#fff";x.fillRect(0,c.height-s*2,c.width,s*2)}x.restore()}

const templates=[["BIG TITLE","BIG TITLE"],["NEW DROP","NEW DROP"],["GOOD VIBES","GOOD VIBES"],["DREAM","DREAM"],["EXPLORE","EXPLORE"],["MOMENTS","MOMENTS"],["NO SIGNAL","NO SIGNAL"],["HELLO WORLD","HELLO WORLD"]];
function templateButton(t){const b=document.createElement("button");b.innerHTML=`${t[0]}<small>إضافة</small>`;b.onclick=()=>addText(t[1]);return b}
$("#textTemplates").append(...templates.slice(0,4).map(templateButton));$("#textTemplates2").append(...templates.slice(4).map(templateButton));
function addText(value){if(!hasImage())return;const t={t:value||$("#text").value.trim()||"نص جديد",x:c.width/2,y:c.height/2,s:+$("#fontSize").value||56,f:$("#font").value,c:$("#textColor").value,b:boldState,i:italicState,shadow:shadowState,shadowBlur:+$("#shadowBlur").value,stroke:+$("#strokeWidth").value,sc:"#000",r:0};state.texts.push(t);selectedElement={type:"text",index:state.texts.length-1};render();save();note("تمت إضافة النص");}
let boldState=false,italicState=false,shadowState=true;
$("#bold").onclick=()=>{$("#bold").classList.toggle("active");boldState=!boldState};$("#italic").onclick=()=>{$("#italic").classList.toggle("active");italicState=!italicState};$("#textShadow").onclick=()=>{$("#textShadow").classList.toggle("active");shadowState=!shadowState};$("#textStroke").onclick=()=>{$("#textStroke").classList.toggle("active");$("#strokeWidth").value=$("#strokeWidth").value==="0"?"6":"0"};
$("#addText").onclick=()=>addText();

const emoji="😀 😃 😄 😁 😆 😅 😂 🤣 😊 😍 🥰 😎 🤩 🥳 😇 🙂 🙃 😉 😌 🤍 🖤 ❤️ 🩷 💜 💙 💚 💛 🧡 💥 🔥 ⭐ ✨ 🌟 💫 ⚡ 🌈 ☀️ 🌙 ☁️ ❄️ 🌸 🌺 🌴 🌊 🎯 🎵 🎧 🎮 👑 💎 🚀 🦋 🐼 🐯 🐸 🦄 🍕 🍔 ☕ 🎂 🎁 📸".split(" ");
const shapes=["◆","◇","●","○","■","□","▲","△","★","☆","✦","✧","✚","✕","♡","♥","☾","☀","☁","☂","✓","✕","➜","➤","∞","@","#"];
const badges=["SALE","NEW","HOT","VIP","LIVE","PRO","2026","WOW","LIMITED","FREE","TOP","EDIT","MOOD","LOVE","URBAN","DREAM"];
function renderStickers(tab){const arr=tab==="emoji"?emoji:tab==="shapes"?shapes:badges;$("#stickers").innerHTML=arr.map(v=>`<button data-sticker="${v}">${v}</button>`).join("");$$("[data-sticker]").forEach(b=>b.onclick=()=>addSticker(b.dataset.sticker))}
$$("[data-sticker-tab]").forEach(b=>b.onclick=()=>{$$("[data-sticker-tab]").forEach(z=>z.classList.remove("active"));b.classList.add("active");activeStickerTab=b.dataset.stickerTab;renderStickers(activeStickerTab)});
renderStickers("emoji");
function addSticker(t){if(!hasImage())return;state.stickers.push({t,x:c.width/2,y:c.height/2,s:t.length>2?100:110,o:1,r:0});selectedElement={type:"sticker",index:state.stickers.length-1};render();save();note("تمت إضافة الملصق");if(inlineState.tool==="stickers")inlineRender("stickers")}

const sw=["#ffffff","#000000","#ff375f","#ff9f0a","#ffd60a","#30d158","#64d2ff","#0a84ff","#5e5ce6","#bf5af2","#ff2d55","#8e8e93"];$("#swatches").innerHTML=sw.map(v=>`<button style="background:${v}" data-color="${v}"></button>`).join("");$$("[data-color]").forEach(b=>b.onclick=()=>$("#drawColor").value=b.dataset.color);
$$("[data-draw]").forEach(b=>b.onclick=()=>{$$("[data-draw]").forEach(z=>z.classList.remove("active"));if(drawMode===b.dataset.draw){drawMode=null;return}drawMode=b.dataset.draw;b.classList.add("active")});
$("#brush").oninput=()=>$("#brushV").textContent=$("#brush").value;$("#brushOpacity").oninput=()=>$("#brushOpacityV").textContent=$("#brushOpacity").value;

function point(e){const r=c.getBoundingClientRect();return{x:(e.clientX-r.left)*(c.width/r.width),y:(e.clientY-r.top)*(c.height/r.height)}}
function distanceBetweenPointers(){const pts=[...activePointers.values()];if(pts.length<2)return 0;return Math.hypot(pts[0].x-pts[1].x,pts[0].y-pts[1].y)}
function eraseAt(p,radius){
  const rr=Math.max(4,radius*.62),rr2=rr*rr,rebuilt=[];
  for(const stroke of state.draw){
    if(stroke.m==="eraser"){rebuilt.push(stroke);continue}
    let segment=[];
    const flush=()=>{if(segment.length)rebuilt.push({...stroke,a:segment});segment=[]};
    for(const q of stroke.a){
      if((q.x-p.x)**2+(q.y-p.y)**2<=rr2){flush();continue}
      segment.push(q);
    }
    flush();
  }
  state.draw=rebuilt;
}
c.addEventListener("pointerdown",e=>{
 if(!img&&!document.body.classList.contains("video-mode"))return;
 if(e.pointerType==="touch"){
   activePointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
   if(activePointers.size===2){pinchActive=true;pinchStartDistance=distanceBetweenPointers()||1;pinchStartZoom=zoom;const sel=selectedElement?state[selectedElement.type==="text"?"texts":"stickers"][selectedElement.index]:null;pinchStartSize=sel?sel.s:0;pointerDown=false;draggingText=null;return}
 }
 if(pinchActive)return;
 if(drawMode){pointerDown=true;c.setPointerCapture(e.pointerId);const p=point(e);if(drawMode==="eraser"){eraseAt(p,+$("#brush").value);requestRender();return}const obj={m:drawMode,c:$("#drawColor").value,s:+$("#brush").value,o:+$("#brushOpacity").value/100,a:[p]};state.draw.push(obj);return}
 const p=point(e);
 for(let i=state.stickers.length-1;i>=0;i--){const o=state.stickers[i],d=Math.hypot(p.x-o.x,p.y-o.y);if(d<Math.max(o.s*.7,24)){selectedElement={type:"sticker",index:i};draggingText={type:"sticker",index:i,dx:p.x-o.x,dy:p.y-o.y};c.setPointerCapture(e.pointerId);if(inlineState.tool==="stickers")inlineRender("stickers");return}}
 for(let i=state.texts.length-1;i>=0;i--){const o=state.texts[i];if(Math.abs(p.x-o.x)<Math.max(80,o.s*3)&&Math.abs(p.y-o.y)<o.s*1.2){selectedElement={type:"text",index:i};draggingText={type:"text",index:i,dx:p.x-o.x,dy:p.y-o.y};c.setPointerCapture(e.pointerId);if(inlineState.tool==="text")inlineRender("text");return}}
});
c.addEventListener("pointermove",e=>{
 if(activePointers.has(e.pointerId))activePointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
 if(pinchActive&&activePointers.size>=2){const d=distanceBetweenPointers();if(d>0){if(pinchStartSize&&selectedElement){const o=state[selectedElement.type==="text"?"texts":"stickers"][selectedElement.index];if(o){o.s=Math.max(10,Math.min(900,pinchStartSize*d/pinchStartDistance));requestRender()}}else{zoom=Math.max(.15,Math.min(5,pinchStartZoom*d/pinchStartDistance));applyZoom()}}e.preventDefault();return}
 const p=point(e);
 if(pointerDown&&drawMode){if(drawMode==="eraser"){eraseAt(p,+$("#brush").value);requestRender();return}const a=state.draw[state.draw.length-1];if(a){const prev=a.a[a.a.length-1];if(!prev||Math.hypot(p.x-prev.x,p.y-prev.y)>1.5){a.a.push(p);requestRender()}}return}
 if(draggingText){const o=state[draggingText.type==="text"?"texts":"stickers"][draggingText.index];if(o){o.x=p.x-draggingText.dx;o.y=p.y-draggingText.dy;requestRender()}}
});
function finishPointer(e){activePointers.delete(e.pointerId);if(activePointers.size<2&&pinchActive){pinchActive=false;if(pinchStartSize)save();pinchStartSize=0}if(pointerDown){pointerDown=false;save()}if(draggingText){draggingText=null;save()}}
c.addEventListener("pointerup",finishPointer);c.addEventListener("pointercancel",finishPointer);

$$("[data-effect]").forEach(b=>b.onclick=()=>{if(!hasImage())return;const a=b.dataset.effect;if(a==="soft"){state.blur=4;state.glow=18;state.contrast=-5}else if(a==="duo"){state.saturation=-40;state.tint=45}else if(a==="noir"){state.filter="noir"}else if(a==="poster"){state.contrast=35;state.saturation=30;state.sharpness=35}else if(a==="film"){state.grain=28;state.fade=12;state.contrast=8}else if(a==="dream"){state.blur=3;state.glow=22;state.saturation=-10}sync();render();save();note("تم تطبيق التأثير")});
$("#blur").oninput=()=>{state.blur=+$("#blur").value;$("#blurV").textContent=state.blur;render()};$("#blur").onchange=save;$("#edge").oninput=()=>{state.edge=+$("#edge").value;$("#edgeV").textContent=state.edge;render()};$("#edge").onchange=save;
$$("[data-blur]").forEach(b=>b.onclick=()=>{const a=b.dataset.blur;if(a==="soft")state.blur=5;if(a==="focus")state.blur=1;if(a==="dream"){state.blur=3;state.glow=22}sync();render();save()});
$$("[data-frame]").forEach(b=>b.onclick=()=>{state.frame=b.dataset.frame;if(state.frame==="none")state.frameSize=0;else if(!state.frameSize)state.frameSize=28;sync();render();save()});$("#frame").oninput=()=>{state.frameSize=+$("#frame").value;render()};$("#frame").onchange=save;
$$("[data-bg]").forEach(b=>b.onclick=()=>{state.background=b.dataset.bg;render();save()});
$$("[data-preset]").forEach(b=>b.onclick=()=>{const p=b.dataset.preset;const sets={clean:{brightness:4,contrast:3,saturation:4,fade:2},cinema:{contrast:24,saturation:10,temperature:8,vignette:22},bright:{brightness:18,contrast:4,saturation:10},moody:{brightness:-12,contrast:22,saturation:-8,vignette:30},gold:{temperature:28,tint:-4,saturation:12},ice:{temperature:-28,tint:18,saturation:-4},neon:{contrast:18,saturation:45,glow:18}};Object.assign(state,sets[p]||{});sync();render();save();note("تم تطبيق الإعداد الجاهز")});

$("#undo").onclick=()=>{if(hi>0){hi--;restore(history[hi]);buttons()}};$("#redo").onclick=()=>{if(hi<history.length-1){hi++;restore(history[hi]);buttons()}};
if($("#reset"))$("#reset").onclick=()=>{if(!hasImage())return;state=defaults();state.exposure=state.highlights=state.shadows=state.clarity=0;render();save();sync();note("تمت إعادة ضبط الصورة")};
$("#minus").onclick=()=>{zoom=Math.max(.15,zoom/1.12);applyZoom()};$("#plus").onclick=()=>{zoom=Math.min(5,zoom*1.12);applyZoom()};$("#fit").onclick=fit;
stage.addEventListener("wheel",e=>{if(!img||!e.ctrlKey)return;e.preventDefault();zoom=Math.max(.15,Math.min(5,zoom*(e.deltaY<0?1.08:1/1.08)));applyZoom()},{passive:false});
if($("#full"))$("#full").onclick=async()=>{try{if(!document.fullscreenElement)await document.documentElement.requestFullscreen();else await document.exitFullscreen()}catch{}};
renderStickers("emoji");buttons();

/* =========================================================
   WALLPAPERHUB VIDEO STUDIO ENGINE
   Browser-native, CapCut-inspired editing layer.
========================================================= */
const videoDeck = $("#videoDeck");
const videoEl = $("#videoSource");
const videoInput = $("#videoFiles");
if(videoInput){videoInput.accept="video/*";videoInput.multiple=true;}
const videoState = {
  mode:false, exporting:false, clips:[], active:0, playing:false, speed:1, volume:1,
  trimStart:0, trimEnd:0, raf:0, draggingTrim:null, objectUrls:[]
};
const videoMusicPlayer=$("#videoMusicSource");let videoMusicObjectUrl=null;
function videoTimelineOffset(){const before=videoState.clips.slice(0,videoState.active).reduce((s,q)=>s+Math.max(0,(q.end??q.duration)-(q.start??0))/(q.speed||1),0);const clip=videoCurrentClip();return before+(clip?Math.max(0,videoEl.currentTime-(clip.start||0))/(clip.speed||1):0)}
function videoSyncMusicToPlayhead(force=false){if(!videoMusicObjectUrl||!videoMusicPlayer||videoState.playing&&!force)return;try{const d=videoMusicPlayer.duration,t=Math.max(0,videoTimelineOffset()),s=Number.isFinite(d)&&d>0?t%d:t;if(!Number.isFinite(d)||Math.abs(videoMusicPlayer.currentTime-s)>.35)videoMusicPlayer.currentTime=s}catch(_error){}}
function videoLoadMusic(file){if(!isAudioFile(file))return note("اختر ملفاً صوتياً صالحاً");if(videoMusicObjectUrl)URL.revokeObjectURL(videoMusicObjectUrl);videoMusicObjectUrl=URL.createObjectURL(file);videoMusicPlayer.src=videoMusicObjectUrl;videoMusicPlayer.loop=true;videoMusicPlayer.volume=.72;$("#videoMusicLabel").textContent=file.name;$("#videoMusicStatus").textContent="تمت إضافة الموسيقى. ستبدأ مع تشغيل المشروع." ;$("#videoMusicRemove").disabled=false;videoMusicPlayer.load();note("تمت إضافة المسار الصوتي")}
function videoRemoveMusic(){if(videoMusicPlayer){videoMusicPlayer.pause();videoMusicPlayer.removeAttribute("src");videoMusicPlayer.load()}if(videoMusicObjectUrl){URL.revokeObjectURL(videoMusicObjectUrl);videoMusicObjectUrl=null}const l=$("#videoMusicLabel");if(l)l.textContent="لم تتم إضافة مسار صوتي";const s=$("#videoMusicStatus");if(s)s.textContent="يمكنك إضافة ملف صوتي للمشروع، وسيُضمّن في التصدير عندما يدعم المتصفح التقاط مسار الصوت.";const r=$("#videoMusicRemove");if(r)r.disabled=true}

function videoFmt(s){
  s=Math.max(0,Number(s)||0);
  const m=Math.floor(s/60), sec=Math.floor(s%60);
  return String(m).padStart(2,"0")+":"+String(sec).padStart(2,"0");
}
function videoCurrentClip(){return videoState.clips[videoState.active]||null}
function videoOpenDeck(open=true){
  if(!videoDeck)return;
  videoDeck.classList.toggle("open",open);
  videoDeck.setAttribute("aria-hidden",String(!open));
  document.body.classList.toggle("video-mode",open);
}
function videoClipLabel(clip,i){
 const duration=videoFmt(Math.max(0,(clip.end??clip.duration)-(clip.start??0)));
 return `<button type="button" class="video-clip ${i===videoState.active?"active":""}" data-vclip="${i}"><span class="video-clip-index">مقطع ${i+1}</span><span class="video-clip-label">${clip.name||"مقطع "+(i+1)}</span><span class="video-clip-duration">${duration}</span></button>`;
}
function videoRenderTimeline(){
  const box=$("#videoClips"); if(!box)return;
  box.innerHTML=videoState.clips.map(videoClipLabel).join("");
  $$(".video-clip").forEach(b=>b.onclick=()=>videoSelectClip(+b.dataset.vclip));
  const c=videoCurrentClip();
  if(c){
    $("#videoProjectInfo").textContent=`${videoState.clips.length} مقطع · ${videoFmt(videoTotalDuration())}`;
    $("#videoDuration").textContent=videoFmt(c.duration||videoEl.duration||0);
  }
  videoUpdateTimeline();
}
function videoTotalDuration(){
  return videoState.clips.reduce((n,c)=>n+Math.max(0,(c.end??c.duration)-(c.start??0))/((c.speed||1)),0);
}
function videoSelectClip(i){
  if(!videoState.clips[i])return;
  const resumeAfterSelection=videoState.playing&&!videoState.exporting;
  videoState.active=i;videoState.playing=false;
  const clip=videoCurrentClip();
  try{videoEl.pause()}catch(_error){}
  videoEl.src=clip.url;videoEl.load();
  videoState.speed=clip.speed||1;videoState.volume=clip.volume??1;
  videoState.trimStart=clip.start||0;videoState.trimEnd=clip.end??clip.duration;
  videoEl.playbackRate=videoState.speed;videoEl.volume=videoState.volume;
  $("#videoPlay").textContent="▶";
  const positionWhenReady=()=>{
    if(videoCurrentClip()!==clip)return;
    const duration=Number.isFinite(videoEl.duration)?videoEl.duration:(clip.duration||0);
    try{videoEl.currentTime=Math.min(videoState.trimStart,Math.max(0,duration-.02))}catch(_error){}
    videoSyncControls();videoRenderTimeline();videoSyncMusicToPlayhead();videoDrawFrame();
    if(resumeAfterSelection){videoEl.play().then(()=>{videoState.playing=true;if(videoMusicObjectUrl)videoMusicPlayer.play().catch(()=>{});videoStartLoop()}).catch(()=>{videoState.playing=false;note("تعذر متابعة تشغيل الفيديو")})}
  };
  if(videoEl.readyState>=1)positionWhenReady();
  else videoEl.addEventListener("loadedmetadata",positionWhenReady,{once:true});
  videoSyncControls();videoRenderTimeline();
  note("المقطع "+(i+1)+" جاهز للتحرير");
}
function videoAddFiles(files){
  const list=[...files].filter(isVideoFile);
  if(!list.length){note("اختر ملف فيديو بصيغة MP4 أو MOV أو WEBM");return}
  if(videoState.clips.length===0){state=defaults();state.exposure=state.highlights=state.shadows=state.clarity=0;history=[];hi=-1;buttons()}
  const firstNewIndex=videoState.clips.length;
  let pending=Promise.resolve();
  list.forEach(f=>{
    pending=pending.then(()=>new Promise(resolve=>{
      const url=URL.createObjectURL(f),probe=document.createElement("video");
      probe.preload="metadata";
      let settled=false;
      const finish=ok=>{
        if(settled)return;settled=true;clearTimeout(timer);
        probe.onloadedmetadata=null;probe.onerror=null;probe.onabort=null;
        if(ok&&probe.videoWidth>0&&probe.videoHeight>0&&Number.isFinite(probe.duration)&&probe.duration>0){
          videoState.objectUrls.push(url);
          videoState.clips.push({file:f,url,duration:probe.duration,start:0,end:probe.duration,speed:1,volume:1,name:f.name});
          resolve(true);
        }else{URL.revokeObjectURL(url);resolve(false)}
      };
      const timer=setTimeout(()=>finish(false),15000);
      probe.onloadedmetadata=()=>finish(true);probe.onerror=()=>finish(false);probe.onabort=()=>finish(false);
      probe.src=url;probe.load();
    }));
  });
  pending.then(()=>{
    if(!videoState.clips.length){note("تعذر قراءة الفيديو؛ جرّب MP4 أو WEBM مدعومًا");return}
    videoState.mode=true;img=null;$("#inlineControls")?.classList.remove("has-image");
    videoOpenDeck(true);
    if(firstNewIndex<videoState.clips.length)videoSelectClip(firstNewIndex);
    else videoSelectClip(Math.max(0,Math.min(videoState.active,videoState.clips.length-1)));
    $("#emptyStage")?.classList.add("hidden");c.hidden=false;
    $("#info").textContent="فيديو · "+videoState.clips.length+" مقطع";
    $("#statusText").textContent="وضع تحرير الفيديو";
    videoRenderTimeline();
  }).catch(error=>{console.error("VIDEO IMPORT:",error);note("تعذر استيراد الفيديو")});
}
function videoSyncControls(){
  const c=videoCurrentClip();
  if(!c)return;
  $("#trimStart").value=Math.round((videoState.trimStart/Math.max(.001,c.duration))*1000);
  $("#trimEnd").value=Math.round((videoState.trimEnd/Math.max(.001,c.duration))*1000);
  $("#trimStartValue").textContent=videoFmt(videoState.trimStart);
  $("#trimEndValue").textContent=videoFmt(videoState.trimEnd);
  $("#videoVolume").value=Math.round(videoState.volume*100);
  $("#videoVolumeValue").textContent=Math.round(videoState.volume*100)+"%";
  $("#videoCurrent").textContent=videoFmt(videoEl.currentTime);
  $("#videoDuration").textContent=videoFmt(c.duration);
  $$("#speedChips button").forEach(b=>b.classList.toggle("active",+b.dataset.speed===videoState.speed));
}
function videoUpdateTimeline(){
  const c=videoCurrentClip();if(!c)return;
  const d=Math.max(.001,c.duration||videoEl.duration||1);
  const pos=Math.min(1,Math.max(0,(videoEl.currentTime-c.start)/(Math.max(.001,c.end-c.start))));
  $("#videoScrubFill").style.width=(pos*100)+"%";
  $("#videoPlayhead").style.left=(pos*100)+"%";
  $("#trimWindow").style.left=((c.start/d)*100)+"%";
  $("#trimWindow").style.width=(((c.end-c.start)/d)*100)+"%";
  $("#videoCurrent").textContent=videoFmt(videoEl.currentTime);
}
function videoDrawFrame(){
 if(!videoState.mode||!videoEl.videoWidth)return;
 const vw=videoEl.videoWidth,vh=videoEl.videoHeight;if(c.width!==vw||c.height!==vh){c.width=vw;c.height=vh}
 x.clearRect(0,0,c.width,c.height);x.fillStyle="#05070b";x.fillRect(0,0,c.width,c.height);
 const clip=videoCurrentClip();let alpha=1;
 if(clip?.transition==="fade"){const span=Math.max(.12,Math.min(.55,((clip.end??clip.duration)-(clip.start||0))/3));alpha=Math.max(0,Math.min(1,Math.max(0,videoEl.currentTime-(clip.start||0))/span,Math.max(0,(clip.end??clip.duration)-videoEl.currentTime)/span))}
 x.save();x.globalAlpha=alpha;x.translate(c.width/2,c.height/2);x.scale(state.fh,state.fv);x.rotate(state.rot*Math.PI/180);x.filter=baseFilter();x.drawImage(videoEl,-vw/2,-vh/2,vw,vh);x.restore();
 if(state.temperature){x.save();x.globalAlpha=Math.abs(state.temperature)/800;x.fillStyle=state.temperature>0?"#ff8a45":"#48aaff";x.fillRect(0,0,c.width,c.height);x.restore()}
 if(state.vignette){const g=x.createRadialGradient(c.width/2,c.height/2,Math.min(c.width,c.height)*.15,c.width/2,c.height/2,Math.max(c.width,c.height)*.72);g.addColorStop(0,"transparent");g.addColorStop(1,`rgba(0,0,0,${state.vignette/110})`);x.fillStyle=g;x.fillRect(0,0,c.width,c.height)}
 if(state.glow){x.save();x.globalAlpha=state.glow/280;x.filter=`blur(${state.glow/9}px)`;x.drawImage(c,0,0);x.restore()}
 drawLayer();textLayer();stickerLayer();renderFrame();
}
function videoLoop(){
  videoState.raf=0;
  if(!videoState.mode||videoState.exporting)return;
  // Draw one frame while paused; continuously redraw only during playback.
  // The old loop kept consuming CPU/GPU even when the preview was idle.
  videoDrawFrame();
  const clip=videoCurrentClip();
  if(videoState.playing && clip && videoEl.currentTime>=videoState.trimEnd-.025){
    if(videoState.active<videoState.clips.length-1){
      videoState.active++;
      videoSelectClip(videoState.active);
      if(videoState.playing)videoEl.play().catch(()=>{});
    }else{
      videoState.playing=false;
      videoEl.pause();
      videoEl.currentTime=videoState.trimStart;
      videoUpdateTimeline();
      $("#videoPlay").textContent="▶";
    }
  }
  videoUpdateTimeline();
  if(videoState.playing)videoState.raf=requestAnimationFrame(videoLoop);
}
function videoStartLoop(){
  cancelAnimationFrame(videoState.raf);videoState.raf=0;
  if(videoState.mode)videoLoop();
}
function videoTogglePlay(){
 if(!videoCurrentClip())return;
 if(videoState.playing){videoEl.pause();videoState.playing=false;$("#videoPlay").textContent="▶";videoMusicPlayer?.pause()}
 else{if(videoEl.currentTime<videoState.trimStart||videoEl.currentTime>=videoState.trimEnd-.02)videoEl.currentTime=videoState.trimStart;videoEl.playbackRate=videoState.speed;videoEl.volume=videoState.volume;videoSyncMusicToPlayhead(true);videoEl.play().then(()=>{videoState.playing=true;$("#videoPlay").textContent="❚❚";if(videoMusicObjectUrl)videoMusicPlayer.play().catch(()=>{});videoStartLoop()}).catch(()=>note("تعذر تشغيل الفيديو"))}
}
function videoCommitTrim(){
  const c=videoCurrentClip();if(!c)return;
  c.start=videoState.trimStart;c.end=videoState.trimEnd;c.speed=videoState.speed;c.volume=videoState.volume;
  videoRenderTimeline();
}
function videoSeekRatio(r){
  const c=videoCurrentClip();if(!c)return;
  const t=c.start+(c.end-c.start)*Math.min(1,Math.max(0,r));
  videoEl.currentTime=t;videoUpdateTimeline();
}
function videoSetTrim(which,val){
  const c=videoCurrentClip();if(!c)return;
  const d=Math.max(.001,c.duration);
  const t=(+val/1000)*d;
  if(which==="start")videoState.trimStart=Math.min(t,videoState.trimEnd-.05);
  else videoState.trimEnd=Math.max(t,videoState.trimStart+.05);
  videoEl.currentTime=which==="start"?videoState.trimStart:videoState.trimEnd;
  videoCommitTrim();videoSyncControls();videoUpdateTimeline();
  if(!videoState.playing)videoStartLoop();
}
function videoSplit(){
  const c=videoCurrentClip();if(!c)return;
  const t=Math.min(Math.max(videoEl.currentTime,c.start+.05),c.end-.05);
  if(t<=c.start||t>=c.end)return note("حرّك المؤشر داخل المقطع أولًا");
  const first={...c,end:t};
  const second={...c,start:t,name:c.name+" · 2"};
  videoState.clips.splice(videoState.active,1,first,second);
  videoSelectClip(videoState.active+1);
  note("تم تقسيم المقطع");
}
function videoDuplicate(){
  const c=videoCurrentClip();if(!c)return;
  const copy={...c,name:c.name+" · نسخة"};
  videoState.clips.splice(videoState.active+1,0,copy);
  videoRenderTimeline();note("تم تكرار المقطع");
}
function videoMoveClip(direction){
  const from=videoState.active,to=from+direction;
  if(to<0||to>=videoState.clips.length)return note("لا يوجد مقطع في هذا الاتجاه");
  const [clip]=videoState.clips.splice(from,1);
  videoState.clips.splice(to,0,clip);
  videoState.active=to;
  videoRenderTimeline();
  videoSelectClip(to);
  note("تم تغيير ترتيب المقاطع");
}
function videoDelete(){
  if(videoState.clips.length<=1)return note("يجب أن يبقى مقطع واحد على الأقل");
  videoState.clips.splice(videoState.active,1);
  videoState.active=Math.min(videoState.active,videoState.clips.length-1);
  videoSelectClip(videoState.active);
  note("تم حذف المقطع");
}
function videoResetTrim(){
  const c=videoCurrentClip();if(!c)return;
  videoState.trimStart=0;videoState.trimEnd=c.duration;
  videoCommitTrim();videoSyncControls();videoUpdateTimeline();note("تم إلغاء القص");
}
async function videoExport(){
 if(!videoState.clips.length)return note("أضف فيديو أولًا");
 if(!window.MediaRecorder||!c.captureStream)return note("التصدير غير مدعوم في هذا المتصفح");
 const btn=$("#videoExport"),progress=$("#videoExportProgress"),status=$("#videoExportStatus");if(btn)btn.disabled=true;if(progress)progress.value=0;if(status)status.textContent="تحضير المشروع...";
 let canvasStream=null,sourceStream=null,musicStream=null,recordStream=null,rec=null,audioContext=null,audioDestination=null,musicTrack=false,audioWarning="";
 try{
  videoState.playing=false;videoState.exporting=true;if(videoState.raf)cancelAnimationFrame(videoState.raf);videoState.raf=0;
  videoEl.pause();videoMusicPlayer?.pause();canvasStream=c.captureStream(30);const tracks=[...canvasStream.getVideoTracks()];
  try{if(videoEl.captureStream)sourceStream=videoEl.captureStream()}catch(_error){}
  if(videoMusicObjectUrl&&videoMusicPlayer?.captureStream){try{musicStream=videoMusicPlayer.captureStream()}catch(_error){}}
  const sourceHasAudio=Boolean(sourceStream?.getAudioTracks?.().length);
  const musicHasAudio=Boolean(musicStream?.getAudioTracks?.().length);
  if(sourceHasAudio&&musicHasAudio&&(window.AudioContext||window.webkitAudioContext)){
    try{
      const AudioContextCtor=window.AudioContext||window.webkitAudioContext;
      audioContext=new AudioContextCtor();audioDestination=audioContext.createMediaStreamDestination();
      audioContext.createMediaStreamSource(sourceStream).connect(audioDestination);
      audioContext.createMediaStreamSource(musicStream).connect(audioDestination);
      await audioContext.resume();
      const mixed=audioDestination.stream.getAudioTracks()[0];if(mixed){tracks.push(mixed);musicTrack=true}
    }catch(error){
      console.warn("Audio mixing fallback:",error);
      const original=sourceStream.getAudioTracks()[0];if(original)tracks.push(original);
      audioWarning="تعذر دمج الموسيقى؛ سيتم استخدام صوت الفيديو الأصلي فقط.";
    }
  }else{
    const original=sourceStream?.getAudioTracks?.()[0],music=musicStream?.getAudioTracks?.()[0];
    if(original)tracks.push(original);
    else if(music){tracks.push(music);musicTrack=true;}
    if(original&&music)audioWarning="هذا المتصفح لا يمزج مسارين صوتيين؛ تم تصدير صوت الفيديو الأصلي فقط.";
    else if(videoMusicObjectUrl&&!music)audioWarning="المتصفح لا يتيح التقاط ملف الموسيقى؛ تم تصدير الفيديو دون الموسيقى.";
  }
  const formats=["video/mp4;codecs=avc1.42E01E,mp4a.40.2","video/mp4","video/webm;codecs=vp9,opus","video/webm;codecs=vp8,opus","video/webm"];const mime=formats.find(t=>MediaRecorder.isTypeSupported(t));if(!mime)throw new Error("هذا المتصفح لا يدعم صيغة فيديو قابلة للتصدير");
  const ext=mime.startsWith("video/mp4")?"mp4":"webm";recordStream=new MediaStream(tracks);rec=new MediaRecorder(recordStream,{mimeType:mime,videoBitsPerSecond:10000000});
  const chunks=[];rec.ondataavailable=e=>{if(e.data?.size)chunks.push(e.data)};const done=new Promise((resolve,reject)=>{rec.onstop=resolve;rec.onerror=e=>reject(e.error||new Error("تعذر تسجيل الفيديو"))});
  const seek=target=>new Promise(resolve=>{let ended=false;const finish=()=>{if(ended)return;ended=true;videoEl.removeEventListener("seeked",finish);resolve()};videoEl.addEventListener("seeked",finish,{once:true});try{videoEl.currentTime=target;if(videoEl.readyState>=2&&Math.abs(videoEl.currentTime-target)<.025)finish()}catch(_error){finish()}setTimeout(finish,1800)});
  const total=Math.max(.01,videoTotalDuration());let elapsed=0;videoState.active=0;videoSelectClip(0);await seek(videoState.trimStart);
  if(musicTrack&&videoMusicPlayer){videoMusicPlayer.currentTime=0;videoMusicPlayer.loop=true;try{await videoMusicPlayer.play()}catch(_error){}}else if(videoMusicObjectUrl&&status)status.textContent="تنبيه: المتصفح لا يتيح دمج ملف الموسيقى في التصدير.";
  rec.start(250);if(status)status.textContent="جاري دمج المقاطع...";
  for(let i=0;i<videoState.clips.length;i++){
   videoState.active=i;const clip=videoState.clips[i];videoSelectClip(i);await seek(clip.start);videoEl.playbackRate=clip.speed||1;videoEl.volume=clip.volume??1;await videoEl.play();
   await new Promise(resolve=>{const tick=()=>{videoDrawFrame();videoUpdateTimeline();const local=Math.max(0,Math.min(clip.end-clip.start,videoEl.currentTime-clip.start))/(clip.speed||1);const pct=Math.min(100,((elapsed+local)/total)*100);if(progress)progress.value=pct;if(status)status.textContent="تصدير الفيديو · "+Math.round(pct)+"%";if(videoEl.currentTime>=clip.end-.03||videoEl.ended){videoEl.pause();resolve();return}requestAnimationFrame(tick)};tick()});
   elapsed+=Math.max(0,clip.end-clip.start)/(clip.speed||1);
  }
  rec.stop();await done;const blob=new Blob(chunks,{type:mime});if(!blob.size)throw new Error("ملف التصدير فارغ");const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="wallpaperhub-video."+ext;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2500);if(progress)progress.value=100;if(status)status.textContent="اكتمل التصدير · "+ext.toUpperCase();note("تم تصدير الفيديو بصيغة "+ext.toUpperCase());if(audioWarning)note(audioWarning);
 }catch(error){console.error("Video export error:",error);if(status)status.textContent="تعذر التصدير: "+(error?.message||"خطأ غير معروف");note(error?.message||"تعذر تصدير الفيديو");try{if(rec&&rec.state!=="inactive")rec.stop()}catch(_error){}}
 finally{
  try{videoEl.pause();videoMusicPlayer?.pause()}catch(_error){}
  [canvasStream,sourceStream,musicStream,recordStream,audioDestination?.stream].filter(Boolean).forEach(stream=>{try{stream.getTracks().forEach(t=>t.stop())}catch(_error){}});
  try{if(audioContext)await audioContext.close()}catch(_error){}
  videoState.exporting=false;videoState.playing=false;
  if(videoState.mode&&videoState.clips.length){videoSelectClip(0);$("#videoPlay").textContent="▶";videoStartLoop()}
  if(btn)btn.disabled=false;
 }
}
function videoBind(){
  if(!videoDeck)return;
  $("#videoPlay").onclick=videoTogglePlay;
  $("#videoClose").onclick=closeVideoProject;
  $("#videoAddClip").onclick=()=>videoInput.click();
  $("#videoAddClipBottom")?.addEventListener("click",()=>videoInput.click());
  $("#videoMoveLeft").onclick=()=>videoMoveClip(-1);
  $("#videoMoveRight").onclick=()=>videoMoveClip(1);
  videoInput.onchange=e=>{videoAddFiles(e.target.files);e.target.value=""};
  $("#pickVideo")?.addEventListener("click",()=>videoInput.click());
  $("#videoMusicAdd")?.addEventListener("click",()=>$("#videoMusicInput")?.click());
  $("#videoMusicChoose")?.addEventListener("click",()=>$("#videoMusicInput")?.click());
  $("#videoMusicInput")?.addEventListener("change",e=>{const f=e.target.files?.[0];if(f)videoLoadMusic(f);e.target.value=""});
  $("#videoMusicRemove")?.addEventListener("click",videoRemoveMusic);
  $("#videoMusicRemoveAlt")?.addEventListener("click",videoRemoveMusic);
  $("#videoUndoTrim").onclick=videoResetTrim;
  $("#videoResetTrim").onclick=videoResetTrim;
  $("#videoSplit").onclick=videoSplit;
  $("#videoDuplicate").onclick=videoDuplicate;
  $("#videoDelete").onclick=videoDelete;
  $("#videoExport").onclick=videoExport;
  $("#videoMute").onclick=()=>{
    videoState.volume=videoState.volume?0:1;
    videoEl.volume=videoState.volume;videoSyncControls();
    $("#videoMute").textContent=videoState.volume?"🔊":"🔇";
  };
  $("#videoVolume").oninput=e=>{
    videoState.volume=+e.target.value/100;videoEl.volume=videoState.volume;
    $("#videoVolumeValue").textContent=e.target.value+"%";
    const c=videoCurrentClip();if(c)c.volume=videoState.volume;
  };
  $$("#speedChips button").forEach(b=>b.onclick=()=>{
    videoState.speed=+b.dataset.speed;videoEl.playbackRate=videoState.speed;
    const c=videoCurrentClip();if(c)c.speed=videoState.speed;
    $$("#speedChips button").forEach(z=>z.classList.toggle("active",z===b));
    videoRenderTimeline();
  });
  $("#trimStart").oninput=e=>videoSetTrim("start",e.target.value);
  $("#trimEnd").oninput=e=>videoSetTrim("end",e.target.value);
  $("#videoScrub").onclick=e=>{
    const r=e.currentTarget.getBoundingClientRect();
    videoSeekRatio((e.clientX-r.left)/r.width);
  };
  videoEl.addEventListener("loadedmetadata",()=>{
    const c=videoCurrentClip();if(!c)return;
    c.duration=videoEl.duration;
    if(c.end>c.duration)c.end=c.duration;
    videoState.trimStart=Math.min(c.start,c.duration-.05);
    videoState.trimEnd=Math.max(videoState.trimStart+.05,Math.min(c.end,c.duration));
    c.width=videoEl.videoWidth;c.height=videoEl.videoHeight;
    c.hidden=false;
    $("#sizeInfo").textContent=`${videoEl.videoWidth} × ${videoEl.videoHeight}px`;
    videoSyncControls();videoRenderTimeline();fit();videoStartLoop();
  });
  videoEl.addEventListener("play",()=>{videoState.playing=true;$("#videoPlay").textContent="❚❚";if(!videoState.exporting)videoStartLoop()});
  videoEl.addEventListener("pause",()=>{if(!videoState.playing)$("#videoPlay").textContent="▶"});
  $$("[data-video-filter]").forEach(b=>b.addEventListener("click",()=>{state.filter=b.dataset.videoFilter;$$("[data-video-filter]").forEach(z=>z.classList.toggle("active",z===b));videoDrawFrame()}));
  [["videoBrightness","brightness"],["videoContrast","contrast"],["videoSaturation","saturation"]].forEach(([id,key])=>{const input=$("#"+id),out=$("#"+id+"Value");if(input)input.addEventListener("input",()=>{state[key]=+input.value;if(out)out.textContent=input.value;videoDrawFrame()})});
  $$("[data-transition]").forEach(b=>b.addEventListener("click",()=>{const clip=videoCurrentClip();if(!clip)return;clip.transition=b.dataset.transition;$$("[data-transition]").forEach(z=>z.classList.toggle("active",z===b));videoDrawFrame();note("تم تحديث الانتقال")}));
  $("#videoAddText")?.addEventListener("click",()=>{const v=$("#videoTextInput")?.value.trim();if(!v)return note("اكتب النص أولاً");state.texts.push({t:v,x:c.width/2,y:c.height/2,s:Math.max(16,Math.min(220,+($("#videoTextSize")?.value)||64)),f:"Arial",c:$("#videoTextColor")?.value||"#fff",b:true,i:false,shadow:true,shadowBlur:9,stroke:1,sc:"#111",r:0});selectedElement={type:"text",index:state.texts.length-1};videoDrawFrame();note("تمت إضافة النص؛ اسحبه داخل المعاينة")});
  $("#videoRemoveText")?.addEventListener("click",()=>{if(!state.texts.length)return note("لا توجد نصوص لحذفها");state.texts.pop();selectedElement=null;videoDrawFrame();note("تم حذف آخر نص")});
}
videoBind();

// One editor entry handles image imports, video imports, export, and close lifecycle.
function closeVideoProject(){
  videoState.playing=false;
  try{videoEl.pause();videoMusicPlayer?.pause()}catch(_error){}
  if(videoState.raf)cancelAnimationFrame(videoState.raf);
  videoState.raf=0;
  videoOpenDeck(false);
  videoState.mode=false;
  videoState.clips=[];
  videoState.objectUrls.forEach(url=>URL.revokeObjectURL(url));
  videoState.objectUrls=[];
  videoEl.removeAttribute("src");videoEl.load();videoRemoveMusic();
  state=defaults();state.exposure=state.highlights=state.shadows=state.clarity=0;
  c.hidden=true;$("#emptyStage")?.classList.remove("hidden");$("#inlineControls")?.classList.remove("has-image");
  $("#info").textContent="لم يتم اختيار ملف";$("#sizeInfo").textContent="—";$("#statusText").textContent="جاهز للتحرير";
  $("#videoPlay").textContent="▶";
  videoInput.value="";
}
file.onchange=e=>{
 const f=e.target.files?.[0];if(!f)return;
 if(isVideoFile(f)){
   if(editorMode!=="video"){note("انتقل إلى محرر الفيديو لاستيراد المقاطع");file.value="";return}
   if(videoState.mode)closeVideoProject();
   videoAddFiles([f]);file.value="";return;
 }
 if(!isImageFile(f)){note("نوع الملف غير مدعوم. اختر صورة JPG أو PNG أو WEBP أو AVIF");file.value="";return}
 if(editorMode==="video"){note("هذا الوضع مخصص للفيديو. اختر مقطعاً بصيغة MP4 أو WEBM أو MOV");file.value="";return}
 if(videoState.mode)closeVideoProject();
 load(f);file.value="";
};

// Video tools share the same workspace and only swap the active tool panel.
$$(".video-tool-tab").forEach(tab=>tab.addEventListener("click",()=>{
  const key=tab.dataset.videoTab;
  $$(".video-tool-tab").forEach(t=>t.classList.toggle("active",t===tab));
  $$(".video-tool-panel").forEach(panel=>panel.classList.toggle("active",panel.dataset.videoPanel===key));
}));

const qualityBtn=$("#qualityBtn"),qualityMenu=$("#qualityMenu");
qualityBtn?.addEventListener("click",()=>{
 const open=qualityMenu.hidden;qualityMenu.hidden=!open;qualityBtn.setAttribute("aria-expanded",String(open));
});
$$("[data-quality]").forEach(b=>b.addEventListener("click",()=>{
 exportQuality=Math.max(.1,Math.min(1,+b.dataset.quality||.92));
 $$("[data-quality]").forEach(z=>z.classList.toggle("selected",z===b));
 qualityBtn.innerHTML=`الجودة ${Math.round(exportQuality*100)}% <span>⌄</span>`;
 qualityMenu.hidden=true;qualityBtn.setAttribute("aria-expanded","false");note("تم ضبط جودة التصدير");
}));
document.addEventListener("click",e=>{
 if(qualityMenu&&!qualityMenu.hidden&&!e.target.closest(".quality-wrap")){
  qualityMenu.hidden=true;qualityBtn?.setAttribute("aria-expanded","false");
 }
});
$("#download").onclick=()=>{
 if(videoState.mode&&videoState.clips.length){videoExport();return}
 if(!img)return note("اختر صورة أولًا");
 render();
 c.toBlob(blob=>{
  if(!blob)return note("تعذر تصدير الصورة؛ جرّب أبعادًا أصغر");
  const url=URL.createObjectURL(blob),a=document.createElement("a");
  a.href=url;a.download=editorMode==="wallpaper"?"wallpaperhub-wallpaper.jpg":"wallpaperhub-edited.jpg";
  document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);
 },"image/jpeg",exportQuality);
 note("جاري تجهيز الصورة للتصدير");
};

window.WallpaperHubVideoStudio={state:videoState,addFiles:videoAddFiles,open:()=>videoOpenDeck(true)};
window.WallpaperHubOpenTool=openTool;
window.WallpaperHubCloseCurrent=()=>{
 if(videoState.mode){closeVideoProject();return}
 if(img){
  const ok=window.confirm("هل تريد إغلاق الصورة الحالية؟ أي تعديلات غير محفوظة ستُفقد.");
  if(!ok)return;
  img=null;c.hidden=true;$("#emptyStage")?.classList.remove("hidden");$("#inlineControls")?.classList.remove("has-image");
  $("#info").textContent="لم يتم اختيار ملف";$("#sizeInfo").textContent="—";$("#statusText").textContent="جاهز للتحرير";
  history=[];hi=-1;buttons();closeTool();note("تم إغلاق الصورة");
 }else closeTool();
};

// Compact tool groups are initialized once; no deferred duplicate handlers.
const tabs=[...document.querySelectorAll(".mode-tab")];
const basicTools=new Set(["adjust","filters","transform","light","effects","blur","background","resize","restore"]);
const createTools=new Set(["draw","text","stickers","frame"]);
const setMode=mode=>{
 tabs.forEach(t=>t.classList.toggle("active",t.dataset.mode===mode));
 document.querySelectorAll(".tool").forEach(b=>{b.hidden=mode==="basic"?!basicTools.has(b.dataset.tool):!createTools.has(b.dataset.tool)});
 openTool(mode==="basic"?"adjust":"draw");
};
tabs.forEach(t=>t.addEventListener("click",()=>setMode(t.dataset.mode)));
if(tabs.length)setMode("basic");
$("#cancelEdit")?.addEventListener("click",()=>window.WallpaperHubCloseCurrent?.());

/* timeline gestures: double-tap split + pinch zoom */
(function(){
  const tl=$("#videoTimeline");if(!tl)return;
  const btn=document.createElement("button");btn.type="button";btn.id="timelineSplitBtn";btn.textContent="✂ تقسيم هنا";
  btn.style.cssText="position:absolute;top:-14px;inset-inline-start:12px;z-index:5;background:#25d0c4;color:#04201d;border:0;border-radius:999px;padding:7px 16px;font-weight:900;font-size:12.5px;box-shadow:0 6px 18px #000a";
  tl.style.position="relative";tl.appendChild(btn);
  btn.addEventListener("click",e=>{e.stopPropagation();videoSplit()});
  let lastTap=0;
  tl.addEventListener("pointerup",e=>{
    const now=Date.now();
    if(now-lastTap<350){videoSplit();lastTap=0}else lastTap=now;
  });
  const pts=new Map();let startD=0,startW=104;
  tl.addEventListener("pointerdown",e=>{if(e.pointerType==="touch"){pts.set(e.pointerId,{x:e.clientX,y:e.clientY});if(pts.size===2){const p=[...pts.values()];startD=Math.hypot(p[0].x-p[1].x,p[0].y-p[1].y)||1;const clip=tl.querySelector(".video-clip");startW=clip?clip.getBoundingClientRect().width:104}}});
  tl.addEventListener("pointermove",e=>{
    if(!pts.has(e.pointerId))return;pts.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(pts.size===2){const p=[...pts.values()];const d=Math.hypot(p[0].x-p[1].x,p[0].y-p[1].y);const w=Math.max(64,Math.min(320,startW*d/startD));tl.querySelectorAll(".video-clip").forEach(cl=>{cl.style.minWidth=w+"px"});e.preventDefault()}
  },{passive:false});
  const end=e=>pts.delete(e.pointerId);
  tl.addEventListener("pointerup",end);tl.addEventListener("pointercancel",end);
})();

window.addEventListener("pagehide",()=>{
 if(videoState.raf)cancelAnimationFrame(videoState.raf);
 videoState.objectUrls.forEach(url=>URL.revokeObjectURL(url));
 videoState.objectUrls=[];
 if(videoMusicObjectUrl){URL.revokeObjectURL(videoMusicObjectUrl);videoMusicObjectUrl=null}
});

})();