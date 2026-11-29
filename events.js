import { supabase } from "./supabase.js";

const $ = id => document.getElementById(id);
const els = {
  map: $("eventWorldMap"),
  globe: $("eventGlobeCanvas"),
  globeStatus: $("eventGlobeStatus"),
  globeFocus: $("globeFocusMorocco"),
  globeZoomIn: $("globeZoomIn"),
  globeZoomOut: $("globeZoomOut"),
  globeRotate: $("globeRotate"),
  pinCount: $("mapPinCount"),
  mapFootnote: $("atlasMapFootnote"),
  eventCount: $("eventCount"),
  cityCount: $("eventCityCount"),
  nextLabel: $("nextEventLabel"),
  grid: $("eventsGrid"),
  resultCount: $("eventsResultsCount"),
  search: $("eventsSearch"),
  filters: $("eventsFilters"),
  refresh: $("eventsRefresh"),
  dialog: $("eventDialog"),
  dialogContent: $("eventDialogContent"),
  toast: $("eventsToast"),
  proposalDialog:$("eventProposalDialog"),
  proposalForm:$("eventProposalForm"),
  myProposalsDialog:$("eventMyProposalsDialog"),
  myProposalsList:$("eventMyProposalsList"),
  ticketDialog:$("eventTicketDialog"),
  ticketCanvas:$("eventTicketQr")
};

const typeLabels = {
  community:"لقاء مجتمعي", workshop:"ورشة عمل", challenge:"تحدٍّ",
  contest:"مسابقة", launch:"إطلاق", meetup:"لقاء حضوري", other:"فعالية"
};
const typeIcons = {
  community:"groups", workshop:"draw", challenge:"flag",
  contest:"emoji_events", launch:"rocket_launch", meetup:"location_on", other:"event"
};
const cityPoints = {
  "الدار البيضاء":[33.5731,-7.5898],"كازابلانكا":[33.5731,-7.5898],
  "الرباط":[34.0209,-6.8416],"فاس":[34.0331,-5.0003],"مراكش":[31.6295,-7.9811],
  "طنجة":[35.7595,-5.8340],"أكادير":[30.4278,-9.5981],"مكناس":[33.8935,-5.5473],
  "وجدة":[34.6814,-1.9086],"تطوان":[35.5889,-5.3626],"القنيطرة":[34.2610,-6.5802],
  "بني ملال":[32.3373,-6.3498],"العيون":[27.1536,-13.2033],"الناظور":[35.1681,-2.9335],
  "الصويرة":[31.5085,-9.7595],"شفشاون":[35.1688,-5.2636],"ورزازات":[30.9335,-6.9370],
  "الجديدة":[33.2316,-8.5007],"آسفي":[32.2994,-9.2372],"الحسيمة":[35.2517,-3.9372],
  "باريس":[48.8566,2.3522],"لندن":[51.5072,-0.1276],"مدريد":[40.4168,-3.7038],
  "برشلونة":[41.3874,2.1686],"روما":[41.9028,12.4964],"برلين":[52.52,13.405],
  "أمستردام":[52.3676,4.9041],"إسطنبول":[41.0082,28.9784],"القاهرة":[30.0444,31.2357],
  "تونس":[36.8065,10.1815],"الجزائر":[36.7538,3.0588],"دبي":[25.2048,55.2708],
  "أبوظبي":[24.4539,54.3773],"الرياض":[24.7136,46.6753],"جدة":[21.4858,39.1925],
  "الدوحة":[25.2854,51.531],"بيروت":[33.8938,35.5018],"عمّان":[31.9539,35.9106],
  "نيويورك":[40.7128,-74.006],"واشنطن":[38.9072,-77.0369],"لوس أنجلوس":[34.0522,-118.2437],
  "سان فرانسيسكو":[37.7749,-122.4194],"تورونتو":[43.6532,-79.3832],"مونتريال":[45.5019,-73.5674],
  "طوكيو":[35.6762,139.6503],"سيول":[37.5665,126.978],"بكين":[39.9042,116.4074],
  "شنغهاي":[31.2304,121.4737],"هونغ كونغ":[22.3193,114.1694],"سنغافورة":[1.3521,103.8198],
  "بانكوك":[13.7563,100.5018],"جاكرتا":[-6.2088,106.8456],"سيدني":[-33.8688,151.2093],
  "ملبورن":[-37.8136,144.9631],"كيب تاون":[-33.9249,18.4241],"نيروبي":[-1.2921,36.8219],
  "لاغوس":[6.5244,3.3792],"أكرا":[5.6037,-0.187],"ساو باولو":[-23.5505,-46.6333],
  "ريو دي جانيرو":[-22.9068,-43.1729],"مكسيكو سيتي":[19.4326,-99.1332],
  "بوينس آيرس":[-34.6037,-58.3816],"ليشبونة":[38.7223,-9.1393],"أثينا":[37.9838,23.7275],
  "فيينا":[48.2082,16.3738],  "جنيف":[46.2044,6.1432],"زيورخ":[47.3769,8.5417],
  "Casablanca":[33.5731,-7.5898],"Rabat":[34.0209,-6.8416],"Fez":[34.0331,-5.0003],"Fes":[34.0331,-5.0003],
  "Marrakech":[31.6295,-7.9811],"Marrakesh":[31.6295,-7.9811],"Tangier":[35.7595,-5.8340],"Agadir":[30.4278,-9.5981],
  "Meknes":[33.8935,-5.5473],"Oujda":[34.6814,-1.9086],"Tetouan":[35.5889,-5.3626],
  "Paris":[48.8566,2.3522],"London":[51.5072,-0.1276],"Madrid":[40.4168,-3.7038],"Barcelona":[41.3874,2.1686],
  "Rome":[41.9028,12.4964],"Berlin":[52.52,13.405],"Amsterdam":[52.3676,4.9041],"Istanbul":[41.0082,28.9784],
  "Cairo":[30.0444,31.2357],"Tunis":[36.8065,10.1815],"Algiers":[36.7538,3.0588],"Dubai":[25.2048,55.2708],
  "Abu Dhabi":[24.4539,54.3773],"Riyadh":[24.7136,46.6753],"Jeddah":[21.4858,39.1925],"Doha":[25.2854,51.531],
  "Beirut":[33.8938,35.5018],"Amman":[31.9539,35.9106],"New York":[40.7128,-74.006],"Washington":[38.9072,-77.0369],
  "Los Angeles":[34.0522,-118.2437],"San Francisco":[37.7749,-122.4194],"Toronto":[43.6532,-79.3832],
  "Montreal":[45.5019,-73.5674],"Tokyo":[35.6762,139.6503],"Seoul":[37.5665,126.978],"Beijing":[39.9042,116.4074],
  "Shanghai":[31.2304,121.4737],"Hong Kong":[22.3193,114.1694],"Singapore":[1.3521,103.8198],"Bangkok":[13.7563,100.5018],
  "Jakarta":[-6.2088,106.8456],"Sydney":[-33.8688,151.2093],"Melbourne":[-37.8136,144.9631],"Cape Town":[-33.9249,18.4241],
  "Nairobi":[-1.2921,36.8219],"Lagos":[6.5244,3.3792],"Accra":[5.6037,-0.187],"Sao Paulo":[-23.5505,-46.6333],
  "Rio de Janeiro":[-22.9068,-43.1729],"Mexico City":[19.4326,-99.1332],"Buenos Aires":[-34.6037,-58.3816],
  "Lisbon":[38.7223,-9.1393],"Athens":[37.9838,23.7275],"Vienna":[48.2082,16.3738],"Geneva":[46.2044,6.1432],
  "Zurich":[47.3769,8.5417]
};
let events = [];
let activeFilter = "upcoming";
let activeSearch = "";
let activeEventId = null;
let session = null;
let toastTimer = null;
let countdownTimer = null;
let globe = null;
let globeScriptPromise = null;
let globeResizeObserver = null;
let globeVisibilityObserver = null;
let globeRotating = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
let globeStatusTimer = null;

