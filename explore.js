const API_URL="/api/wallpapers";
const scene=document.querySelector(".explore-scene");
const journalPage=document.querySelector(".journal-page");
const featuredLink=document.getElementById("featuredWallpaperLink");
const featuredImage=document.getElementById("featuredWallpaperImage");
const featuredTitle=document.getElementById("featuredWallpaperTitle");
const featuredMeta=document.getElementById("featuredWallpaperMeta");
const collage=document.getElementById("curatedWallpaperGrid");
const searchForm=document.getElementById("exploreSearchForm");
const searchInput=document.getElementById("exploreSearchInput");
const clearSearchButton=document.getElementById("clearExploreSearch");
const searchResultsSection=document.getElementById("exploreSearchResults");
const searchResultsGrid=document.getElementById("searchResultsGrid");
const searchResultsCount=document.getElementById("searchResultsCount");
const searchEmptyState=document.getElementById("searchEmptyState");
const feedback=document.getElementById("exploreFeedback");
const randomButton=document.getElementById("randomWallpaperBtn");

const categoryLabels={
 nature:"الطبيعة",cars:"السيارات",games:"الألعاب",gaming:"الألعاب",space:"الفضاء",
 anime:"الأنمي",ai:"الذكاء الاصطناعي",amoled:"AMOLED",animals:"الحيوانات",
 religious:"الخلفيات الدينية",city:"المدن",dark:"خلفيات داكنة","4k":"4K",
 sports:"الرياضة",minimal:"Minimal",ocean:"البحر",mountains:"الجبال",sunset:"الغروب",
 flowers:"الزهور",technology:"التقنية",abstract:"تصاميم تجريدية",cyberpunk:"سايبربانك",
 aurora:"الشفق القطبي",snow:"الثلج والشتاء"
};
const memoryNotes={
 nature:["من قلب الطبيعة","هدوء يملأ المشهد","مكان يستحق التأمل"],
 cars:["تفاصيل من عالم السرعة","أناقة تتحرك","هندسة في صورة"],
 anime:["حكاية داخل إطار","مشهد من عالم آخر","خيال لا يهدأ"],
 games:["بوابة إلى مغامرة","عالم ينتظر اكتشافك","لحظة من اللعبة"],
 space:["رسالة من النجوم","اتساع بلا حدود","ما وراء الأفق"],
 religious:["طمأنينة للقلب","لحظة سكون","نور ومعنى"],
 amoled:["عمق بلون الليل","مساحة من الظلال","بساطة نقية"],
 animals:["تفاصيل من الحياة","جمال يتحرك","من عالم الطبيعة"],
 ai:["خيال صار صورة","تفاصيل من المستقبل","فكرة خارج المألوف"],
 default:["اكتشف التفاصيل","مشهد يستحق الوقوف","نافذة إلى عالم جديد"]
};
let wallpapers=[];
let featuredWallpaper=null;

