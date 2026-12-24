(() => {
'use strict';
/* =====================================================================
   WallpaperHub Studio — v2026.12 "Canvas"
   Phone customizer rewritten: immersive editor, undo/redo, local images,
   palette-from-image, looks, snap guides, real widget shapes, pagination.
   Data contracts (studio_designs config v3, publish APIs) are unchanged.
===================================================================== */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const W = 1080, H = 1920;
const FONT = "Cairo, system-ui, 'Segoe UI', Tahoma, sans-serif";
const SESSION_KEY = 'wh_studio_session_v1';
const HEX = /^#[0-9a-f]{6}$/i;
const NS = 'http://www.w3.org/2000/svg';

/* ---------- data ---------- */
const palettes = {
  violet: { a: '#17113f', b: '#5d35b6', c: '#d86bb0', accent: '#cbb4ff', light: '#fff2ff' },
  ocean: { a: '#052c43', b: '#126a9f', c: '#77d4dc', accent: '#a6f4fa', light: '#e9ffff' },
  sunset: { a: '#4b1e56', b: '#bb477c', c: '#ffb66f', accent: '#ffe0a7', light: '#fff4df' },
  forest: { a: '#082d35', b: '#1d806d', c: '#b6d989', accent: '#c6f6d7', light: '#f0ffe8' },
  mono: { a: '#1d2442', b: '#56658c', c: '#b7c0dc', accent: '#e1e8ff', light: '#f5f7ff' },
  rose: { a: '#50132f', b: '#c13e78', c: '#ffc0b8', accent: '#ffe0e7', light: '#fff2f6' },
  amber: { a: '#482509', b: '#bd6f18', c: '#ffd98a', accent: '#fff0bd', light: '#fff8e7' },
  ice: { a: '#132f55', b: '#5798c9', c: '#d8f1ff', accent: '#e1f8ff', light: '#f1fbff' },
  emerald: { a: '#06372f', b: '#118c75', c: '#b9e8a8', accent: '#d2ffe0', light: '#effff4' }
};
const paletteLabels = { violet: 'بنفسجي', ocean: 'محيط', sunset: 'غروب', forest: 'غابة', mono: 'رمادي', rose: 'وردي', amber: 'عنبر', ice: 'جليد', emerald: 'زمرد', custom: 'من صورتي' };
const toolLabels = { wallpaper: 'تصميم الخلفيات', theme: 'ثيمات الهاتف', icons: 'حزم الأيقونات', widget: 'الودجات', lock: 'شاشة القفل' };
const presets = ['none', 'aurora', 'mountain', 'waves', 'minimal', 'geometry', 'dots', 'stripes', 'nebula', 'rings', 'grid', 'petals', 'dunes', 'prism', 'bubbles', 'rays', 'mesh', 'zigzag'];
const presetLabels = { none: 'بدون نمط', aurora: 'الشفق', mountain: 'جبال', waves: 'أمواج', minimal: 'بسيط', geometry: 'هندسي', dots: 'نقاط', stripes: 'خطوط', nebula: 'سديم', rings: 'حلقات', grid: 'شبكة', petals: 'بتلات', dunes: 'كثبان', prism: 'منشور', bubbles: 'فقاعات', rays: 'أشعة', mesh: 'نسيج', zigzag: 'متعرج' };
const presetThumb = {
  none: 'linear-gradient(transparent,transparent)',
  aurora: 'radial-gradient(circle at 70% 25%,rgba(255,255,255,.6),transparent 46%)',
  mountain: 'linear-gradient(158deg,transparent 52%,rgba(0,0,0,.55) 53%)',
  waves: 'repeating-linear-gradient(180deg,rgba(255,255,255,.3) 0 2px,transparent 2px 9px)',
  minimal: 'linear-gradient(transparent 62%,rgba(255,255,255,.55) 62% 64%,transparent 64%)',
  geometry: 'repeating-linear-gradient(135deg,rgba(255,255,255,.32) 0 3px,transparent 3px 14px)',
  dots: 'radial-gradient(rgba(255,255,255,.7) 1.6px,transparent 1.8px) 0 0/10px 10px',
  stripes: 'repeating-linear-gradient(115deg,rgba(255,255,255,.3) 0 5px,transparent 5px 16px)',
  nebula: 'radial-gradient(circle at 25% 30%,rgba(255,255,255,.75),transparent 42%),radial-gradient(circle at 78% 68%,rgba(255,255,255,.45),transparent 46%)',
  rings: 'repeating-radial-gradient(circle at 50% 42%,rgba(255,255,255,.42) 0 2px,transparent 2px 13px)',
  grid: 'repeating-linear-gradient(0deg,rgba(255,255,255,.3) 0 1px,transparent 1px 12px),repeating-linear-gradient(90deg,rgba(255,255,255,.3) 0 1px,transparent 1px 12px)',
  petals: 'radial-gradient(ellipse 34% 18% at 28% 30%,rgba(255,255,255,.55),transparent 70%),radial-gradient(ellipse 34% 18% at 72% 62%,rgba(255,255,255,.4),transparent 70%)',
  dunes: 'radial-gradient(ellipse 120% 34% at 20% 108%,rgba(0,0,0,.5),transparent 62%),radial-gradient(ellipse 120% 34% at 85% 112%,rgba(255,255,255,.35),transparent 62%)',
  prism: 'linear-gradient(125deg,transparent 42%,rgba(255,255,255,.55) 43% 58%,transparent 59%),linear-gradient(55deg,transparent 55%,rgba(0,0,0,.3) 56% 72%,transparent 73%)',
  bubbles: 'radial-gradient(circle at 24% 28%,transparent 9px,rgba(255,255,255,.65) 10px 11px,transparent 12px),radial-gradient(circle at 74% 58%,transparent 14px,rgba(255,255,255,.5) 15px 16px,transparent 17px),radial-gradient(circle at 42% 82%,transparent 7px,rgba(255,255,255,.55) 8px 9px,transparent 10px)',
  rays: 'repeating-conic-gradient(from 210deg at 12% 8%,rgba(255,255,255,.34) 0 5deg,transparent 5deg 15deg)',
  mesh: 'repeating-linear-gradient(45deg,rgba(255,255,255,.28) 0 1px,transparent 1px 9px),repeating-linear-gradient(-45deg,rgba(255,255,255,.28) 0 1px,transparent 1px 9px)',
  zigzag: 'repeating-linear-gradient(135deg,rgba(255,255,255,.4) 0 3px,transparent 3px 12px),repeating-linear-gradient(45deg,rgba(0,0,0,.22) 0 3px,transparent 3px 12px)'
};
const APP_CATALOG = [
  { key:'phone', symbol:'☎', label:'الهاتف', pkg:'com.google.android.dialer', color:'#22c55e' },
  { key:'messages', symbol:'✉', label:'الرسائل', pkg:'com.google.android.apps.messaging', color:'#3b82f6' },
  { key:'whatsapp', symbol:'✆', label:'واتساب', pkg:'com.whatsapp', color:'#25d366' },
  { key:'telegram', symbol:'➤', label:'تيليغرام', pkg:'org.telegram.messenger', color:'#229ed9' },
  { key:'instagram', symbol:'◎', label:'إنستغرام', pkg:'com.instagram.android', color:'#e1306c' },
  { key:'facebook', symbol:'f', label:'فيسبوك', pkg:'com.facebook.katana', color:'#1877f2' },
  { key:'youtube', symbol:'▶', label:'يوتيوب', pkg:'com.google.android.youtube', color:'#ff0000' },
  { key:'tiktok', symbol:'♪', label:'تيك توك', pkg:'com.zhiliaoapp.musically', color:'#111111' },
  { key:'x', symbol:'𝕏', label:'إكس', pkg:'com.twitter.android', color:'#000000' },
  { key:'browser', symbol:'◉', label:'المتصفح', pkg:'com.android.chrome', color:'#f59e0b' },
  { key:'camera', symbol:'◐', label:'الكاميرا', pkg:'com.android.camera2', color:'#64748b' },
  { key:'photos', symbol:'▧', label:'الصور', pkg:'com.google.android.apps.photos', color:'#8b5cf6' },
  { key:'music', symbol:'♫', label:'الموسيقى', pkg:'com.spotify.music', color:'#1db954' },
  { key:'maps', symbol:'⌖', label:'الخرائط', pkg:'com.google.android.apps.maps', color:'#34a853' },
  { key:'gmail', symbol:'✉', label:'البريد', pkg:'com.google.android.gm', color:'#ea4335' },
  { key:'calendar', symbol:'▦', label:'التقويم', pkg:'com.google.android.calendar', color:'#4285f4' },
  { key:'clock', symbol:'◷', label:'الساعة', pkg:'com.google.android.deskclock', color:'#6366f1' },
  { key:'weather', symbol:'☀', label:'الطقس', pkg:'com.google.android.apps.weather', color:'#0ea5e9' },
  { key:'files', symbol:'◈', label:'الملفات', pkg:'com.google.android.apps.nbu.files', color:'#f97316' },
  { key:'settings', symbol:'⚙', label:'الإعدادات', pkg:'com.android.settings', color:'#475569' },
  { key:'store', symbol:'✦', label:'المتجر', pkg:'com.android.vending', color:'#14b8a6' },
  { key:'bank', symbol:'$', label:'البنك', pkg:'', color:'#0f766e' },
  { key:'notes', symbol:'✎', label:'الملاحظات', pkg:'com.google.android.keep', color:'#eab308' },
  { key:'calculator', symbol:'=', label:'الحاسبة', pkg:'com.google.android.calculator', color:'#334155' }
];
const appByKey = Object.fromEntries(APP_CATALOG.map(a => [a.key, a]));
const DEFAULT_APPS = ['phone','photos','camera','music','messages','browser','settings','files','store'];
const selectedApps = () => (Array.isArray(d.apps) && d.apps.length ? d.apps : DEFAULT_APPS).map(k => appByKey[k]).filter(Boolean);
const DEFAULT_DOCK = ['phone', 'messages', 'browser', 'camera'];
const dockApps = () => (Array.isArray(d.dockApps) ? d.dockApps : DEFAULT_DOCK).map(k => appByKey[k]).filter(Boolean).slice(0, 4);
const appSpec = a => ({ key: a.key, label: a.label, package: a.pkg, color: a.color, symbol: a.symbol });
const appIcons = DEFAULT_APPS.map(k => [appByKey[k].symbol, k, appByKey[k].label]);
const widgetCatalog = [
  { id: 'chrome', name: 'بحث Google', hint: 'شريط بحث', wide: true, glyph: 'G' },
  { id: 'weather', name: 'الطقس', hint: 'الحرارة والجو' },
  { id: 'clock', name: 'الساعة', hint: 'الوقت الحالي' },
  { id: 'calendar', name: 'التقويم', hint: 'اليوم والتاريخ' },
  { id: 'phone', name: 'المكالمات', hint: 'اتصال سريع', glyph: '☎' },
  { id: 'messages', name: 'الرسائل', hint: 'صندوق الرسائل', glyph: '✉' },
  { id: 'photos', name: 'الصور', hint: 'معرض الصور', glyph: '▧' },
  { id: 'music', name: 'الموسيقى', hint: 'مشغل الموسيقى', glyph: '♫' },
  { id: 'maps', name: 'الخرائط', hint: 'خرائط Google', glyph: '⌖' },
  { id: 'gmail', name: 'Gmail', hint: 'البريد الإلكتروني', glyph: 'M' },
  { id: 'youtube', name: 'YouTube', hint: 'الفيديوهات', glyph: '▶' },
  { id: 'battery', name: 'البطارية', hint: 'مستوى الشحن' },
  { id: 'notes', name: 'ملاحظاتي', hint: 'ملاحظة شخصية' }
];
const widgetIcons = { chrome:['G','#4285f4'], weather:['☀','#0ea5e9'], clock:['◷','#6366f1'], calendar:['▦','#ef4444'], phone:['☎','#22c55e'], messages:['✉','#3b82f6'], photos:['▧','#ec4899'], music:['♫','#a855f7'], maps:['⌖','#16a34a'], gmail:['M','#ea4335'], youtube:['▶','#dc2626'], battery:['▰','#22c55e'], notes:['✎','#eab308'] };
const widgetById = Object.fromEntries(widgetCatalog.map(w => [w.id, w]));
const widgetIds = new Set(widgetCatalog.map(w => w.id));
const widgetCities = { casablanca: { name: 'الدار البيضاء', lat: 33.5731, lon: -7.5898 }, rabat: { name: 'الرباط', lat: 34.0209, lon: -6.8416 }, marrakech: { name: 'مراكش', lat: 31.6295, lon: -7.9811 }, fes: { name: 'فاس', lat: 34.0331, lon: -5.0003 }, tangier: { name: 'طنجة', lat: 35.7595, lon: -5.834 }, agadir: { name: 'أكادير', lat: 30.4278, lon: -9.5981 }, 'beni-mellal': { name: 'بني ملال', lat: 32.3373, lon: -6.3498 }, oujda: { name: 'وجدة', lat: 34.6814, lon: -1.9086 } };
// Each editor tab maps to the legacy "tool" (stored as category) and the best preview mode.
const TABS = { look: { tool: 'theme', mode: 'home' }, bg: { tool: 'wallpaper', mode: 'wallpaper' }, screen: { tool: 'lock', mode: 'lock' }, icons: { tool: 'icons', mode: 'home' }, widgets: { tool: 'widget', mode: 'home' }, maker3d: { tool: 'wallpaper', mode: 'wallpaper' }, export: { tool: null, mode: null } };
const TOOL_TAB = { theme: 'look', wallpaper: 'bg', lock: 'screen', icons: 'icons', widget: 'widgets' };
const baseLooks = [
  { id: 'lock-moon', mode: 'lock', name: 'قمر هادئ', sub: 'قفل · ساعة عقارب ذهبية', palette: 'mono', preset: 'dots', glow: 42, clockStyle: 'analog', clockColor: 'gold', clockSize: 125, iconShape: 'rounded', widgets: [], widgetShape: 'glass', subtitle: 'ليلة هادئة' },
  { id: 'lock-dawn', mode: 'lock', name: 'فجر القفل', sub: 'قفل · ساعة كبيرة', palette: 'sunset', preset: 'aurora', glow: 80, clockStyle: 'digital', clockColor: 'white', clockSize: 140, iconShape: 'circle', widgets: [], widgetShape: 'rounded', subtitle: 'صباح الخير' },
  { id: 'lock-emerald', mode: 'lock', name: 'زمرد ليلي', sub: 'قفل · جبال', palette: 'emerald', preset: 'mountain', glow: 55, clockStyle: 'digital', clockColor: 'white', clockSize: 115, iconShape: 'rounded', widgets: [], widgetShape: 'glass', subtitle: 'تنفّس' },
  { id: 'home-social', mode: 'home', name: 'اجتماعي', sub: 'رئيسية · تواصل وودجات', palette: 'violet', preset: 'aurora', glow: 85, clockStyle: 'digital', clockColor: 'white', iconShape: 'rounded', widgets: ['chrome','weather','music'], widgetShape: 'glass', widgetStyle: 'neon', subtitle: 'تواصل دائماً', apps: ['whatsapp','instagram','telegram','youtube','tiktok','facebook','x','camera','photos'], dockApps: ['phone','whatsapp','browser','camera'] },
  { id: 'home-work', mode: 'home', name: 'إنتاجية', sub: 'رئيسية · عمل وتنظيم', palette: 'ice', preset: 'minimal', glow: 40, clockStyle: 'digital', clockColor: 'white', iconShape: 'square', widgets: ['calendar','weather','notes','battery'], widgetShape: 'rounded', widgetStyle: 'dark', subtitle: 'ركّز وأنجز', apps: ['gmail','calendar','notes','files','clock','maps','bank','calculator','settings'], dockApps: ['phone','gmail','browser','camera'] },
  { id: 'home-fun', mode: 'home', name: 'ترفيه', sub: 'رئيسية · موسيقى وفيديو', palette: 'rose', preset: 'waves', glow: 78, clockStyle: 'digital', clockColor: 'white', iconShape: 'circle', widgets: ['music','photos','weather'], widgetShape: 'glass', widgetStyle: 'color', subtitle: 'استمتع بوقتك', apps: ['youtube','music','tiktok','instagram','photos','camera','store','browser','messages'], dockApps: ['phone','music','youtube','camera'] },
  { id: 'neon', mode: 'home', name: 'ليل نيون', sub: 'بنفسجي · هندسي', palette: 'violet', preset: 'geometry', glow: 88, clockStyle: 'digital', clockColor: 'white', iconShape: 'rounded', widgets: ['clock', 'weather', 'music'], widgetShape: 'glass', subtitle: 'الليل لنا' },
  { id: 'sunrise', mode: 'lock', name: 'شروق', sub: 'غروب · شفق', palette: 'sunset', preset: 'aurora', glow: 72, clockStyle: 'digital', clockColor: 'white', iconShape: 'circle', widgets: ['weather', 'calendar', 'notes'], widgetShape: 'rounded', subtitle: 'يوم جديد يبدأ' },
  { id: 'minimal', mode: 'lock', name: 'مينيمال', sub: 'رمادي · هادئ', palette: 'mono', preset: 'minimal', glow: 38, clockStyle: 'analog', clockColor: 'white', iconShape: 'square', widgets: ['clock', 'calendar'], widgetShape: 'square', subtitle: 'بساطة' },
  { id: 'forest', mode: 'home', name: 'هدوء الغابة', sub: 'غابة · جبال', palette: 'forest', preset: 'mountain', glow: 56, clockStyle: 'digital', clockColor: 'auto', iconShape: 'rounded', widgets: ['weather', 'maps', 'battery'], widgetShape: 'rounded', subtitle: 'تنفّس بعمق' },
  { id: 'deep', mode: 'home', name: 'أعماق', sub: 'محيط · أمواج', palette: 'ocean', preset: 'waves', glow: 60, clockStyle: 'digital', clockColor: 'white', iconShape: 'circle', widgets: ['chrome', 'weather', 'music'], widgetShape: 'glass', subtitle: 'أعمق من السطح' },
  { id: 'blush', mode: 'home', name: 'وردة', sub: 'وردي · نقاط', palette: 'rose', preset: 'dots', glow: 62, clockStyle: 'digital', clockColor: 'white', iconShape: 'circle', widgets: ['photos', 'calendar', 'notes'], widgetShape: 'rounded', subtitle: 'لحظات جميلة' },
  { id: 'gold', mode: 'lock', name: 'لمسة ذهب', sub: 'عنبر · خطوط', palette: 'amber', preset: 'stripes', glow: 76, clockStyle: 'digital', clockColor: 'gold', iconShape: 'rounded', widgets: ['clock', 'gmail', 'calendar'], widgetShape: 'glass', subtitle: 'فخامة هادئة' },
  { id: 'frost', mode: 'lock', name: 'صقيع', sub: 'جليد · هندسي', palette: 'ice', preset: 'geometry', glow: 50, clockStyle: 'analog', clockColor: 'white', iconShape: 'square', widgets: ['weather', 'clock', 'battery'], widgetShape: 'glass', subtitle: 'برد منعش' }
];

/* 100 templates per screen: the 7 originals + 93 generated, each with its
   own new background (unique palette + pattern), apps, widgets and style. */
function generatedLooks(mode, count) {
  const nouns = ['موجة','قمر','نجمة','نسيم','ظل','نور','حلم','أفق','رمل','مطر','ثلج','ورد','بحر','ليل','فجر','غيم','لهب','عطر','صدى','وهج'];
  const adjs = ['هادئ','مشرق','عميق','ناعم','جريء','دافئ','بارد','ذهبي','فضي','سحري','حريري','نقي','غامض','مبهج','رقيق'];
  const phrases = ['اصنع لحظتك','يومك أجمل','تنفّس بهدوء','ابدأ بقوة','لحظة صفاء','طاقة جديدة','ابتسم دائماً','حلمك قريب','هدوء داخلي','نورك يلمع','خطوة للأمام','سلام وطمأنينة'];
  const widgetPool = widgetCatalog.map(w => w.id);
  const appPool = APP_CATALOG.map(a => a.key);
  const shapes = ['rounded', 'circle', 'square'];
  const wstyles = ['glass', 'neon', 'dark', 'light', 'color'];
  const out = [];
  for (let i = 0; i < count; i++) {
    const n = i + 1, seed = (mode === 'lock' ? 7919 : 104729) + n * 1299709;
    const hue = ((mode === 'lock' ? 205 : 255) + n * 37 + (n % 5) * 11) % 360;
    const hsl = (h, sat, li) => rgbHex(...hslRgb(((h % 360) + 360) % 360 / 360, sat, li));
    const customPalette = {
      a: hsl(hue, .68, .13 + (n % 4) * .02),
      b: hsl(hue + 38 + (n % 3) * 14, .72, .38 + (n % 5) * .03),
      c: hsl(hue + 82 + (n % 4) * 12, .86, .62 + (n % 3) * .05),
      accent: hsl(hue + 58, .92, .82),
      light: hsl(hue + 45, 1, .94)
    };
    const preset = presets[(seed >> 3) % presets.length];
    const rot = (arr, k, take) => Array.from({ length: take }, (_, j) => arr[(k + j * 3) % arr.length]);
    const widgets = mode === 'lock'
      ? (n % 4 === 0 ? [] : rot(widgetPool, n * 2, 1 + (n % 3)))
      : rot(widgetPool, n * 2, 2 + (n % 3));
    out.push({
      id: mode + '-gen-' + n, mode,
      name: nouns[(n + (mode === 'lock' ? 7 : 0)) % nouns.length] + ' ' + adjs[(Math.floor(n / nouns.length) + (mode === 'lock' ? 3 : 0)) % adjs.length] + (n >= 100 ? ' ' + n : ''),
      sub: (mode === 'lock' ? 'قفل' : 'رئيسية') + ' · ' + presetLabels[preset] + ' جديد',
      palette: 'custom', customPalette, preset,
      glow: 38 + (seed % 58),
      clockStyle: n % 4 === 0 ? 'analog' : 'digital',
      clockColor: n % 5 === 0 ? 'gold' : 'white',
      clockSize: 105 + (n % 6) * 8,
      iconShape: shapes[n % 3],
      widgets: [...new Set(widgets)],
      widgetShape: ['glass', 'rounded', 'square'][n % 3],
      widgetStyle: wstyles[n % wstyles.length],
      subtitle: phrases[n % phrases.length],
      apps: [...new Set(rot(appPool, n, 9))],
      dockApps: [...new Set(rot(appPool, n + 5, 4))]
    });
  }
  return out;
}
const looks = [
  ...baseLooks,
  ...generatedLooks('home', 100 - baseLooks.filter(l => l.mode === 'home').length),
  ...generatedLooks('lock', 100 - baseLooks.filter(l => l.mode === 'lock').length)
];

/* ---------- state ---------- */
const defaults = () => ({
  tool: 'theme', palette: 'violet', customPalette: null, preset: 'aurora', title: 'لمسة بنفسجية', subtitle: 'اصنع لحظتك الخاصة',
  glow: 65, dim: 0, bgBlur: 0, bgSaturation: 100, clock: true, clockStyle: 'digital', clockFormat: '24', clockSize: 100, clockColor: 'auto', showDate: true, showStatusBar: true,
  screenMode: 'home', iconShape: 'rounded', iconScale: 90, showIconLabels: true, apps: DEFAULT_APPS.slice(), dockApps: DEFAULT_DOCK.slice(),
  widgets: ['chrome', 'weather', 'calendar'], widgetShape: 'rounded', widgetStyle: 'glass', widgetScale: 100, widgetCity: 'casablanca', widgetNote: 'ملاحظة جميلة لهذا اليوم',
  clockX: 540, clockY: 400, appsX: 540, appsY: 600, subtitleX: 540, subtitleY: 1560
});
let d = defaults();
const bg = { image: null, url: '', file: null, objectUrl: '' };
let bgPending = null, bgSeq = 0; // in-flight background load; publish/save must await it
const ui = { tab: 'look', sel: null, drag: null, guide: false, pushed: false, frame: 0, nudge: 'clock' };
const S = { client: null, user: null, savedId: null, savedDraftId: null, publishedId: null, forums: [], publishing: false, shareImageUrl: null, shareThemeUrl: null, shareCleanWallpaperUrl: null, shareSaved: false, shareConfigKey: null, done: new Set(), weather: { temperature: null, code: null, city: 'الدار البيضاء' }, battery: null, widgetRects: [] };
const gal = { items: [], offset: 0, size: 24, done: false, loading: false, filter: 'all', term: '' };
// Draft and published rows are tracked separately: saving a draft must never
// flip a published row back to draft. S.savedId is kept only as a compat alias.
function syncSavedId() { S.savedId = S.savedDraftId || S.publishedId || null; }
function resetShareState() { S.shareImageUrl = S.shareThemeUrl = S.shareCleanWallpaperUrl = null; S.shareSaved = false; }

const canvas = $('#designCanvas');
const ctx = canvas.getContext('2d');
const heroCanvas = $('#heroCanvas');
const heroCtx = heroCanvas ? heroCanvas.getContext('2d') : null;
const editor = $('#sxEditor');
const toastEl = $('#studioToast');

/* ---------- tiny helpers ---------- */
function toast(message) { if (!toastEl) return; toastEl.textContent = message; toastEl.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => toastEl.classList.remove('show'), 3200); }
function el(tag, cls, text) { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
function ico(id) { const s = document.createElementNS(NS, 'svg'); const u = document.createElementNS(NS, 'use'); u.setAttribute('href', '#i-' + id); s.appendChild(u); return s; }
function setIco(svg, id) { const u = svg.querySelector('use'); if (u) u.setAttribute('href', '#i-' + id); }
const pal = () => (d.palette === 'custom' && d.customPalette) ? d.customPalette : (palettes[d.palette] || palettes.violet);
function mix(h1, h2, t) { const a = hexRgb(h1), b = hexRgb(h2); return rgbHex(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t); }
function hexRgb(h) { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
function rgbHex(r, g, b) { return '#' + [r, g, b].map(v => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join(''); }
function rgbHsl(r, g, b) { r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b); let h = 0, s = 0; const l = (mx + mn) / 2; if (mx !== mn) { const dd = mx - mn; s = l > .5 ? dd / (2 - mx - mn) : dd / (mx + mn); h = mx === r ? (g - b) / dd + (g < b ? 6 : 0) : mx === g ? (b - r) / dd + 2 : (r - g) / dd + 4; h /= 6; } return [h, s, l]; }
function hslRgb(h, s, l) { const f = (p, q, t) => { if (t < 0) t += 1; if (t > 1) t -= 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < .5 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; }; if (!s) return [l * 255, l * 255, l * 255]; const q = l < .5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q; return [f(p, q, h + 1 / 3) * 255, f(p, q, h) * 255, f(p, q, h - 1 / 3) * 255]; }
function boost(hex, sat, lum) { const [r, g, b] = hexRgb(hex); const [h, s, l] = rgbHsl(r, g, b); return rgbHex(...hslRgb(h, clamp(s * sat, 0, 1), clamp(l + lum, .04, .96))); }

/* ---------- canvas drawing ---------- */
function rr(c, x, y, w, h, r) { const q = Math.min(r, w / 2, h / 2); c.beginPath(); c.moveTo(x + q, y); c.arcTo(x + w, y, x + w, y + h, q); c.arcTo(x + w, y + h, x, y + h, q); c.arcTo(x, y + h, x, y, q); c.arcTo(x, y, x + w, y, q); c.closePath(); }
function box(x, y, w, h, r, fill, stroke, lw) { rr(ctx, x, y, w, h, r); if (fill) { ctx.fillStyle = fill; ctx.fill(); } if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw || 2; ctx.stroke(); } }
function glow(x, y, r, color, alpha) { const g = ctx.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, color); g.addColorStop(1, 'rgba(0,0,0,0)'); ctx.globalAlpha = alpha; ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; }
function textW(t, font) { ctx.save(); ctx.font = font; const w = ctx.measureText(t).width; ctx.restore(); return w; }
function stars(p) { let seed = 71; const rand = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; }; for (let i = 0; i < 75; i++) { const x = rand() * W, y = rand() * 1100, r = rand() * 3 + 1; ctx.globalAlpha = rand() * .5 + .15; ctx.fillStyle = p.light; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); } ctx.globalAlpha = 1; }
function mountains(p) { const layers = [{ c: p.a, pts: [[0, 1430], [190, 1080], [360, 1320], [560, 930], [760, 1260], [930, 1040], [1080, 1370]] }, { c: '#111638', pts: [[0, 1510], [190, 1280], [390, 1510], [620, 1200], [840, 1480], [1000, 1280], [1080, 1390]] }]; for (const l of layers) { ctx.beginPath(); ctx.moveTo(0, H); ctx.lineTo(...l.pts[0]); l.pts.slice(1).forEach(pt => ctx.lineTo(...pt)); ctx.lineTo(W, H); ctx.closePath(); ctx.fillStyle = l.c; ctx.globalAlpha = .78; ctx.fill(); ctx.globalAlpha = 1; } const f = ctx.createLinearGradient(0, 1450, 0, H); f.addColorStop(0, 'rgba(17,17,58,.1)'); f.addColorStop(1, 'rgba(5,9,32,.85)'); ctx.fillStyle = f; ctx.fillRect(0, 1450, W, 470); }
function waves(p) { for (let j = 0; j < 7; j++) { ctx.beginPath(); for (let x = 0; x <= W; x += 12) { const y = 1160 + j * 90 + Math.sin(x / 100 + j * .65) * 32 + Math.cos(x / 180 + j) * 22; if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); } ctx.strokeStyle = j % 2 ? p.accent : p.c; ctx.globalAlpha = .12 + j * .025; ctx.lineWidth = 18 - j; ctx.stroke(); } ctx.globalAlpha = 1; }
function geometry(p) { ctx.save(); ctx.globalAlpha = .22; for (let i = 0; i < 7; i++) { ctx.strokeStyle = i % 2 ? p.light : p.accent; ctx.lineWidth = 12 - i; ctx.beginPath(); ctx.moveTo(-100 + i * 180, 1250); ctx.lineTo(260 + i * 180, 880); ctx.lineTo(620 + i * 180, 1250); ctx.stroke(); } ctx.restore(); }
function dots(p) { ctx.save(); ctx.fillStyle = p.light; for (let y = 150; y < 1500; y += 70) for (let x = 45 + (Math.floor(y / 70) % 2) * 35; x < W; x += 70) { ctx.globalAlpha = .14 + ((x + y) % 5) * .035; ctx.beginPath(); ctx.arc(x, y, 3 + ((x + y) % 3), 0, Math.PI * 2); ctx.fill(); } ctx.restore(); }
function stripes(p) { ctx.save(); ctx.globalAlpha = .16; ctx.strokeStyle = p.accent; ctx.lineWidth = 22; for (let x = -1200; x < 1800; x += 105) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + 1920, H); ctx.stroke(); } ctx.restore(); }