function showToast(message, isError = false) {
  els.toast.textContent = message;
  els.toast.classList.toggle("is-error", Boolean(isError));
  els.toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.remove("show"), 2600);
}
function safeImage(value) {
  const raw = String(value || "").trim();
  if (/^data:image\/(?:png|jpe?g|webp|gif);base64,/i.test(raw)) return raw;
  try {
    const url = new URL(raw, window.location.origin);
    return ["https:","http:"].includes(url.protocol) ? url.href : "";
  } catch (_error) { return ""; }
}
function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, ch => ({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
  }[ch]));
}
function eventDate(value, timezone = "Africa/Casablanca", withTime = true) {
  if (!value) return "الموعد غير محدد";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "الموعد غير متاح";
  try {
    return new Intl.DateTimeFormat("ar-MA", {
      weekday:"long",day:"numeric",month:"long",year:"numeric",
      ...(withTime ? {hour:"2-digit",minute:"2-digit"} : {}),
      timeZone:timezone || "Africa/Casablanca"
    }).format(date);
  } catch (_error) {
    return new Intl.DateTimeFormat("ar-MA",{dateStyle:"medium",timeStyle:"short",timeZone:"Africa/Casablanca"}).format(date);
  }
}
function eventIsPast(event) {
  return new Date(event.starts_at).getTime() < Date.now();
}
function eventFormatLabel(event) {
  if (event.format === "online") return "عن بُعد";
  if (event.format === "hybrid") return "حضوري + عن بُعد";
  return "حضوري";
}
function eventLocation(event) {
  const city = [event.city,event.country].filter(Boolean).join("، ");
  if (event.format === "online") return city || "من أي مكان";
  return [event.venue_name,city].filter(Boolean).join(" · ") || "المكان يعلن لاحقاً";
}
function getCoordinates(event) {
  const lat = Number(event.latitude);
  const lng = Number(event.longitude);
  if (event.latitude !== null && event.latitude !== "" && Number.isFinite(lat) && lat >= -90 && lat <= 90 &&
      event.longitude !== null && event.longitude !== "" && Number.isFinite(lng) && lng >= -180 && lng <= 180) return [lat,lng];
  const city = String(event.city || "").trim();
  const primaryCity = city.split(/[،,]/)[0].trim();
  return cityPoints[city] || cityPoints[primaryCity] || null;
}
function createIcon(name) {
  const icon = document.createElement("span");
  icon.className = "material-icons";
  icon.setAttribute("aria-hidden","true");
  icon.textContent = name;
  return icon;
}
async function getSession() {
  try {
    const result = await supabase.auth.getSession();
    session = result.data?.session || null;
    return session;
  } catch (error) {
    console.warn("EVENT SESSION:",error);
    session = null;
    return null;
  }
}
async function api(url, options = {}) {
  const headers = new Headers(options.headers || {});
  if (options.body !== undefined) headers.set("Content-Type","application/json");
  if (session?.access_token) headers.set("Authorization","Bearer "+session.access_token);
  const response = await fetch(url,{...options,headers,cache:"no-store"});
  const raw = await response.text();
  let data = {};
  try { data = raw ? JSON.parse(raw) : {}; } catch (_error) { data = {message:raw}; }
  if (!response.ok) throw new Error(data.message || data.error || "تعذر تنفيذ الطلب.");
  return data;
}
function appendText(parent,tag,className,text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.textContent = String(text ?? "");
  parent.appendChild(node);
  return node;
}
function visibleEvents() {
  const query = activeSearch.trim().toLocaleLowerCase("ar");
  const now = Date.now();
  return events.filter(event => {
    const date = new Date(event.starts_at).getTime();
    const past = Number.isFinite(date) && date < now;
    if (activeFilter === "upcoming" && past) return false;
    if (activeFilter === "past" && !past) return false;
    if (activeFilter === "online" && !["online","hybrid"].includes(event.format)) return false;
    if (activeFilter === "morocco" && !String(event.country || "").includes("المغرب") &&
        !String(event.country || "").toLowerCase().includes("morocco")) return false;
    if (!query) return true;
    const haystack = [
      event.title,event.summary,event.description,event.city,event.country,event.venue_name,
      typeLabels[event.event_type],event.format
    ].join(" ").toLocaleLowerCase("ar");
    return haystack.includes(query);
  }).sort((a,b) => {
    const aTime = new Date(a.starts_at).getTime() || 0;
    const bTime = new Date(b.starts_at).getTime() || 0;
    if (activeFilter === "past") return bTime-aTime;
    if (Boolean(a.featured) !== Boolean(b.featured)) return a.featured ? -1 : 1;
    return aTime-bTime;
  });
}
function setActiveFilter(value) {
  activeFilter = value;
  els.filters.querySelectorAll("button").forEach(button => {
    const active = button.dataset.eventFilter === value;
    button.classList.toggle("is-active",active);
    button.setAttribute("aria-pressed",String(active));
  });
  renderEvents();
}
function renderOverview() {
  const upcoming = events.filter(event => !eventIsPast(event)).sort((a,b)=>new Date(a.starts_at)-new Date(b.starts_at));
  const cities = new Set(events.map(event => String(event.city || "").trim()).filter(Boolean));
  els.eventCount.textContent = String(events.length).padStart(2,"0");
  els.cityCount.textContent = String(cities.size).padStart(2,"0");
  els.nextLabel.textContent = upcoming.length ? new Intl.DateTimeFormat("ar-MA",{day:"numeric",month:"short",timeZone:"Africa/Casablanca"}).format(new Date(upcoming[0].starts_at)) : "قريباً";
  els.pinCount.textContent = "نقاط على الخريطة: " + String(events.filter(event=>getCoordinates(event)).length).padStart(2,"0");
  els.mapFootnote.textContent = "NASA BLUE MARBLE · "+events.length+" EVENTS";
}
const GLOBE_LIBRARY_URL = "https://cdn.jsdelivr.net/npm/globe.gl@2.46.2";
const EARTH_TEXTURE_URL = "https://cdn.jsdelivr.net/npm/three-globe@2.45.2/example/img/earth-blue-marble.jpg";
const EARTH_BUMP_URL = "https://cdn.jsdelivr.net/npm/three-globe@2.45.2/example/img/earth-topology.png";
const EARTH_SKY_URL = "https://cdn.jsdelivr.net/npm/three-globe@2.45.2/example/img/night-sky.png";

