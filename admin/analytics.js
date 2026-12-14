import { supabase } from "../supabase.js";

const $ = id => document.getElementById(id);
const rangeSelect = $("analyticsRange");
const refreshButton = $("refreshAnalytics");
const loadingState = $("analyticsLoading");
const dashboardMessage = $("dashboardMessage");
const numberFormat = new Intl.NumberFormat("ar-MA");
const percentFormat = new Intl.NumberFormat("ar-MA",{maximumFractionDigits:1});
const categoryLabels = {
  nature:"الطبيعة",dark:"داكن",amoled:"AMOLED",anime:"أنمي",cars:"سيارات",
  animals:"حيوانات",abstract:"تجريدي",space:"الفضاء",architecture:"هندسة ومعمار",
  flowers:"زهور",city:"المدينة",minimal:"بسيط",games:"ألعاب",technology:"تقنية",
  sports:"رياضة",love:"حب",quotes:"اقتباسات",islamic:"إسلامي",snow:"ثلوج",
  other:"أخرى",all:"جميع الخلفيات"
};
const countryNames = (() => {
  try { return new Intl.DisplayNames(["ar"],{type:"region"}); }
  catch (_) { return null; }
})();
const palette = ["#9878ff","#55c6e7","#e47abe","#e9b46c","#66d5aa","#758ee9"];