function drawNewPattern(p, kind) {
  ctx.save();
  if (kind === 'nebula') { stars(p); glow(300, 520, 560, p.c, .5); glow(820, 1250, 620, p.accent, .38); glow(540, 1750, 520, p.b, .45); }
  else if (kind === 'rings') { ctx.strokeStyle = p.light; for (let r = 90; r < 980; r += 92) { ctx.globalAlpha = .3 - r / 4200; ctx.lineWidth = 7; ctx.beginPath(); ctx.arc(540, 820, r, 0, Math.PI * 2); ctx.stroke(); } }
  else if (kind === 'grid') { ctx.strokeStyle = p.light; ctx.lineWidth = 2; for (let x = 0; x <= W; x += 90) { ctx.globalAlpha = .16; ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); } for (let y = 0; y <= H; y += 90) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); } glow(540, 760, 560, p.c, .35); }
  else if (kind === 'petals') { for (let i = 0; i < 14; i++) { const x = (i * 173) % W, y = 180 + (i * 211) % 1500; ctx.save(); ctx.translate(x, y); ctx.rotate(i * .7); ctx.globalAlpha = .2; ctx.fillStyle = i % 2 ? p.light : p.accent; ctx.beginPath(); ctx.ellipse(0, 0, 150, 58, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore(); } }
  else if (kind === 'dunes') { for (let j = 0; j < 5; j++) { ctx.beginPath(); ctx.moveTo(0, H); for (let x = 0; x <= W; x += 20) ctx.lineTo(x, 1180 + j * 150 + Math.sin(x / 210 + j * 1.4) * 90); ctx.lineTo(W, H); ctx.closePath(); ctx.globalAlpha = .22 + j * .13; ctx.fillStyle = j % 2 ? p.a : p.c; ctx.fill(); } }
  else if (kind === 'prism') { for (let i = 0; i < 8; i++) { ctx.globalAlpha = .18; ctx.fillStyle = i % 2 ? p.light : p.accent; ctx.beginPath(); ctx.moveTo(i * 150 - 100, H); ctx.lineTo(i * 150 + 260, 240); ctx.lineTo(i * 150 + 430, H); ctx.closePath(); ctx.fill(); } }
  else if (kind === 'bubbles') { let seed = 97; const rand = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; }; for (let i = 0; i < 34; i++) { const x = rand() * W, y = rand() * H, r = 18 + rand() * 95; ctx.globalAlpha = .14 + rand() * .2; ctx.strokeStyle = p.light; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke(); ctx.globalAlpha *= .5; ctx.fillStyle = p.accent; ctx.fill(); } }
  else if (kind === 'rays') { ctx.translate(90, 120); for (let i = 0; i < 18; i++) { ctx.save(); ctx.rotate(i * Math.PI / 20); ctx.globalAlpha = i % 2 ? .2 : .08; ctx.fillStyle = p.light; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(2300, -70); ctx.lineTo(2300, 70); ctx.closePath(); ctx.fill(); ctx.restore(); } }
  else if (kind === 'mesh') { ctx.strokeStyle = p.light; ctx.lineWidth = 2; for (let x = -H; x < W + H; x += 72) { ctx.globalAlpha = .15; ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + H, H); ctx.stroke(); ctx.beginPath(); ctx.moveTo(x + H, 0); ctx.lineTo(x, H); ctx.stroke(); } glow(760, 620, 540, p.c, .32); }
  else if (kind === 'zigzag') { ctx.strokeStyle = p.light; ctx.lineWidth = 9; for (let y = 220; y < H; y += 150) { ctx.globalAlpha = .2; ctx.beginPath(); for (let x = 0; x <= W; x += 90) ctx.lineTo(x, y + ((x / 90) % 2 ? -42 : 42)); ctx.stroke(); } }
  ctx.restore(); ctx.globalAlpha = 1;
}
function cover(image) { const s = Math.max(W / image.width, H / image.height), w = image.width * s, h = image.height * s; ctx.drawImage(image, (W - w) / 2, (H - h) / 2, w, h); }

const timeText = (now = new Date()) => new Intl.DateTimeFormat('ar-MA', { hour: '2-digit', minute: '2-digit', hourCycle: d.clockFormat === '12' ? 'h12' : 'h23' }).format(now);
const dateText = (now = new Date()) => new Intl.DateTimeFormat('ar-MA', { weekday: 'long', day: 'numeric', month: 'long' }).format(now);
const clockInk = p => d.clockColor === 'white' ? '#ffffff' : d.clockColor === 'dark' ? '#15152b' : d.clockColor === 'gold' ? '#ffe6a4' : p.light;
function weatherText(c) { if (c == null) return 'اضغط للتحديث'; if (c === 0) return 'صافٍ'; if (c <= 3) return 'غائم جزئياً'; if (c === 45 || c === 48) return 'ضباب'; if (c >= 51 && c <= 57) return 'رذاذ'; if (c >= 61 && c <= 67) return 'أمطار'; if (c >= 71 && c <= 77) return 'ثلوج'; if (c >= 80 && c <= 82) return 'زخات'; if (c >= 95) return 'عاصفة'; return 'متقلب'; }

/* geometry of draggable things (shared by drawing, hit-testing and clamping) */
function clockBox(now = new Date()) {
  const s = d.clockSize / 100;
  if (d.clockStyle === 'analog') { const r = 150 * s; return { x: d.clockX - r - 26, y: d.clockY - r - 26, w: 2 * r + 52, h: 2 * r + 52 + (d.showDate ? 84 * s : 0) }; }
  const tw = textW(timeText(now), `500 ${112 * s}px ${FONT}`);
  return { x: d.clockX - tw / 2 - 26, y: d.clockY - 112 * s * .92, w: tw + 52, h: 112 * s * .92 + (d.showDate ? 62 * s + 18 : 0) + 30 };
}
function iconGrid() { const sc = d.iconScale / 100, size = 176 * sc, gap = 42 * sc, cols = 3, rows = Math.max(1, Math.ceil(selectedApps().length / cols)), rowStep = size + gap + 42 * sc; const w = cols * size + (cols - 1) * gap, h = (rows - 1) * rowStep + size + 40 * sc; return { sc, size, gap, cols, rows, rowStep, w, h, x: d.appsX - w / 2, y: d.appsY }; }
function appsBox() { const g = iconGrid(); return { x: g.x - 16, y: g.y - 16, w: g.w + 32, h: g.h + 32 }; }
function subtitleBox() { const t = (d.subtitle || '').slice(0, 48), w = textW(t, `500 34px ${FONT}`); return { x: d.subtitleX - w / 2 - 24, y: d.subtitleY - 44, w: w + 48, h: 66 }; }
function activeTargets(mode, now) {
  const t = [];
  if (mode === 'lock' && d.clock) t.push({ id: 'clock', ...clockBox(now) });
  if (mode === 'home') t.push({ id: 'apps', ...appsBox() });
  if (mode !== 'wallpaper' && d.subtitle) t.push({ id: 'subtitle', ...subtitleBox() });
  return t;
}
function clampTarget(id) {
  const now = new Date();
  if (id === 'clock') { const b = clockBox(now); d.clockX = clamp(d.clockX, b.w / 2 + 8, W - b.w / 2 - 8); d.clockY = clamp(d.clockY, 150, 1300); }
  if (id === 'apps') { const g = iconGrid(); d.appsX = clamp(d.appsX, g.w / 2 + 24, W - g.w / 2 - 24); d.appsY = clamp(d.appsY, 140, Math.max(140, dockBox().y - g.h - 20)); }
  if (id === 'subtitle') { const b = subtitleBox(); d.subtitleX = clamp(d.subtitleX, b.w / 2 + 8, W - b.w / 2 - 8); d.subtitleY = clamp(d.subtitleY, 1300, 1870); }
}