function setGlobeStatus(message, state = "info", hideAfter = 0) {
  if (!els.globeStatus) return;
  clearTimeout(globeStatusTimer);
  els.globeStatus.textContent = message;
  els.globeStatus.classList.toggle("is-error",state === "error");
  els.globeStatus.classList.toggle("is-hidden",false);
  if (hideAfter > 0) {
    globeStatusTimer = setTimeout(() => els.globeStatus?.classList.add("is-hidden"),hideAfter);
  }
}
function loadGlobeLibrary() {
  if (typeof window.Globe === "function") return Promise.resolve(window.Globe);
  if (globeScriptPromise) return globeScriptPromise;
  globeScriptPromise = new Promise((resolve,reject) => {
    const script = document.createElement("script");
    script.src = GLOBE_LIBRARY_URL;
    script.async = true;
    script.crossOrigin = "anonymous";
    script.onload = () => {
      if (typeof window.Globe === "function") resolve(window.Globe);
      else reject(new Error("لم يتم تحميل محرك الكرة الأرضية."));
    };
    script.onerror = () => {
      script.remove();
      globeScriptPromise = null;
      reject(new Error("تعذر تحميل محرك الخريطة ثلاثية الأبعاد. تحقق من الاتصال بالإنترنت."));
    };
    document.head.appendChild(script);
  });
  return globeScriptPromise;
}
function mappedEvents() {
  return events.flatMap(event => {
    const coordinates = getCoordinates(event);
    if (!coordinates) return [];
    return [{
      id:String(event.id),
      eventId:event.id,
      title:event.title || "فعالية WallpaperHub",
      city:event.city || event.country || "موقع الفعالية",
      locationLabel:eventLocation(event),
      lat:coordinates[0],
      lng:coordinates[1],
      featured:Boolean(event.featured),
      starts_at:event.starts_at
    }];
  });
}
function resizeGlobe() {
  if (!globe || !els.globe) return;
  const width = Math.max(260,Math.round(els.globe.clientWidth || 0));
  const height = Math.max(240,Math.round(els.globe.clientHeight || 0));
  globe.width(width).height(height);
}
function updateGlobePoints() {
  if (!globe) return;
  const points = mappedEvents();
  const ripples = points.filter((point,index)=>point.featured || index < 10).slice(0,18);
  globe
    .pointsData(points)
    .ringsData(ripples);
  if (!points.length) {
    setGlobeStatus("الكرة الأرضية جاهزة. ستظهر عليها علامات المواقع عند نشر فعاليات بإحداثيات أو مدن معروفة.");
  } else {
    setGlobeStatus("تم تحديد "+points.length.toLocaleString("ar")+" موقعاً للفعاليات. المس العلامة لفتح التفاصيل.","info",4200);
  }
}
async function ensureGlobe() {
  if (globe) return globe;
  if (!els.globe) return null;
  setGlobeStatus("جارٍ تحميل صور الأرض وتجهيز المجسم ثلاثي الأبعاد…");
  try {
    if (!window.WebGLRenderingContext) throw new Error("هذا المتصفح لا يدعم WebGL اللازم لعرض الكرة الأرضية.");
    const GlobeConstructor = await loadGlobeLibrary();
    globe = new GlobeConstructor(els.globe,{
      animateIn:true,
      waitForGlobeReady:true,
      rendererConfig:{antialias:true,alpha:true,powerPreference:"high-performance"}
    });
    globe
      .globeImageUrl(EARTH_TEXTURE_URL)
      .bumpImageUrl(EARTH_BUMP_URL)
      .backgroundImageUrl(EARTH_SKY_URL)
      .backgroundColor("rgba(0,0,0,0)")
      .showAtmosphere(true)
      .atmosphereColor("#8fc9e9")
      .atmosphereAltitude(0.17)
      .showGraticules(true)
      .globeCurvatureResolution(3)
      .pointLat("lat")
      .pointLng("lng")
      .pointLabel(point=>"<b>"+esc(point.title)+"</b><br/>"+esc(point.locationLabel))
      .pointColor(point=>point.featured ? "#ffbd73" : "#61ddc4")
      .pointAltitude(point=>point.featured ? 0.038 : 0.027)
      .pointRadius(point=>point.featured ? 0.42 : 0.34)
      .pointResolution(10)
      .pointsMerge(false)
      .pointsTransitionDuration(650)
      .ringLat("lat")
      .ringLng("lng")
      .ringAltitude(0.006)
      .ringColor(point=>point.featured ? "rgba(255,189,115,0.82)" : "rgba(97,221,196,0.5)")
      .ringMaxRadius(point=>point.featured ? 3.2 : 2.1)
      .ringPropagationSpeed(1.05)
      .ringRepeatPeriod(2100)
      .onPointClick(point=>openEvent(point.id))
      .onPointHover(point=>{ if (els.globe) els.globe.style.cursor = point ? "pointer" : "grab"; })
      .pointOfView({lat:29,lng:-12,altitude:2.15},0);
    globe.controls().autoRotate = globeRotating;
    globe.controls().autoRotateSpeed = 0.24;
    globe.controls().enableDamping = true;
    globe.controls().dampingFactor = 0.08;
    globe.controls().zoomSpeed = 0.7;
    if (globe.renderer?.()) globe.renderer().setPixelRatio(Math.min(window.devicePixelRatio || 1,1.5));
    resizeGlobe();
    if ("ResizeObserver" in window) {
      globeResizeObserver = new ResizeObserver(resizeGlobe);
      globeResizeObserver.observe(els.globe);
    } else {
      window.addEventListener("resize",resizeGlobe,{passive:true});
    }
    if ("IntersectionObserver" in window) {
      globeVisibilityObserver = new IntersectionObserver(entries => {
        const visible = entries.some(entry=>entry.isIntersecting);
        if (!globe) return;
        if (visible) globe.resumeAnimation();
        else globe.pauseAnimation();
      },{rootMargin:"180px"});
      globeVisibilityObserver.observe(els.globe);
    }
    updateGlobeRotationButton();
    updateGlobePoints();
    return globe;
  } catch (error) {
    console.error("EVENT GLOBE:",error);
    globe = null;
    setGlobeStatus(error.message || "تعذر تشغيل الكرة الأرضية ثلاثية الأبعاد.", "error");
    throw error;
  }
}
async function renderGlobe() {
  renderOverview();
  try {
    await ensureGlobe();
    updateGlobePoints();
  } catch (_error) {
    // A clear in-page error state is shown; the events list remains usable.
  }
}
function updateGlobeRotationButton() {
  if (!els.globeRotate) return;
  els.globeRotate.setAttribute("aria-pressed",String(globeRotating));
  els.globeRotate.replaceChildren();
  els.globeRotate.appendChild(createIcon(globeRotating ? "pause_circle" : "play_circle"));
  appendText(els.globeRotate,"span","",globeRotating ? "إيقاف الدوران" : "تشغيل الدوران");
}
function setGlobeRotation(enabled) {
  globeRotating = Boolean(enabled);
  if (globe) globe.controls().autoRotate = globeRotating;
  updateGlobeRotationButton();
}
function focusMorocco() {
  if (!globe) return;
  globe.pointOfView({lat:31.7917,lng:-7.0926,altitude:1.75},950);
}
function zoomGlobe(direction) {
  if (!globe) return;
  const current = globe.pointOfView();
  const altitude = Number(current?.altitude) || 2.15;
  const nextAltitude = direction < 0 ? Math.min(5.2,altitude*1.22) : Math.max(1.15,altitude*0.82);
  globe.pointOfView({altitude:nextAltitude},280);
}
function makeEventCard(event) {
  const card = document.createElement("article");
  card.className = "event-card"+(eventIsPast(event) ? " is-past" : "");
  const art = document.createElement("div");
  art.className = "event-card-art";
  const imageUrl = safeImage(event.cover_image);
  if (imageUrl) {
    const image = document.createElement("img");
    image.src = imageUrl;
    image.alt = "";
    image.loading = "lazy";
    image.onerror = () => image.remove();
    art.appendChild(image);
  } else {
    appendText(art,"span","art-ornament","WALLPAPERHUB · ATLAS");
    const symbol = document.createElement("span");
    symbol.className = "art-symbol";
    symbol.appendChild(createIcon(typeIcons[event.event_type] || "event"));
    art.appendChild(symbol);
  }
  appendText(art,"span","event-type-ribbon",typeLabels[event.event_type] || "فعالية");
  card.appendChild(art);
  const body = document.createElement("div");
  body.className = "event-card-body";
  const meta = document.createElement("div");
  meta.className = "event-card-meta";
  appendText(meta,"span","",eventIsPast(event) ? "من الأرشيف" : (event.featured ? "✦ فعالية مميزة" : "موعد قادم"));
  const time = document.createElement("time");
  time.textContent = eventDate(event.starts_at,event.timezone,false);
  meta.appendChild(time);
  body.appendChild(meta);
  appendText(body,"h3","event-card-title",event.title || "فعالية WallpaperHub");
  appendText(body,"p","event-card-summary",event.summary || event.description || "");
  const details = document.createElement("div");
  details.className = "event-card-details";
  const location = document.createElement("div");
  location.className = "event-detail-line";
  location.appendChild(createIcon(event.format === "online" ? "videocam" : "place"));
  appendText(location,"span","",eventLocation(event));
  details.appendChild(location);
  const format = document.createElement("div");
  format.className = "event-detail-line";
  format.appendChild(createIcon("schedule"));
  appendText(format,"span","",eventDate(event.starts_at,event.timezone,true));
  details.appendChild(format);
  body.appendChild(details);
  const footer = document.createElement("div");
  footer.className = "event-card-footer";
  const availability = document.createElement("div");
  availability.className = "event-card-availability";
  const seats = event.capacity === null || event.capacity === undefined
    ? "مقاعد مفتوحة"
    : Math.max(0,Number(event.capacity)-Number(event.registered_count || 0))+" مقعد متبقٍ";
  if (event.capacity !== null && Number(event.capacity)-Number(event.registered_count || 0) <= 0) availability.classList.add("is-full");
  appendText(availability,"b","",event.is_registered ? "أنت مسجّل" : seats);
  appendText(availability,"small","",""+Number(event.registered_count || 0)+" مشارك");
  footer.appendChild(availability);
  const open = document.createElement("button");
  open.type = "button";
  open.className = "event-card-open";
  open.appendChild(createIcon("arrow_back"));
  appendText(open,"span","","التفاصيل");
  open.addEventListener("click",()=>openEvent(event.id));
  footer.appendChild(open);
  body.appendChild(footer);
  card.appendChild(body);
  return card;
}
function renderEvents() {
  const list = visibleEvents();
  els.grid.replaceChildren();
  els.resultCount.textContent = list.length.toLocaleString("ar")+" فعالية";
  if (!list.length) {
    const empty = document.createElement("div");
    empty.className = "events-empty";
    empty.appendChild(createIcon("explore"));
    appendText(empty,"b","",activeSearch ? "لا توجد نتائج مطابقة" : "هذه الصفحة تنتظر حكايتها الأولى");
    appendText(empty,"small","",activeSearch ? "جرّب البحث باسم المدينة أو غيّر خيارات التصفية." : "ستظهر هنا اللقاءات والورش والتحديات التي ينشرها فريق WallpaperHub.");
    els.grid.appendChild(empty);
    return;
  }
  const fragment = document.createDocumentFragment();
  list.forEach(event=>fragment.appendChild(makeEventCard(event)));
  els.grid.appendChild(fragment);
}
function dialogInfo(icon,label,value) {
  const item = document.createElement("div");
  item.className = "event-dialog-info";
  item.appendChild(createIcon(icon));
  const copy = document.createElement("span");
  appendText(copy,"small","",label);
  appendText(copy,"b","",value || "سيعلن لاحقاً");
  item.appendChild(copy);
  return item;
}
function icsEscape(value) {
  return String(value ?? "").replace(/\\/g,"\\\\").replace(/\n/g,"\\n").replace(/,/g,"\\,").replace(/;/g,"\\;");
}
function calendarDate(value) {
  return new Date(value).toISOString().replace(/[-:]/g,"").replace(/\.\d{3}/,"");
}
function downloadCalendar(event) {
  const start = calendarDate(event.starts_at);
  const end = event.ends_at ? calendarDate(event.ends_at) : calendarDate(new Date(new Date(event.starts_at).getTime()+60*60*1000).toISOString());
  const description = icsEscape(event.description || event.summary || "");
  const location = icsEscape(eventLocation(event));
  const lines = [
    "BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//WallpaperHub//Events Atlas//AR",
    "CALSCALE:GREGORIAN","METHOD:PUBLISH","BEGIN:VEVENT",
    "UID:wh-event-"+event.id+"@wallpaperhub-morocco.vercel.app",
    "DTSTAMP:"+calendarDate(new Date().toISOString()),"DTSTART:"+start,"DTEND:"+end,
    "SUMMARY:"+icsEscape(event.title),"DESCRIPTION:"+description,"LOCATION:"+location,
    "URL:https://wallpaperhub-morocco.vercel.app/events.html?id="+encodeURIComponent(event.id),
    "END:VEVENT","END:VCALENDAR"
  ];
  const blob = new Blob([lines.join("\r\n")],{type:"text/calendar;charset=utf-8"});
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "wallpaperhub-event-"+event.id+".ics";
  document.body.appendChild(anchor);anchor.click();anchor.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1200);
  showToast("أُضيف ملف الفعالية إلى تقويمك.");
}
async function shareEvent(event) {
  const url = window.location.origin+"/events.html?id="+encodeURIComponent(event.id);
  const title = event.title || "فعالية WallpaperHub";
  try {
    if (navigator.share) await navigator.share({title,text:event.summary || "اكتشف هذه الفعالية من WallpaperHub",url});
    else if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(url);
      showToast("تم نسخ رابط الفعالية.");
    } else showToast(url);
  } catch (error) {
    if (error?.name !== "AbortError") showToast("تعذرت مشاركة الرابط.",true);
  }
}
async function setRegistration(event,button) {
  await getSession();
  if (!session) {
    showToast("سجّل الدخول أولاً حتى نثبت حضورك.");
    window.location.href="/profile.html?returnTo="+encodeURIComponent("/events.html?id="+event.id);
    return;
  }
  const registered = event.is_registered === true;
  const capacityFull = event.capacity !== null && Number(event.registered_count || 0) >= Number(event.capacity);
  if (!registered && capacityFull) {
    showToast("اكتملت المقاعد المتاحة لهذه الفعالية.",true);
    return;
  }
  button.disabled = true;
  const original = button.textContent;
  button.textContent = registered ? "جارٍ إلغاء التسجيل…" : "جارٍ تثبيت مقعدك…";
  try {
    const answers={};
    els.dialogContent.querySelectorAll("[data-registration-question]").forEach(field=>{
      answers[field.dataset.registrationQuestion]=field.value.trim();
    });
    const result=await api("/api/events/"+encodeURIComponent(event.id)+"/register",{
      method:registered?"DELETE":"POST",
      body:registered?undefined:JSON.stringify({answers})
    });
    if(result.waitlisted){
      showToast("أُضيف اسمك إلى قائمة الانتظار. ترتيبك: "+(result.position||"—"));
      button.disabled=false;button.textContent=original;
      return;
    }
    event.is_registered = !registered && result.success !== false;
    event.has_community_access = event.is_registered && Boolean(event.community_room_id);
    if (Number.isFinite(Number(result.registered_count))) event.registered_count = Number(result.registered_count);
    renderEvents();
    openEvent(event.id);
    showToast(registered ? "تم إلغاء تسجيلك وإعادة المقعد." : (result.already_registered ? "أنت مسجّل بالفعل في هذه الفعالية." : "تم حجز مقعدك بنجاح!"));
  } catch (error) {
    showToast(error.message || "تعذر إتمام التسجيل.",true);
    button.disabled = false;
    button.textContent = original;
  }
}