function normalize(value){
 return String(value??"").trim().toLowerCase()
  .replace(/[أإآ]/g,"ا").replace(/ة/g,"ه").replace(/ى/g,"ي");
}
function numeric(value){
 const result=Number(value??0);
 return Number.isFinite(result)?result:0;
}
function wallpaperId(item){return String(item?.id??"").trim();}
function wallpaperTitle(item){return String(item?.title||item?.name||"").trim();}
function categoryName(item){
 const key=normalize(item?.category);
 return categoryLabels[key]||String(item?.category||"مختارات");
}
function getImageUrl(item){
 const raw=String(item?.thumbnail||item?.preview||item?.image||"").trim();
 if(!raw)return "/assets/logo/wallpaperhub-w-logo.svg";
 if(/^(https?:|data:|blob:|\/\/)/i.test(raw)||raw.startsWith("/")){
  return window.WallpaperHubSettings?.optimizeImageUrl?.(raw)||raw;
 }
 if(raw.startsWith("assets/"))return "/"+raw;
 return "/assets/wallpapers/"+raw.replace(/^\/+/, "");
}
function rememberWallpaper(item){
 const id=wallpaperId(item);
 if(!id)return;
 try{localStorage.setItem("selectedWallpaper",id);}
 catch(error){console.warn("Explore selection could not be saved:",error);}
}
function sortPopular(list){
 return [...list].sort((a,b)=>
  numeric(b.downloads)-numeric(a.downloads)||
  numeric(b.likes)-numeric(a.likes)||
  numeric(b.views)-numeric(a.views)
 );
}
function sortLatest(list){
 return [...list].sort((a,b)=>{
  const aDate=Date.parse(a.created_at||a.date||"");
  const bDate=Date.parse(b.created_at||b.date||"");
  if(Number.isFinite(aDate)&&Number.isFinite(bDate)&&aDate!==bDate)return bDate-aDate;
  return numeric(b.id)-numeric(a.id);
 });
}
function getMemoryNote(item,index){
 const notes=memoryNotes[normalize(item?.category)]||memoryNotes.default;
 return notes[index%notes.length];
}
function buildMemoryPhoto(item,index){
 const id=wallpaperId(item);
 const link=document.createElement("a");
 link.className="memory-photo memory-photo--"+((index%4)+1);
 link.href="wallpaper.html?id="+encodeURIComponent(id);
 link.setAttribute("aria-label","افتح خلفية "+(wallpaperTitle(item)||categoryName(item)));
 link.addEventListener("click",()=>rememberWallpaper(item));

 const tape=document.createElement("span");
 tape.className="memory-photo-tape";
 tape.setAttribute("aria-hidden","true");
 const photo=document.createElement("span");
 photo.className="memory-photo-image";
 const image=document.createElement("img");
 image.src=getImageUrl(item);
 image.alt=wallpaperTitle(item)||categoryName(item);
 image.loading="lazy";
 image.decoding="async";
 image.addEventListener("error",()=>{
  image.onerror=null;
  image.src="/assets/logo/wallpaperhub-w-logo.svg";
 },{once:true});
 photo.appendChild(image);

 const caption=document.createElement("span");
 caption.className="memory-photo-caption";
 const overline=document.createElement("small");
 overline.textContent="DISCOVERY / "+String(index+1).padStart(2,"0");
 const title=document.createElement("strong");
 title.textContent=wallpaperTitle(item)||categoryName(item);
 const note=document.createElement("span");
 note.textContent=getMemoryNote(item,index);
 caption.append(overline,title,note);
 link.append(tape,photo,caption);
 return link;
}
function renderMemoryCollage(target,items,limit){
 target.replaceChildren();
 const selected=items.slice(0,limit||4);
 selected.forEach((item,index)=>target.appendChild(buildMemoryPhoto(item,index)));
 if(!selected.length){
  const empty=document.createElement("p");
  empty.className="explore-empty";
  empty.textContent="لا توجد خلفيات في هذا العالم حالياً.";
  target.appendChild(empty);
 }
 return selected.length;
}
function updateFeatured(item){
 featuredWallpaper=item||null;
 if(!item){
  featuredLink.href="all-wallpapers.html";
  featuredImage.src="/assets/logo/wallpaperhub-w-logo.svg";
  featuredTitle.textContent="افتح المعرض وابدأ الاكتشاف";
  featuredMeta.textContent="كل صورة تقود إلى عالم جديد";
  return;
 }
 const id=wallpaperId(item);
 featuredLink.href="wallpaper.html?id="+encodeURIComponent(id);
 featuredLink.setAttribute("aria-label","افتح صورة "+(wallpaperTitle(item)||categoryName(item)));
 featuredLink.onclick=()=>rememberWallpaper(item);
 featuredImage.src=getImageUrl(item);
 featuredImage.alt=wallpaperTitle(item)||categoryName(item);
 featuredImage.onerror=()=>{
  featuredImage.onerror=null;
  featuredImage.src="/assets/logo/wallpaperhub-w-logo.svg";
 };
 featuredTitle.textContent=wallpaperTitle(item)||categoryName(item);
 featuredMeta.textContent=categoryName(item)+" · من مكتبة WallpaperHub";
}
function renderSearchResults(){
 const query=normalize(searchInput.value);
 const active=query.length>0;
 journalPage.classList.toggle("is-searching",active);
 searchResultsSection.hidden=!active;
 clearSearchButton.hidden=!active;
 if(!active){
  searchResultsGrid.replaceChildren();
  searchResultsCount.textContent="";
  searchEmptyState.hidden=true;
  return;
 }
 const found=wallpapers.filter(item=>{
  const fields=[item?.title,item?.category,item?.description,
   ...(Array.isArray(item?.tags)?item.tags:[]),
   ...(Array.isArray(item?.colors)?item.colors:[])];
  return normalize(fields.join(" ")).includes(query);
 }).slice(0,8);
 searchResultsCount.textContent=found.length.toLocaleString("ar-MA")+" نتيجة";
 renderMemoryCollage(searchResultsGrid,found,8);
 searchEmptyState.hidden=found.length>0;
 if(!found.length)searchResultsGrid.replaceChildren();
}
async function loadWallpapersFromSupabase(){
 const {supabase}=await import("./supabase.js");
 const {data,error}=await supabase.from("wallpapers").select("*")
  .order("id",{ascending:false}).limit(120);
 if(error)throw error;
 return (data||[]).map(row=>({
  id:row.id,title:row.title??"",category:row.category??"other",
  thumbnail:row.thumbnail??row.image??"",image:row.image??row.thumbnail??"",
  resolution:row.resolution??"",downloads:numeric(row.downloads),likes:numeric(row.likes),views:numeric(row.views),
  date:row.date??row.created_at??"",created_at:row.created_at??"",
  colors:Array.isArray(row.colors)?row.colors:[],tags:Array.isArray(row.tags)?row.tags:[],type:row.type??"image"
 }));
}
async function fetchWallpapers(){
 const controller=new AbortController();
 const timeout=window.setTimeout(()=>controller.abort(),12000);
 try{
  const response=await fetch(API_URL,{
   method:"GET",headers:{Accept:"application/json"},cache:"default",signal:controller.signal
  });
  if(!response.ok)throw new Error("Wallpaper API returned "+response.status);
  const data=await response.json();
  if(!Array.isArray(data))throw new Error("Wallpaper API response is invalid");
  return data.length?data:await loadWallpapersFromSupabase();
 }catch(error){
  console.warn("Explore API fallback:",error);
  return await loadWallpapersFromSupabase();
 }finally{window.clearTimeout(timeout);}
}
function openRandomWallpaper(){
 if(!wallpapers.length){
  feedback.hidden=false;
  feedback.textContent="لا توجد خلفيات متاحة حالياً. جرّب مرة أخرى بعد قليل.";
  return;
 }
 const chosen=wallpapers[Math.floor(Math.random()*wallpapers.length)];
 rememberWallpaper(chosen);
 window.location.href="wallpaper.html?id="+encodeURIComponent(wallpaperId(chosen));
}
function initializeSceneMotion(){
 if(!scene)return;
 const finePointer=window.matchMedia?.("(hover: hover) and (pointer: fine)");
 const reduceMotion=window.matchMedia?.("(prefers-reduced-motion: reduce)");
 if(!finePointer?.matches||reduceMotion?.matches)return;
 scene.addEventListener("pointermove",event=>{
  const rect=scene.getBoundingClientRect();
  const x=(event.clientX-rect.left)/rect.width-.5;
  const y=(event.clientY-rect.top)/rect.height-.5;
  scene.style.setProperty("--scene-rotate-y",(x*7).toFixed(2)+"deg");
  scene.style.setProperty("--scene-rotate-x",(-y*5).toFixed(2)+"deg");
 },{passive:true});
 const reset=()=>{
  scene.style.setProperty("--scene-rotate-y","0deg");
  scene.style.setProperty("--scene-rotate-x","0deg");
 };
 scene.addEventListener("pointerleave",reset,{passive:true});
 window.addEventListener("blur",reset);
}
async function initializeExplore(){
 if(randomButton)randomButton.addEventListener("click",openRandomWallpaper);
 if(searchForm)searchForm.addEventListener("submit",event=>{event.preventDefault();renderSearchResults();});
 if(searchInput)searchInput.addEventListener("input",renderSearchResults);
 if(clearSearchButton)clearSearchButton.addEventListener("click",()=>{
  searchInput.value="";
  renderSearchResults();
  searchInput.focus();
 });
 initializeSceneMotion();
 try{
  wallpapers=await fetchWallpapers();
  if(!Array.isArray(wallpapers))wallpapers=[];
  const popular=sortPopular(wallpapers);
  const latest=sortLatest(wallpapers);
  const selected=[];
  const candidates=[
   popular[1],latest[0],
   [...wallpapers].sort((a,b)=>numeric(b.likes)-numeric(a.likes))[0],
   popular[2],latest[1],popular[3]
  ];
  const seen=new Set();
  candidates.forEach(item=>{
   if(!item)return;
   const id=wallpaperId(item);
   if(!id||seen.has(id))return;
   seen.add(id);
   selected.push(item);
  });
  updateFeatured(popular[0]||latest[0]||null);
  renderMemoryCollage(collage,selected.slice(0,4),4);
  if(!wallpapers.length){
   feedback.hidden=false;
   feedback.textContent="المعرض ينتظر الصور الأولى. ستظهر الخلفيات هنا بمجرد توفرها في المكتبة.";
  }
 }catch(error){
  console.error("Explore 3D gallery load error:",error);
  feedback.hidden=false;
  feedback.textContent="تعذر فتح المعرض الآن. تحقق من الاتصال ثم أعد تحميل الصفحة.";
  collage.replaceChildren();
  updateFeatured(null);
  renderMemoryCollage(collage,[],4);
 }
}
initializeExplore();