function drawClock(p, now) {
  const ink = clockInk(p), s = d.clockSize / 100;
  ctx.save(); ctx.fillStyle = ink; ctx.strokeStyle = ink; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.shadowColor = 'rgba(0,0,0,.22)'; ctx.shadowBlur = 18;
  if (d.clockStyle === 'analog') {
    const r = 150 * s, cx = d.clockX, cy = d.clockY;
    ctx.lineWidth = 8; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
    for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6 - Math.PI / 2; ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * (r - 14), cy + Math.sin(a) * (r - 14)); ctx.lineTo(cx + Math.cos(a) * (r - (i % 3 === 0 ? 38 : 28)), cy + Math.sin(a) * (r - (i % 3 === 0 ? 38 : 28))); ctx.lineWidth = i % 3 === 0 ? 8 : 4; ctx.stroke(); }
    const minute = now.getMinutes() + now.getSeconds() / 60, hour = (now.getHours() % 12) + minute / 60;
    [[hour / 12 * Math.PI * 2 - Math.PI / 2, r * .5, 12], [minute / 60 * Math.PI * 2 - Math.PI / 2, r * .74, 8], [now.getSeconds() / 60 * Math.PI * 2 - Math.PI / 2, r * .84, 3]].forEach(([a, len, w], i) => { ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a) * len, cy + Math.sin(a) * len); ctx.lineWidth = w; ctx.lineCap = 'round'; ctx.strokeStyle = i === 2 ? '#ff7b9a' : ink; ctx.stroke(); });
    ctx.beginPath(); ctx.arc(cx, cy, 12, 0, Math.PI * 2); ctx.fill();
    if (d.showDate) { ctx.shadowBlur = 8; ctx.font = `${36 * s}px ${FONT}`; ctx.fillText(dateText(now), cx, cy + r + 76 * s); }
  } else {
    ctx.font = `500 ${112 * s}px ${FONT}`; ctx.fillText(timeText(now), d.clockX, d.clockY);
    if (d.showDate) { ctx.shadowBlur = 8; ctx.font = `${34 * s}px ${FONT}`; ctx.fillText(dateText(now), d.clockX, d.clockY + 62 * s); }
  }
  ctx.restore();
}
function drawStatusBar(p, now) {
  if (!d.showStatusBar) return;
  const ink = clockInk(p), lvl = S.battery ? S.battery.level : .82;
  ctx.save(); ctx.fillStyle = ink; ctx.strokeStyle = ink; ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left'; ctx.globalAlpha = .95;
  ctx.font = `700 34px ${FONT}`; ctx.fillText(timeText(now), 96, 94);
  for (let i = 0; i < 4; i++) { const h = 10 + i * 7; ctx.globalAlpha = i < 3 ? .95 : .4; rr(ctx, 770 + i * 14, 94 - h, 8, h, 2); ctx.fill(); }
  ctx.globalAlpha = .95; ctx.lineWidth = 4; ctx.lineCap = 'round';
  [26, 17, 8].forEach(r => { ctx.beginPath(); ctx.arc(875, 96, r, Math.PI * 1.25, Math.PI * 1.75); ctx.stroke(); });
  ctx.beginPath(); ctx.arc(875, 92, 3, 0, 7); ctx.fill();
  ctx.lineWidth = 3; rr(ctx, 925, 68, 58, 28, 9); ctx.stroke(); rr(ctx, 929, 72, Math.max(6, 50 * lvl), 20, 6); ctx.fill(); rr(ctx, 986, 76, 5, 12, 2); ctx.fill();
  ctx.restore();
}
function drawIcons(p) {
  const g = iconGrid();
  selectedApps().forEach((app, i) => {
    const x = g.x + (i % g.cols) * (g.size + g.gap), y = g.y + Math.floor(i / g.cols) * g.rowStep;
    const radius = d.iconShape === 'circle' ? g.size / 2 : d.iconShape === 'square' ? 18 * g.sc : 42 * g.sc;
    const grad = ctx.createLinearGradient(x, y, x + g.size, y + g.size);
    grad.addColorStop(0, app.color); grad.addColorStop(1, mix(app.color, p.c, .45));
    box(x, y, g.size, g.size, radius, grad, 'rgba(255,255,255,.45)', 2);
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = 16; ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `bold ${78 * g.sc}px Arial`; ctx.fillText(app.symbol, x + g.size / 2, y + g.size / 2 + 3); ctx.restore();
    if (d.showIconLabels) { ctx.fillStyle = 'rgba(255,255,255,.96)'; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.font = `600 ${25 * g.sc}px ${FONT}`; ctx.fillText(app.label, x + g.size / 2, y + g.size + 32 * g.sc); }
  });
}
function dockBox() { return { x: 70, y: 1652, w: 940, h: 196 }; }
function drawDock(p) {
  const apps = dockApps(); if (!apps.length) return;
  const b = dockBox();
  box(b.x, b.y, b.w, b.h, 52, 'rgba(255,255,255,.16)', 'rgba(255,255,255,.38)', 2);
  const size = 150, gap = (b.w - apps.length * size) / (apps.length + 1);
  apps.forEach((app, i) => {
    const x = b.x + gap + i * (size + gap), y = b.y + (b.h - size) / 2;
    const radius = d.iconShape === 'circle' ? size / 2 : d.iconShape === 'square' ? 16 : 38;
    const grad = ctx.createLinearGradient(x, y, x + size, y + size);
    grad.addColorStop(0, app.color); grad.addColorStop(1, mix(app.color, p.c, .45));
    box(x, y, size, size, radius, grad, 'rgba(255,255,255,.45)', 2);
    ctx.save(); ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = 'bold 66px Arial'; ctx.fillText(app.symbol, x + size / 2, y + size / 2 + 3); ctx.restore();
  });
  // phone navigation hint under the dock
  ctx.save(); ctx.fillStyle = 'rgba(255,255,255,.85)';
  rr(ctx, 440, 1888, 200, 8, 4); ctx.fill(); ctx.restore();
}
function layoutWidgets() {
  const sc = d.widgetScale / 100, rects = [], gapY = 18; let y = 215, col = 0, pend = 0;
  for (const id of d.widgets) {
    const e = widgetById[id]; if (!e) continue;
    const h = (e.wide ? 132 : 168) * sc;
    if (e.wide) { if (col) { y += pend + gapY; col = 0; } rects.push({ id, x: 100, y, w: 880, h }); y += h + gapY; }
    else { rects.push({ id, x: col ? 550 : 100, y, w: 430, h }); if (col) { y += Math.max(pend, h) + gapY; col = 0; } else { col = 1; pend = h; } }
  }
  return rects;
}
function widgetValue(id, now) {
  const e = widgetById[id];
  switch (id) {
    case 'chrome': return { text: 'ابحث في الويب', sub: 'Google' };
    case 'weather': return { text: S.weather.temperature == null ? '--°' : Math.round(S.weather.temperature) + '°', sub: S.weather.temperature == null ? weatherText(null) : weatherText(S.weather.code) + ' · ' + S.weather.city };
    case 'clock': return { text: timeText(now), sub: new Intl.DateTimeFormat('ar-MA', { weekday: 'long' }).format(now) };
    case 'calendar': return { text: new Intl.DateTimeFormat('ar-MA', { day: 'numeric' }).format(now), sub: new Intl.DateTimeFormat('ar-MA', { month: 'long', weekday: 'short' }).format(now) };
    case 'battery': return { text: S.battery ? Math.round(S.battery.level * 100) + '%' : '82%', sub: S.battery && S.battery.charging ? 'قيد الشحن' : 'مستوى الشحن' };
    case 'notes': { const n = String(d.widgetNote || 'ملاحظة').trim(); return { text: n.length > 17 ? n.slice(0, 16) + '…' : n, sub: 'ملاحظتي', small: true }; }
    default: return { text: e.glyph || '•', sub: e.hint };
  }
}
function drawWidgets(p, now) {
  const sc = d.widgetScale / 100; S.widgetRects = layoutWidgets();
  for (const r of S.widgetRects) {
    const radius = d.widgetShape === 'square' ? 10 : d.widgetShape === 'glass' ? Math.min(60, r.h * .34) : 34;
    const ws = d.widgetStyle || 'glass';
    if (ws === 'dark') box(r.x, r.y, r.w, r.h, radius, 'rgba(10,10,24,.72)', 'rgba(255,255,255,.22)', 2);
    else if (ws === 'light') box(r.x, r.y, r.w, r.h, radius, 'rgba(255,255,255,.92)', 'rgba(255,255,255,.9)', 2);
    else if (ws === 'neon') { ctx.save(); ctx.shadowColor = p.c; ctx.shadowBlur = 34; box(r.x, r.y, r.w, r.h, radius, 'rgba(12,8,32,.66)', p.c, 3.5); ctx.restore(); }
    else if (ws === 'color') { const g2 = ctx.createLinearGradient(r.x, r.y, r.x + r.w, r.y + r.h); g2.addColorStop(0, p.b + 'dd'); g2.addColorStop(1, p.c + 'dd'); box(r.x, r.y, r.w, r.h, radius, g2, 'rgba(255,255,255,.5)', 2); }
    else if (d.widgetShape === 'glass') { const g = ctx.createLinearGradient(r.x, r.y, r.x, r.y + r.h); g.addColorStop(0, 'rgba(255,255,255,.36)'); g.addColorStop(1, 'rgba(255,255,255,.08)'); box(r.x, r.y, r.w, r.h, radius, g, 'rgba(255,255,255,.6)', 2.5); ctx.save(); ctx.globalAlpha = .5; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(r.x + radius, r.y + 7); ctx.lineTo(r.x + r.w - radius, r.y + 7); ctx.stroke(); ctx.restore(); }
    else box(r.x, r.y, r.w, r.h, radius, 'rgba(255,255,255,.18)', 'rgba(255,255,255,.34)', 2);
    const v = widgetValue(r.id, now), rx = r.x + r.w - 28, wide = !!widgetById[r.id].wide;
    ctx.save(); ctx.fillStyle = (d.widgetStyle === 'light') ? '#1b1740' : p.light; ctx.textAlign = 'right'; ctx.textBaseline = 'alphabetic';
    ctx.globalAlpha = .82; ctx.font = `700 ${25 * sc}px ${FONT}`; ctx.fillText(widgetById[r.id].name, rx, r.y + 40 * sc);
    ctx.globalAlpha = 1; ctx.font = `700 ${(v.small ? 38 : wide ? 46 : 58) * sc}px ${FONT}`; ctx.fillText(v.text, rx, r.y + r.h - (v.sub ? 56 : 34) * sc);
    if (v.sub) { ctx.globalAlpha = .78; ctx.font = `600 ${23 * sc}px ${FONT}`; ctx.fillText(v.sub, rx, r.y + r.h - 24 * sc); }
    ctx.restore();
  }
}
let renderQueued = 0;
function scheduleRender() { if (renderQueued) return; renderQueued = requestAnimationFrame(() => { renderQueued = 0; render(); }); }
function render(opts = {}) {
  const clean = !!opts.clean, mode = opts.mode || d.screenMode, p = pal(), now = new Date();
  ctx.clearRect(0, 0, W, H);
  if (bg.image && bg.image.complete && bg.image.naturalWidth) {
    ctx.save();
    const filters = [];
    if (d.bgBlur > 0) filters.push(`blur(${(d.bgBlur / 100 * 28).toFixed(1)}px)`);
    if (d.bgSaturation !== 100) filters.push(`saturate(${d.bgSaturation}%)`);
    if (filters.length) ctx.filter = filters.join(' ');
    if (d.bgBlur > 0) { // overscan so blurred edges do not show
      const s2 = Math.max(W / bg.image.width, H / bg.image.height) * 1.12;
      ctx.drawImage(bg.image, (W - bg.image.width * s2) / 2, (H - bg.image.height * s2) / 2, bg.image.width * s2, bg.image.height * s2);
    } else cover(bg.image);
    ctx.restore();
    const o = ctx.createLinearGradient(0, 0, W, H); o.addColorStop(0, p.a + '22'); o.addColorStop(.55, p.b + '18'); o.addColorStop(1, p.c + '2e'); ctx.fillStyle = o; ctx.fillRect(0, 0, W, H);
    if (d.dim > 0) { ctx.fillStyle = `rgba(0,0,0,${(d.dim / 100) * .75})`; ctx.fillRect(0, 0, W, H); }
  } else { const g = ctx.createLinearGradient(0, 0, W, H); g.addColorStop(0, p.a); g.addColorStop(.56, p.b); g.addColorStop(1, p.c); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); }
  glow(780, 420, 530, p.c, d.glow / 145); glow(190, 1000, 470, p.accent, d.glow / 230);
  if (d.preset === 'aurora') { stars(p); ctx.globalAlpha = .2; for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.ellipse(540, 1080, 650 - i * 74, 160 + i * 22, -.22, 0, Math.PI * 2); ctx.strokeStyle = p.accent; ctx.lineWidth = 12 - i; ctx.stroke(); } ctx.globalAlpha = 1; }
  if (d.preset === 'mountain') mountains(p);
  if (d.preset === 'waves') waves(p);
  if (d.preset === 'minimal') { glow(540, 850, 630, p.accent, .18); box(92, 980, 896, 8, 4, 'rgba(255,255,255,.28)'); }
  if (d.preset === 'geometry') geometry(p);
  if (d.preset === 'dots') dots(p);
  if (d.preset === 'stripes') stripes(p);
  if (['nebula','rings','grid','petals','dunes','prism','bubbles','rays','mesh','zigzag'].includes(d.preset)) drawNewPattern(p, d.preset);
  if (mode === 'home') { clampTarget('apps'); drawWidgets(p, now); drawIcons(p); drawDock(p); } else S.widgetRects = [];
  if (mode === 'lock' && d.clock) drawClock(p, now);
  if (mode !== 'wallpaper') drawStatusBar(p, now);
  if (mode !== 'wallpaper' && d.subtitle) { ctx.save(); ctx.fillStyle = 'rgba(255,255,255,.94)'; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.font = `500 34px ${FONT}`; ctx.fillText(d.subtitle.slice(0, 48), d.subtitleX, d.subtitleY); ctx.restore(); }
  if (mode !== 'wallpaper') { ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(255,255,255,.48)'; ctx.font = `600 22px ${FONT}`; ctx.fillText('WALLPAPERHUB', 540, 1850); }
  if (!clean) drawSelection(mode, now);
  if (heroCtx && !opts.noHero) { try { heroCtx.drawImage(canvas, 0, 0, heroCanvas.width, heroCanvas.height); } catch (_e) { /* ignore */ } }
}
function drawSelection(mode, now) {
  if (!ui.sel || editor.hidden) return;
  const t = activeTargets(mode, now).find(x => x.id === ui.sel); if (!t) return;
  ctx.save(); ctx.setLineDash([18, 12]); ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(255,255,255,.92)'; ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = 8; rr(ctx, t.x, t.y, t.w, t.h, 26); ctx.stroke(); ctx.restore();
  if (ui.guide) { ctx.save(); ctx.strokeStyle = 'rgba(120,255,220,.95)'; ctx.lineWidth = 3; ctx.setLineDash([10, 10]); ctx.beginPath(); ctx.moveTo(540, 0); ctx.lineTo(540, H); ctx.stroke(); ctx.restore(); }
}