async function loadEventChallenge(eventId,root){
  root.querySelectorAll(".event-challenge-panel").forEach(panel=>panel.remove());
  const result=await api("/api/events/"+encodeURIComponent(eventId)+"/challenge",{method:"GET"});
  const panel=document.createElement("section");panel.className="event-challenge-panel";
  const heading=document.createElement("div");heading.className="event-challenge-heading";
  appendText(heading,"span","events-kicker","CHALLENGE / COMMUNITY");
  appendText(heading,"h3","",result.challenge.title||"تحدي الفعالية");
  appendText(heading,"p","",result.challenge.description||result.challenge.rules||"");
  panel.appendChild(heading);
  const tasks=document.createElement("div");tasks.className="event-challenge-tasks";
  (result.tasks||[]).forEach(task=>{
    const item=document.createElement("article");item.className="event-challenge-task";
    appendText(item,"strong","",task.title);
    appendText(item,"small","",Number(task.points||0)+" نقطة · حد "+Number(task.max_per_user||1)+" مشاركة");
    tasks.appendChild(item);
  });
  panel.appendChild(tasks);
  const gallery=document.createElement("div");gallery.className="event-challenge-gallery";
  appendText(gallery,"h4","","معرض المشاركات");
  const canVote=["votes","hybrid"].includes(result.challenge.scoring_method);
  const wallpaperEntries=(result.entries||[]).filter(entry=>entry.source_type==="wallpaper"&&entry.wallpaper);
  if(!wallpaperEntries.length)appendText(gallery,"p","event-challenge-empty","لم تُقبل خلفيات للمسابقة بعد. شارك بعملك ليظهر هنا.");
  wallpaperEntries.forEach(entry=>{
    const card=document.createElement("article");card.className="event-challenge-entry";
    const image=document.createElement("img");image.src=entry.wallpaper.thumbnail||entry.wallpaper.image||"";
    image.alt=entry.wallpaper.title||"مشاركة في التحدي";image.loading="lazy";image.onerror=()=>image.remove();card.appendChild(image);
    const body=document.createElement("div");body.className="event-challenge-entry-copy";
    appendText(body,"strong","",entry.wallpaper.title||"عمل مشارك");
    appendText(body,"small","",entry.display_name+" · "+Number(entry.points_awarded||0)+" نقطة مشاركة");
    const actions=document.createElement("div");actions.className="event-challenge-entry-actions";
    appendText(actions,"span","","♥ "+Number(entry.votes||0)+" تصويت");
    if(canVote){
      const vote=document.createElement("button");vote.type="button";vote.className="event-challenge-vote";
      vote.disabled=entry.user_voted;vote.textContent=entry.user_voted?"تم التصويت":"تصويت";
      vote.addEventListener("click",async()=>{
        vote.disabled=true;
        try{
          await api("/api/challenges/"+encodeURIComponent(result.challenge.id)+"/vote",{method:"POST",body:JSON.stringify({entry_id:entry.id})});
          showToast("تم تسجيل تصويتك.");
          await loadEventChallenge(eventId,root);
        }catch(error){showToast(error.message||"تعذر التصويت.",true);vote.disabled=false;}
      });
      actions.appendChild(vote);
    }
    body.appendChild(actions);card.appendChild(body);gallery.appendChild(card);
  });
  panel.appendChild(gallery);
  if(result.challenge.leaderboard_visible!==false){
  const board=document.createElement("div");board.className="event-challenge-board";
  appendText(board,"h4","","ترتيب المشاركين");
  if(!(result.leaderboard||[]).length)appendText(board,"p","event-challenge-empty","لم تُسجل مشاركات بعد. كن أول من يشارك.");
  (result.leaderboard||[]).slice(0,10).forEach(item=>{
    const row=document.createElement("div");row.className="event-challenge-rank";
    appendText(row,"span","rank-no",String(item.rank||"").padStart(2,"0"));
    appendText(row,"span","rank-user",item.display_name||"عضو");
    const metric=result.challenge.scoring_method==="votes"
      ? Number(item.votes||0)+" تصويت"
      : result.challenge.scoring_method==="hybrid"
        ? (Number(item.points||0)+Number(item.score||0))+" نقطة · "+Number(item.votes||0)+" تصويت"
        : (Number(item.points||0)+Number(item.score||0))+" نقطة";
    appendText(row,"b","",metric);
    board.appendChild(row);
  });
  panel.appendChild(board);
  }
  root.appendChild(panel);
}
function openEvent(id) {
  const event = events.find(item=>String(item.id)===String(id));
  if (!event) return;
  activeEventId = event.id;
  const root = els.dialogContent;
  root.replaceChildren();
  const cover = document.createElement("div");
  cover.className = "event-dialog-cover";
  const imageUrl = safeImage(event.cover_image);
  if (imageUrl) {
    const image = document.createElement("img");
    image.src = imageUrl;image.alt=event.title || "";image.onerror=()=>image.remove();
    cover.appendChild(image);
  } else cover.appendChild(createIcon(typeIcons[event.event_type] || "event"));
  root.appendChild(cover);
  const meta = document.createElement("div");
  meta.className = "event-dialog-meta";
  appendText(meta,"span","",""+(typeLabels[event.event_type] || "فعالية"));
  appendText(meta,"span","",eventFormatLabel(event));
  if (event.featured) appendText(meta,"span","","✦ فعالية مميزة");
  root.appendChild(meta);
  appendText(root,"h2","event-dialog-title",event.title || "فعالية WallpaperHub");
  appendText(root,"p","event-dialog-summary",event.summary || "");
  appendText(root,"div","event-dialog-content-text",event.description || event.summary || "");
  const info = document.createElement("div");
  info.className = "event-dialog-info-grid";
  info.appendChild(dialogInfo("calendar_month","الموعد",eventDate(event.starts_at,event.timezone,true)));
  info.appendChild(dialogInfo("place","الموقع",eventLocation(event)));
  info.appendChild(dialogInfo("groups","المقاعد",event.capacity === null || event.capacity === undefined
    ? (Number(event.registered_count || 0)+" مشارك · سعة مفتوحة")
    : (Math.max(0,Number(event.capacity)-Number(event.registered_count || 0))+" متبقٍ من "+event.capacity)));
  info.appendChild(dialogInfo("person","المنظّم",event.organizer || "WallpaperHub"));
  root.appendChild(info);
  const actions = document.createElement("div");
  actions.className = "event-dialog-actions";
  const register = document.createElement("button");
  register.type = "button";
  register.className = "event-register";
  const full = event.capacity !== null && Number(event.registered_count || 0) >= Number(event.capacity);
  const canRegister = event.is_registered
    ? !eventIsPast(event)
    : (!eventIsPast(event) && event.registration_open !== false && !full);
  if (event.is_registered) register.appendChild(createIcon("check_circle"));
  else register.appendChild(createIcon("event_available"));
  appendText(register,"span","",event.is_registered ? "إلغاء تسجيلي" : (full ? "اكتملت المقاعد" : (event.registration_open === false ? "التسجيل مغلق" : "سجّل حضوري")));
  register.disabled = !canRegister;
  register.addEventListener("click",()=>setRegistration(event,register));
  actions.appendChild(register);
  if (event.online_url) {
    const join = document.createElement("a");
    join.href = event.online_url;join.target="_blank";join.rel="noopener noreferrer";
    join.appendChild(createIcon("videocam"));
    appendText(join,"span","","رابط اللقاء");
    actions.appendChild(join);
  }
  if (event.registration_url) {
    const external = document.createElement("a");
    external.href = event.registration_url;external.target="_blank";external.rel="noopener noreferrer";
    external.appendChild(createIcon("open_in_new"));
    appendText(external,"span","","نموذج خارجي");
    actions.appendChild(external);
  }
  const calendar = document.createElement("button");
  calendar.type="button";calendar.appendChild(createIcon("event"));
  appendText(calendar,"span","","إضافة للتقويم");
  calendar.addEventListener("click",()=>downloadCalendar(event));
  actions.appendChild(calendar);
  const share = document.createElement("button");
  share.type="button";share.appendChild(createIcon("share"));
  appendText(share,"span","","مشاركة");
  share.addEventListener("click",()=>shareEvent(event));
  actions.appendChild(share);
  root.appendChild(actions);
  const note = event.is_registered
    ? "مقعدك محفوظ. يمكنك إلغاء التسجيل من هنا عند الحاجة."
    : (event.registration_open === false ? "أغلق المنظم التسجيل لهذه الفعالية." : (full ? "اكتملت السعة المحددة من المنظم." : "يتم تثبيت المقاعد مباشرة، ويُحدّث العدد عند نجاح التسجيل."));
  appendText(root,"p","event-dialog-registration-note",note);
  const questions=Array.isArray(event.registration_questions)?event.registration_questions:[];
  if(questions.length){
    const questionBox=document.createElement("section");questionBox.className="event-registration-questions";
    appendText(questionBox,"h3","","بيانات التسجيل");
    questions.slice(0,12).forEach(question=>{
      const label=document.createElement("label");label.textContent=String(question.label||"سؤال");
      if(question.required)appendText(label,"small",""," · مطلوب");
      const field=document.createElement(question.multiline?"textarea":"input");
      if(field.tagName==="INPUT")field.type="text";
      field.maxLength=500;field.dataset.registrationQuestion=String(question.id||"");
      if(question.required)field.required=true;
      label.appendChild(field);questionBox.appendChild(label);
    });
    root.insertBefore(questionBox,actions);
  }
  if(event.community_room_id&&event.has_community_access){
    const community=document.createElement("a");community.className="event-community-link";
    community.href="/community.html?room="+encodeURIComponent(event.community_room_id);
    community.appendChild(createIcon("forum"));appendText(community,"span","","فتح مجتمع الفعالية");root.appendChild(community);
  }
  if(event.has_attended){
    const certificate=document.createElement("button");certificate.type="button";certificate.className="event-ticket-open";
    certificate.appendChild(createIcon("workspace_premium"));appendText(certificate,"span","","تنزيل شهادة الحضور");
    certificate.addEventListener("click",()=>downloadEventCertificate(event.id));root.appendChild(certificate);
  }
  if(event.is_registered&&!eventIsPast(event)){
    const ticketButton=document.createElement("button");ticketButton.type="button";ticketButton.className="event-ticket-open";
    ticketButton.appendChild(createIcon("qr_code_2"));appendText(ticketButton,"span","","تذكرة الحضور QR");
    ticketButton.addEventListener("click",()=>showEventTicket(event.id));root.appendChild(ticketButton);
  }
  if(event.has_attended){
    const certificateButton=document.createElement("button");certificateButton.type="button";certificateButton.className="event-certificate-open";
    certificateButton.appendChild(createIcon("workspace_premium"));
    appendText(certificateButton,"span","","تنزيل شهادة المشاركة");
    certificateButton.addEventListener("click",()=>downloadEventCertificate(event.id));
    root.appendChild(certificateButton);
  }
  if(event.capacity!==null&&Number(event.registered_count||0)>=Number(event.capacity)&&!event.is_registered&&event.waitlist_enabled!==false){
    const waitButton=document.createElement("button");waitButton.type="button";waitButton.className="event-waitlist-button";
    appendText(waitButton,"span","","انضم إلى قائمة الانتظار");
    waitButton.addEventListener("click",async()=>{
      try{const result=await api("/api/events/"+encodeURIComponent(event.id)+"/waitlist",{method:"POST",body:"{}"});showToast("أُضيف اسمك إلى قائمة الانتظار. ترتيبك: "+(result.position||"—"));waitButton.disabled=true;waitButton.textContent="أنت في قائمة الانتظار";}
      catch(error){showToast(error.message||"تعذر الانضمام لقائمة الانتظار.",true);}
    });root.appendChild(waitButton);
  }
  if(event.has_challenge||["challenge","contest"].includes(event.event_type)){
    loadEventChallenge(event.id,root).catch(error=>console.warn("EVENT CHALLENGE UI:",error));
  }
  if (!els.dialog.open) els.dialog.showModal();
}