function setText(id,value){const el=$(id);if(el)el.textContent=value;}
function fmt(value){const n=Number(value||0);return Number.isFinite(n)?numberFormat.format(n):"—";}
function countryLabel(code){
  const value=String(code||"").toUpperCase();
  if(!value)return "غير معروف";
  try{return countryNames?.of(value)||value;}catch(_){return value;}
}
function categoryLabel(value){
  const key=String(value||"").trim();
  return categoryLabels[key.toLowerCase()]||key||"غير محدد";
}
function safeImageUrl(value){
  try{
    const url=new URL(String(value||""));
    if(url.protocol!=="https:")return "";
    if(!["ik.imagekit.io","cdn.dbbyte.com","res.cloudinary.com"].includes(url.hostname.toLowerCase()))return "";
    return url.href;
  }catch(_){return "";}
}
function showMessage(message){
  dashboardMessage.textContent=message;
  dashboardMessage.hidden=!message;
}
function make(tag,className,text){
  const el=document.createElement(tag);
  if(className)el.className=className;
  if(text!==undefined&&text!==null)el.textContent=String(text);
  return el;
}
function percentageChange(current,previous){
  const a=Number(current||0),b=Number(previous||0);
  if(!b)return null;
  return ((a-b)/b)*100;
}
function renderChange(id,current,previous){
  const el=$(id);if(!el)return;
  const change=percentageChange(current,previous);
  if(change===null){el.textContent="—";el.classList.remove("negative");return;}
  el.textContent=(change>0?"+":"")+percentFormat.format(change)+"%";
  el.classList.toggle("negative",change<0);
}
function renderMetricValues(data,previous){
  const s=data?.summary||{},p=previous?.summary||{};
  setText("metricVisitors",fmt(s.unique_visitors));
  setText("metricPageViews",fmt(s.page_views));
  setText("metricSessions",fmt(s.sessions));
  setText("metricReturning",fmt(s.returning_visitors));
  setText("metricConversion",Number(data?.conversion?.viewSessions||0)>0
    ?percentFormat.format(Number(data?.conversion?.rate||0))+"%":"—");
  setText("metricOpens",fmt(s.wallpaper_opens));
  setText("metricDownloads",fmt(s.wallpaper_downloads));
  setText("metricFavorites",fmt(s.favorites_added));
  setText("metricActive",fmt(s.active_visitors));
  const returningRate=Number(s.unique_visitors)>0?(Number(s.returning_visitors||0)/Number(s.unique_visitors))*100:0;
  setText("returningRate",percentFormat.format(returningRate)+"%");
  setText("conversionSessions",fmt(data?.conversion?.downloadSessions||0));
  renderChange("changeVisitors",s.unique_visitors,p.unique_visitors);
  renderChange("changePageViews",s.page_views,p.page_views);
  renderChange("changeSessions",s.sessions,p.sessions);
  setText("conversionLarge",Number(data?.conversion?.viewSessions||0)>0
    ?percentFormat.format(Number(data?.conversion?.rate||0))+"%":"—");
  setText("funnelViews",fmt(data?.conversion?.viewSessions||0));
  setText("funnelDownloads",fmt(data?.conversion?.downloadSessions||0));
  const rate=Number(data?.conversion?.rate||0);
  $("conversionTrack").style.width=Math.max(0,Math.min(100,rate))+"%";
}
function svgNode(name,attrs={},textValue){
  const node=document.createElementNS("http://www.w3.org/2000/svg",name);
  Object.entries(attrs).forEach(([key,value])=>node.setAttribute(key,String(value)));
  if(textValue!==undefined)node.textContent=String(textValue);
  return node;
}
function renderTrend(rows){
  const host=$("trendChart");
  host.replaceChildren();
  if(!Array.isArray(rows)||!rows.length){
    host.appendChild(make("div","empty-chart","ستظهر حركة الزوار هنا بعد بدء تسجيل الزيارات الجديدة."));
    return;
  }
  const width=920,height=250,left=42,right=15,top=15,bottom=34;
  const plotW=width-left-right,plotH=height-top-bottom;
  const max=Math.max(1,...rows.map(x=>Math.max(Number(x.pageViews||0),Number(x.visitors||0))));
  const roundedMax=Math.max(5,Math.ceil(max/5)*5);
  const x=i=>left+(rows.length===1?plotW/2:(i/(rows.length-1))*plotW);
  const y=v=>top+plotH-(Number(v||0)/roundedMax)*plotH;
  const svg=svgNode("svg",{viewBox:`0 0 ${width} ${height}`,role:"img","aria-label":"منحنى حركة الزوار"});
  const defs=svgNode("defs");
  const gradient=svgNode("linearGradient",{id:"viewsFill",x1:"0",x2:"0",y1:"0",y2:"1"});
  gradient.append(svgNode("stop",{offset:"0%","stop-color":"#a388ff","stop-opacity":".7"}));
  gradient.append(svgNode("stop",{offset:"100%","stop-color":"#a388ff","stop-opacity":"0"}));
  defs.append(gradient);svg.append(defs);
  for(let tick=0;tick<=4;tick++){
    const value=roundedMax-(roundedMax/4)*tick;
    const yy=top+(plotH/4)*tick;
    svg.append(svgNode("line",{x1:left,y1:yy,x2:width-right,y2:yy,class:"grid-line"}));
    svg.append(svgNode("text",{x:left-9,y:yy+4,"text-anchor":"end"},fmt(value)));
  }
  const pointsViews=rows.map((row,i)=>[x(i),y(row.pageViews||0)]);
  const pointsVisitors=rows.map((row,i)=>[x(i),y(row.visitors||0)]);
  const path=points=>points.map((p,i)=>(i?"L":"M")+p[0].toFixed(1)+" "+p[1].toFixed(1)).join(" ");
  const viewPath=path(pointsViews);
  const area=viewPath+` L ${pointsViews[pointsViews.length-1][0]} ${top+plotH} L ${pointsViews[0][0]} ${top+plotH} Z`;
  svg.append(svgNode("path",{d:area,class:"views-area"}));
  svg.append(svgNode("path",{d:viewPath,class:"views-line"}));
  svg.append(svgNode("path",{d:path(pointsVisitors),class:"visitors-line"}));
  pointsViews.forEach(([cx,cy])=>svg.append(svgNode("circle",{cx,cy,r:2.8,fill:"#ae92ff",stroke:"#151e2d","stroke-width":2})));
  pointsVisitors.forEach(([cx,cy])=>svg.append(svgNode("circle",{cx,cy,r:2.5,fill:"#55c6e7",stroke:"#151e2d","stroke-width":2})));
  const labelCount=Math.min(7,rows.length);
  for(let n=0;n<labelCount;n++){
    const idx=labelCount===1?0:Math.round(n*(rows.length-1)/(labelCount-1));
    const row=rows[idx];
    const d=new Date(String(row.date)+"T12:00:00");
    const label=Number.isNaN(d.getTime())?String(row.date):new Intl.DateTimeFormat("ar-MA",{day:"numeric",month:"short"}).format(d);
    svg.append(svgNode("text",{x:x(idx),y:height-7,"text-anchor":"middle"},label));
  }
  host.append(svg);
}
function renderSources(items){
  const host=$("sourceLegend"),donut=$("sourceDonut");
  host.replaceChildren();
  const rows=Array.isArray(items)?items:[];
  const total=rows.reduce((n,r)=>n+Number(r.sessions||0),0);
  setText("sourceTotal",fmt(total));
  if(!rows.length||!total){
    donut.style.background="conic-gradient(#29354a 0 100%)";
    host.appendChild(make("div","empty-inline","لا توجد مصادر مسجلة بعد."));
    return;
  }
  let current=0;
  const parts=[];
  rows.forEach((row,i)=>{
    const value=Number(row.sessions||0);
    const next=current+(value/total)*100;
    parts.push(`${palette[i%palette.length]} ${current.toFixed(2)}% ${next.toFixed(2)}%`);
    current=next;
    const line=make("div","source-legend-row");
    const dot=make("i","source-color");dot.style.background=palette[i%palette.length];
    const name=make("span","",row.source==="مباشر"?"مباشر":String(row.source||"مصدر غير معروف"));
    const count=make("b","",fmt(value));
    line.append(dot,name,count);host.append(line);
  });
  donut.style.background="conic-gradient("+parts.join(",")+")";
}
function renderRankList(id,items,options={}){
  const host=$(id);host.replaceChildren();
  const rows=Array.isArray(items)?items:[];
  if(!rows.length){host.appendChild(make("div","empty-inline",options.empty||"لا توجد بيانات مسجلة بعد."));return;}
  const valueKey=options.valueKey||"visitors";
  const max=Math.max(1,...rows.map(r=>Number(r[valueKey]||0)));
  rows.forEach(row=>{
    const wrap=make("div","rank-row");
    const head=make("div","rank-row-head");
    if(options.country){
      const flag=make("span","country-flag",String(row.country||"").toUpperCase());
      head.append(flag,make("strong","",countryLabel(row.country)));
    }else{
      head.append(make("strong","",options.label?options.label(row):String(row.category||row.term||row.path||"—")));
    }
    if(options.sub){head.append(make("small","",options.sub(row))); }
    wrap.append(head,make("b","",fmt(row[valueKey])));
    const track=make("div","rank-track");
    const fill=make("span");fill.style.width=Math.max(2,(Number(row[valueKey]||0)/max)*100)+"%";
    track.append(fill);wrap.append(track);host.append(wrap);
  });
}
function renderDevices(items){
  const host=$("devicesList");host.replaceChildren();
  const rows=Array.isArray(items)?items:[];
  if(!rows.length){host.appendChild(make("div","empty-inline","لا توجد بيانات أجهزة بعد."));return;}
  const total=Math.max(1,rows.reduce((sum,row)=>sum+Number(row.visitors||0),0));
  const names={mobile:"الهاتف",desktop:"الحاسوب",tablet:"الجهاز اللوحي",unknown:"غير معروف"};
  const icons={mobile:"▯",desktop:"▣",tablet:"▤",unknown:"◇"};
  rows.forEach(row=>{
    const value=Number(row.visitors||0),wrap=make("div","device-row");
    wrap.append(make("span","device-icon",icons[row.device]||"◇"));
    const copy=make("div","device-copy");
    copy.append(make("strong","",names[row.device]||row.device),make("small","",percentFormat.format((value/total)*100)+"% من الزوار"));
    const track=make("div","device-total"),fill=make("span");fill.style.width=(value/total*100)+"%";track.append(fill);copy.append(track);
    wrap.append(copy,make("b","",fmt(value)));host.append(wrap);
  });
}
function renderWallpapers(items){
  const body=$("wallpapersTable");body.replaceChildren();
  const rows=Array.isArray(items)?items:[];
  if(!rows.length){const tr=make("tr"),td=make("td","table-empty","لا توجد خلفيات متاحة.");td.colSpan=5;tr.append(td);body.append(tr);return;}
  rows.forEach(row=>{
    const tr=document.createElement("tr"),td=document.createElement("td"),cell=make("div","wallpaper-cell");
    const imageUrl=safeImageUrl(row.image);
    if(imageUrl){const image=document.createElement("img");image.src=imageUrl;image.alt="";image.loading="lazy";cell.append(image);}
    const copy=make("span");
    copy.append(make("b","",row.title||("خلفية #"+row.id)),make("small","",categoryLabel(row.category)));
    cell.append(copy);td.append(cell);tr.append(td);
    [
      fmt(row.opens),
      fmt(row.downloads),
      fmt(row.favorites),
      fmt(row.lifetime_views)
    ].forEach(value=>tr.append(make("td","",value)));
    body.append(tr);
  });
}
function renderConversion(data){
  const rate=Number(data?.rate||0);
  $("conversionTrack").style.width=Math.max(0,Math.min(100,rate))+"%";
  setText("conversionLarge",Number(data?.viewSessions||0)>0?percentFormat.format(rate)+"%":"—");
  setText("funnelViews",fmt(data?.viewSessions||0));
  setText("funnelDownloads",fmt(data?.downloadSessions||0));
}
function renderAll(data,previous){
  renderMetricValues(data,previous);
  renderTrend(data?.daily);
  renderSources(data?.sources);
  renderRankList("countriesList",data?.countries,{country:true,valueKey:"visitors"});
  renderDevices(data?.devices);
  renderRankList("categoriesList",data?.categories,{valueKey:"views",label:r=>categoryLabel(r.category),sub:r=>fmt(r.sessions)+" جلسة"});
  renderWallpapers(data?.topWallpapers);
  renderRankList("searchesList",data?.searches,{valueKey:"count",label:r=>r.term});
  renderRankList("pagesList",data?.pages,{valueKey:"views",label:r=>r.path,sub:r=>fmt(r.visitors)+" زائر"});
  renderConversion(data?.conversion);
}
async function loadAnalytics(){
  const days=Number(rangeSelect.value||30);
  loadingState.hidden=false;
  refreshButton.disabled=true;
  showMessage("");
  try{
    const {data:sessionData,error:sessionError}=await supabase.auth.getSession();
    const token=sessionData?.session?.access_token;
    if(sessionError||!token)throw new Error("انتهت جلسة الأدمن. سجّل الدخول مجدداً.");
    const response=await fetch("/api/admin/analytics?days="+days,{
      headers:{Authorization:"Bearer "+token,Accept:"application/json"},
      cache:"no-store"
    });
    const payload=await response.json().catch(()=>({}));
    if(!response.ok||payload.success!==true)throw new Error(payload.message||"تعذر تحميل إحصائيات الموقع.");
    renderAll(payload.analytics||{},payload.previous||{});
    const date=new Date();
    setText("lastUpdated","آخر تحديث "+new Intl.DateTimeFormat("ar-MA",{hour:"2-digit",minute:"2-digit"}).format(date));
    const summary=payload.analytics?.summary||{};
    if(!Number(summary.page_views||0)){
      showMessage("بدأ تسجيل الزيارات والأحداث الجديدة بعد تفعيل مركز التحليلات. لن نُنشئ بيانات تاريخية غير موجودة؛ وستظهر المؤشرات تدريجياً مع استخدام الموقع. بعض عدادات الخلفيات الإجمالية القديمة معروضة بشكل منفصل.");
    }
  }catch(error){
    showMessage(error?.message||"حدث خطأ أثناء تحميل التحليلات.");
  }finally{
    loadingState.hidden=true;
    refreshButton.disabled=false;
  }
}
refreshButton.addEventListener("click",loadAnalytics);
rangeSelect.addEventListener("change",loadAnalytics);
$("menuToggle")?.addEventListener("click",()=>document.body.classList.add("nav-open"));
$("sidebarClose")?.addEventListener("click",()=>document.body.classList.remove("nav-open"));
$("sidebarBackdrop")?.addEventListener("click",()=>document.body.classList.remove("nav-open"));
document.addEventListener("keydown",event=>{if(event.key==="Escape")document.body.classList.remove("nav-open");});
loadAnalytics();