/* ---------- history, session ---------- */
const hist = { stack: [], i: -1, timer: 0, lock: false };
function histSnap() { const c = designConfig(); delete c.tool; delete c.screenMode; return JSON.stringify(c); }
function pushHist(force) {
  if (hist.lock) return; clearTimeout(hist.timer);
  const snap = histSnap(), last = hist.stack[hist.i];
  if (!force && last && last.cfg === snap && last.bg.image === bg.image) return updateHistButtons();
  hist.stack = hist.stack.slice(0, hist.i + 1); hist.stack.push({ cfg: snap, bg: { ...bg } });
  if (hist.stack.length > 60) hist.stack.shift(); hist.i = hist.stack.length - 1; updateHistButtons();
}
function scheduleHist() { clearTimeout(hist.timer); hist.timer = setTimeout(() => pushHist(), 420); }
function updateHistButtons() { const u = $('#undoBtn'), r = $('#redoBtn'); if (u) u.disabled = hist.i <= 0; if (r) r.disabled = hist.i >= hist.stack.length - 1; }
function restoreHist(i) {
  const h = hist.stack[i]; if (!h) return; hist.lock = true;
  try { const keep = { tool: d.tool, screenMode: d.screenMode }; d = { ...defaults(), ...sanitize(JSON.parse(h.cfg)), ...keep }; Object.assign(bg, h.bg); hist.i = i; syncUI(); render(); saveSession(); }
  finally { hist.lock = false; updateHistButtons(); }
}
let sessionTimer = 0;
function saveSession() { clearTimeout(sessionTimer); sessionTimer = setTimeout(() => { try { localStorage.setItem(SESSION_KEY, JSON.stringify({ t: Date.now(), cfg: designConfig() })); } catch (_e) { /* storage unavailable */ } }, 700); }
function readSession() { try { const s = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null'); if (s && s.cfg && Date.now() - s.t < 30 * 864e5) return s; } catch (_e) { /* ignore */ } return null; }

/* ---------- config ---------- */
function designConfig() {
  return { format: 'wallpaperhub-theme', version: 3, tool: d.tool, palette: d.palette, preset: d.preset, title: d.title || 'تصميم جديد', subtitle: d.subtitle, glow: d.glow, dim: d.dim, bgBlur: d.bgBlur, bgSaturation: d.bgSaturation, clock: d.clock, clockStyle: d.clockStyle, clockFormat: d.clockFormat, clockSize: d.clockSize, clockColor: d.clockColor, showDate: d.showDate, showStatusBar: d.showStatusBar, screenMode: d.screenMode, iconShape: d.iconShape, iconScale: d.iconScale, showIconLabels: d.showIconLabels, apps: selectedApps().map(appSpec), dockApps: dockApps().map(appSpec), widgets: d.widgets.slice(0, 6), widgetShape: d.widgetShape, widgetStyle: d.widgetStyle || 'glass', widgetScale: d.widgetScale, widgetCity: d.widgetCity, widgetNote: d.widgetNote, clockX: d.clockX, clockY: d.clockY, appsX: d.appsX, appsY: d.appsY, subtitleX: d.subtitleX, subtitleY: d.subtitleY, backgroundUrl: bg.url || null, maker3d: (window.WHMaker3D && window.WHMaker3D.getConfig()) || d.maker3d || null, customPalette: d.palette === 'custom' ? d.customPalette : null };
}
const defaultConfigKey = (() => { const c = designConfig(); delete c.tool; delete c.screenMode; return JSON.stringify(c); })();
function hasCurrentWork() { if (bg.image || bg.file || S.savedDraftId || S.publishedId) return true; const c = designConfig(); delete c.tool; delete c.screenMode; return JSON.stringify(c) !== defaultConfigKey; }
function sanitize(c, title) {
  c = c || {}; const o = {};
  const cp = c.customPalette && ['a', 'b', 'c', 'accent', 'light'].every(k => HEX.test(String(c.customPalette[k] || ''))) ? Object.fromEntries(['a', 'b', 'c', 'accent', 'light'].map(k => [k, String(c.customPalette[k]).toLowerCase()])) : null;
  o.customPalette = cp;
  o.tool = toolLabels[c.tool] ? c.tool : 'theme';
  o.palette = palettes[c.palette] ? c.palette : (c.palette === 'custom' && cp ? 'custom' : 'violet');
  o.preset = presets.includes(c.preset) ? c.preset : 'aurora';
  o.title = String(title || c.title || 'تصميم محفوظ').slice(0, 60);
  o.subtitle = String(c.subtitle ?? '').slice(0, 48);
  o.glow = clamp(Number(c.glow ?? 65), 0, 100); o.dim = clamp(Number(c.dim ?? 0), 0, 70);
  o.bgBlur = clamp(Number(c.bgBlur ?? 0), 0, 100); o.bgSaturation = clamp(Number(c.bgSaturation ?? 100), 0, 200);
  o.clock = c.clock !== false; o.clockStyle = c.clockStyle === 'analog' ? 'analog' : 'digital'; o.clockFormat = c.clockFormat === '12' ? '12' : '24';
  o.clockSize = clamp(Number(c.clockSize) || 100, 70, 150); o.clockColor = ['auto', 'white', 'dark', 'gold'].includes(c.clockColor) ? c.clockColor : 'auto';
  o.showDate = c.showDate !== false; o.showStatusBar = c.showStatusBar !== false;
  o.screenMode = ['lock', 'home', 'wallpaper'].includes(c.screenMode) ? c.screenMode : (['icons', 'theme', 'widget'].includes(o.tool) ? 'home' : 'lock');
  o.iconShape = ['rounded', 'circle', 'square'].includes(c.iconShape) ? c.iconShape : 'rounded'; o.iconScale = clamp(Number(c.iconScale) || 90, 75, 125); o.showIconLabels = c.showIconLabels !== false;
  o.apps = Array.isArray(c.apps) ? [...new Set(c.apps.map(a => typeof a === 'string' ? a : a && a.key).filter(k => appByKey[k]))].slice(0, 12) : DEFAULT_APPS.slice();
  if (!o.apps.length) o.apps = DEFAULT_APPS.slice();
  o.dockApps = Array.isArray(c.dockApps) ? [...new Set(c.dockApps.map(a => typeof a === 'string' ? a : a && a.key).filter(k => appByKey[k]))].slice(0, 4) : DEFAULT_DOCK.slice();
  o.widgets = Array.isArray(c.widgets) ? [...new Set(c.widgets.filter(id => widgetIds.has(id)))].slice(0, 6) : (o.tool === 'widget' ? ['chrome', 'weather', 'calendar'] : []);
  o.widgetShape = ['rounded', 'square', 'glass'].includes(c.widgetShape) ? c.widgetShape : 'rounded'; o.widgetStyle = ['glass','dark','light','neon','color'].includes(c.widgetStyle) ? c.widgetStyle : 'glass'; o.widgetScale = clamp(Number(c.widgetScale) || 100, 80, 120);
  o.maker3d = c.maker3d && typeof c.maker3d.shape === 'string' ? c.maker3d : null;
  o.widgetCity = widgetCities[c.widgetCity] ? c.widgetCity : 'casablanca'; o.widgetNote = String(c.widgetNote || '').slice(0, 80);
  const num = (v, dflt) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : dflt);
  o.clockX = num(c.clockX, 540); o.clockY = num(c.clockY, 400); o.appsX = num(c.appsX, 540); o.appsY = num(c.appsY, 600); o.subtitleX = num(c.subtitleX, 540); o.subtitleY = num(c.subtitleY, 1560);
  // Older designs kept the previous untouched defaults, which made the caption overlap the last icon row.
  if (o.appsY === 1050 || o.appsY === 980) o.appsY = 600; if (o.subtitleY === 1740 || o.subtitleY === 1760) o.subtitleY = 1560;
  return o;
}
function dataForSave(visibility, imageUrl = null, themeUrl = null, extra = {}) {
  const cleanWallpaperUrl = extra.cleanWallpaperUrl || extra.wallpaperUrl || null;
  const payload = { user_id: S.user.id, title: d.title || 'تصميم جديد', category: d.tool, visibility, config: { ...designConfig(), themeUrl: themeUrl || null, cleanWallpaperUrl }, image_url: imageUrl, updated_at: new Date().toISOString() };
  if (cleanWallpaperUrl) payload.wallpaper_url = cleanWallpaperUrl;
  return payload;
}

/* ---------- UI sync ---------- */
function commit(o = {}) { scheduleRender(); if (o.hist !== false) scheduleHist(); saveSession(); }
function syncUI() {
  const set = (id, v) => { const n = $('#' + id); if (n) n.value = String(v); };
  const chk = (id, v) => { const n = $('#' + id); if (n) n.checked = !!v; };
  const out = (id, v) => { const n = $('#' + id); if (n) n.textContent = v; };
  set('designTitle', d.title); set('designSubtitle', d.subtitle); set('glowStrength', d.glow); out('glowValue', d.glow + '%'); set('dimStrength', d.dim); out('dimValue', d.dim + '%'); set('bgBlur', d.bgBlur); out('bgBlurValue', d.bgBlur + '%'); set('bgSaturation', d.bgSaturation); out('bgSaturationValue', d.bgSaturation + '%');
  { const p0 = pal(); set('customColorA', p0.a); set('customColorB', p0.b); set('customColorC', p0.c); }
  chk('showClock', d.clock); set('clockSize', d.clockSize); out('clockSizeValue', d.clockSize + '%'); chk('showDate', d.showDate); chk('showStatusBar', d.showStatusBar);
  set('iconScale', d.iconScale); out('iconScaleValue', d.iconScale + '%'); chk('showIconLabels', d.showIconLabels);
  set('widgetScale', d.widgetScale); out('widgetScaleValue', d.widgetScale + '%'); set('widgetCity', d.widgetCity); set('widgetNote', d.widgetNote);
  $$('[data-seg]').forEach(seg => { const key = seg.dataset.seg; $$('button[data-val]', seg).forEach(b => { const on = b.dataset.val === String(d[key]); b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', String(on)); }); });
  $$('#clockColorDots button').forEach(b => { const on = b.dataset.val === d.clockColor; b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', String(on)); });
  $$('#nudgeTarget button').forEach(b => { const on = b.dataset.val === ui.nudge; b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', String(on)); });
  $$('#screenModeSwitch button').forEach(b => { const on = b.dataset.screenMode === d.screenMode; b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', String(on)); });
  $$('#paletteRow button').forEach(b => { const on = b.dataset.palette === d.palette; b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', String(on)); if (b.dataset.palette === 'custom') { b.hidden = !d.customPalette; if (d.customPalette) b.style.setProperty('--g', `linear-gradient(135deg,${d.customPalette.a},${d.customPalette.b},${d.customPalette.c})`); } });
  $$('#presetGrid button').forEach(b => { const on = b.dataset.preset === d.preset; b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', String(on)); });
  syncWidgetUI(); syncAppUI();
  const has = !!bg.image;
  const rm = $('#removeBackgroundImage'); if (rm) rm.hidden = !has; const ex = $('#extractPalette'); if (ex) ex.disabled = !has;
  const df = $('#dimField'); if (df) df.hidden = !has;
  const bf = $('#blurField'); if (bf) bf.hidden = !has; const sf = $('#satField'); if (sf) sf.hidden = !has;
  const st = $('#backgroundImageStatus'); if (st) st.textContent = has ? (bg.file ? 'صورة محلية — تُرفع تلقائياً عند الحفظ أو النشر' : 'صورة التصميم جاهزة للتعديل') : 'JPG · PNG · WEBP · AVIF — حتى 15MB';
  const fr = $('#phoneFrame'); if (fr) fr.dataset.frame = ['notch', 'punch', 'plain'][ui.frame % 3];
  updateHistButtons();
}
function syncWidgetUI() {
  $$('#widgetCatalog .sx-wchip').forEach(b => { const on = d.widgets.includes(b.dataset.widget); b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', String(on)); const s = $('svg', b); if (s) setIco(s, on ? 'check' : 'plus'); });
  const c = $('#widgetCount'); if (c) c.textContent = d.widgets.length + ' / 6';
  const nf = $('#noteField'); if (nf) nf.hidden = !d.widgets.includes('notes');
}
function buildLists() {
  const row = $('#paletteRow'); row.replaceChildren();
  [...Object.keys(palettes), 'custom'].forEach(k => { const b = el('button'); b.type = 'button'; b.dataset.palette = k; b.title = paletteLabels[k]; b.setAttribute('aria-label', 'لوحة ' + paletteLabels[k]); const p = palettes[k] || { a: '#222', b: '#555', c: '#999' }; b.style.setProperty('--g', `linear-gradient(135deg,${p.a},${p.b},${p.c})`); b.append(el('i'), el('span', '', paletteLabels[k])); if (k === 'custom') b.hidden = true; row.appendChild(b); });
  const pg = $('#presetGrid'); pg.replaceChildren();
  presets.forEach(k => { const b = el('button', 'sx-preset'); b.type = 'button'; b.dataset.preset = k; const p = pal(); b.style.setProperty('--g', `linear-gradient(150deg,${p.a},${p.b},${p.c})`); b.style.setProperty('--p', presetThumb[k]); b.appendChild(el('span', '', presetLabels[k])); pg.appendChild(b); });
  buildLooks();
  const wc = $('#widgetCatalog'); wc.replaceChildren();
  widgetCatalog.forEach(w => { const b = el('button', 'sx-wchip'); b.type = 'button'; b.dataset.widget = w.id; b.title = w.name + ' · ' + w.hint; const ic = widgetIcons[w.id] || ['✦','#7c3aed']; const tile = el('span', 'sx-wico', ic[0]); tile.style.background = `linear-gradient(145deg,${ic[1]},${ic[1]}bb)`; const badge = el('span', 'sx-wbadge'); badge.appendChild(ico('plus')); b.append(tile, el('small', '', w.name), badge); wc.appendChild(b); });
}
const looksState = { mode: '', shown: 11, loading: false, observer: null, timer: 0 };
const LOOKS_FIRST = 11, LOOKS_BATCH = 22;
function lookCard(l, mode) {
  const p = l.customPalette || palettes[l.palette] || palettes.violet;
  const b = el('button', 'sx-look'); b.type = 'button'; b.dataset.look = l.id;
  const phone = el('span', 'sx-look-phone');
  phone.style.background = (presetThumb[l.preset] ? presetThumb[l.preset] + ',' : '') + `linear-gradient(165deg,${p.a},${p.b} 55%,${p.c})`;
  phone.appendChild(el('i', 'sx-look-notch'));
  phone.appendChild(el('span', 'sx-look-clock', l.clockStyle === 'analog' ? '◷' : '20:52'));
  if (l.subtitle) phone.appendChild(el('span', 'sx-look-sub', l.subtitle));
  (l.widgets || []).slice(0, 3).forEach(id => { const w = widgetById[id]; if (!w) return; const ic = widgetIcons[id] || ['✦','#7c3aed']; const pill = el('span', 'sx-look-widget'); const dot = el('i', '', ic[0]); dot.style.background = ic[1]; pill.append(dot, el('em', '', w.name)); phone.appendChild(pill); });
  if (mode === 'home') {
    const grid = el('span', 'sx-look-apps');
    (l.apps || DEFAULT_APPS).slice(0, 9).forEach(k => { const a = appByKey[k]; if (!a) return; const tile = el('i', '', a.symbol); tile.style.background = `linear-gradient(145deg,${a.color},${a.color}bb)`; if (l.iconShape === 'circle') tile.style.borderRadius = '50%'; else if (l.iconShape === 'square') tile.style.borderRadius = '3px'; grid.appendChild(tile); });
    phone.appendChild(grid);
    const dock = el('span', 'sx-look-dock');
    (l.dockApps || DEFAULT_DOCK).slice(0, 4).forEach(k => { const a = appByKey[k]; if (!a) return; const tile = el('i', '', a.symbol); tile.style.background = a.color; dock.appendChild(tile); });
    phone.appendChild(dock);
  }
  const meta = el('span', 'sx-look-meta'); meta.append(el('b', '', l.name), el('small', '', l.sub));
  b.append(phone, meta);
  return b;
}
function looksStatusEl(lg) {
  let st = $('#looksStatus');
  if (!st) {
    st = el('div', 'sx-looks-status'); st.id = 'looksStatus'; st.setAttribute('aria-live', 'polite');
    const sentinel = el('div', 'sx-looks-sentinel'); sentinel.id = 'looksSentinel';
    lg.after(st, sentinel);
  }
  return st;
}
function updateLooksStatus(total) {
  const st = $('#looksStatus'); if (!st) return;
  if (looksState.loading) st.innerHTML = '<span class="sx-looks-spinner" aria-hidden="true"></span> جاري التحميل…';
  else if (looksState.shown < total) st.textContent = 'عرض ' + looksState.shown + ' من ' + total + ' قالباً — اسحب للأسفل لعرض المزيد';
  else st.textContent = 'تم عرض جميع القوالب (' + total + ')';
}
function loadMoreLooks() {
  const lg = $('#looksGrid'); if (!lg || looksState.loading) return;
  const mode = looksState.mode, list = looks.filter(l => (l.mode || 'home') === mode);
  if (looksState.shown >= list.length) return updateLooksStatus(list.length);
  looksState.loading = true; updateLooksStatus(list.length);
  clearTimeout(looksState.timer);
  looksState.timer = setTimeout(() => {
    if (looksState.mode !== mode) { looksState.loading = false; return; }
    const next = list.slice(looksState.shown, looksState.shown + LOOKS_BATCH);
    const frag = document.createDocumentFragment();
    next.forEach(l => frag.appendChild(lookCard(l, mode)));
    lg.appendChild(frag);
    looksState.shown += next.length;
    looksState.loading = false;
    updateLooksStatus(list.length);
    // If the sentinel is still in view (fast scroll / tall screen), keep loading.
    const sentinel = $('#looksSentinel'), panel = $('#toolPanel');
    if (sentinel && panel && looksState.shown < list.length) {
      const sr = sentinel.getBoundingClientRect(), pr = panel.getBoundingClientRect();
      if (sr.top < pr.bottom + 260) loadMoreLooks();
    }
  }, 450);
}
function buildLooks(reset) {
  const lg = $('#looksGrid'); if (!lg) return;
  const mode = d.screenMode === 'lock' ? 'lock' : 'home';
  if (reset || looksState.mode !== mode) { looksState.mode = mode; looksState.shown = LOOKS_FIRST; looksState.loading = false; clearTimeout(looksState.timer); }
  const title = $('#looksTitle');
  if (title) title.textContent = (mode === 'lock' ? 'قوالب شاشة القفل' : 'قوالب الشاشة الرئيسية') + ' (100)';
  const list = looks.filter(l => (l.mode || 'home') === mode);
  lg.replaceChildren();
  const frag = document.createDocumentFragment();
  list.slice(0, looksState.shown).forEach(l => frag.appendChild(lookCard(l, mode)));
  lg.appendChild(frag);
  looksStatusEl(lg);
  updateLooksStatus(list.length);
  if (looksState.observer) looksState.observer.disconnect();
  const sentinel = $('#looksSentinel');
  if (sentinel && 'IntersectionObserver' in window) {
    looksState.observer = new IntersectionObserver(entries => {
      if (entries.some(e => e.isIntersecting)) loadMoreLooks();
    }, { root: $('#toolPanel') || null, rootMargin: '260px' });
    looksState.observer.observe(sentinel);
  }
}
function refreshPresetThumbs() { const p = pal(); $$('#presetGrid .sx-preset').forEach(b => b.style.setProperty('--g', `linear-gradient(150deg,${p.a},${p.b},${p.c})`)); }

/* ---------- ready wallpapers from the site (100, refreshed per الخلفية tap) ---------- */
const readyBgState = { items: [], shown: 0, loading: false, fetching: false, observer: null, timer: 0, token: 0, selectedId: '' };
const READY_TOTAL = 6;
const readyCategoryLabels = { nature:'طبيعة', cars:'سيارات', anime:'أنمي', city:'مدن', space:'فضاء', minimal:'بسيط', games:'ألعاب', ai:'ذكاء اصطناعي', amoled:'أموليد', animals:'حيوانات', dark:'داكن', '4k':'4K', sports:'رياضة', snow:'ثلج', aurora:'شفق', cyberpunk:'سايبربانك', gradients:'تدرجات', neon:'نيون', abstract:'تجريدي', colors:'ألوان', 'deep-space':'فضاء عميق', architecture:'عمارة', religious:'ديني', rain:'مطر' };
function shuffleArr(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function readyStatusEl(grid) {
  let st = $('#readyBgStatus');
  if (!st) {
    st = el('div', 'sx-looks-status'); st.id = 'readyBgStatus'; st.setAttribute('aria-live', 'polite');
    const sentinel = el('div', 'sx-looks-sentinel'); sentinel.id = 'readyBgSentinel';
    grid.after(st, sentinel);
  }
  return st;
}
function updateReadyStatus() {
  const st = $('#readyBgStatus'); if (!st) return;
  if (readyBgState.fetching) st.innerHTML = '<span class="sx-looks-spinner" aria-hidden="true"></span> جاري التحميل…';
  else if (!readyBgState.items.length) st.textContent = 'تعذر تحميل الخلفيات — اضغط «الخلفية» مرة أخرى';
  else st.textContent = '';
}
function readyCard(w) {
  const b = el('button', 'sx-ready-card'); b.type = 'button'; b.dataset.readyBg = String(w.id);
  b.title = w.title || 'خلفية من الموقع'; b.setAttribute('aria-label', 'تطبيق خلفية: ' + (w.title || w.category || ''));
  if (String(w.id) === readyBgState.selectedId) b.classList.add('is-on');
  const img = document.createElement('img');
  img.loading = 'eager'; img.decoding = 'async'; img.fetchPriority = 'high'; img.alt = '';
  img.src = w.thumbnail || w.image;
  img.onerror = () => { if (!img.dataset.fb) { img.dataset.fb = '1'; img.src = '/api/museum-thumb?id=' + encodeURIComponent(w.id); } else { b.remove(); } };
  const label = readyCategoryLabels[w.category] || w.category || 'خلفية';
  b.append(img, el('span', '', label));
  return b;
}
function renderReadyBatch(count) {
  const grid = $('#readyBgGrid'); if (!grid) return;
  const next = readyBgState.items.slice(readyBgState.shown, readyBgState.shown + count);
  const frag = document.createDocumentFragment();
  next.forEach(w => frag.appendChild(readyCard(w)));
  grid.appendChild(frag);
  readyBgState.shown += next.length;
  updateReadyStatus();
}
async function refreshReadyBackgrounds() {
  const grid = $('#readyBgGrid'); if (!grid) return;
  const token = ++readyBgState.token;
  readyBgState.fetching = true; readyBgState.loading = false; readyBgState.shown = 0; readyBgState.items = [];
  grid.replaceChildren(); readyStatusEl(grid); updateReadyStatus();
  try {
    // One small random page -> 6 varied wallpapers, fast, new set each tap.
    const offset = Math.floor(Math.random() * 650);
    const pages = [await fetch('/api/wallpapers?limit=40&offset=' + offset, { headers: { Accept: 'application/json' } })
      .then(r => { if (!r.ok) throw new Error('api'); return r.json(); }).catch(() => [])];
    if (token !== readyBgState.token) return;
    const seen = new Set(), byCat = new Map();
    pages.flat().forEach(w => {
      if (!w || w.type === 'video' || !(w.thumbnail || w.image) || seen.has(String(w.id))) return;
      seen.add(String(w.id));
      const cat = w.category || 'other';
      if (!byCat.has(cat)) byCat.set(cat, []);
      byCat.get(cat).push(w);
    });
    byCat.forEach(list => shuffleArr(list));
    const cats = shuffleArr([...byCat.keys()]);
    const picked = [];
    let round = 0;
    while (picked.length < READY_TOTAL) {
      let added = false;
      for (const cat of cats) {
        const w = byCat.get(cat)[round];
        if (w) { picked.push(w); added = true; if (picked.length >= READY_TOTAL) break; }
      }
      if (!added) break;
      round++;
    }
    readyBgState.items = shuffleArr(picked).slice(0, READY_TOTAL);
  } catch (_e) { readyBgState.items = []; }
  if (token !== readyBgState.token) return;
  readyBgState.fetching = false;
  readyBgState.items.forEach(w => { const pre = new Image(); pre.src = w.thumbnail || w.image; });
  renderReadyBatch(READY_TOTAL);
  updateReadyStatus();
}
async function applyReadyBackground(w) {
  if (!w) return;
  readyBgState.selectedId = String(w.id);
  $$('#readyBgGrid .sx-ready-card').forEach(b => b.classList.toggle('is-on', b.dataset.readyBg === readyBgState.selectedId));
  toast('جاري تطبيق الخلفية…');
  // Full image first (CORS-safe hosts / same-origin); fall back to the site thumb proxy (same-origin, never taints canvas).
  const proxy = location.origin + '/api/museum-thumb?id=' + encodeURIComponent(w.id);
  let im = null, usedUrl = '';
  for (const src of [w.image, proxy, w.thumbnail]) {
    if (!src) continue;
    try { im = await loadImage(src, true); usedUrl = src; break; } catch (_e) { /* try next */ }
  }
  if (!im) { toast('تعذر تحميل هذه الخلفية، جرّب أخرى'); return; }
  if (bg.objectUrl) URL.revokeObjectURL(bg.objectUrl);
  Object.assign(bg, { image: im, url: usedUrl, file: null, objectUrl: '' });
  d.preset = 'none';
  S.shareImageUrl = S.shareThemeUrl = null; S.shareSaved = false;
  syncUI(); render(); pushHist(true); saveSession();
  toast('تم تطبيق الخلفية على التيم');
}


/* ---------- tabs & editor shell ---------- */
function setTab(tab, o = {}) {
  if (!TABS[tab]) tab = 'look'; ui.tab = tab;
  $$('#toolRail button').forEach(b => { const on = b.dataset.tab === tab; b.classList.toggle('is-on', on); b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; });
  $$('#toolPanel .sx-pane').forEach(p => { p.hidden = p.dataset.pane !== tab; });
  const m = TABS[tab]; if (m.tool) d.tool = m.tool; if (m.mode && !o.keepMode) d.screenMode = m.mode; if (tab === 'look') buildLooks(true); if (tab === 'bg') refreshReadyBackgrounds();
  $('#edBody').classList.remove('is-collapsed'); $('#toolPanel').scrollTop = 0;
  const cur = $('#toolRail .is-on'); if (cur && !editor.hidden && cur.scrollIntoView) { try { cur.scrollIntoView({ block: 'nearest', inline: 'center' }); } catch (_e) { /* ignore */ } }
  syncUI(); render(); saveSession();
}
function openEditor(tab, o = {}) {
  editor.hidden = false; document.documentElement.classList.add('sx-lock'); document.body.classList.add('sx-editing');
  const app = $('#sxApp'); if (app) { app.inert = true; app.setAttribute('aria-hidden', 'true'); }
  setTab(tab || ui.tab, o);
  if (!o.noPush && !ui.pushed) { try { history.pushState({ sx: 1 }, '', '#design'); ui.pushed = true; } catch (_e) { /* ignore */ } }
  setTimeout(() => { const b = $('#edClose'); if (b) b.focus({ preventScroll: true }); }, 30);
}
function closeEditor(fromPop) {
  if (editor.hidden) return; editor.hidden = true; document.documentElement.classList.remove('sx-lock'); document.body.classList.remove('sx-editing');
  const app = $('#sxApp'); if (app) { app.inert = false; app.removeAttribute('aria-hidden'); }
  if (ui.pushed && !fromPop) { ui.pushed = false; history.back(); } else { ui.pushed = false; if (!fromPop && /#(design|studioEditor)/.test(location.hash)) history.replaceState(null, '', location.pathname + location.search); }
  render();
}
function setMode(mode) { d.screenMode = mode; ui.sel = null; buildLooks(true); syncUI(); render(); saveSession(); }

/* ---------- background image ---------- */
function loadImage(src, cors) { return new Promise((res, rej) => { const im = new Image(); if (cors) im.crossOrigin = 'anonymous'; im.onload = () => res(im); im.onerror = () => rej(new Error('تعذر تحميل الصورة')); im.src = src; }); }
function setLocalBackground(file) {
  if (!file) return Promise.resolve(false);
  if (!['image/jpeg', 'image/png', 'image/webp', 'image/avif'].includes(file.type)) { toast('اختر صورة JPG أو PNG أو WEBP أو AVIF'); return Promise.resolve(false); }
  if (file.size > 15 * 1024 * 1024) { toast('حجم الصورة يجب ألا يتجاوز 15MB'); return Promise.resolve(false); }
  const seq = ++bgSeq, url = URL.createObjectURL(file);
  bgPending = (async () => {
    try {
      const im = await loadImage(url, false);
      if (seq !== bgSeq) { URL.revokeObjectURL(url); return false; } // superseded/cleared while loading
      if (bg.objectUrl) URL.revokeObjectURL(bg.objectUrl);
      Object.assign(bg, { image: im, url: '', file, objectUrl: url });
      resetShareState(); S.shareConfigKey = null; syncUI(); render(); pushHist(true); saveSession();
      toast('تمت إضافة صورتك — يمكنك الآن تعديل الألوان فوقها');
      return true;
    } catch (_e) { URL.revokeObjectURL(url); if (seq === bgSeq) toast('تعذر قراءة هذه الصورة، جرّب ملفاً آخر'); return false; }
    finally { if (seq === bgSeq) bgPending = null; }
  })();
  return bgPending;
}
function setRemoteBackground(url) {
  if (!url) { clearBackground(); return Promise.resolve(false); }
  const seq = ++bgSeq;
  bgPending = (async () => {
    try {
      const im = await loadImage(url, true);
      if (seq !== bgSeq) return false;
      if (bg.objectUrl) URL.revokeObjectURL(bg.objectUrl);
      Object.assign(bg, { image: im, url, file: null, objectUrl: '' });
      return true;
    } catch (_e) { if (seq === bgSeq) { clearBackground(); toast('تعذر تحميل صورة الخلفية المحفوظة مع هذا الثيم'); } return false; }
    finally { if (seq === bgSeq) bgPending = null; }
  })();
  return bgPending;
}
function clearBackground() { bgSeq++; bgPending = null; if (bg.objectUrl) URL.revokeObjectURL(bg.objectUrl); Object.assign(bg, { image: null, url: '', file: null, objectUrl: '' }); }
async function ensureRemoteBackground() {
  if (bgPending) await bgPending; // never publish/save before the chosen background actually loaded
  if (!bg.file) return; if (!S.user || !S.client) throw new Error('سجّل الدخول لحفظ صورتك مع التصميم');
  const ext = (bg.file.name.split('.').pop() || 'jpg').replace(/[^a-z0-9]/gi, '').slice(0, 8) || 'jpg';
  bg.url = await uploadShareFile(bg.file, `studio-background-${Date.now()}.${ext}`, 'صورة الخلفية'); bg.file = null;
}
function paletteFromImage(img) {
  const s = 56, c = document.createElement('canvas'); c.width = c.height = s; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, s, s);
  const px = x.getImageData(0, 0, s, s).data, list = [];
  for (let i = 0; i < px.length; i += 4) if (px[i + 3] > 200) list.push([px[i], px[i + 1], px[i + 2], px[i] * .299 + px[i + 1] * .587 + px[i + 2] * .114]);
  if (list.length < 20) return null; list.sort((p, q) => p[3] - q[3]);
  const avg = (a, b) => { const sl = list.slice(Math.floor(list.length * a), Math.max(Math.floor(list.length * a) + 1, Math.floor(list.length * b))); const n = sl.length; return rgbHex(sl.reduce((t, v) => t + v[0], 0) / n, sl.reduce((t, v) => t + v[1], 0) / n, sl.reduce((t, v) => t + v[2], 0) / n); };
  let a = avg(0, .3), b = avg(.3, .72), cc = avg(.72, 1);
  a = mix(boost(a, 1.1, -.04), '#0b0818', .32); b = boost(b, 1.35, 0); cc = boost(cc, 1.3, .08);
  return { a, b, c: cc, accent: mix(cc, '#ffffff', .45), light: mix(cc, '#ffffff', .88) };
}

/* ---------- looks / surprise ---------- */
function applyLook(l) {
  clearBackground();
  Object.assign(d, { palette: l.customPalette ? 'custom' : l.palette, customPalette: l.customPalette || null, preset: l.preset, glow: l.glow, clockStyle: l.clockStyle, clockColor: l.clockColor, clockSize: l.clockSize || 100, iconShape: l.iconShape, widgets: l.widgets.slice(), widgetShape: l.widgetShape, widgetStyle: l.widgetStyle || 'glass', subtitle: l.subtitle, clock: true, screenMode: l.mode || d.screenMode });
  if (l.apps) d.apps = l.apps.slice();
  if (l.dockApps) d.dockApps = l.dockApps.slice();
  syncAppUI(); buildLooks();
  syncUI(); refreshPresetThumbs(); commit(); toast('تم تطبيق قالب «' + l.name + '»'); if (d.widgets.includes('weather')) refreshWeather(true);
}
function surprise() {
  const pick = a => a[Math.floor(Math.random() * a.length)], keys = Object.keys(palettes); if (d.customPalette) keys.push('custom');
  d.palette = pick(keys); d.preset = pick(presets); d.glow = 40 + Math.floor(Math.random() * 55); d.clockStyle = Math.random() < .25 ? 'analog' : 'digital'; d.clockColor = pick(['auto', 'white', 'white', 'gold']);
  d.iconShape = pick(['rounded', 'circle', 'square']); d.widgetShape = pick(['rounded', 'square', 'glass']);
  d.widgets = widgetCatalog.map(w => w.id).filter(id => id !== 'chrome' || Math.random() < .35).sort(() => Math.random() - .5).slice(0, 3 + Math.floor(Math.random() * 2));
  syncUI(); refreshPresetThumbs(); commit(); toast('مزيج جديد — إن أعجبك احفظه، وإلا اضغط مرة أخرى'); if (d.widgets.includes('weather')) refreshWeather(true);
}

/* ---------- weather / battery ---------- */
async function refreshWeather(silent) {
  if (!d.widgets.includes('weather')) return; const btn = $('#refreshWeather'); if (btn) btn.disabled = true;
  try {
    const city = widgetCities[d.widgetCity] || widgetCities.casablanca, ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 9000);
    const params = new URLSearchParams({ latitude: String(city.lat), longitude: String(city.lon), current: 'temperature_2m,weather_code', timezone: 'auto' });
    let res; try { res = await fetch('https://api.open-meteo.com/v1/forecast?' + params, { signal: ctl.signal }); } finally { clearTimeout(t); }
    if (!res.ok) throw new Error('weather'); const data = await res.json();
    S.weather = { city: city.name, temperature: data.current.temperature_2m, code: data.current.weather_code }; render();
  } catch (_e) { if (!silent) toast('تعذر تحديث الطقس حالياً'); } finally { if (btn) btn.disabled = false; }
}
function initBattery() { if (navigator.getBattery) navigator.getBattery().then(b => { const u = () => { S.battery = { level: b.level, charging: b.charging }; scheduleRender(); }; u(); b.addEventListener('levelchange', u); b.addEventListener('chargingchange', u); }).catch(() => {}); }
function toggleWidget(id) {
  if (!widgetIds.has(id)) return; const i = d.widgets.indexOf(id);
  if (i >= 0) d.widgets.splice(i, 1); else if (d.widgets.length < 6) d.widgets.push(id); else return toast('يمكنك اختيار ستة ودجات كحد أقصى');
  syncWidgetUI(); commit(); if (id === 'weather' && d.widgets.includes('weather')) refreshWeather(); if (id === 'notes' && d.widgets.includes('notes')) setTimeout(() => { const n = $('#widgetNote'); if (n && !n.closest('[hidden]')) n.focus({ preventScroll: true }); }, 60);
}

/* ---------- pointer interaction on the phone ---------- */
function cpoint(e) { const r = canvas.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width * W, y: (e.clientY - r.top) / r.height * H }; }
function hitTarget(pt) { const ts = activeTargets(d.screenMode, new Date()); for (let i = ts.length - 1; i >= 0; i--) { const t = ts[i]; if (pt.x >= t.x && pt.x <= t.x + t.w && pt.y >= t.y && pt.y <= t.y + t.h) return t.id; } return null; }
function anchorOf(id) { return id === 'clock' ? ['clockX', 'clockY'] : id === 'apps' ? ['appsX', 'appsY'] : ['subtitleX', 'subtitleY']; }
function onDown(e) {
  if (e.button > 0) return; const pt = cpoint(e), id = hitTarget(pt);
  ui.drag = { id, start: pt, moved: false, widget: id ? null : S.widgetRects.find(r => pt.x >= r.x && pt.x <= r.x + r.w && pt.y >= r.y && pt.y <= r.y + r.h) || null };
  if (id) { const [kx, ky] = anchorOf(id); ui.drag.ox = pt.x - d[kx]; ui.drag.oy = pt.y - d[ky]; ui.sel = id; ui.nudge = id; try { canvas.setPointerCapture(e.pointerId); } catch (_e) { /* ignore */ } canvas.style.cursor = 'grabbing'; e.preventDefault(); } else ui.sel = null;
  render();
}
function onMove(e) {
  if (window.__draggingApp) return;
  const pt = cpoint(e), dr = ui.drag;
  if (!dr || !dr.id) { if (!dr) canvas.style.cursor = hitTarget(pt) ? 'grab' : 'default'; return; }
  if (!dr.moved && Math.hypot(pt.x - dr.start.x, pt.y - dr.start.y) < 8) return; dr.moved = true;
  const [kx, ky] = anchorOf(dr.id); d[kx] = pt.x - dr.ox; d[ky] = pt.y - dr.oy; clampTarget(dr.id);
  ui.guide = false; if (Math.abs(d[kx] - 540) < 14) { d[kx] = 540; ui.guide = true; }
  scheduleRender();
}
function onUp(e) {
  const dr = ui.drag; ui.drag = null; ui.guide = false; canvas.style.cursor = 'default'; if (!dr) return;
  if (dr.id && dr.moved) { commit(); syncUI(); return; }
  if (e && e.type === 'pointercancel') { render(); syncUI(); return; }
  if (!dr.id && dr.widget && d.screenMode === 'home') { if (dr.widget.id === 'weather') { setTab('widgets', { keepMode: true }); refreshWeather(); } else if (dr.widget.id === 'notes') { setTab('widgets', { keepMode: true }); setTimeout(() => { const n = $('#widgetNote'); if (n) n.focus(); }, 80); } else setTab('widgets', { keepMode: true }); return; }
  render(); syncUI();
}
function nudge(dx, dy) { const id = ui.nudge, [kx, ky] = anchorOf(id), step = 12; if (id === 'clock' && d.screenMode !== 'lock') setMode('lock'); if (id === 'apps' && d.screenMode !== 'home') setMode('home'); ui.sel = id; d[kx] += dx * step; d[ky] += dy * step; clampTarget(id); commit(); }

/* ---------- supabase ---------- */
async function authToken() { const { data, error } = await S.client.auth.getSession(); if (error) throw error; const t = data && data.session && data.session.access_token; if (!t) throw new Error('انتهت جلستك، سجّل الدخول من جديد'); return t; }
function friendlyUploadError(e) {
  const msg = String((e && e.message) || '');
  if (/[\u0600-\u06FF]/.test(msg)) return msg;
  if ((e && e.name === 'AbortError') || /failed to fetch|network|load failed|timeout|timed out/i.test(msg)) return 'الاتصال ضعيف أو انقطع أثناء الرفع. تحقق من الإنترنت ثم أعد المحاولة.';
  return 'تعذر رفع الملف الآن. تحقق من الإنترنت ثم أعد المحاولة.';
}
function isNetworkUploadError(e) {
  const msg = String((e && e.message) || '');
  return (e && e.name === 'AbortError') || /failed to fetch|network|load failed|timeout|timed out/i.test(msg);
}
async function fetchWithTimeout(url, options, ms) {
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), ms);
  try { return await fetch(url, { ...options, signal: ctl.signal }); } finally { clearTimeout(timer); }
}
async function uploadToImageKit(file, fileName) {
  const token = await authToken();
  const sr = await fetchWithTimeout('/api/publish/media-signature', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ mimeType: file.type || 'image/jpeg' }) }, 30000);
  const sig = await sr.json().catch(() => ({})); if (!sr.ok || !sig.signature) throw new Error(sig.message || 'تعذر تجهيز الرفع. أعد المحاولة بعد قليل.');
  const form = new FormData(); form.append('file', file, fileName); form.append('fileName', fileName); form.append('publicKey', sig.publicKey); form.append('signature', sig.signature); form.append('expire', String(sig.expire)); form.append('token', sig.token); form.append('folder', `wallpaperhub/studio/${String(S.user.id)}`);
  const res = await fetchWithTimeout('https://upload.imagekit.io/api/v1/files/upload', { method: 'POST', body: form }, 180000); const out = await res.json().catch(() => ({}));
  if (!res.ok || !out.url) throw new Error('تعذر إتمام الرفع إلى مخزن الصور. أعد المحاولة بعد قليل.'); return out.url;
}
async function uploadToSiteStorage(file, fileName) {
  if (!S.client || !S.user) throw new Error('سجّل الدخول أولاً');
  const safeUserId = String(S.user.id).replace(/[^a-zA-Z0-9_-]/g, '');
  const ext = (String(fileName).split('.').pop() || 'jpg').replace(/[^a-z0-9]/gi, '').slice(0, 8) || 'jpg';
  const path = `${safeUserId}/studio/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await S.client.storage.from('social-posts').upload(path, file, { cacheControl: '3600', upsert: false, contentType: file.type || 'image/jpeg' });
  if (error) throw error;
  const publicUrl = S.client.storage.from('social-posts').getPublicUrl(path).data.publicUrl;
  if (!publicUrl) throw new Error('تعذر الحصول على رابط الملف بعد رفعه');
  return publicUrl;
}
async function uploadShareFile(file, fileName, label, onStatus) {
  const say = msg => { if (typeof onStatus === 'function') onStatus(msg); };
  try { return await uploadToImageKit(file, fileName); }
  catch (firstError) {
    console.warn('STUDIO UPLOAD FIRST TRY:', label, firstError);
    if (isNetworkUploadError(firstError)) {
      say(`تعثر رفع ${label} بسبب الاتصال، جارٍ إعادة المحاولة مرة واحدة...`);
      try { return await uploadToImageKit(file, fileName); }
      catch (retryError) { console.warn('STUDIO UPLOAD RETRY:', label, retryError); }
    }
    say(`جارٍ رفع ${label} إلى مخزن الموقع بدلاً من ذلك...`);
    try { return await uploadToSiteStorage(file, fileName); }
    catch (fallbackError) { console.warn('STUDIO UPLOAD FALLBACK:', label, fallbackError); throw new Error(friendlyUploadError(fallbackError) === friendlyUploadError(firstError) ? friendlyUploadError(firstError) : 'تعذر رفع ' + label + ' رغم إعادة المحاولة. الاتصال ضعيف على الأرجح؛ جرّب عندما يتحسن الإنترنت.'); }
  }
}
function updateProfile() { const n = $('#studioAvatar'); if (!n) return; const m = (S.user && S.user.user_metadata) || {}; const av = m.avatar_url || m.avatarUrl || m.picture || ''; if (av) { n.textContent = ''; const im = el('img'); im.src = av; im.alt = ''; n.appendChild(im); } else n.textContent = String(m.full_name || m.name || (S.user && S.user.email) || 'U').trim().slice(0, 1).toUpperCase(); }
async function initSupabase() {
  updateProfile();
  try {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 9000); let res;
    try { res = await fetch('/api/supabase/config', { cache: 'no-store', signal: ctl.signal }); } finally { clearTimeout(t); }
    if (!res.ok) throw new Error('تعذر تحميل إعدادات الاتصال');
    const cfg = await res.json(); if (!cfg.url || !cfg.anonKey || !window.supabase || !window.supabase.createClient) throw new Error('إعدادات Supabase غير مكتملة');
    S.client = window.supabase.createClient(cfg.url, cfg.anonKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
    try { const s = await S.client.auth.getSession(); S.user = s && s.data && s.data.session ? s.data.session.user : null; } catch (e) { console.warn('STUDIO SESSION:', e); }
    updateProfile(); S.client.auth.onAuthStateChange((_ev, session) => { S.user = session ? session.user : null; updateProfile(); void loadDrafts(); });
  } catch (e) { console.warn('STUDIO SUPABASE INIT:', e); toast('تعذر الاتصال بالمكتبة الآن؛ يمكنك مواصلة التصميم دون اتصال'); }
  const results = await Promise.allSettled([loadGallery(true), loadDrafts()]); results.forEach((r, i) => { if (r.status === 'rejected') console.warn(i ? 'STUDIO DRAFTS' : 'STUDIO GALLERY', r.reason); });
  const sid = new URLSearchParams(location.search).get('import'); if (sid) { if (S.client) await loadSharedTheme(sid); else toast('تعذر الاتصال لاستيراد الثيم؛ حاول تحديث الصفحة'); }
}
async function saveDesign(visibility) {
  if (!S.user || !S.client) { toast('سجّل الدخول أولاً لحفظ تصميمك'); return; }
  const btn = $('#saveDraft'); btn.disabled = true;
  try {
    await ensureRemoteBackground();
    // Always a draft row: after publishing, this inserts/updates a separate
    // draft and leaves the published row (S.publishedId) untouched. Publishing
    // itself goes through publishDesignViaServer(), never from here.
    const payload = dataForSave('draft', null); let q;
    if (S.savedDraftId) q = await S.client.from('studio_designs').update(payload).eq('id', S.savedDraftId).eq('user_id', S.user.id).eq('visibility', 'draft').select('id').single();
    else q = await S.client.from('studio_designs').insert(payload).select('id').single();
    if (q.error) throw q.error; S.savedDraftId = q.data.id; syncSavedId(); toast('تم حفظ التصميم في مسوداتك'); loadDrafts();
  } catch (e) { console.error('STUDIO SAVE:', e); toast(e.message && e.message.includes('studio_designs') ? 'تحقق من صلاحيات جدول studio_designs وإعدادات Data API في Supabase' : (e.message || 'تعذر حفظ التصميم، تحقق من اتصالك ثم حاول مجدداً')); }
  finally { btn.disabled = false; }
}
async function publishDesignViaServer(imageUrl, themeUrl, cleanWallpaperUrl) {
  if (!cleanWallpaperUrl) throw new Error('تعذر تجهيز الخلفية النظيفة للنشر');
  // 1) Save as a DRAFT carrying the clean wallpaper (wallpaper_url column +
  //    config.cleanWallpaperUrl). Reuse the draft row when there is one; only
  //    when re-publishing with no separate draft, reuse the published row
  //    (it goes back to draft until the server re-publishes it: fail-closed).
  const payload = dataForSave('draft', imageUrl, themeUrl, { cleanWallpaperUrl });
  const targetId = S.savedDraftId || S.publishedId || null; let q;
  if (targetId) q = await S.client.from('studio_designs').update(payload).eq('id', targetId).eq('user_id', S.user.id).select('id').single();
  else q = await S.client.from('studio_designs').insert(payload).select('id').single();
  if (q.error) throw q.error;
  const rowId = q.data.id;
  // 2) The server moderates, then sets visibility='published'. The client
  //    never sets visibility='published' directly.
  try {
    const token = await authToken();
    const r = await fetch('/api/studio/publish', { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ id: rowId }) });
    const out = await r.json().catch(() => ({}));
    if (!r.ok || out.success !== true) throw new Error(out.message || 'تعذر نشر الثيم بعد الفحص');
  } catch (e) {
    // Row stayed a draft on the server: track it as such.
    S.savedDraftId = rowId; if (S.publishedId === rowId) S.publishedId = null; syncSavedId();
    throw e;
  }
  S.publishedId = rowId; if (S.savedDraftId === rowId) S.savedDraftId = null; syncSavedId();
}
async function applyItem(item, o = {}) {
  if (o.asCopy && hasCurrentWork() && !window.confirm('استيراد هذا الثيم سيستبدل تصميمك الحالي في المحرر. هل تريد المتابعة؟')) return false;
  const c = item.config || {};
  if (o.asCopy) { S.savedDraftId = null; S.publishedId = null; }
  else if (item.visibility === 'published') { S.publishedId = item.id; S.savedDraftId = null; }
  else { S.savedDraftId = item.id; S.publishedId = null; }
  syncSavedId(); resetShareState(); S.shareConfigKey = null; S.done = new Set();
  d = { ...defaults(), ...sanitize(c, item.title || c.title) }; clearBackground();
  if (c.backgroundUrl) { try { const u = new URL(String(c.backgroundUrl)); if (u.protocol === 'https:') await setRemoteBackground(u.href); } catch (_e) { /* invalid url */ } }
  hist.stack = []; hist.i = -1; syncUI(); refreshPresetThumbs(); render(); pushHist(true); saveSession();
  openEditor(c.maker3d ? 'maker3d' : (TOOL_TAB[d.tool] || 'look'), { keepMode: true });
  if (c.maker3d && window.WHMaker3D) setTimeout(() => window.WHMaker3D.applyConfig(c.maker3d), 80);
  toast(o.asCopy ? 'تم استيراد نسخة مستقلة من الثيم — احفظها أو انشرها باسمك' : 'تم فتح المسودة في المحرر');
  return true;
}
function modeOf(c) { return c.screenMode || (c.tool === 'lock' ? 'lock' : (['theme', 'icons', 'widget'].includes(c.tool) ? 'home' : 'wallpaper')); }
function renderGallery() {
  const target = $('#creationGrid'); if (!target) return; const term = gal.term.trim().toLowerCase();
  const list = gal.items.filter(it => { const c = it.config || {}; return (gal.filter === 'all' || modeOf(c) === gal.filter) && (!term || [it.title, c.subtitle, c.palette, c.preset, c.tool].filter(Boolean).join(' ').toLowerCase().includes(term)); });
  target.replaceChildren();
  if (!gal.items.length) { const e = el('div', 'sx-empty'); e.style.gridColumn = '1/-1'; e.append(ico('sparkle'), el('b', '', 'كن أول من يشارك ثيمه'), el('small', '', 'صمّم ثيمك ثم انشره ليظهر هنا مع إعداداته الكاملة.')); target.appendChild(e); }
  else if (!list.length) { const e = el('div', 'sx-empty'); e.style.gridColumn = '1/-1'; e.append(ico('search'), el('b', '', 'لا توجد نتائج مطابقة'), el('small', '', 'جرّب كلمة بحث أخرى أو اختر تصنيفاً مختلفاً.')); target.appendChild(e); }
  list.forEach(it => {
    const c = it.config || {}, p = palettes[c.palette] || (c.customPalette && HEX.test(c.customPalette.a || '') ? c.customPalette : palettes.violet);
    const card = el('article', 'sx-card'); card.style.setProperty('--art', `linear-gradient(150deg,${p.a},${p.b},${p.c})`);
    const link = el('a', 'sx-card-link'); link.href = '/community-creation.html?id=' + encodeURIComponent(it.id); link.setAttribute('aria-label', 'عرض ' + (it.title || 'إبداع المجتمع'));
    if (it.image_url) { const im = el('img'); im.src = it.image_url; im.alt = it.title || 'تصميم من المجتمع'; im.loading = 'lazy'; im.decoding = 'async'; im.referrerPolicy = 'no-referrer'; link.appendChild(im); } else { const ph = el('span', 'sx-card-ph'); ph.appendChild(ico('palette')); link.appendChild(ph); }
    const cap = el('span', 'sx-card-cap'); cap.append(el('b', '', it.title || 'تصميم من المجتمع'), el('small', '', (c.screenMode === 'lock' ? 'شاشة القفل' : c.screenMode === 'home' ? 'الشاشة الرئيسية' : toolLabels[c.tool || it.category] || 'تصميم') + ' · ' + new Date(it.created_at).toLocaleDateString('ar-MA'))); link.appendChild(cap);
    if (c.themeUrl) link.appendChild(el('span', 'sx-card-pack', 'حزمة'));
    if (c.maker3d) link.appendChild(el('span', 'sx-card-pack', 'متحرك'));
    const use = el('button', 'sx-card-use'); use.type = 'button'; use.setAttribute('aria-label', 'استيراد نسخة من ' + (it.title || 'الثيم')); use.appendChild(ico('wand')); use.addEventListener('click', () => applyItem(it, { asCopy: true }));
    card.append(link, use); target.appendChild(card);
  });
  const more = $('#galleryMore'); if (more) { more.classList.toggle('sx-hidden', gal.done || !gal.items.length); more.disabled = gal.loading; }
}
function galleryMessage(icon, title, sub) { const t = $('#creationGrid'); if (!t) return; t.replaceChildren(); const e = el('div', 'sx-empty'); e.style.gridColumn = '1/-1'; e.append(ico(icon), el('b', '', title), el('small', '', sub)); t.appendChild(e); const m = $('#galleryMore'); if (m) m.classList.add('sx-hidden'); }
async function loadGallery(reset) {
  if (gal.loading) return;
  if (!S.client) { galleryMessage('cloud', 'المكتبة غير متاحة الآن', 'يمكنك استخدام المصمم وتصدير الثيم على جهازك.'); return; }
  if (reset) { gal.items = []; gal.offset = 0; gal.done = false; }
  gal.loading = true; const m = $('#galleryMore'); if (m) m.disabled = true;
  try {
    const { data, error } = await S.client.from('studio_designs').select('id,title,category,config,image_url,wallpaper_url,visibility,created_at').eq('visibility', 'published').order('created_at', { ascending: false }).range(gal.offset, gal.offset + gal.size - 1);
    if (error) throw error; const rows = Array.isArray(data) ? data : []; gal.items = gal.items.concat(rows); gal.offset += rows.length; if (rows.length < gal.size) gal.done = true; gal.loading = false; renderGallery();
  } catch (e) { console.warn('STUDIO GALLERY:', e); gal.loading = false; if (!gal.items.length) galleryMessage('info', 'المكتبة غير متاحة حالياً', 'تعذر قراءة الثيمات المنشورة من قاعدة البيانات.'); else toast('تعذر تحميل المزيد الآن'); }
  finally { gal.loading = false; if (m) m.disabled = false; }
}
async function loadDrafts() {
  const target = $('#draftGrid'); if (!target) return;
  const note = (icon, title, sub) => { target.replaceChildren(); const e = el('div', 'sx-empty'); e.append(ico(icon), el('b', '', title), el('small', '', sub)); target.appendChild(e); };
  if (!S.user || !S.client) return note('bookmark', 'سجّل الدخول لفتح أرشيفك', 'احفظ تصميمك كمسودة لتكمل العمل عليه لاحقاً.');
  try {
    const { data, error } = await S.client.from('studio_designs').select('id,title,category,config,image_url,wallpaper_url,visibility,created_at').eq('visibility', 'draft').eq('user_id', S.user.id).order('updated_at', { ascending: false }).limit(12); if (error) throw error;
    if (!data || !data.length) return note('plus', 'لا توجد مسودات بعد', 'احفظ أول تصميم لتكمل العمل عليه لاحقاً.');
    target.replaceChildren();
    data.forEach(it => {
      const c = it.config || {}, p = palettes[c.palette] || (c.customPalette && HEX.test(c.customPalette.a || '') ? c.customPalette : palettes.violet);
      const card = el('article', 'sx-draft'), art = el('span', 'sx-draft-art'); art.style.setProperty('--art', `linear-gradient(150deg,${p.a},${p.b},${p.c})`);
      if (c.backgroundUrl) { try { const u = new URL(String(c.backgroundUrl)); if (u.protocol === 'https:') art.style.setProperty('--art', `url("${u.href.replace(/["\\]/g, '')}")`); } catch (_e) { /* ignore */ } }
      art.appendChild(ico('edit'));
      const copy = el('span', 'sx-draft-copy'); copy.append(el('b', '', it.title || 'تصميم بدون اسم'), el('small', '', (toolLabels[it.category] || 'تصميم') + ' · ' + new Date(it.created_at).toLocaleDateString('ar-MA')));
      const hit = el('button', 'sx-draft-hit'); hit.type = 'button'; hit.setAttribute('aria-label', 'فتح ' + (it.title || 'المسودة')); hit.addEventListener('click', () => applyItem(it));
      const dup = el('button', 'sx-draft-dup'); dup.type = 'button'; dup.setAttribute('aria-label', 'نسخ المسودة'); dup.appendChild(ico('copy')); dup.addEventListener('click', () => duplicateDraft(it));
      const del = el('button', 'sx-draft-del'); del.type = 'button'; del.setAttribute('aria-label', 'حذف المسودة'); del.appendChild(ico('trash')); del.addEventListener('click', () => deleteDraft(it));
      card.append(art, copy, hit, dup, del); target.appendChild(card);
    });
  } catch (e) { console.warn('STUDIO DRAFTS:', e); note('info', 'تعذر تحميل المسودات', 'تحقق من صلاحيات الوصول إلى جدول الاستوديو في Supabase.'); }
}
async function duplicateDraft(it) {
  if (!S.user || !S.client) return;
  try {
    const { error } = await S.client.from('studio_designs').insert({
      user_id: S.user.id, title: ((it.title || 'تصميم') + ' — نسخة').slice(0, 60),
      category: it.category, visibility: 'draft', config: it.config || {},
      image_url: it.image_url || null, updated_at: new Date().toISOString()
    });
    if (error) throw error; toast('تم نسخ المسودة'); loadDrafts();
  } catch (e) { console.warn('STUDIO DUPLICATE DRAFT:', e); toast('تعذر نسخ المسودة'); }
}
async function deleteDraft(it) {
  if (!S.user || !S.client) return; if (!window.confirm('حذف المسودة «' + (it.title || 'بدون اسم') + '» نهائياً؟')) return;
  try { const { error } = await S.client.from('studio_designs').delete().eq('id', it.id).eq('user_id', S.user.id).eq('visibility', 'draft'); if (error) throw error; if (S.savedDraftId === it.id) S.savedDraftId = null; syncSavedId(); toast('تم حذف المسودة'); loadDrafts(); }
  catch (e) { console.warn('STUDIO DELETE DRAFT:', e); toast('تعذر حذف المسودة'); }
}

/* ---------- export ---------- */
function canvasBlob(m) {
  render({ clean: true, mode: m || d.screenMode, noHero: true });
  const out = document.createElement('canvas'); out.width = canvas.width; out.height = canvas.height;
  const octx = out.getContext('2d'); octx.fillStyle = pal().a; octx.fillRect(0, 0, out.width, out.height); octx.drawImage(canvas, 0, 0);
  const p = new Promise((res, rej) => out.toBlob(b => b ? res(b) : rej(new Error('تعذر تجهيز صورة التصميم. جرّب إزالة الصورة وإضافتها مجدداً.')), 'image/jpeg', .85));
  render(); return p;
}
async function download() {
  try {
    const width = clamp(Number(($('#exportSize') || {}).value) || 1080, 360, 2160);
    const height = Math.round(width * 16 / 9);
    const format = ['image/png', 'image/jpeg', 'image/webp'].includes(($('#exportFormat') || {}).value) ? $('#exportFormat').value : 'image/png';
    const ext = format === 'image/jpeg' ? 'jpg' : format === 'image/webp' ? 'webp' : 'png';
    render({ clean: true, noHero: true });
    const out = document.createElement('canvas'); out.width = width; out.height = height;
    const octx = out.getContext('2d');
    if (format === 'image/jpeg') { octx.fillStyle = pal().a; octx.fillRect(0, 0, width, height); }
    octx.drawImage(canvas, 0, 0, width, height);
    render();
    const blob = await new Promise((res, rej) => out.toBlob(b => b ? res(b) : rej(new Error('تعذر تجهيز صورة التصميم')), format, .92));
    downloadBlob(blob, `wallpaperhub-${d.tool}-${width}x${height}-${Date.now()}.${ext}`);
    toast(`تم تجهيز التصميم للتنزيل بجودة ${width} × ${height}`);
  } catch (e) { toast(e.message || 'تعذر تنزيل التصميم'); }
}
function downloadBlob(blob, name) { const url = URL.createObjectURL(blob), a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 3000); }
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = (c & 1) ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(bytes) { let c = 0xffffffff; for (let i = 0; i < bytes.length; i++) c = CRC[(c ^ bytes[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function zipStored(files) {
  const enc = new TextEncoder(), locals = [], centrals = []; let offset = 0, totalCentral = 0;
  const now = new Date(), dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | Math.floor(now.getSeconds() / 2), dosDate = ((Math.max(1980, now.getFullYear()) - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  files.forEach(f => {
    const name = enc.encode(f.name), data = f.data instanceof Uint8Array ? f.data : new Uint8Array(f.data), crc = crc32(data), local = new Uint8Array(30 + name.length + data.length), lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true); lv.setUint16(4, 20, true); lv.setUint16(6, 0x0800, true); lv.setUint16(8, 0, true); lv.setUint16(10, dosTime, true); lv.setUint16(12, dosDate, true); lv.setUint32(14, crc, true); lv.setUint32(18, data.length, true); lv.setUint32(22, data.length, true); lv.setUint16(26, name.length, true); lv.setUint16(28, 0, true); local.set(name, 30); local.set(data, 30 + name.length); locals.push(local);
    const central = new Uint8Array(46 + name.length), cv = new DataView(central.buffer); cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true); cv.setUint16(8, 0x0800, true); cv.setUint16(10, 0, true); cv.setUint16(12, dosTime, true); cv.setUint16(14, dosDate, true); cv.setUint32(16, crc, true); cv.setUint32(20, data.length, true); cv.setUint32(24, data.length, true); cv.setUint16(28, name.length, true); cv.setUint32(42, offset, true); central.set(name, 46); centrals.push(central); offset += local.length; totalCentral += central.length;
  });
  const end = new Uint8Array(22), ev = new DataView(end.buffer); ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, files.length, true); ev.setUint16(10, files.length, true); ev.setUint32(12, totalCentral, true); ev.setUint32(16, offset, true);
  return new Blob([...locals, ...centrals, end], { type: 'application/zip' });
}
function makeIconBlob(symbol, p, appColor) {
  return new Promise((resolve, reject) => {
    const ic = document.createElement('canvas'); ic.width = ic.height = 512; const c = ic.getContext('2d');
    const g = c.createLinearGradient(30, 30, 482, 482); g.addColorStop(0, appColor || p.a); g.addColorStop(.58, mix(appColor || p.b, p.b, .35)); g.addColorStop(1, p.c); c.fillStyle = g; c.fillRect(0, 0, 512, 512);
    c.save(); c.fillStyle = 'rgba(255,255,255,.18)'; c.strokeStyle = 'rgba(255,255,255,.42)'; c.lineWidth = 5;
    if (d.iconShape === 'circle') { c.beginPath(); c.arc(256, 256, 208, 0, Math.PI * 2); c.fill(); c.stroke(); } else if (d.iconShape === 'square') { c.fillRect(48, 48, 416, 416); c.strokeRect(48, 48, 416, 416); } else { rr(c, 48, 48, 416, 416, 104); c.fill(); c.stroke(); }
    c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = 'bold 220px Arial'; c.shadowColor = 'rgba(0,0,0,.2)'; c.shadowBlur = 20; c.fillText(symbol, 256, 265); c.restore();
    ic.toBlob(b => b ? b.arrayBuffer().then(buf => resolve(new Uint8Array(buf))).catch(reject) : reject(new Error('تعذر إنشاء إحدى صور الأيقونات')), 'image/png');
  });
}
async function buildThemePackBlob() {
  const wp = await canvasBlob('wallpaper'), files = [{ name: 'wallpaper.jpg', data: new Uint8Array(await wp.arrayBuffer()) }], p = pal();
  const apps = selectedApps(), dock = dockApps();
  const allApps = [...new Map([...apps, ...dock].map(a => [a.key, a])).values()];
  for (const app of allApps) files.push({ name: `icons/${app.key}.png`, data: await makeIconBlob(app.symbol, p, app.color) });
  const cfg = designConfig(), enc = s => new TextEncoder().encode(s);
  const pkg = { format: 'wallpaperhub-theme', version: 2, name: d.title, createdAt: new Date().toISOString(), config: cfg };
  const manifest = { format: 'wallpaperhub-theme-package', version: 2, name: d.title, createdAt: new Date().toISOString(), palette: d.palette, paletteColors: [p.a, p.b, p.c, p.accent, p.light], preset: d.preset, iconShape: d.iconShape, iconScale: d.iconScale, config: cfg, apps: apps.map(a => ({ ...appSpec(a), icon: 'icons/' + a.key + '.png' })), dockApps: dock.map(a => ({ ...appSpec(a), icon: 'icons/' + a.key + '.png' })), assets: { wallpaper: 'wallpaper.jpg', icons: allApps.map(a => 'icons/' + a.key + '.png'), settings: 'theme-config.json' }, platform: 'Portable wallpaper, icons and selected widget layouts. Native Android home-screen widgets require a companion Android app or compatible launcher.' };
  files.push({ name: 'theme-config.json', data: enc(JSON.stringify(pkg, null, 2)) }, { name: 'manifest.json', data: enc(JSON.stringify(manifest, null, 2)) });
  files.push({ name: 'اقرأني.txt', data: enc('حزمة ثيم WallpaperHub\n\nالمحتويات:\n- wallpaper.jpg: خلفية الهاتف بدقة 1080 × 1920.\n- icons/: تسع صور أيقونات PNG منفصلة.\n- theme-config.json: جميع إعدادات المصمم، بما فيها الألوان والساعة والأيقونات والودجات المختارة وأحجامها وأشكالها ومدينة الطقس ومواضع العناصر ونوع الشاشة.\n- manifest.json: معلومات الحزمة والأصول.\n\nاستيراد الإعدادات إلى WallpaperHub: افتح استوديو التخصيص، اضغط استيراد ثيم، واختر ملف ZIP نفسه أو theme-config.json.\n\nتطبيق على الهاتف: احفظ wallpaper.jpg كخلفية، ثم استخدم Launcher يدعم الأيقونات المخصصة واختر صور icons واحدة تلو الأخرى.\n\nتنبيه: هذه حزمة إعدادات وصور وليست APK. تثبيت ودجات Android أصلية يحتاج تطبيقاً مرافقاً أو Launcher يدعمها؛ اختيارات الودجات تُحفظ مع الثيم وتظهر في معاينة WallpaperHub.') });
  return zipStored(files);
}
async function downloadThemePack() {
  const btn = $('#downloadThemePack'); if (btn.disabled) return; btn.disabled = true; const sub = $('small', btn), old = sub ? sub.textContent : ''; if (sub) sub.textContent = 'جاري تجهيز الحزمة...';
  try { const zip = await buildThemePackBlob(); downloadBlob(zip, `wallpaperhub-theme-${Date.now()}.zip`); toast('تم تنزيل حزمة الهاتف مع الخلفية والأيقونات وجميع الإعدادات'); }
  catch (e) { console.error('STUDIO THEME EXPORT:', e); toast(e.message || 'تعذر إنشاء حزمة الثيم'); }
  finally { btn.disabled = false; if (sub) sub.textContent = old; }
}
function downloadThemeConfig() { try { downloadBlob(new Blob([JSON.stringify({ format: 'wallpaperhub-theme', version: 2, name: d.title, createdAt: new Date().toISOString(), config: designConfig() }, null, 2)], { type: 'application/json;charset=utf-8' }), 'wallpaperhub-theme-settings.json'); toast('تم تصدير جميع إعدادات الثيم إلى ملف JSON'); } catch (e) { toast(e.message || 'تعذر تصدير الإعدادات'); } }
async function unzipThemeConfig(file) {
  const buffer = await file.arrayBuffer(), view = new DataView(buffer), bytes = new Uint8Array(buffer), dec = new TextDecoder(); let offset = 0, manifestText = '', configText = '';
  while (offset + 30 <= bytes.length && view.getUint32(offset, true) === 0x04034b50) {
    const flags = view.getUint16(offset + 6, true), method = view.getUint16(offset + 8, true), size = view.getUint32(offset + 18, true), nl = view.getUint16(offset + 26, true), xl = view.getUint16(offset + 28, true), ns = offset + 30, name = dec.decode(bytes.subarray(ns, ns + nl)), ds = ns + nl + xl, de = ds + size;
    if (flags & 8) throw new Error('حزمة ZIP تستخدم تنسيقاً غير مدعوم. أعد تنزيلها من WallpaperHub.');
    if (de > bytes.length) throw new Error('ملف ZIP غير مكتمل أو تالف');
    if (name === 'theme-config.json' || name === 'manifest.json') {
      let payload = bytes.subarray(ds, de);
      if (method === 8) { if (typeof DecompressionStream !== 'function') throw new Error('متصفحك لا يدعم فك ضغط هذه الحزمة؛ نزّل ملف JSON بدلاً منها'); payload = new Uint8Array(await new Response(new Blob([payload]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()); }
      else if (method !== 0) throw new Error('صيغة ضغط ZIP غير مدعومة. استخدم حزمة WallpaperHub الأصلية.');
      const txt = dec.decode(payload); if (name === 'theme-config.json') configText = txt; else manifestText = txt;
    }
    offset = de;
  }
  const raw = configText || manifestText; if (!raw) throw new Error('لم نعثر على إعدادات الثيم داخل ملف ZIP'); return JSON.parse(raw);
}
function normalizeImportedTheme(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('ملف الثيم غير صالح');
  const config = data.config || (data.theme && data.theme.config) || (data.manifest && data.manifest.config) || data;
  if (!config || typeof config !== 'object' || Array.isArray(config)) throw new Error('لا يحتوي الملف على إعدادات قابلة للاستيراد');
  if (config.format === 'wallpaperhub-theme' && config.config) return normalizeImportedTheme(config);
  return { ...config, title: String(data.name || data.title || config.title || 'ثيم مستورد').slice(0, 60) };
}
async function importThemeFile(file) {
  if (!file) return; if (file.size > 35 * 1024 * 1024) { toast('حجم ملف الثيم كبير جداً؛ الحد الأقصى 35MB'); return; }
  try {
    let parsed; if (/\.zip$|\.whubtheme$/i.test(file.name) || file.type === 'application/zip') parsed = await unzipThemeConfig(file); else { if (file.size > 2 * 1024 * 1024) throw new Error('ملف إعدادات JSON أكبر من الحجم المتوقع'); parsed = JSON.parse(await file.text()); }
    const config = normalizeImportedTheme(parsed); const applied = await applyItem({ id: null, title: config.title || 'ثيم مستورد', category: config.tool, config }, { asCopy: true });
    if (!applied) { toast('تم إلغاء الاستيراد — تصميمك الحالي كما هو'); return; }
    toast('تم استيراد الثيم بكل إعداداته. هذه نسخة خاصة بك.'); history.replaceState(null, '', location.pathname + location.hash);
  } catch (e) { console.error('STUDIO THEME IMPORT:', e); toast(e.message || 'تعذر استيراد ملف الثيم'); }
  finally { const f = $('#importThemeFile'); if (f) f.value = ''; }
}
async function loadSharedTheme(themeId) {
  const id = String(themeId || '').trim(); if (!/^[0-9a-f-]{20,60}$/i.test(id)) { toast('رابط الثيم غير صالح'); return; } if (!S.client) { toast('تعذر الاتصال باستوديو الثيمات'); return; }
  try {
    toast('جاري تحميل إعدادات الثيم المشترك...');
    const { data, error } = await S.client.from('studio_designs').select('id,title,category,config,image_url,wallpaper_url,visibility,created_at').eq('id', id).eq('visibility', 'published').single();
    if (error || !data) throw error || new Error('لم نعثر على هذا الثيم أو لم يعد منشوراً');
    const applied = await applyItem(data, { asCopy: true }); if (!applied) { toast('تم إلغاء الاستيراد — تصميمك الحالي كما هو'); return; }
    history.replaceState(null, '', location.pathname + location.hash); toast('تم استيراد ثيم المجتمع كنسخة مستقلة. يمكنك تعديله وحفظه باسمك.');
  } catch (e) { console.warn('STUDIO SHARED THEME IMPORT:', e); toast(e.message || 'تعذر استيراد الثيم المشترك'); }
}
function resetDesign() {
  const keepTool = d.tool; d = { ...defaults(), tool: keepTool, screenMode: d.screenMode }; clearBackground(); S.savedDraftId = null; S.publishedId = null; syncSavedId(); resetShareState(); S.shareConfigKey = null; S.done = new Set(); ui.sel = null;
  syncUI(); refreshPresetThumbs(); render(); pushHist(true); saveSession(); toast('تمت إعادة ضبط التصميم');
}

/* ---------- publish ---------- */
function openModal() { const m = $('#publishDestinationsModal'); m.hidden = false; m.setAttribute('aria-hidden', 'false'); editor.inert = true; requestAnimationFrame(() => m.classList.add('is-open')); setTimeout(() => { const b = $('#closePublishDestinations'); if (b) b.focus({ preventScroll: true }); }, 40); }
function closePublishModal() { const m = $('#publishDestinationsModal'); m.classList.remove('is-open'); m.setAttribute('aria-hidden', 'true'); editor.inert = false; setTimeout(() => { if (!m.classList.contains('is-open')) m.hidden = true; }, 220); const b = $('#publishDesign'); if (b) b.focus({ preventScroll: true }); }
function openPublishModal() {
  if (!S.user || !S.client) { toast('سجّل الدخول أولاً لمشاركة تصميمك'); setTimeout(() => { location.href = '/login'; }, 700); return; }
  const key = JSON.stringify(designConfig()) + (bg.file ? ':local' : ''); if (S.shareConfigKey !== key) { S.shareConfigKey = key; resetShareState(); S.done = new Set(); }
  $('#publishCaption').value = d.subtitle || d.title; $('#multiPublishStatus').hidden = true; openModal(); loadShareForums();
}
async function loadShareForums() {
  const target = $('#publishForumChoices'), all = $('#selectAllForums'); target.replaceChildren(el('div', 'sx-forum-empty', 'جاري تحميل منتدياتك...')); all.disabled = true;
  try {
    const { data: members, error: me } = await S.client.from('community_room_members').select('room_id,role,status').eq('user_id', S.user.id).eq('status', 'active'); if (me) throw me;
    const ids = (members || []).map(m => m.room_id);
    if (!ids.length) { S.forums = []; target.replaceChildren(); const e = el('div', 'sx-forum-empty', 'لا تنتمي إلى أي منتدى بعد. '); const a = el('a', '', 'أنشئ منتدى أو انضم إلى منتدى من صفحة المجتمع'); a.href = '/community.html'; e.appendChild(a); target.appendChild(e); return; }
    const { data: rooms, error: re } = await S.client.from('community_rooms').select('id,name,is_private').in('id', ids).order('name'); if (re) throw re;
    S.forums = rooms || []; target.replaceChildren(); if (!S.forums.length) { target.appendChild(el('div', 'sx-forum-empty', 'لا توجد منتديات متاحة حالياً.')); return; }
    S.forums.forEach(room => { const label = el('label', 'sx-forum'), input = el('input'); input.type = 'checkbox'; input.value = room.id; input.dataset.forumId = room.id; label.append(input, el('span', '', (room.is_private ? '🔒 ' : '🌐 ') + room.name)); target.appendChild(label); }); all.disabled = false;
  } catch (e) { console.warn('STUDIO LOAD FORUMS:', e); S.forums = []; target.replaceChildren(el('div', 'sx-forum-empty', 'تعذر تحميل المنتديات. تأكد أنك عضو في المنتدى وأن قاعدة بيانات المنتديات مفعّلة.')); }
}
function pubStatus(msg, err) { const n = $('#multiPublishStatus'); n.textContent = msg; n.classList.toggle('is-error', !!err); n.hidden = false; }
async function publishSelected() {
  if (S.publishing) return; if (!S.user || !S.client) { toast('سجّل الدخول أولاً'); return; }
  const selected = []; if ($('#publishToPosts').checked) selected.push({ key: 'posts', label: 'منشورات المجتمع' }); if ($('#publishToGeneral').checked) selected.push({ key: 'general', label: 'دردشة المجتمع العامة' });
  $$('#publishForumChoices input:checked').forEach(i => { const room = S.forums.find(r => String(r.id) === String(i.value)); selected.push({ key: 'forum:' + i.value, label: 'منتدى ' + (room ? room.name : ''), roomId: i.value }); });
  if (!selected.length) { pubStatus('اختر وجهة واحدة على الأقل قبل النشر.', true); return; }
  const pending = selected.filter(i => !S.done.has(i.key)); if (!pending.length) { pubStatus('تم النشر مسبقاً في جميع الوجهات المختارة.'); toast('هذا التصميم منشور بالفعل في الوجهات المحددة'); return; }
  S.publishing = true; const btn = $('#confirmMultiPublish'); btn.disabled = true; btn.lastChild.textContent = ' جاري النشر...'; pubStatus('يتم تجهيز التصميم ومشاركته في الوجهات التي لم يكتمل النشر فيها...');
  let themePackWarning = '';
  try {
    pubStatus('جارٍ تجهيز صورة التصميم بحجم خفيف يناسب الاتصال الضعيف...');
    await ensureRemoteBackground();
    if (!S.shareImageUrl) { const shareImage = await canvasBlob(); pubStatus(`جارٍ رفع صورة التصميم (${Math.max(1, Math.round(shareImage.size / 1024))}KB)...`); S.shareImageUrl = await uploadShareFile(shareImage, `studio-design-${Date.now()}.jpg`, 'صورة التصميم', pubStatus); }
    if (!S.shareCleanWallpaperUrl) { const clean = await canvasBlob('wallpaper'); pubStatus(`جارٍ رفع الخلفية النظيفة (${Math.max(1, Math.round(clean.size / 1024))}KB)...`); S.shareCleanWallpaperUrl = await uploadShareFile(clean, `studio-wallpaper-${Date.now()}.jpg`, 'الخلفية النظيفة', pubStatus); }
    if (!S.shareThemeUrl) {
      try { pubStatus('جارٍ تجهيز حزمة الثيم ZIP...'); const themePack = await buildThemePackBlob(); pubStatus(`جارٍ رفع حزمة الثيم (${Math.max(1, Math.round(themePack.size / 1024))}KB)...`); S.shareThemeUrl = await uploadShareFile(themePack, `wallpaperhub-theme-${Date.now()}.zip`, 'حزمة الثيم', pubStatus); }
      catch (themeError) { console.warn('STUDIO THEME PACK UPLOAD:', themeError); themePackWarning = 'تعذر رفع ملف الثيم ZIP هذه المرة بسبب الاتصال، فتم النشر بالصورة فقط. يمكنك تنزيل الحزمة من الاستوديو ومشاركتها لاحقاً.'; }
    }
    pubStatus('جارٍ حفظ الثيم في مكتبة المجتمع...');
    if (!S.shareSaved) { await publishDesignViaServer(S.shareImageUrl, S.shareThemeUrl, S.shareCleanWallpaperUrl); S.shareSaved = true; }
    pubStatus('جارٍ النشر في الوجهات المختارة...');
    const imageUrl = S.shareImageUrl, themeUrl = S.shareThemeUrl, caption = $('#publishCaption').value.trim().slice(0, 1550) || d.title, shareText = themeUrl ? `${caption}\n\n📦 ملف الثيم ZIP: ${themeUrl}` : caption;
    const jobs = pending.map(item => ({ key: item.key, label: item.label, promise: (async () => {
      const token = await authToken();
      if (item.key === 'posts') { const r = await fetch('/api/social/posts', { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ body: shareText, mediaUrl: imageUrl, mediaType: 'image/jpeg', visibility: 'public' }) }); const p = await r.json().catch(() => ({})); if (!r.ok || p.success !== true) throw new Error(p.message || 'تعذر نشر المشاركة'); return; }
      if (item.key === 'general') { const r = await fetch('/api/community/messages', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ content: shareText, imageUrl }) }); const p = await r.json().catch(() => ({})); if (!r.ok || p.success === false) throw new Error(p.message || 'تعذر النشر في دردشة المجتمع'); return; }
      const r = await fetch('/api/community/rooms/' + encodeURIComponent(item.roomId) + '/messages', { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ content: shareText, imageUrl }) }); const p = await r.json().catch(() => ({})); if (!r.ok || p.success !== true) throw new Error(p.message || 'تعذر النشر في المنتدى');
    })() }));
    const settled = await Promise.allSettled(jobs.map(j => j.promise)), ok = [], failed = [];
    settled.forEach((r, i) => { const j = jobs[i]; if (r.status === 'fulfilled') { S.done.add(j.key); ok.push(j.label); } else failed.push(`${j.label}: ${friendlyUploadError(r.reason)}`); });
    await loadGallery(true); await loadDrafts();
    pubStatus((ok.length ? `تم النشر بنجاح في: ${ok.join('، ')}.` : 'لم تنجح أي وجهة في هذه المحاولة.') + (themePackWarning ? ' ' + themePackWarning : '') + (failed.length ? ` تعذر النشر في ${failed.length} وجهة: ${failed.join('؛ ')}. يمكنك إعادة المحاولة دون تكرار الوجهات الناجحة.` : ''), failed.length > 0 || !!themePackWarning);
    if (!failed.length) { toast('تم نشر تصميمك في جميع الوجهات المختارة'); setTimeout(closePublishModal, 1200); } else toast(ok.length ? 'تم النشر جزئياً؛ يمكنك إعادة محاولة الوجهات الفاشلة فقط' : 'تعذر النشر في الوجهات المختارة؛ يمكنك إعادة المحاولة');
  } catch (e) { console.error('STUDIO MULTI PUBLISH:', e); const friendly = friendlyUploadError(e); pubStatus(friendly, true); toast(friendly); }
  finally { S.publishing = false; btn.disabled = false; btn.lastChild.textContent = ' نشر الثيم'; }
}

/* ---------- wiring ---------- */
function bindRange(id, key, outId) { const n = $('#' + id); if (!n) return; n.addEventListener('input', () => { d[key] = Number(n.value) || 0; const o = $('#' + outId); if (o) o.textContent = n.value + '%'; commit(); }); }
function bindSwitch(id, key) { const n = $('#' + id); if (n) n.addEventListener('change', () => { d[key] = n.checked; commit(); }); }
function wire() {
  buildLists();
  $$('#toolRail button').forEach(b => b.addEventListener('click', () => setTab(b.dataset.tab)));
  $('#toolRail').addEventListener('keydown', e => { if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return; const bs = $$('#toolRail button'), i = bs.findIndex(b => b.dataset.tab === ui.tab), dir = (e.key === 'ArrowLeft' ? 1 : -1) * (document.documentElement.dir === 'ltr' ? -1 : 1); const n = bs[(i + dir + bs.length) % bs.length]; setTab(n.dataset.tab); n.focus(); });
  $('#sheetHandle').addEventListener('click', () => $('#edBody').classList.toggle('is-collapsed'));
  $$('#screenModeSwitch button').forEach(b => b.addEventListener('click', () => setMode(b.dataset.screenMode)));
  $('#frameBtn').addEventListener('click', () => { ui.frame++; syncUI(); });
  $('#edClose').addEventListener('click', () => closeEditor(false));
  $('#undoBtn').addEventListener('click', () => { pushHist(); if (hist.i > 0) restoreHist(hist.i - 1); });
  $('#redoBtn').addEventListener('click', () => { if (hist.i < hist.stack.length - 1) restoreHist(hist.i + 1); });
  $('#designTitle').addEventListener('input', e => { d.title = e.target.value; commit(); });
  $('#designTitle').addEventListener('blur', e => { if (!e.target.value.trim()) { d.title = 'تصميم جديد'; e.target.value = d.title; } });
  $('#designSubtitle').addEventListener('input', e => { d.subtitle = e.target.value.slice(0, 48); commit(); });
  bindRange('glowStrength', 'glow', 'glowValue'); bindRange('dimStrength', 'dim', 'dimValue'); bindRange('bgBlur', 'bgBlur', 'bgBlurValue'); bindRange('bgSaturation', 'bgSaturation', 'bgSaturationValue'); bindRange('clockSize', 'clockSize', 'clockSizeValue'); bindRange('iconScale', 'iconScale', 'iconScaleValue'); bindRange('widgetScale', 'widgetScale', 'widgetScaleValue');
  bindSwitch('showClock', 'clock'); bindSwitch('showDate', 'showDate'); bindSwitch('showStatusBar', 'showStatusBar'); bindSwitch('showIconLabels', 'showIconLabels');
  $$('[data-seg]').forEach(seg => seg.addEventListener('click', e => { const b = e.target.closest('button[data-val]'); if (!b) return; d[seg.dataset.seg] = b.dataset.val; syncUI(); commit(); }));
  $('#clockColorDots').addEventListener('click', e => { const b = e.target.closest('button[data-val]'); if (!b) return; d.clockColor = b.dataset.val; syncUI(); commit(); });
  $('#nudgeTarget').addEventListener('click', e => { const b = e.target.closest('button[data-val]'); if (!b) return; ui.nudge = b.dataset.val; ui.sel = ui.nudge; syncUI(); render(); });
  $('#nudgePad').addEventListener('click', e => { const b = e.target.closest('button[data-dx]'); if (b) nudge(Number(b.dataset.dx), Number(b.dataset.dy)); });
  $('#resetPositions').addEventListener('click', () => { Object.assign(d, { clockX: 540, clockY: 400, appsX: 540, appsY: 600, subtitleX: 540, subtitleY: 1560 }); commit(); toast('تمت إعادة المواضع'); });
  $('#paletteRow').addEventListener('click', e => { const b = e.target.closest('button[data-palette]'); if (!b || b.hidden) return; d.palette = b.dataset.palette; syncUI(); refreshPresetThumbs(); commit(); });
  $('#presetGrid').addEventListener('click', e => { const b = e.target.closest('button[data-preset]'); if (!b) return; d.preset = b.dataset.preset; syncUI(); commit(); });
  [['presetToggle','presetPanel','customToggle','customPanel'],['customToggle','customPanel','presetToggle','presetPanel']].forEach(([btnId,panelId,otherBtnId,otherPanelId]) => {
    const btn = document.getElementById(btnId), panel = document.getElementById(panelId);
    if (!btn || !panel) return;
    btn.addEventListener('click', () => {
      const open = panel.hidden;
      panel.hidden = !open; btn.classList.toggle('is-on', open); btn.setAttribute('aria-expanded', String(open));
      const ob = document.getElementById(otherBtnId), op = document.getElementById(otherPanelId);
      if (open && ob && op) { op.hidden = true; ob.classList.remove('is-on'); ob.setAttribute('aria-expanded','false'); }
    });
  });
  const rbg = $('#readyBgGrid'); if (rbg) rbg.addEventListener('click', e => { const b = e.target.closest('button[data-ready-bg]'); if (!b) return; const w = readyBgState.items.find(x => String(x.id) === b.dataset.readyBg); if (w) applyReadyBackground(w); });
  $('#looksGrid').addEventListener('click', e => { const b = e.target.closest('button[data-look]'); if (!b) return; const l = looks.find(x => x.id === b.dataset.look); if (l) applyLook(l); });
  $('#widgetCatalog').addEventListener('click', e => { const b = e.target.closest('[data-widget]'); if (b) toggleWidget(b.dataset.widget); });
  $('#widgetCity').addEventListener('change', e => { d.widgetCity = e.target.value; commit(); refreshWeather(); });
  $('#refreshWeather').addEventListener('click', () => refreshWeather());
  $('#widgetNote').addEventListener('input', e => { d.widgetNote = e.target.value.slice(0, 80); commit(); });
  $('#chooseBackgroundImage').addEventListener('click', () => $('#backgroundImageInput').click());
  $('#backgroundImageInput').addEventListener('change', e => { setLocalBackground(e.target.files && e.target.files[0]); e.target.value = ''; });
  $('#removeBackgroundImage').addEventListener('click', () => { readyBgState.selectedId = ''; clearBackground(); resetShareState(); syncUI(); render(); pushHist(true); saveSession(); toast('تمت إزالة الصورة من التصميم'); });
  $('#extractPalette').addEventListener('click', () => { if (!bg.image) return; const p = paletteFromImage(bg.image); if (!p) return toast('تعذر استخراج الألوان من هذه الصورة'); d.customPalette = p; d.palette = 'custom'; syncUI(); refreshPresetThumbs(); commit(); toast('تم إنشاء لوحة ألوان من صورتك'); });
  [['customColorA', 'a'], ['customColorB', 'b'], ['customColorC', 'c']].forEach(([id, key]) => {
    const n = $('#' + id); if (!n) return;
    n.addEventListener('input', () => {
      const base = { ...pal() }; base[key] = n.value;
      base.accent = boost(base.c, 1, .18); base.light = boost(base.c, .55, .42);
      d.customPalette = base; d.palette = 'custom';
      refreshPresetThumbs(); commit();
      $$('#paletteRow button').forEach(b => { const on = b.dataset.palette === 'custom'; b.classList.toggle('is-on', on); if (on) { b.hidden = false; b.style.setProperty('--g', `linear-gradient(135deg,${base.a},${base.b},${base.c})`); } });
    });
  });
  const syncExportLabel = () => { const sub = $('#downloadDesignSub'); if (!sub) return; const w = Number(($('#exportSize') || {}).value) || 1080; const f = (($('#exportFormat') || {}).value || 'image/png').split('/')[1].toUpperCase(); sub.textContent = `${f} بدقة ${w} × ${Math.round(w * 16 / 9)}`; };
  ['exportSize', 'exportFormat'].forEach(id => { const n = $('#' + id); if (n) n.addEventListener('change', syncExportLabel); }); syncExportLabel();
  $('#surpriseBtn').addEventListener('click', surprise); $('#surpriseHero').addEventListener('click', () => { surprise(); openEditor('look'); });
  $('#downloadDesign').addEventListener('click', download); $('#downloadThemePack').addEventListener('click', downloadThemePack); $('#downloadThemeConfig').addEventListener('click', downloadThemeConfig); $('#resetDesign').addEventListener('click', resetDesign);
  const pick = () => $('#importThemeFile').click(); const itb=$('#importThemeButton'); if(itb) itb.addEventListener('click', pick); $('#importThemeButton2').addEventListener('click', pick); $('#importThemeFile').addEventListener('change', e => importThemeFile(e.target.files && e.target.files[0]));
  $('#saveDraft').addEventListener('click', () => saveDesign('draft')); $('#publishDesign').addEventListener('click', openPublishModal);
  const sp=$('#studioProfile'); if(sp) sp.addEventListener('click', () => { location.href = S.user ? '/profile' : '/login'; });
  $('#closePublishDestinations').addEventListener('click', closePublishModal); $('#publishDestinationsModal').addEventListener('click', e => { if (e.target === $('#publishDestinationsModal')) closePublishModal(); });
  $('#confirmMultiPublish').addEventListener('click', publishSelected); $('#selectAllForums').addEventListener('click', () => $$('#publishForumChoices input[type="checkbox"]').forEach(i => { i.checked = true; }));
  ['#startDesign', '#startDesign2', '#fabDesign', '#heroOpen'].forEach(s => { const n = $(s); if (n) n.addEventListener('click', () => openEditor('look')); });
  const rc = $('#resumeChip'); const ses = readSession(); if (rc && ses && JSON.stringify(ses.cfg) !== JSON.stringify(designConfig())) { rc.classList.remove('sx-hidden'); rc.addEventListener('click', () => { d = { ...defaults(), ...sanitize(ses.cfg) }; clearBackground(); hist.stack = []; hist.i = -1; syncUI(); refreshPresetThumbs(); render(); pushHist(true); openEditor(TOOL_TAB[d.tool] || 'look', { keepMode: true }); const bu = ses.cfg.backgroundUrl; if (bu) { try { const u = new URL(String(bu)); if (u.protocol === 'https:') setRemoteBackground(u.href).then(() => { syncUI(); render(); }); } catch (_e) { /* ignore */ } } }); }
  canvas.addEventListener('pointerdown', onDown); canvas.addEventListener('pointermove', onMove); canvas.addEventListener('pointerup', onUp); canvas.addEventListener('pointercancel', onUp);
  canvas.addEventListener('keydown', e => { const m = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (m) { e.preventDefault(); if (!ui.sel) { ui.nudge = ui.nudge || 'clock'; } nudge(m[0], m[1]); } if (e.key === 'Escape') { ui.sel = null; render(); } });
  $('#galleryFilters').addEventListener('click', e => { const b = e.target.closest('[data-gallery-filter]'); if (!b) return; gal.filter = b.dataset.galleryFilter || 'all'; $$('#galleryFilters .sx-chip').forEach(c => { const on = c === b; c.classList.toggle('is-on', on); c.setAttribute('aria-pressed', String(on)); }); renderGallery(); });
  $('#gallerySearch').addEventListener('input', e => { gal.term = e.target.value; renderGallery(); });
  $('#galleryMore').addEventListener('click', () => loadGallery(false));
  document.addEventListener('keydown', e => {
    const mod = e.ctrlKey || e.metaKey;
    if (mod && !editor.hidden && !/^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || '')) {
      const k = e.key.toLowerCase();
      if (k === 'z' && !e.shiftKey) { e.preventDefault(); pushHist(); if (hist.i > 0) restoreHist(hist.i - 1); return; }
      if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); if (hist.i < hist.stack.length - 1) restoreHist(hist.i + 1); return; }
      if (k === 's') { e.preventDefault(); saveDesign('draft'); return; }
    }
    if (e.key !== 'Escape') return; const m = $('#publishDestinationsModal');
    if (m && !m.hidden) closePublishModal(); else if (!editor.hidden && !/^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || '')) closeEditor(false);
  });
  window.addEventListener('popstate', () => { if (!editor.hidden && !/#(design|studioEditor)/.test(location.hash)) closeEditor(true); else if (editor.hidden && /#design/.test(location.hash)) openEditor(null, { noPush: true }); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) scheduleRender(); });
  window.addEventListener('pagehide', () => { if (bg.objectUrl) URL.revokeObjectURL(bg.objectUrl); });
  // active section highlight (top nav + bottom nav)
  const ids = ['start', 'tools', 'drafts', 'gallery'];
  if ('IntersectionObserver' in window) { const io = new IntersectionObserver(es => { es.forEach(en => { if (en.isIntersecting) { $$('[data-nav]').forEach(a => a.classList.toggle('is-active', a.dataset.nav === en.target.id)); } }); }, { rootMargin: '-35% 0px -55% 0px' }); ids.forEach(id => { const s = document.getElementById(id); if (s) io.observe(s); }); }
}


/* ===== New studio tools 2026-12-21: wallpaper generator + palette extractor ===== */
(function(){
  const genCanvas = document.getElementById('genCanvas');
  if(!genCanvas) return;
  let genStyle = 'neon', genSeed = Math.random()*1e9;
  function rng(seed){ let t = seed; return ()=>{ t += 0x6D2B79F5; let r = Math.imul(t ^ t>>>15, 1|t); r ^= r + Math.imul(r ^ r>>>7, 61|r); return ((r ^ r>>>14)>>>0)/4294967296; }; }
  function drawGen(ctx,w,h,style,seed){
    const R = rng(seed);
    const hues = [265,190,320,150,20,220];
    const baseHue = hues[Math.floor(R()*hues.length)];
    const g = ctx.createLinearGradient(0,0,0,h);
    g.addColorStop(0,`hsl(${baseHue},70%,7%)`); g.addColorStop(1,`hsl(${(baseHue+60)%360},75%,16%)`);
    ctx.fillStyle = g; ctx.fillRect(0,0,w,h);
    if(style==='neon'){
      for(let i=0;i<7;i++){
        const y = h*(.15+R()*.75), hue = (baseHue+R()*160)%360;
        ctx.strokeStyle = `hsla(${hue},100%,68%,.9)`; ctx.lineWidth = 2+R()*3;
        ctx.shadowColor = `hsl(${hue},100%,65%)`; ctx.shadowBlur = 22;
        ctx.beginPath();
        for(let x=0;x<=w;x+=8) ctx.lineTo(x, y + Math.sin(x/w*6+R()*6)*h*.05);
        ctx.stroke();
      }
      ctx.shadowBlur = 0;
    }else if(style==='aurora'){
      for(let i=0;i<5;i++){
        const hue = 130+R()*90, y0 = h*(.08+R()*.4);
        const grad = ctx.createLinearGradient(0,y0,0,y0+h*.45);
        grad.addColorStop(0,`hsla(${hue},95%,65%,.55)`); grad.addColorStop(1,'transparent');
        ctx.fillStyle = grad; ctx.beginPath(); ctx.moveTo(0,y0);
        for(let x=0;x<=w;x+=10) ctx.lineTo(x, y0 + Math.sin(x/w*4+i)*h*.06);
        ctx.lineTo(w,y0+h*.45); ctx.lineTo(0,y0+h*.45); ctx.closePath(); ctx.fill();
      }
      for(let i=0;i<160;i++){ ctx.fillStyle = `rgba(255,255,255,${.3+R()*.7})`; ctx.fillRect(R()*w,R()*h*.7,1.6,1.6); }
    }else if(style==='waves'){
      for(let i=0;i<9;i++){
        const hue = (baseHue+i*14)%360;
        ctx.fillStyle = `hsla(${hue},80%,${26+i*5}%,.75)`;
        ctx.beginPath(); ctx.moveTo(0,h);
        for(let x=0;x<=w;x+=8) ctx.lineTo(x, h*(.25+i*.085) + Math.sin(x/w*5+i*1.4)*h*.035);
        ctx.lineTo(w,h); ctx.closePath(); ctx.fill();
      }
    }else{ // galaxy
      for(let i=0;i<420;i++){ ctx.fillStyle = `rgba(255,255,255,${.25+R()*.75})`; const r=R()*1.9+.4; ctx.beginPath(); ctx.arc(R()*w,R()*h,r,0,7); ctx.fill(); }
      for(let arm=0;arm<3;arm++) for(let i=0;i<130;i++){
        const t=i/130, ang=arm*2.1+t*4.4, rad=t*w*.62;
        const x=w/2+Math.cos(ang)*rad, y=h*.42+Math.sin(ang)*rad*.72;
        ctx.fillStyle=`hsla(${(baseHue+t*120)%360},95%,${72-t*26}%,${.95-t*.6})`;
        ctx.beginPath(); ctx.arc(x+(R()-.5)*22,y+(R()-.5)*22,2.4-t*1.5,0,7); ctx.fill();
      }
      const core=ctx.createRadialGradient(w/2,h*.42,0,w/2,h*.42,w*.3);
      core.addColorStop(0,'rgba(255,255,255,.95)'); core.addColorStop(1,'transparent');
      ctx.fillStyle=core; ctx.fillRect(0,0,w,h);
    }
  }
  function renderGen(){ drawGen(genCanvas.getContext('2d'), genCanvas.width, genCanvas.height, genStyle, genSeed); }
  document.querySelectorAll('#genStyles button').forEach(b=>b.addEventListener('click',()=>{
    genStyle = b.dataset.gen;
    document.querySelectorAll('#genStyles button').forEach(x=>x.classList.toggle('is-on',x===b));
    renderGen();
  }));
  document.getElementById('genBtn')?.addEventListener('click',()=>{ genSeed = Math.random()*1e9; renderGen(); });
  document.getElementById('genDownload')?.addEventListener('click',()=>{
    const c = document.createElement('canvas'); c.width=1080; c.height=1920;
    drawGen(c.getContext('2d'),1080,1920,genStyle,genSeed);
    c.toBlob(blob=>{
      const a=document.createElement('a'); a.href=URL.createObjectURL(blob);
      a.download='wallpaperhub-'+genStyle+'.jpg'; a.click();
      setTimeout(()=>URL.revokeObjectURL(a.href),4000);
    },'image/jpeg',.92);
  });
  renderGen();

  const paletteInput = document.getElementById('paletteInput');
  document.getElementById('paletteBtn')?.addEventListener('click',()=>paletteInput.click());
  paletteInput?.addEventListener('change',()=>{
    const file = paletteInput.files[0]; if(!file) return;
    const img = new Image();
    img.onload = ()=>{
      const c=document.createElement('canvas'); const S=90;
      c.width=S; c.height=Math.max(1,Math.round(S*img.naturalHeight/img.naturalWidth));
      const cx=c.getContext('2d'); cx.drawImage(img,0,0,c.width,c.height);
      const d=cx.getImageData(0,0,c.width,c.height).data;
      const buckets=new Map();
      for(let i=0;i<d.length;i+=16){
        const r=Math.round(d[i]/32)*32, g=Math.round(d[i+1]/32)*32, b=Math.round(d[i+2]/32)*32;
        const key=r+','+g+','+b;
        const cur=buckets.get(key)||{r:0,g:0,b:0,n:0};
        cur.r+=d[i]; cur.g+=d[i+1]; cur.b+=d[i+2]; cur.n++;
        buckets.set(key,cur);
      }
      const colors=[...buckets.values()].sort((a,b)=>b.n-a.n).slice(0,6).map(v=>{
        const hex='#'+[v.r/v.n,v.g/v.n,v.b/v.n].map(x=>Math.round(x).toString(16).padStart(2,'0')).join('');
        return hex.toUpperCase();
      });
      const box=document.getElementById('swatches');
      box.innerHTML='';
      colors.forEach(hex=>{
        const el=document.createElement('div'); el.className='sx-swatch';
        el.innerHTML=`<i style="background:${hex}" title="انسخ ${hex}"></i><small>${hex}</small>`;
        el.querySelector('i').addEventListener('click',async()=>{
          try{ await navigator.clipboard.writeText(hex); }catch(e){}
          const t=document.getElementById('studioToast');
          if(t){ t.textContent='تم نسخ '+hex; t.classList.add('show'); setTimeout(()=>t.classList.remove('show'),1800); }
        });
        box.appendChild(el);
      });
      URL.revokeObjectURL(img.src);
    };
    img.src=URL.createObjectURL(file);
  });
})();

/* ===== Real app picker 2026-12-21 ===== */
function syncAppUI(){
  const grid = document.getElementById('appCatalog');
  if(!grid) return;
  if(!grid.children.length){
    APP_CATALOG.forEach(app=>{
      const b = document.createElement('button');
      b.type='button'; b.className='sx-appchip'; b.dataset.app=app.key;
      b.innerHTML = `<i style="background:linear-gradient(140deg,${app.color},${app.color}bb)">${app.symbol}</i><span>${app.label}</span>`;
      b.addEventListener('click',()=>{
        const dock = window.__appTarget === 'dock';
        const cur = dock ? (Array.isArray(d.dockApps) ? d.dockApps.slice() : DEFAULT_DOCK.slice())
                         : (Array.isArray(d.apps) ? d.apps.slice() : DEFAULT_APPS.slice());
        const idx = cur.indexOf(app.key), max = dock ? 4 : 12;
        if(idx>=0){ if(!dock && cur.length<=1){ toast('خلي تطبيقاً واحداً على الأقل'); return; } cur.splice(idx,1); }
        else { if(cur.length>=max){ toast(dock ? 'الدوك فيه 4 تطبيقات كحد أقصى' : 'الحد الأقصى 12 تطبيقاً'); return; } cur.push(app.key); }
        if(dock) d.dockApps = cur; else d.apps = cur;
        if(d.screenMode!=='home') d.screenMode='home';
        syncAppUI(); syncUI(); commit();
      });
      grid.appendChild(b);
    });
    document.getElementById('appsReset')?.addEventListener('click',()=>{ if(window.__appTarget==='dock') d.dockApps=DEFAULT_DOCK.slice(); else d.apps=DEFAULT_APPS.slice(); syncAppUI(); commit(); });
    document.getElementById('appsClear')?.addEventListener('click',()=>{ if(window.__appTarget==='dock'){ d.dockApps=[]; } else { d.apps=['phone']; toast('بقى الهاتف فقط، اختر تطبيقاتك'); } syncAppUI(); commit(); });
  }
  const dockMode = window.__appTarget === 'dock';
  const selected = dockMode ? (Array.isArray(d.dockApps) ? d.dockApps : DEFAULT_DOCK)
                            : (Array.isArray(d.apps) ? d.apps : DEFAULT_APPS);
  grid.querySelectorAll('.sx-appchip').forEach(b=>{
    const on = selected.includes(b.dataset.app);
    b.classList.toggle('is-on',on);
    b.setAttribute('aria-pressed',String(on));
  });
  const count = document.getElementById('appCount');
  if(count) count.textContent = selected.length + ' / ' + (dockMode ? 4 : 12);
}
syncAppUI();

/* ===== App target switch + per-app drag swap + tap grid to pick ===== */
(function(){
  window.__appTarget = 'screen';
  document.querySelectorAll('#appTargetSeg button').forEach(b=>b.addEventListener('click',()=>{
    window.__appTarget = b.dataset.appTarget;
    document.querySelectorAll('#appTargetSeg button').forEach(x=>x.classList.toggle('is-on',x===b));
    syncAppUI();
  }));

  function appCellAt(pt){
    if(d.screenMode!=='home') return null;
    const g = iconGrid(), apps = selectedApps();
    for(let i=0;i<apps.length;i++){
      const x=g.x+(i%g.cols)*(g.size+g.gap), y=g.y+Math.floor(i/g.cols)*g.rowStep;
      if(pt.x>=x&&pt.x<=x+g.size&&pt.y>=y&&pt.y<=y+g.size) return {zone:'screen',index:i};
    }
    const dock = dockApps(), b = dockBox(), size=150;
    const gap=(b.w-dock.length*size)/(dock.length+1);
    for(let i=0;i<dock.length;i++){
      const x=b.x+gap+i*(size+gap), y=b.y+(b.h-size)/2;
      if(pt.x>=x&&pt.x<=x+size&&pt.y>=y&&pt.y<=y+size) return {zone:'dock',index:i};
    }
    return null;
  }
  let dragApp = null;
  canvas.addEventListener('pointerdown',e=>{
    const cell = appCellAt(cpoint(e));
    if(cell){ dragApp = { ...cell, start:cpoint(e), moved:false }; window.__draggingApp = true; }
  }, true);
  canvas.addEventListener('pointermove',e=>{
    if(!dragApp) return;
    const pt=cpoint(e);
    if(Math.hypot(pt.x-dragApp.start.x,pt.y-dragApp.start.y)>70) dragApp.moved=true;
  }, true);
  canvas.addEventListener('pointercancel',()=>{
    // Same cleanup as pointerup, but a cancelled gesture is not a tap/swap:
    // without this __draggingApp stays true and canvas dragging dies.
    dragApp=null; window.__draggingApp = false;
  }, true);
  canvas.addEventListener('pointerup',e=>{
    if(!dragApp) return;
    const from=dragApp; dragApp=null; window.__draggingApp = false;
    const to=appCellAt(cpoint(e));
    if(from.moved && to && to.zone===from.zone && to.index!==from.index){
      const list = from.zone==='dock' ? (d.dockApps=dockApps().map(a=>a.key)) : (d.apps=selectedApps().map(a=>a.key));
      [list[from.index],list[to.index]]=[list[to.index],list[from.index]];
      syncAppUI(); commit();
      toast('تم تبديل مكان التطبيق');
      e.stopImmediatePropagation();
    } else if(!from.moved || (to && to.zone===from.zone && to.index===from.index)){
      // tap on the grid/dock opens the app picker for that zone
      window.__appTarget = from.zone;
      document.querySelectorAll('#appTargetSeg button').forEach(x=>x.classList.toggle('is-on',x.dataset.appTarget===from.zone));
      setTab('icons',{keepMode:true});
      syncAppUI();
    }
  }, true);
})();

/* ===== Widget style picker ===== */
(function(){
  const seg = document.getElementById('widgetStyleSeg');
  if(!seg) return;
  function syncWidgetStyle(){
    seg.querySelectorAll('button').forEach(b=>b.classList.toggle('is-on', b.dataset.widgetStyle === (d.widgetStyle||'glass')));
  }
  seg.querySelectorAll('button').forEach(b=>b.addEventListener('click',()=>{
    d.widgetStyle = b.dataset.widgetStyle;
    if(d.screenMode!=='home') d.screenMode='home';
    syncWidgetStyle(); commit();
  }));
  const origSync = syncUI;
  syncUI = function(){ origSync(); syncWidgetStyle(); };
  syncWidgetStyle();
})();

/* ===== Reliable app-picker opening: buttons + whole-box tap ===== */
(function(){
  function openPicker(zone){
    window.__appTarget = zone;
    document.querySelectorAll('#appTargetSeg button').forEach(x=>x.classList.toggle('is-on',x.dataset.appTarget===zone));
    if(d.screenMode!=='home') d.screenMode='home';
    setTab('icons',{keepMode:true});
    syncAppUI();
    toast(zone==='dock' ? 'اختر تطبيقات الدوك السفلي' : 'اختر تطبيقات الشاشة');
  }
  document.getElementById('pickAppsBtn')?.addEventListener('click',()=>openPicker('screen'));
  document.getElementById('pickDockBtn')?.addEventListener('click',()=>openPicker('dock'));
  let downAt=null;
  canvas.addEventListener('pointerdown',e=>{ downAt={x:e.clientX,y:e.clientY}; });
  canvas.addEventListener('pointercancel',()=>{ downAt=null; });
  canvas.addEventListener('click',e=>{
    if(d.screenMode!=='home') return;
    if(downAt && Math.hypot(e.clientX-downAt.x,e.clientY-downAt.y)>24) return; // was a drag
    const pt=cpoint(e), g=iconGrid();
    const inGrid = pt.x>=g.x-30 && pt.x<=g.x+g.w+30 && pt.y>=g.y-30 && pt.y<=g.y+g.h+30;
    const b=dockBox();
    const inDock = pt.x>=b.x && pt.x<=b.x+b.w && pt.y>=b.y && pt.y<=b.y+b.h;
    if(inDock) openPicker('dock');
    else if(inGrid) openPicker('screen');
  });
})();


/* ---------- boot ---------- */
wire(); syncUI(); render(); pushHist(true); initBattery();
if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => scheduleRender()).catch(() => {});
if (d.widgets.includes('weather')) refreshWeather(true);
let lastStamp = '';
setInterval(() => { if (document.hidden) return; const n = new Date(), st = d.clockStyle === 'analog' ? n.getSeconds() + ':' + n.getMinutes() : n.getMinutes() + ':' + n.getHours(); const full = st + d.clockStyle; if (full !== lastStamp) { lastStamp = full; scheduleRender(); } }, 1000);
if (/#(design|studioEditor)/.test(location.hash)) openEditor('look', { noPush: true });
window.WHStudio = { openEditor, closeEditor, getConfig: designConfig, render, openPublish: openPublishModal, setBackgroundFile: setLocalBackground, backgroundReady: () => bgPending || Promise.resolve(!!bg.image) };
initSupabase();
})();