let editingEventProposalId=null;
function localDateTimeValue(value){
  const date=new Date(value||"");
  if(!Number.isFinite(date.getTime()))return "";
  const local=new Date(date.getTime()-date.getTimezoneOffset()*60000);
  return local.toISOString().slice(0,16);
}
function closeEventProposal(){
  if(els.proposalDialog?.open)els.proposalDialog.close();
  editingEventProposalId=null;
  $("eventProposalTitle").textContent="اقترح فعالية للمجتمع";
  $("eventProposalSubmit").textContent="إرسال الاقتراح للمراجعة";
}
async function submitEventProposal(event){
  event.preventDefault();
  const submit=$("eventProposalSubmit"),title=$("proposalTitle").value.trim(),description=$("proposalDescription").value.trim();
  const startsAt=new Date($("proposalStart").value),endsAt=$("proposalEnd").value?new Date($("proposalEnd").value):null;
  if(!title||!description||!Number.isFinite(startsAt.getTime()))return showToast("أكمل العنوان والوصف وموعد البداية.",true);
  if(endsAt&&(!Number.isFinite(endsAt.getTime())||endsAt<=startsAt))return showToast("موعد النهاية يجب أن يكون بعد البداية.",true);
  submit.disabled=true;submit.textContent=editingEventProposalId?"جارٍ حفظ التعديلات…":"جارٍ إرسال الاقتراح…";
  try{
    const payload={title,proposal_data:{
      title,description,summary:description.slice(0,260),event_type:$("proposalType").value,format:$("proposalFormat").value,
      starts_at:startsAt.toISOString(),ends_at:endsAt?endsAt.toISOString():null,timezone:"Africa/Casablanca",
      city:$("proposalCity").value.trim(),country:"المغرب",venue_name:$("proposalVenue").value.trim(),
      capacity:$("proposalCapacity").value?Number($("proposalCapacity").value):null,
      status:"published",registration_open:true,waitlist_enabled:true,challenge_enabled:$("proposalChallenge").checked
    }};
    const wasEditing=Boolean(editingEventProposalId);
    await api(editingEventProposalId
      ? "/api/events/proposals/"+encodeURIComponent(editingEventProposalId)
      : "/api/events/proposals",{
      method:editingEventProposalId?"PATCH":"POST",body:JSON.stringify(payload)
    });
    closeEventProposal();els.proposalForm.reset();showToast(wasEditing?"تم تحديث الاقتراح وإعادته للمراجعة.":"وصل اقتراحك للإدارة. ستجد حالته في «اقتراحاتي».");
  }catch(error){showToast(error.message||"تعذر إرسال الاقتراح.",true);}
  finally{submit.disabled=false;submit.textContent=editingEventProposalId?"حفظ التعديلات وإعادة الإرسال":"إرسال الاقتراح للمراجعة";}
}
async function loadMyEventProposals(){
  try{
    await getSession();if(!session){window.location.href="/profile.html?returnTo="+encodeURIComponent("/events.html");return;}
    const result=await api("/api/events/my-proposals",{method:"GET"});
    els.myProposalsList.replaceChildren();
    if(!(result.proposals||[]).length)appendText(els.myProposalsList,"p","event-proposals-empty","لم ترسل أي اقتراح بعد.");
    (result.proposals||[]).forEach(item=>{
      const row=document.createElement("article");row.className="event-proposal-status";
      appendText(row,"strong","",item.title);
      const labels={pending:"قيد المراجعة",changes_requested:"يحتاج تعديلاً",approved:"تمت الموافقة",rejected:"مرفوض"};
      appendText(row,"span","proposal-status-"+item.status,labels[item.status]||item.status);
      if(item.review_note)appendText(row,"p","",item.review_note);
      if(item.status==="changes_requested"){
        const edit=document.createElement("button");edit.type="button";edit.className="event-proposal-edit";
        edit.textContent="تعديل وإعادة الإرسال";
        edit.addEventListener("click",()=>{
          const data=item.proposal_data||{};
          editingEventProposalId=item.id;
          $("proposalTitle").value=item.title||data.title||"";
          $("proposalDescription").value=data.description||"";
          $("proposalType").value=data.event_type||"community";
          $("proposalFormat").value=data.format||"in_person";
          $("proposalStart").value=localDateTimeValue(data.starts_at);
          $("proposalEnd").value=localDateTimeValue(data.ends_at);
          $("proposalCity").value=data.city||"";
          $("proposalVenue").value=data.venue_name||"";
          $("proposalCapacity").value=data.capacity??"";
          $("proposalChallenge").checked=data.challenge_enabled===true;
          els.myProposalsDialog.close();
          $("eventProposalTitle").textContent="تعديل الاقتراح";
          $("eventProposalSubmit").textContent="حفظ التعديلات وإعادة الإرسال";
          els.proposalDialog.showModal();
        });
        row.appendChild(edit);
      }
      if(item.resulting_event_id){const link=document.createElement("a");link.href="/events.html?id="+encodeURIComponent(item.resulting_event_id);link.textContent="فتح الفعالية";row.appendChild(link);}
      els.myProposalsList.appendChild(row);
    });
    if(!els.myProposalsDialog.open)els.myProposalsDialog.showModal();
  }catch(error){showToast(error.message||"تعذر تحميل اقتراحاتك.",true);}
}
async function downloadEventCertificate(eventId){
  try{
    await getSession();
    if(!session){window.location.href="/profile.html?returnTo="+encodeURIComponent("/events.html?id="+eventId);return;}
    const response=await fetch("/api/events/"+encodeURIComponent(eventId)+"/certificate",{
      headers:{Authorization:"Bearer "+session.access_token},cache:"no-store"
    });
    if(!response.ok){
      const error=await response.json().catch(()=>({}));
      throw new Error(error.message||"لم تتوفر الشهادة بعد.");
    }
    const blob=await response.blob(),url=URL.createObjectURL(blob);
    const link=document.createElement("a");link.href=url;link.download="wallpaperhub-event-certificate-"+eventId+".svg";
    document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);
    showToast("تم تنزيل شهادة مشاركتك.");
  }catch(error){showToast(error.message||"تعذر تنزيل الشهادة.",true);}
}
function closeEventTicket(){els.ticketDialog.hidden=true;}
async function downloadEventCertificate(eventId){
  try{
    const current=await getSession();
    if(!current?.access_token){
      window.location.href="/profile.html?returnTo="+encodeURIComponent("/events.html?id="+eventId);
      return;
    }
    const response=await fetch("/api/events/"+encodeURIComponent(eventId)+"/certificate",{
      headers:{Authorization:"Bearer "+current.access_token,Accept:"image/svg+xml"},
      cache:"no-store"
    });
    if(!response.ok){
      const error=await response.json().catch(()=>({}));
      throw new Error(error.message||"تعذر تحميل شهادة المشاركة.");
    }
    const blob=await response.blob(),url=URL.createObjectURL(blob);
    const link=document.createElement("a");
    link.href=url;link.download="wallpaperhub-event-certificate-"+eventId+".svg";
    document.body.appendChild(link);link.click();link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),1500);
    showToast("تم تنزيل شهادة مشاركتك.");
  }catch(error){showToast(error.message||"تعذر تحميل الشهادة.",true);}
}

