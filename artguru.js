// WallpaperHub AI Studio — enhance, restore, color, filters, adjust, crop, export.
// AI enhance preserves the existing /api/artguru/enhance endpoint; other tools run locally.
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const canvas = $('#canvas'), ctx = canvas.getContext('2d');
const toast = $('#toast');
let toastTimer = null;
function showToast(msg){ toast.textContent = msg; toast.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(()=>toast.classList.remove('show'),2800); }

let originalDataUrl = '';
let baseCanvas = null;           // committed image
let history = [];                // dataURLs of previous bases
let fileBaseName = 'wallpaperhub';
let apiReady = false;
let exportFormat = 'image/jpeg', exportScale = 1;
const adj = { brightness:0, contrast:0, saturation:0, sharpness:0, blur:0, vibrance:0, temperature:0, filter:'none', tint:'none' };
const FILTERS = {
  none:{label:'الأصلي',css:''},
  vivid:{label:'حيوي',css:'saturate(1.45) contrast(1.12)'},
  warm:{label:'دافئ',css:'sepia(.32) saturate(1.25) brightness(1.05)'},
  cold:{label:'بارد',css:'saturate(1.1) hue-rotate(12deg) brightness(1.03) contrast(1.05)'},
  vintage:{label:'كلاسيكي',css:'sepia(.55) contrast(.92) brightness(1.06) saturate(.8)'},
  cinema:{label:'سينمائي',css:'contrast(1.22) saturate(.82) brightness(.96)'},
  fade:{label:'باهت',css:'contrast(.82) brightness(1.14) saturate(.75)'},
  bw:{label:'أبيض وأسود',css:'grayscale(1) contrast(1.12)'},
  noir:{label:'نوار',css:'grayscale(1) contrast(1.45) brightness(.94)'},
};
const TINTS = { none:null, golden:'rgba(245,158,11,.20)', teal:'rgba(13,148,136,.20)', rose:'rgba(236,72,153,.18)', violet:'rgba(139,92,246,.20)', mono:'rgba(100,116,139,.25)' };

function getToken(){
  try{
    for(let i=0;i<localStorage.length;i++){
      const k = localStorage.key(i);
      if(!k || !k.includes('auth-token')) continue;
      const v = JSON.parse(localStorage.getItem(k)||'{}');
      if(v?.access_token) return String(v.access_token);
    }
  }catch(e){}
  return '';
}

