import { supabase } from "./supabase.js";
const $=id=>document.getElementById(id);
let currentMonth="",currentBook=null,spreadIndex=0,spreads=[],flatPages=[],loadSequence=0,turning=false;
const monthNow=()=>{const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"Africa/Casablanca",year:"numeric",month:"2-digit"}).formatToParts(new Date());return parts.find(x=>x.type==="year").value+"-"+parts.find(x=>x.type==="month").value;};
function esc(value){return String(value??"").replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));}
function fmtDate(value){if(!value)return"";const d=new Date(value);if(Number.isNaN(d.getTime()))return"";return new Intl.DateTimeFormat("ar-MA",{day:"numeric",month:"short",timeZone:"Africa/Casablanca"}).format(d);}
function fmtExact(value){if(!value)return"وقت غير مسجل";const d=new Date(value);if(Number.isNaN(d.getTime()))return"وقت غير مسجل";const day=new Intl.DateTimeFormat("ar-MA-u-nu-latn",{weekday:"long",day:"numeric",month:"long",year:"numeric",timeZone:"Africa/Casablanca"}).format(d);const time=new Intl.DateTimeFormat("ar-MA-u-nu-latn",{hour:"2-digit",minute:"2-digit",hourCycle:"h23",timeZone:"Africa/Casablanca"}).format(d);return "يوم "+day+"، على الساعة "+time;}
const praiseLines={
 publication:["أحسنت! أضفت عملاً جديداً يليق بذوقك، ونشكرك على اهتمامك ومشاركتك الجميلة.","رائع! بصمتك ازدادت حضوراً في WallpaperHub، شكراً لأنك تمنح المجتمع من إبداعك.","عمل يستحق التقدير! نشكرك على وقتك وذوقك وحرصك على إثراء الموقع."],
 comment:["كلماتك صنعت فرقاً، ونشكرك على تفاعلك الراقي واهتمامك بالآخرين.","أحسنت! حضورك في النقاش يمنح المجتمع روحاً أجمل، شكراً لك.","تعليقك دليل اهتمام حقيقي، ونقدّر مشاركتك الطيبة."],
 social_comment:["أحسنت! شاركت رأيك بروح جميلة، ونشكرك على حضورك في المجتمع.","تفاعلك يقرّب الأعضاء من بعضهم، شكراً على اهتمامك.","كلمة منك قد تسعد صاحب المنشور، ونقدّر هذا العطاء."],
 post:["منشور جميل يستحق الشكر! أضفت للمجتمع شيئاً جديداً وتركت أثراً طيباً.","أحسنت! مشاركتك تمنح المجتمع حيوية، ونشكرك على اهتمامك.","رائع! حضورك يجعل WallpaperHub مكاناً أجمل للجميع."],
 design:["إبداع يستحق الإعجاب! نشكرك على ذوقك واهتمامك بصناعة شيء جميل.","أحسنت! تصميمك خطوة جديدة في رحلتك الإبداعية، شكراً لمشاركتك.","عمل راقٍ يليق بك، ونقدّر وقتك وجهدك."],
 like:["ذوقك جميل! دعمك للآخرين يصنع فرقاً، ونشكرك على اهتمامك.","أحسنت! إعجابك رسالة تقدير قد تسعد صاحب العمل كثيراً.","شكراً لأنك تنشر التقدير وتدعم إبداع الأعضاء."],
 social_like:["دعمك للمجتمع رائع، ونشكرك على اهتمامك بمنشورات الأعضاء.","أحسنت! إعجابك يمنح صاحب المنشور دفعة جميلة.","شكراً لأنك جزء نشيط ولطيف من هذا المجتمع."],
 favorite:["اختيار موفق! حفظك لهذا العمل يدل على ذوق جميل واهتمام بالإبداع.","أحسنت! أضفت إلى مجموعتك عملاً يستحق أن يبقى قريباً منك.","ذوقك يستحق التقدير، ونشكرك على دعمك لصاحب العمل."],
 medal:["مبارك! هذا الإنجاز ثمرة نشاطك واهتمامك، ونفخر بوجودك معنا.","أحسنت! ميدالية جديدة تليق بحضورك الجميل، شكراً لك.","إنجاز رائع! واصل، فبصمتك تكبر يوماً بعد يوم."]
};
const actionLines={
 publication:d=>"قمت بنشر خلفية «"+d+"»",
 comment:d=>"كتبت تعليقاً"+(d?" قلت فيه: «"+d+"»":""),
 social_comment:d=>"علّقت في المجتمع"+(d?" وقلت: «"+d+"»":""),
 post:d=>"نشرت منشوراً في المجتمع"+(d?": «"+d+"»":""),
 design:d=>"حفظت تصميماً جديداً باسم «"+d+"»",
 like:()=>"منحت إعجاباً لخلفية أعجبتك",
 social_like:()=>"منحت إعجاباً لمنشور في المجتمع",
 favorite:()=>"حفظت عملاً جديداً في مفضلتك",
 medal:d=>"حصلت على ميدالية «"+d+"»"
};
function diaryEvents(book){
 let events=Array.isArray(book.timeline)?book.timeline.slice():[];
 if(!events.length){
  events=[
   ...(book.wallpapers||[]).map(w=>({type:"publication",date:w.publishedAt,detail:w.title})),
   ...(book.recentComments||[]).map(c=>({type:"comment",date:c.createdAt,detail:c.text})),
   ...(book.socialPosts||[]).map(post=>({type:"post",date:post.createdAt,detail:post.body})),
   ...(book.studioDesigns||[]).map(d=>({type:"design",date:d.createdAt,detail:d.title})),
   ...(book.medals||[]).map(m=>({type:"medal",date:m.awardedAt,detail:m.title}))
  ];
 }
 return events.filter(e=>e&&e.date).sort((a,b)=>new Date(a.date)-new Date(b.date));
}
function diaryEntry(event,index){
 const type=actionLines[event.type]?event.type:"comment";
 const detail=String(event.detail||"").trim();
 const praise=(praiseLines[type]||praiseLines.comment)[index%(praiseLines[type]||praiseLines.comment).length];
 return '<article class="mb-diary-entry"><div class="mb-diary-time">✦ '+esc(fmtExact(event.date))+'</div><p>في هذا الوقت، '+esc(actionLines[type](detail))+'. '+esc(praise)+'</p></article>';
}
function diaryPages(book){
 const events=diaryEvents(book);
 if(!events.length)return ['<section class="mb-page"><div class="mb-page-kicker">CHAPTER 02 · YOUR DIARY</div><h2>يومياتك في الموقع</h2><div class="mb-page-rule"></div><div class="mb-empty-note">لم تُسجل أنشطة بعد في هذا الشهر. أول نشاط تقوم به سيُكتب هنا بيومه وساعته، مع كلمة شكر تليق بك.</div><span class="mb-page-number">يوميات</span></section>'];
 const pages=[];
 for(let i=0;i<events.length;i+=3){
  pages.push('<section class="mb-page"><div class="mb-page-kicker">CHAPTER 02 · YOUR DIARY</div><h2>'+(i?"وتواصلت رحلتك…":"يومياتك في الموقع")+'</h2><div class="mb-page-rule"></div><p class="mb-diary-intro">هذه لحظاتك كما حدثت، باليوم والساعة، وكل خطوة فيها تستحق الشكر.</p><div class="mb-diary-list">'+events.slice(i,i+3).map((e,j)=>diaryEntry(e,i+j)).join("")+'</div><span class="mb-page-number">يوميات '+(Math.floor(i/3)+1)+'</span></section>');
 }
 return pages;
}
function monthShift(key,delta){const [y,m]=key.split("-").map(Number);const d=new Date(Date.UTC(y,m-1+delta,1));return d.getUTCFullYear()+"-"+String(d.getUTCMonth()+1).padStart(2,"0");}
function showStatus(message,error=false){$("mbStatus").textContent=message;$("mbStatus").classList.toggle("error",error);}
function stat(label,value){return '<div class="mb-stat"><strong>'+esc(value)+'</strong><small>'+esc(label)+'</small></div>';}
function mini(icon,title,detail){return '<div class="mb-mini-item"><span class="material-icons">'+esc(icon)+'</span><div><b>'+esc(title)+'</b><small>'+esc(detail)+'</small></div></div>';}
function poster(item){return '<a class="mb-poster" href="/wallpaper.html?id='+encodeURIComponent(item.id)+'"><span class="mb-sticker"></span><img loading="lazy" decoding="async" onerror="this.classList.add(\'mb-img-broken\');this.removeAttribute(\'src\')" src="'+esc(item.thumbnail||item.image)+'" alt="'+esc(item.title)+'"><b>'+esc(item.title)+'</b><small>'+esc(item.category)+' · '+esc(fmtExact(item.publishedAt))+'</small></a>';}
function coverPage(book){const s=book.stats||{};const image=book.wallpapers?.[0]?.image||"";return '<section class="mb-page mb-cover-page"><div><div class="mb-cover-brand">WALLPAPERHUB · PERSONAL EDITION</div><div class="mb-cover-title">كتاب<br><em>إنجازاتي</em></div><div class="mb-cover-month">'+esc(book.monthLabel||book.monthKey)+'</div></div>'+(image?'<img class="mb-cover-image" decoding="async" onerror="this.style.display=\'none\'" src="'+esc(image)+'" alt="أحد أعمالك في هذا الشهر">':'<div class="mb-cover-image" style="display:grid;place-items:center;color:#9d8d74;font:18px Amiri">مساحة لذكرياتك الجميلة</div>')+'<div class="mb-cover-foot"><span>'+esc(book.user?.name||"عضو WallpaperHub")+'</span><span class="mb-cover-seal">✦</span><span>'+esc(s.publishedWallpapers||0)+' أعمال</span></div><span class="mb-page-number">01</span></section>';}
function summaryPage(book){const s=book.stats||{};const line=s.publishedWallpapers?("نشرت "+s.publishedWallpapers+" خلفية، وشاركت في المجتمع، وتركت بصمتك عبر أنشطتك هذا الشهر."):"كان هذا الشهر بداية هادئة أو مساحة للتأمل. ستظهر إنجازاتك هنا مع أول نشاط جديد.";return '<section class="mb-page"><div class="mb-page-kicker">CHAPTER 01 · MONTHLY RECAP</div><h2>هذا الشهر… قصتك بالأرقام</h2><div class="mb-page-rule"></div><p>مرحباً '+esc(book.user?.name||"بك")+'، هذه خلاصة ما أنجزته في '+esc(book.monthLabel||"هذا الشهر")+'.</p><div class="mb-stat-grid">'+stat("خلفيات منشورة",s.publishedWallpapers||0)+stat("نقاط مكتسبة",Number(s.pointsEarned||0).toFixed(1))+stat("تعليقات كتبتها",s.commentsWritten||0)+stat("إعجابات قدمتها",s.likesGiven||0)+stat("أعمال حفظتها",s.favoritesAdded||0)+stat("تصاميم الاستوديو",s.studioDesigns||0)+'</div><div class="mb-highlight">'+esc(line)+'</div><span class="mb-page-number">02</span></section>';}
function wallpapersPage(book,offset){const items=(book.wallpapers||[]).slice(offset,offset+4);return '<section class="mb-page"><div class="mb-page-kicker">CHAPTER 03 · YOUR ARTWORKS</div><h2>'+(offset?"صفحات أخرى من إبداعك":"أعمال علّقتها في هذا الشهر")+'</h2><div class="mb-page-rule"></div><p>كل صورة هنا ملصق صغير من رحلتك، محفوظ مع عنوانه وتاريخ نشره.</p>'+(items.length?'<div class="mb-poster-grid">'+items.map(poster).join("")+'</div>':'<div class="mb-empty-note">لم تنشر خلفيات خلال هذا الشهر. عندما تنشر أول عمل، سيظهر هنا كملصق في كتابك.</div>')+'<span class="mb-page-number">'+(offset? "04":"03")+'</span></section>';}
function communityPage(book){const s=book.stats||{};const posts=book.socialPosts||[];const comments=book.recentComments||[];let activity=[];posts.slice(0,3).forEach(p=>activity.push(mini("forum","منشور مجتمعي",(p.body||"شاركت منشوراً جديداً")+" — "+fmtExact(p.createdAt))));comments.slice(0,3).forEach(c=>activity.push(mini("chat","تعليق كتبته",(c.text||"شاركت رأيك")+" — "+fmtExact(c.createdAt))));(book.timeline||[]).filter(e=>e.type==="design").slice(0,2).forEach(e=>activity.push(mini("palette","تصميم جديد",(e.detail||"حفظت تصميماً")+" — "+fmtExact(e.date))));return '<section class="mb-page"><div class="mb-page-kicker">CHAPTER 04 · COMMUNITY</div><h2>أثرك بين الأعضاء</h2><div class="mb-page-rule"></div><div class="mb-stat-grid">'+stat("إعجابات تلقتها أعمالك",s.receivedLikes||0)+stat("تعليقات على أعمالك",s.receivedComments||0)+stat("منشورات المجتمع",s.socialPosts||0)+stat("تصاميم محفوظة",s.studioDesigns||0)+'</div><div class="mb-mini-list">'+(activity.length?activity.join(""):'<div class="mb-empty-note">لم يتم تسجيل نشاط مجتمعي إضافي هذا الشهر. كل مشاركة صغيرة قد تصبح ذكرى جميلة في الإصدار القادم.</div>')+'</div><span class="mb-page-number">05</span></section>';}
function milestonesPage(book){const achievements=book.achievements||[];const medals=book.medals||[];return '<section class="mb-page"><div class="mb-page-kicker">CHAPTER 05 · MILESTONES</div><h2>إنجازات تستحق التوقف عندها</h2><div class="mb-page-rule"></div><div class="mb-mini-list">'+(achievements.length?achievements.map(a=>mini(a.icon||"stars",a.title,a.description)).join(""):'<div class="mb-empty-note">هذا الشهر لم يكتمل بعد بأي إنجاز مسجل. اترك لنفسك مساحة لتبدأ إنجازاً جديداً.</div>')+'</div>'+(medals.length?'<h2 style="font-size:19px;margin-top:18px">ميداليات هذا الشهر</h2><div class="mb-medal-list">'+medals.map(m=>'<div class="mb-medal"><span class="material-icons">'+esc(m.icon||"workspace_premium")+'</span><b>'+esc(m.title)+'</b><small>'+esc(fmtExact(m.awardedAt))+'</small></div>').join("")+'</div>':'')+'<span class="mb-page-number">06</span></section>';}
function finalPage(book){const s=book.stats||{};return '<section class="mb-page mb-cover-page"><div><div class="mb-page-kicker">UNTIL THE NEXT CHAPTER</div><h2 style="font:700 31px Amiri;margin-top:30px">الفصل القادم<br>ما زال ينتظرك</h2><div class="mb-page-rule"></div><p>شكراً لأنك جزء من WallpaperHub. كل خلفية نشرتها، وكل تعليق كتبته، وكل عمل دعمته أضاف شيئاً إلى هذه الرحلة.</p><div class="mb-highlight">هذا الشهر جمعت '+esc(Number(s.pointsEarned||0).toFixed(1))+' نقطة، وشاركت بـ '+esc(s.publishedWallpapers||0)+' خلفية جديدة.</div></div><div class="mb-page-end">نلتقي في صفحات الشهر القادم ✦</div><div class="mb-cover-foot"><span>WALLPAPERHUB MOROCCO</span><span>07</span></div></section>';}
function createSpreads(book){const pages=[coverPage(book),'<section class="mb-page"><div class="mb-page-kicker">A NOTE TO MYSELF</div><h2>رسالة من هذا الشهر</h2><div class="mb-page-rule"></div><p>هذه الصفحات تحفظ لحظاتك كما حدثت، دون ترتيب أو مقارنة مع أحد.</p><div class="mb-highlight">كل مساهمة صغيرة صنعت فرقاً في رحلتك.</div><div class="mb-page-end">✦ Your creative journey ✦</div><span class="mb-page-number">داخل الغلاف</span></section>',summaryPage(book)];
 pages.push(...diaryPages(book));
 const count=(book.wallpapers||[]).length;
 if(count===0)pages.push(wallpapersPage(book,0));else for(let o=0;o<count;o+=4)pages.push(wallpapersPage(book,o));
 pages.push(communityPage(book),milestonesPage(book),finalPage(book));
 flatPages=pages;const list=[];for(let i=0;i<pages.length;i+=2)list.push({right:pages[i],left:pages[i+1]||finalPage(book)});return list;
}
function pageAt(i){return flatPages[i]||spreads[Math.floor(i/2)]?.[i%2?"left":"right"]||"";}
function renderSpread(){const spread=spreads[spreadIndex];if(!spread)return;$("mbSpread").innerHTML=(spread.right||"")+(spread.left||"");$("mbBack").disabled=spreadIndex===0;$("mbForward").disabled=spreadIndex===spreads.length-1;$("mbPageCount").textContent=(spreadIndex+1)+" / "+spreads.length;$("mbProgress").style.width=((spreadIndex+1)/spreads.length*100)+"%";}
function makeLeaf(delta){
 const cur=spreadIndex*2,next=(spreadIndex+delta)*2;
 const underRight=delta>0?pageAt(cur):pageAt(next);
 const underLeft=delta>0?pageAt(next+1):pageAt(cur+1);
 $("mbSpread").innerHTML=underRight+underLeft;
 const leaf=document.createElement("div");leaf.className="mb-leaf "+(delta>0?"next":"prev");
 const front=delta>0?pageAt(cur+1):pageAt(cur);
 const back=delta>0?pageAt(next):pageAt(next+1);
 leaf.innerHTML='<div class="mb-leaf-face">'+front+'<div class="mb-leaf-shade"></div></div><div class="mb-leaf-face mb-leaf-back">'+back+'<div class="mb-leaf-shade"></div></div>';
 $("mbBook").appendChild(leaf);return leaf;
}
function setLeaf(leaf,delta,progress){
 const angle=(delta>0?1:-1)*progress*180;
 leaf.style.transform="rotateY("+angle+"deg)";
 const shade=Math.sin(progress*Math.PI);
 leaf.querySelectorAll(".mb-leaf-shade").forEach(s=>s.style.opacity=shade*.9);
 leaf.style.filter="drop-shadow("+(delta>0?-1:1)*(8+shade*22)+"px 8px "+(10+shade*18)+"px rgba(60,42,18,.28))";
}
function finishLeaf(leaf,delta,complete){
 leaf.style.transition="transform .55s cubic-bezier(.25,.7,.25,1),filter .55s";
 setLeaf(leaf,delta,complete?1:0);
 window.setTimeout(()=>{leaf.remove();if(complete)spreadIndex+=delta;renderSpread();turning=false;$("mbBook").classList.remove("dragging");},560);
}
function turn(delta){
 if(turning)return;const next=spreadIndex+delta;if(next<0||next>=spreads.length)return;
 turning=true;const leaf=makeLeaf(delta);setLeaf(leaf,delta,0);requestAnimationFrame(()=>finishLeaf(leaf,delta,true));
}
async function loadBook(month){const seq=++loadSequence;const minMonth=monthShift(monthNow(),-36);if(month<minMonth)month=minMonth;if(month>monthNow())month=monthNow();currentMonth=month;$("mbRetry").hidden=true;$("mbPrint").disabled=true;$("mbShare").disabled=true;$("mbMonth").value=month;$("mbMonth").min=monthShift(monthNow(),-36);$("mbMonth").max=monthNow();$("mbPrevious").disabled=month<=monthShift(monthNow(),-36);$("mbNext").disabled=month>=monthNow();$("mbLogin").hidden=true;$("mbBookArea").hidden=true;showStatus("يتم تجهيز صفحات "+month+"…");
 try{
  const {data,error}=await supabase.auth.getSession();if(seq!==loadSequence)return;if(error)throw error;const token=data?.session?.access_token;
  if(!token){showStatus("");$("mbLogin").hidden=false;return;}
  const response=await fetch("/api/user/monthly-book?month="+encodeURIComponent(month),{headers:{Authorization:"Bearer "+token,Accept:"application/json"},cache:"no-store"});
  const payload=await response.json().catch(()=>({}));if(seq!==loadSequence)return;if(response.status===401){$("mbLogin").hidden=false;showStatus("");return;}if(!response.ok||!payload.success)throw new Error(payload.message||"تعذر تحميل الكتاب");
  currentBook=payload.book;$("mbPrint").disabled=false;$("mbShare").disabled=false;spreads=createSpreads(currentBook);spreadIndex=0;renderSpread();$("mbEdition").textContent="إصدار "+(currentBook.monthLabel||month);$("mbBookArea").hidden=false;showStatus(payload.cached?"إصدار محفوظ من هذا الشهر":"تم تحديث كتابك من نشاطك المسجل");
 }catch(error){if(seq!==loadSequence)return;console.error("MONTHLY BOOK:",error);showStatus(error.message||"تعذر تحميل كتابك.",true);$("mbRetry").hidden=false;}
}
$("mbPrevious").addEventListener("click",()=>loadBook(monthShift(currentMonth,-1)));
$("mbNext").addEventListener("click",()=>{const next=monthShift(currentMonth,1);if(next<=monthNow())loadBook(next);});
$("mbMonth").addEventListener("change",()=>{const v=$("mbMonth").value;if(v)loadBook(v);else $("mbMonth").value=currentMonth;});$("mbRetry").addEventListener("click",()=>loadBook(currentMonth||monthNow()));
$("mbBack").addEventListener("click",()=>turn(-1));$("mbForward").addEventListener("click",()=>turn(1));
$("mbPrint").addEventListener("click",async()=>{if(!currentBook||!spreads.length)return;const target=$("mbPrintBook");target.innerHTML=spreads.map(spread=>'<div class="mb-print-spread">'+(spread.right||"")+(spread.left||"")+'</div>').join("");target.hidden=false;showStatus("يتم تجهيز الطباعة…");await Promise.all([...target.querySelectorAll("img")].map(img=>img.complete?Promise.resolve():new Promise(r=>{img.onload=img.onerror=r;setTimeout(r,2500);})));showStatus("");window.print();});
$("mbShare").addEventListener("click",async()=>{const text="كتاب إنجازاتي في WallpaperHub — "+(currentBook?.monthLabel||currentMonth);try{if(navigator.share)await navigator.share({title:document.title,text,url:location.href});else{await navigator.clipboard.writeText(location.href);showStatus("تم نسخ رابط الصفحة");}}catch(_){}});
window.addEventListener("afterprint",()=>{const target=$("mbPrintBook");target.hidden=true;target.innerHTML="";});
document.addEventListener("keydown",event=>{if($("mbBookArea").hidden||/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName||""))return;if(event.key==="ArrowLeft")turn(1);if(event.key==="ArrowRight")turn(-1);});
loadBook(monthNow());
let drag=null;
const bookEl=$("mbBook");
bookEl.addEventListener("pointerdown",e=>{
 if(turning||e.target.closest("a,button,input"))return;
 drag={x:e.clientX,y:e.clientY,id:e.pointerId,delta:0,leaf:null,progress:0};
 bookEl.setPointerCapture?.(e.pointerId);
});
bookEl.addEventListener("pointermove",e=>{
 if(!drag||e.pointerId!==drag.id)return;
 const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
 if(!drag.delta){
   if(Math.abs(dx)<8||Math.abs(dx)<Math.abs(dy))return;
   drag.delta=dx>0?1:-1; // Arabic book: drag right = next page
   if(spreadIndex+drag.delta<0||spreadIndex+drag.delta>=spreads.length){drag=null;return;}
   turning=true;drag.leaf=makeLeaf(drag.delta);bookEl.classList.add("dragging");
 }
 e.preventDefault();
 drag.progress=Math.max(0,Math.min(1,Math.abs(dx)/(bookEl.clientWidth*.72)));
 setLeaf(drag.leaf,drag.delta,drag.progress);
},{passive:false});
function endDrag(e){
 if(!drag||e.pointerId!==drag.id)return;
 const d=drag;drag=null;
 if(d.leaf)finishLeaf(d.leaf,d.delta,d.progress>.28);
}
bookEl.addEventListener("pointerup",endDrag);
bookEl.addEventListener("pointercancel",endDrag);