async function showEventTicket(eventId){
  try{
    await getSession();if(!session){window.location.href="/profile.html?returnTo="+encodeURIComponent("/events.html?id="+eventId);return;}
    const ticket=await api("/api/events/"+encodeURIComponent(eventId)+"/ticket",{method:"POST",body:"{}"});
    await loadQrLibrary();
    if(!window.QRCode?.toCanvas)throw new Error("تعذر تجهيز رمز QR على هذا الجهاز.");
    els.ticketDialog.hidden=false;
    await window.QRCode.toCanvas(els.ticketCanvas,ticket.token,{width:240,margin:2,errorCorrectionLevel:"M"});
    els.ticketDialog.dataset.token=ticket.token;
  }catch(error){showToast(error.message||"تعذر إنشاء تذكرة الحضور.",true);}
}
let qrLibraryPromise=null;
function loadQrLibrary(){
  if(window.QRCode?.toCanvas)return Promise.resolve(window.QRCode);
  if(qrLibraryPromise)return qrLibraryPromise;
  qrLibraryPromise=new Promise((resolve,reject)=>{
    const script=document.createElement("script");script.src="https://cdn.jsdelivr.net/npm/qrcode@1.5.4/build/qrcode.min.js";script.async=true;
    script.onload=()=>window.QRCode?resolve(window.QRCode):reject(new Error("مكتبة QR غير متاحة."));
    script.onerror=()=>{qrLibraryPromise=null;reject(new Error("تعذر تحميل مكتبة QR."));};
    document.head.appendChild(script);
  });
  return qrLibraryPromise;
}