function loadImage(src){
  return new Promise((resolve,reject)=>{
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = ()=>resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}
function toCanvas(img, maxSide=2048){
  const scale = Math.min(1, maxSide/Math.max(img.naturalWidth||img.width, img.naturalHeight||img.height));
  const c = document.createElement('canvas');
  c.width = Math.round((img.naturalWidth||img.width)*scale);
  c.height = Math.round((img.naturalHeight||img.height)*scale);
  c.getContext('2d').drawImage(img,0,0,c.width,c.height);
  return c;
}
function cloneCanvas(src){
  const c = document.createElement('canvas'); c.width = src.width; c.height = src.height;
  c.getContext('2d').drawImage(src,0,0); return c;
}
function pushHistory(){
  if(!baseCanvas) return;
  history.push(baseCanvas.toDataURL('image/jpeg',.92));
  if(history.length>12) history.shift();
  $('#undoBtn').disabled = false;
}
function resetAdj(){
  Object.assign(adj,{brightness:0,contrast:0,saturation:0,sharpness:0,blur:0,vibrance:0,temperature:0,filter:'none',tint:'none'});
  ['adjBrightness','adjContrast','adjSaturation','adjSharpness','adjBlur','vibrance','temperature'].forEach(id=>{
    const el = document.getElementById(id); if(el){ el.value = 0; el.closest('.slider-row')?.querySelector('b') && (el.closest('.slider-row').querySelector('b').textContent = '0'); }
  });
  $$('#filtersGrid button').forEach(b=>b.classList.toggle('selected',b.dataset.filter==='none'));
  $$('[data-tint]').forEach(b=>b.classList.toggle('selected',b.dataset.tint==='none'));
}

function sharpen(source, amount){
  if(amount<=0) return source;
  const w = source.width, h = source.height;
  const src = source.getContext('2d').getImageData(0,0,w,h);
  const out = new ImageData(w,h);
  const k = amount/100*0.9, d = src.data, o = out.data;
  for(let y=0;y<h;y++) for(let x=0;x<w;x++){
    const i = (y*w+x)*4;
    if(x===0||y===0||x===w-1||y===h-1){ o[i]=d[i];o[i+1]=d[i+1];o[i+2]=d[i+2];o[i+3]=d[i+3]; continue; }
    for(let ch=0;ch<3;ch++){
      const v = d[i+ch]*(1+4*k) - k*(d[i-4+ch]+d[i+4+ch]+d[i-w*4+ch]+d[i+w*4+ch]);
      o[i+ch] = Math.max(0,Math.min(255,v));
    }
    o[i+3] = d[i+3];
  }
  const c = document.createElement('canvas'); c.width=w; c.height=h;
  c.getContext('2d').putImageData(out,0,0); return c;
}

function render(targetCtx, targetCanvas, scale=1){
  if(!baseCanvas) return;
  targetCanvas.width = baseCanvas.width*scale;
  targetCanvas.height = baseCanvas.height*scale;
  const parts = [];
  if(FILTERS[adj.filter]?.css) parts.push(FILTERS[adj.filter].css);
  parts.push(`brightness(${1+adj.brightness/100})`);
  parts.push(`contrast(${1+adj.contrast/100})`);
  parts.push(`saturate(${Math.max(0,1+(adj.saturation+adj.vibrance)/100)})`);
  if(adj.blur>0) parts.push(`blur(${adj.blur}px)`);
  targetCtx.filter = parts.join(' ');
  targetCtx.drawImage(baseCanvas,0,0,targetCanvas.width,targetCanvas.height);
  targetCtx.filter = 'none';
  if(adj.temperature!==0){
    targetCtx.globalCompositeOperation = 'overlay';
    targetCtx.fillStyle = adj.temperature>0
      ? `rgba(255,140,40,${adj.temperature/160})`
      : `rgba(60,120,255,${-adj.temperature/160})`;
    targetCtx.fillRect(0,0,targetCanvas.width,targetCanvas.height);
    targetCtx.globalCompositeOperation = 'source-over';
  }
  if(TINTS[adj.tint]){
    targetCtx.globalCompositeOperation = 'soft-light';
    targetCtx.fillStyle = TINTS[adj.tint];
    targetCtx.fillRect(0,0,targetCanvas.width,targetCanvas.height);
    targetCtx.globalCompositeOperation = 'source-over';
  }
  if(adj.sharpness>0 && scale===1){
    const sharp = sharpen(targetCanvas, adj.sharpness);
    targetCtx.drawImage(sharp,0,0);
  }
  $('#imageStats').textContent = `${baseCanvas.width}×${baseCanvas.height}`;
}
function renderMain(){ render(ctx, canvas); }

async function setBaseFromDataUrl(dataUrl, keepOriginal=false){
  const img = await loadImage(dataUrl);
  baseCanvas = toCanvas(img);
  if(keepOriginal) originalDataUrl = dataUrl;
  $('#uploadEmpty').hidden = true;
  $('#canvasHolder').hidden = false;
  $('#compareRow').hidden = false;
  $('#compareImg').src = originalDataUrl;
  $('#compareRange').value = 100;
  updateCompare(100);
  ['downloadTopBtn','resetBtn'].forEach(id=>document.getElementById(id).disabled=false);
  $('#enhanceBtn').disabled = !apiReady;
  renderMain();
}

async function handleFile(file){
  if(!file || !file.type.startsWith('image/')){ showToast('اختر ملف صورة صالحاً'); return; }
  if(file.size > 12*1024*1024){ showToast('الصورة أكبر من 12MB'); return; }
  fileBaseName = (file.name||'wallpaperhub').replace(/\.[^.]+$/,'');
  $('#fileName').textContent = file.name || 'image';
  const dataUrl = await new Promise((res,rej)=>{
    const r = new FileReader(); r.onload=()=>res(r.result); r.onerror=rej; r.readAsDataURL(file);
  });
  history = []; $('#undoBtn').disabled = true;
  resetAdj();
  await setBaseFromDataUrl(dataUrl, true);
  showToast('تم تحميل الصورة، اختر أداة من اللوحة ✦');
}

$('#browseBtn').addEventListener('click',()=>$('#imageInput').click());
$('#changeBtn').addEventListener('click',()=>$('#imageInput').click());
$('#imageInput').addEventListener('change',e=>handleFile(e.target.files[0]));
const stage = $('#stage');
['dragover','dragenter'].forEach(ev=>stage.addEventListener(ev,e=>{e.preventDefault();stage.classList.add('drag');}));
['dragleave','drop'].forEach(ev=>stage.addEventListener(ev,e=>{e.preventDefault();stage.classList.remove('drag');}));
stage.addEventListener('drop',e=>handleFile(e.dataTransfer.files[0]));
document.addEventListener('paste',e=>{
  const f = [...(e.clipboardData?.files||[])].find(f=>f.type.startsWith('image/'));
  if(f) handleFile(f);
});

// tools
$$('#toolRail button').forEach(btn=>btn.addEventListener('click',()=>{
  $$('#toolRail button').forEach(b=>b.classList.toggle('active',b===btn));
  $$('.tool-panel').forEach(p=>p.hidden = p.dataset.panel !== btn.dataset.tool);
}));

// compare
function updateCompare(v){
  const img = $('#compareImg'), div = $('#compareDivider');
  if(v>=100){ img.hidden = true; div.hidden = true; return; }
  img.hidden = false; div.hidden = false;
  const holder = $('#canvasHolder').getBoundingClientRect();
  const rect = canvas.getBoundingClientRect();
  img.style.width = rect.width+'px'; img.style.height = rect.height+'px';
  img.style.left = (rect.left-holder.left)+'px'; img.style.top = (rect.top-holder.top)+'px';
  img.style.clipPath = `inset(0 ${100-v}% 0 0)`;
  div.style.left = (rect.left-holder.left + rect.width*v/100)+'px';
  div.style.top = (rect.top-holder.top)+'px'; div.style.height = rect.height+'px'; div.style.bottom = 'auto';
}
$('#compareRange').addEventListener('input',e=>updateCompare(Number(e.target.value)));
window.addEventListener('resize',()=>updateCompare(Number($('#compareRange').value)));

// undo / reset
$('#undoBtn').addEventListener('click',async()=>{
  const prev = history.pop();
  if(!prev) return;
  $('#undoBtn').disabled = !history.length;
  await setBaseFromDataUrl(prev);
  showToast('تم التراجع');
});
$('#resetBtn').addEventListener('click',async()=>{
  if(!originalDataUrl) return;
  pushHistory(); resetAdj();
  await setBaseFromDataUrl(originalDataUrl);
  showToast('رجعنا للصورة الأصلية');
});

// busy
let busyTimer = null;
function setBusy(on, text='', progress=null){
  $('#busy').hidden = !on;
  if(text) $('#busyText').textContent = text;
  $('#busyBar').style.width = progress===null ? '70%' : progress+'%';
}

// AI enhance
$('#enhanceBtn').addEventListener('click',async()=>{
  if(!baseCanvas) return;
  const token = getToken();
  if(!token){ showToast('سجّل الدخول إلى حسابك أولاً لاستخدام تحسين AI'); return; }
  setBusy(true,'جاري التحسين بالذكاء الاصطناعي...',10);
  let p = 10;
  busyTimer = setInterval(()=>{ p = Math.min(88,p+4); $('#busyBar').style.width = p+'%'; },350);
  try{
    const res = await fetch('/api/artguru/enhance',{
      method:'POST',
      headers:{'Content-Type':'application/json','Authorization':'Bearer '+token},
      body:JSON.stringify({image:baseCanvas.toDataURL('image/jpeg',.92)})
    });
    const result = await res.json().catch(()=>({}));
    if(!res.ok || result.success===false) throw new Error(result.message||'تعذر تحسين الصورة');
    const url = result.image || result.url || result.data?.image || result.result?.image || '';
    if(!url) throw new Error('تمت المعالجة لكن لم نجد الصورة الناتجة');
    pushHistory();
    await setBaseFromDataUrl(url);
    showToast('تم التحسين بنجاح ✦');
  }catch(e){ showToast(e.message); }
  finally{ clearInterval(busyTimer); setBusy(false); }
});

// restore pipeline
function restoreCanvas(source, strength, mode){
  const s = strength/100;
  const c = cloneCanvas(source), cx = c.getContext('2d');
  const img = cx.getImageData(0,0,c.width,c.height), d = img.data;
  // channel means for white balance (de-yellow)
  let mr=0,mg=0,mb=0; const n = d.length/4;
  for(let i=0;i<d.length;i+=4){ mr+=d[i]; mg+=d[i+1]; mb+=d[i+2]; }
  mr/=n; mg/=n; mb/=n;
  const gray = (mr+mg+mb)/3;
  const gr = 1+(gray/Math.max(mr,1)-1)*s, gg = 1+(gray/Math.max(mg,1)-1)*s, gb = 1+(gray/Math.max(mb,1)-1)*s;
  // percentile stretch for faded photos
  const hist = new Uint32Array(256);
  for(let i=0;i<d.length;i+=4) hist[Math.round(.299*d[i]+.587*d[i+1]+.114*d[i+2])]++;
  let lo=0, hi=255, acc=0;
  for(let i=0;i<256;i++){ acc+=hist[i]; if(acc>n*.01){ lo=i; break; } }
  acc=0;
  for(let i=255;i>=0;i--){ acc+=hist[i]; if(acc>n*.01){ hi=i; break; } }
  const range = Math.max(hi-lo,40);
  const satBoost = 1+.45*s;
  for(let i=0;i<d.length;i+=4){
    let r=d[i]*gr, g=d[i+1]*gg, b=d[i+2]*gb;
    r = (r-lo)/range*255; g = (g-lo)/range*255; b = (b-lo)/range*255;
    const lum = .299*r+.587*g+.114*b;
    r = lum+(r-lum)*satBoost; g = lum+(g-lum)*satBoost; b = lum+(b-lum)*satBoost;
    if(mode==='bw'){ const v = lum*1.05; r=g=b=v; }
    if(mode==='sepia'){ const v=lum; r=v*1.07; g=v*.92; b=v*.72; }
    d[i]=Math.max(0,Math.min(255,r)); d[i+1]=Math.max(0,Math.min(255,g)); d[i+2]=Math.max(0,Math.min(255,b));
  }
  cx.putImageData(img,0,0);
  // gentle grain smoothing: blend blurred copy, then sharpen
  const blurred = cloneCanvas(c), bx = blurred.getContext('2d');
  bx.filter = 'blur(1.2px)'; bx.drawImage(c,0,0); bx.filter='none';
  cx.globalAlpha = .28*s; cx.drawImage(blurred,0,0); cx.globalAlpha = 1;
  return sharpen(c, 45*s);
}
let restoreMode = 'normal';
$$('[data-restore]').forEach(b=>b.addEventListener('click',()=>{
  $$('[data-restore]').forEach(x=>x.classList.toggle('selected',x===b));
  restoreMode = b.dataset.restore;
  if(restoreMode==='gentle') $('#restoreStrength').value = 40;
  if(restoreMode==='strong') $('#restoreStrength').value = 95;
  $('#restoreStrengthVal').textContent = $('#restoreStrength').value+'%';
}));
$('#restoreStrength').addEventListener('input',e=>$('#restoreStrengthVal').textContent = e.target.value+'%');
$('#restoreBtn').addEventListener('click',async()=>{
  if(!baseCanvas){ showToast('اختر صورة أولاً'); return; }
  setBusy(true,'جاري ترميم الصورة...',60);
  await new Promise(r=>setTimeout(r,30));
  pushHistory();
  const mode = restoreMode==='bw' ? 'bw' : restoreMode==='sepia' ? 'sepia' : 'normal';
  baseCanvas = restoreCanvas(baseCanvas, Number($('#restoreStrength').value), mode);
  renderMain(); setBusy(false);
  showToast('تم ترميم الصورة ◌ قارن قبل/بعد من الشريط تحتها');
});

// color
function bindSlider(id, key, valId){
  const el = document.getElementById(id);
  el.addEventListener('input',()=>{
    adj[key] = Number(el.value);
    const b = valId ? document.getElementById(valId) : el.closest('.slider-row')?.querySelector('b');
    if(b) b.textContent = el.value;
    renderMain();
  });
}
bindSlider('vibrance','vibrance','vibranceVal');
bindSlider('temperature','temperature','temperatureVal');
$$('[data-tint]').forEach(b=>b.addEventListener('click',()=>{
  adj.tint = b.dataset.tint;
  $$('[data-tint]').forEach(x=>x.classList.toggle('selected',x===b));
  renderMain();
}));

// filters
const filtersGrid = $('#filtersGrid');
Object.entries(FILTERS).forEach(([key,f])=>{
  const b = document.createElement('button');
  b.type='button'; b.dataset.filter=key; b.textContent=f.label;
  if(key==='none') b.classList.add('selected');
  b.addEventListener('click',()=>{
    adj.filter = key;
    $$('#filtersGrid button').forEach(x=>x.classList.toggle('selected',x===b));
    renderMain();
  });
  filtersGrid.appendChild(b);
});

// adjust
bindSlider('adjBrightness','brightness');
bindSlider('adjContrast','contrast');
bindSlider('adjSaturation','saturation');
bindSlider('adjSharpness','sharpness');
bindSlider('adjBlur','blur');
$('#applyAdjustBtn').addEventListener('click',()=>{
  if(!baseCanvas) return;
  pushHistory();
  const c = document.createElement('canvas');
  render(c.getContext('2d'), c);
  baseCanvas = c;
  resetAdj(); renderMain();
  showToast('تم تثبيت التعديلات');
});

// crop / transform
function transformBase(fn){
  if(!baseCanvas){ showToast('اختر صورة أولاً'); return; }
  pushHistory();
  baseCanvas = fn(baseCanvas);
  renderMain();
}
$$('[data-crop]').forEach(b=>b.addEventListener('click',()=>{
  const ratio = b.dataset.crop;
  if(ratio==='free'){ showToast('الصورة بالأبعاد الحالية'); return; }
  const [rw,rh] = ratio.split(':').map(Number);
  transformBase(src=>{
    const target = rw/rh, current = src.width/src.height;
    let w=src.width, h=src.height;
    if(current>target) w = Math.round(src.height*target); else h = Math.round(src.width/target);
    const c = document.createElement('canvas'); c.width=w; c.height=h;
    c.getContext('2d').drawImage(src,(src.width-w)/2,(src.height-h)/2,w,h,0,0,w,h);
    return c;
  });
  showToast('تم القص '+ratio);
}));
$('#rotateBtn').addEventListener('click',()=>transformBase(src=>{
  const c=document.createElement('canvas'); c.width=src.height; c.height=src.width;
  const cx=c.getContext('2d'); cx.translate(c.width/2,c.height/2); cx.rotate(Math.PI/2);
  cx.drawImage(src,-src.width/2,-src.height/2); return c;
}));
$('#flipHBtn').addEventListener('click',()=>transformBase(src=>{
  const c=cloneCanvas(src), cx=c.getContext('2d');
  cx.translate(c.width,0); cx.scale(-1,1); cx.drawImage(src,0,0); return c;
}));
$('#flipVBtn').addEventListener('click',()=>transformBase(src=>{
  const c=cloneCanvas(src), cx=c.getContext('2d');
  cx.translate(0,c.height); cx.scale(1,-1); cx.drawImage(src,0,0); return c;
}));

// export
$$('[data-format]').forEach(b=>b.addEventListener('click',()=>{
  exportFormat = b.dataset.format;
  $$('[data-format]').forEach(x=>x.classList.toggle('selected',x===b));
}));
$$('[data-scale]').forEach(b=>b.addEventListener('click',()=>{
  exportScale = Number(b.dataset.scale);
  $$('[data-scale]').forEach(x=>x.classList.toggle('selected',x===b));
}));
$('#exportQuality').addEventListener('input',e=>$('#exportQualityVal').textContent = e.target.value+'%');
function download(){
  if(!baseCanvas){ showToast('اختر صورة أولاً'); return; }
  const c = document.createElement('canvas');
  render(c.getContext('2d'), c, exportScale);
  const ext = exportFormat.split('/')[1].replace('jpeg','jpg');
  c.toBlob(blob=>{
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${fileBaseName}-wallpaperhub.${ext}`;
    a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),4000);
    showToast('تم تحميل الصورة ↓');
  }, exportFormat, Number($('#exportQuality').value)/100);
}
$('#downloadBtn').addEventListener('click',download);
$('#downloadTopBtn').addEventListener('click',download);

// status
(async()=>{
  try{
    const res = await fetch('/api/artguru/status',{cache:'no-store'});
    const data = await res.json().catch(()=>({}));
    apiReady = res.ok && data.success!==false && data.configured!==false;
  }catch(e){ apiReady = false; }
  const pill = $('#statusPill');
  pill.classList.add(apiReady?'ready':'error');
  $('#statusText').textContent = apiReady ? 'AI جاهز' : 'AI غير متاح';
  $('#enhanceBtn').disabled = !apiReady || !baseCanvas;
})();