async function loadEvents() {
  els.refresh.disabled = true;
  els.refresh.textContent = "جارٍ تحديث الأطلس…";
  els.grid.innerHTML = '<div class="events-loading"><span class="material-icons">public</span><b>تُفتح صفحات الأطلس…</b><small>نحدد الفعاليات المنشورة.</small></div>';
  try {
    await getSession();
    const data = await api("/api/events?limit=120",{method:"GET"});
    events = Array.isArray(data) ? data : [];
    renderGlobe();
    renderEvents();
    const id = new URLSearchParams(window.location.search).get("id");
    if (id) openEvent(id);
  } catch (error) {
    console.error("EVENTS LOAD:",error);
    els.grid.replaceChildren();
    const empty = document.createElement("div");
    empty.className = "events-empty";
    empty.appendChild(createIcon("cloud_off"));
    appendText(empty,"b","","تعذر تحميل الفعاليات");
    appendText(empty,"small","",error.message || "تحقق من الاتصال ثم حاول مجدداً.");
    els.grid.appendChild(empty);
    els.resultCount.textContent = "تعذر تحميل البيانات";
  } finally {
    els.refresh.disabled = false;
    els.refresh.innerHTML = '<span class="material-icons" aria-hidden="true">refresh</span> تحديث الخريطة';
  }
}
els.filters.querySelectorAll("button").forEach(button=>{
  button.addEventListener("click",()=>setActiveFilter(button.dataset.eventFilter));
});
els.search.addEventListener("input",()=>{
  activeSearch = els.search.value || "";
  renderEvents();
});
els.refresh.addEventListener("click",loadEvents);
els.dialog.addEventListener("click",event=>{
  if (event.target === els.dialog) els.dialog.close();
});
els.dialog.addEventListener("close",()=>{activeEventId=null});
els.globeFocus?.addEventListener("click",focusMorocco);
els.globeZoomIn?.addEventListener("click",()=>zoomGlobe(1));
els.globeZoomOut?.addEventListener("click",()=>zoomGlobe(-1));
els.globeRotate?.addEventListener("click",()=>setGlobeRotation(!globeRotating));
els.globe?.addEventListener("pointerdown",()=>{ if (globeRotating) setGlobeRotation(false); },{passive:true});
window.addEventListener("resize",resizeGlobe,{passive:true});
window.addEventListener("pagehide",()=>{
  clearInterval(countdownTimer);
  clearTimeout(globeStatusTimer);
  globeResizeObserver?.disconnect();
  globeVisibilityObserver?.disconnect();
  if (globe) globe.pauseAnimation();
});
$("eventProposalOpen")?.addEventListener("click",async()=>{
  await getSession();
  if(!session){window.location.href="/profile.html?returnTo="+encodeURIComponent("/events.html");return;}
  editingEventProposalId=null;els.proposalForm?.reset();
  $("eventProposalTitle").textContent="اقترح فعالية للمجتمع";
  $("eventProposalSubmit").textContent="إرسال الاقتراح للمراجعة";
  els.proposalDialog?.showModal();
});
$("eventMyProposalsOpen")?.addEventListener("click",loadMyEventProposals);
$("eventProposalForm")?.addEventListener("submit",submitEventProposal);
document.querySelectorAll("[data-close-event-proposal]").forEach(button=>button.addEventListener("click",closeEventProposal));
$("eventTicketClose")?.addEventListener("click",closeEventTicket);
$("eventTicketDownload")?.addEventListener("click",()=>{
  const canvas=els.ticketCanvas;if(!canvas)return;
  const link=document.createElement("a");link.download="wallpaperhub-event-ticket.png";link.href=canvas.toDataURL("image/png");link.click();
});
loadEvents();
