import { supabase, exchangeGoogleIdToken, disableGoogleAutoSelect } from "./supabase.js?v=20261226-logout-clear-1";

// كل الطرق (Google + البريد + باقي المنصات) تمر عبر Supabase Auth،
// فيكون id المستخدم واحداً (auth.users.id) مهما كانت طريقة الدخول بنفس البريد المؤكد.
const $ = (id) => document.getElementById(id);
const emailEl = $("email"), passEl = $("password"), nameEl = $("name"), confirmEl = $("confirmPassword");
const msg = $("msg"), submitBtn = $("submitBtn");
// الجسر يُفحص عند الضغط لا عند تحميل الصفحة، حتى لا يضيع منتقي
// الحسابات الأصلي إذا تأخر حقن الجسر داخل التطبيق.
const androidBridge = () => window.WallpaperHubAndroid || null;
const inAndroidApp = Boolean(androidBridge());
let mode = "login"; // login | signup | recovery | otp
let otpEmail = "";

// آخر طريقة دخول ناجحة في هذا الجهاز، لعرض زر «مستخدم مؤخراً».
const RECENT_KEY = "wh_last_auth_provider";
const PROVIDER_LABELS = {
  google: "المتابعة بواسطة Google",
  facebook: "المتابعة بواسطة Facebook",
  github: "المتابعة بواسطة GitHub",
  apple: "المتابعة بواسطة Apple",
  email: "المتابعة بالبريد الإلكتروني",
  face: "تسجيل الدخول بالوجه"
};
function rememberProvider(p) { try { localStorage.setItem(RECENT_KEY, p); } catch {} }
function recentProvider() { try { return localStorage.getItem(RECENT_KEY); } catch { return null; } }

// كشف الحساب المسجل من قبل بنفس البريد، مع الطريقة الأصلية، حتى لا ينشئ
// المستخدم حساباً ثانياً ولا يضيع إذا نسي كيف سجّل أول مرة. الفحص يتم في
// الخادم بمعدل طلبات محدود، ولا يرجع إلا: مسجل أم لا + طرق الدخول.
const PROVIDER_SHORT = { google: "Google", facebook: "Facebook", github: "GitHub", apple: "Apple", email: "البريد وكلمة المرور" };
let emailStatusCache = { email: "", data: null, at: 0 };
let socialWarnedFor = "";
let emailCheckTimer = null;

function validEmail(email) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email); }
function providerNames(providers) {
  return (providers || []).map((p) => PROVIDER_SHORT[p] || p).join(" و");
}
function duplicateMessage(status, context, provider) {
  if (!status?.registered) return "";
  const providers = status.providers || [];
  const names = providerNames(providers);
  const hasEmail = providers.includes("email");
  const hasGoogle = providers.includes("google");
  if (context === "social") {
    if (providers.includes(provider)) return "";
    return "هذا البريد مسجل من قبل بواسطة " + names + ". إذا تابعت بـ" +
      (PROVIDER_SHORT[provider] || provider) +
      " بنفس البريد المؤكد ستدخل إلى نفس الحساب ولن ينشأ حساب ثانٍ. اضغط الزر مرة أخرى للمتابعة.";
  }
  if (context === "login") {
    if (hasEmail) return "";
    return "هذا البريد مسجل من قبل بواسطة " + names +
      " فقط، وليس له كلمة مرور هنا. استعمل زر " + names + " بنفس البريد.";
  }
  // إنشاء حساب
  let text;
  if (hasGoogle && !hasEmail) {
    text = "هذا البريد مسجل من قبل بواسطة Google. لا تنشئ حساباً جديداً؛ اضغط زر Google وسجّل بنفس البريد.";
  } else if (hasEmail && !hasGoogle) {
    text = "هذا البريد مسجل من قبل بالبريد وكلمة المرور. سجّل الدخول بهما، أو استعمل «نسيت كلمة المرور؟».";
  } else if (hasEmail && hasGoogle) {
    text = "هذا البريد مسجل من قبل بالبريد وكلمة المرور وGoogle، وهو حساب واحد. سجّل الدخول بأي طريقة منهما.";
  } else {
    text = "هذا البريد مسجل من قبل بواسطة " + names + ". سجّل الدخول بنفس الطريقة.";
  }
  if (hasEmail && !status.emailConfirmed) {
    text += " ولم يُؤكَّد بريده بعد؛ أكّده من رسالة التأكيد المرسلة إليك.";
  }
  return text;
}
function showEmailHint(text, status) {
  const hint = $("emailHint");
  hint.hidden = !text;
  hint.textContent = text || "";
  emailEl.closest(".field").classList.toggle("invalid", Boolean(text));
  const providers = status?.providers || [];
  document.querySelectorAll("#socialRow .social-btn").forEach((b) => {
    b.classList.toggle("suggested", Boolean(text) && providers.includes(b.dataset.provider));
  });
}
async function checkEmailStatus(email, force = false) {
  email = String(email || "").trim().toLowerCase();
  if (!validEmail(email)) return null;
  if (!force && emailStatusCache.email === email && Date.now() - emailStatusCache.at < 60000) {
    return emailStatusCache.data;
  }
  try {
    const r = await fetch("/api/auth/email-status", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email })
    });
    if (!r.ok) return null;
    const data = await r.json();
    if (!data?.success) return null;
    emailStatusCache = { email, data, at: Date.now() };
    return data;
  } catch { return null; }
}
async function refreshEmailHint(context = mode, force = false) {
  const email = emailEl.value.trim().toLowerCase();
  if (!validEmail(email) || mode === "otp" || mode === "recovery") {
    showEmailHint("", null);
    return null;
  }
  const status = await checkEmailStatus(email, force);
  if (emailEl.value.trim().toLowerCase() !== email) return status;
  showEmailHint(duplicateMessage(status, context), status);
  return status;
}
emailEl.addEventListener("input", () => {
  socialWarnedFor = "";
  showEmailHint("", null);
  clearTimeout(emailCheckTimer);
  emailCheckTimer = setTimeout(() => refreshEmailHint(mode), 800);
});
emailEl.addEventListener("blur", () => refreshEmailHint(mode));

function show(text, ok = false) { msg.textContent = text; msg.classList.toggle("ok", ok); }
function busy(on) { submitBtn.disabled = on; submitBtn.textContent = on ? "جارٍ..." : (mode === "signup" ? "إنشاء الحساب" : mode === "recovery" ? "حفظ كلمة المرور الجديدة" : "تسجيل الدخول"); }
function friendly(error) {
  const m = String(error?.message || "");
  if (/Invalid login credentials/i.test(m)) return "البريد أو كلمة المرور غير صحيحة.";
  if (/already registered|already exists/i.test(m)) return "هذا البريد مسجل من قبل. سجّل الدخول أو استعمل Google بنفس البريد.";
  if (/Email not confirmed/i.test(m)) return "أكّد بريدك من رسالة التأكيد المرسلة إليك أولاً.";
  if (/Password should be/i.test(m)) return "كلمة المرور قصيرة. استعمل 6 أحرف على الأقل.";
  if (/nonce/i.test(m)) return "انتهت محاولة تسجيل Google. اضغط زر Google وحاول من جديد.";
  if (/failed to fetch|network|load failed/i.test(m)) return "تعذر الاتصال بخادم الحسابات من هذا المتصفح. جرّب من جديد، أو أوقف حظر الإعلانات/حماية التتبع لهذا الموقع، أو سجّل بالبريد وكلمة المرور.";
  if (/rate limit|too many/i.test(m)) return "محاولات كثيرة. انتظر قليلاً ثم حاول من جديد.";
  if (/expired|invalid.*token|otp/i.test(m)) return "الرمز غير صحيح أو انتهت صلاحيته. اطلب رسالة جديدة.";
  return m || "حدث خطأ. حاول من جديد.";
}
// بعض المتصفحات (Mi وغيره) قد تؤخر حفظ الجلسة أو تتجاهل التنقل النسبي
// بعد إغلاق نافذة Google، فيبقى المستخدم في صفحة الدخول رغم نجاحه.
// التنقل هنا مطلق وبـreplace (لا رجوع لصفحة الدخول بزر الرجوع)،
// مع محاولة ثانية احتياطية إذا لم يغادر المتصفح الصفحة.
let redirecting = false;
function goTo(path) {
  if (redirecting) return;
  redirecting = true;
  show("تم تسجيل الدخول. جارٍ تحويلك...", true);
  const url = new URL(path, location.origin).href;
  try { location.replace(url); } catch { location.href = url; }
  setTimeout(() => { if (!document.hidden) location.assign(url); }, 1200);
}
function goProfile() { goTo("/profile.html"); }
function goHome() { goTo("/home.html"); }

// أيقونة الطريقة المستعملة مؤخراً داخل الزر الواسع.
function providerIcon(p) {
  if (p === "google") return '<img src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg" alt="">';
  if (p === "facebook") return '<svg viewBox="0 0 24 24" width="22" height="22" fill="#1877f2"><path d="M13.5 21v-7h2.4l.4-3h-2.8V9.1c0-.9.3-1.5 1.6-1.5h1.3V4.9c-.3 0-1.1-.1-2.1-.1-2.1 0-3.6 1.3-3.6 3.7V11H8.3v3h2.4v7h2.8z"/></svg>';
  if (p === "github") return '<svg viewBox="0 0 24 24" width="22" height="22" fill="#111827"><path d="M12 2a10 10 0 0 0-3.2 19.5c.5.1.7-.2.7-.5v-1.7c-2.8.6-3.4-1.2-3.4-1.2-.4-1.2-1.1-1.5-1.1-1.5-.9-.6.1-.6.1-.6 1 .1 1.5 1 1.5 1 .9 1.6 2.4 1.1 3 .9.1-.7.4-1.1.6-1.4-2.2-.2-4.6-1.1-4.6-4.9 0-1.1.4-2 1-2.7-.1-.2-.4-1.2.1-2.6 0 0 .8-.3 2.7 1a9.4 9.4 0 0 1 5 0c1.9-1.3 2.7-1 2.7-1 .5 1.4.2 2.4.1 2.6.6.7 1 1.6 1 2.7 0 3.8-2.4 4.7-4.6 4.9.4.3.7.9.7 1.9V21c0 .3.2.6.7.5A10 10 0 0 0 12 2z"/></svg>';
  if (p === "apple") return '<svg viewBox="0 0 24 24" width="22" height="22" fill="#111827"><path d="M16.7 12.9c0-2.4 2-3.6 2.1-3.6-1.1-1.7-2.9-1.9-3.5-1.9-1.5-.2-2.9.9-3.7.9-.8 0-1.9-.9-3.2-.8-1.6 0-3.1 1-4 2.4-1.7 2.9-.4 7.3 1.2 9.7.8 1.2 1.8 2.5 3 2.4 1.2 0 1.7-.8 3.1-.8s1.9.8 3.2.7c1.3 0 2.2-1.2 3-2.4.9-1.4 1.3-2.7 1.3-2.8-.1 0-2.5-1-2.5-3.8zM14.2 5.6c.7-.8 1.1-1.9 1-3-1 0-2.1.6-2.8 1.4-.6.7-1.2 1.9-1 3 1 .1 2.1-.6 2.8-1.4z"/></svg>';
  if (p === "face") return '<svg class="face-id-icon" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17V11a4 4 0 0 1 4-4h6"/><path d="M31 7h6a4 4 0 0 1 4 4v6"/><path d="M41 31v6a4 4 0 0 1-4 4h-6"/><path d="M17 41h-6a4 4 0 0 1-4-4v-6"/><path d="M17 19v3"/><path d="M31 19v3"/><path d="M24 18v8h-3"/><path d="M17 32c2 2.4 4.4 3.6 7 3.6s5-1.2 7-3.6"/></svg>';
  return '<span class="material">mail</span>';
}

// ترتيب الأزرار كما طلب نبيل:
// - دخول + سجّل من قبل: زر واسع للطريقة الأخيرة بشارة زرقاء «مستخدم مؤخراً».
// - دخول + أول مرة: زر تسجيل بالوجه واسع، وتحته منصات التسجيل.
// - إنشاء حساب: لا زر «مؤخراً»، كل المنصات ظاهرة وزر الوجه جنب Google.
function renderAuthButtons() {
  const recent = recentProvider();
  const showRecent = mode === "login" && recent && PROVIDER_LABELS[recent];
  $("recentBtn").hidden = !showRecent;
  if (showRecent) {
    $("recentIcon").innerHTML = providerIcon(recent);
    $("recentLabel").textContent = PROVIDER_LABELS[recent];
  }
  $("faceBtn").hidden = !(mode === "login" && !showRecent);
  $("faceIconBtn").hidden = mode !== "signup";
  document.querySelector(".divider").hidden = mode === "otp" || mode === "recovery";
  $("socialRow").hidden = mode === "otp" || mode === "recovery";
  $("otpForm").hidden = mode !== "otp";
  $("authForm").hidden = mode === "otp";
}

// Google داخل التطبيق: المنتقي الأصلي يرجع idToken ويتبدل بجلسة Supabase.
window.__nativeGoogleIdToken = async (idToken) => {
  const { error } = await exchangeGoogleIdToken(idToken).catch((e) => ({ error: e }));
  if (error) { show(friendly(error)); return; }
  rememberProvider("google");
  goProfile();
};
window.__nativeGoogleIdTokenError = () => show("تعذر تسجيل Google. حاول من جديد أو استعمل البريد.");

// التحقق من المنصات المفعّلة فعلاً قبل التوجيه، حتى لا يضيع المستخدم في صفحة خطأ.
// حالياً Google والبريد فقط؛ Facebook وGitHub وApple تحتاج تفعيلاً في إعدادات
// Supabase وحساب مطوّر عند كل منصة، وبعد تفعيلها يعمل نفس هذا الكود مباشرة.
const SUPABASE_URL = "https://etuayfsoldimixslaqxx.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImV0dWF5ZnNvbGRpbWl4c2xhcXh4Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODgxODgzNTksImV4cCI6MjEwMzc2NDM1OX0.Fq2UxDG8pSdxvStSkEeokeXxwP57AbEKy17WFhvKHRw";
let enabledProviders = null;
async function providerEnabled(p) {
  if (p === "google") return true;
  try {
    if (!enabledProviders) {
      const r = await fetch(SUPABASE_URL + "/auth/v1/settings", { headers: { apikey: SUPABASE_ANON_KEY } });
      enabledProviders = (await r.json()).external || {};
    }
    return Boolean(enabledProviders[p]);
  } catch { return false; }
}


// تسجيل Google في الموقع بالطريقة القديمة (Google Identity Services):
// نافذة اختيار حساب تظهر جميع حسابات Google المسجلة في المتصفح،
// وترجع idToken يتبدل بجلسة Supabase بنفس id. بلا OAuth redirect.
//
// nonce ضروري هنا: Google يضع nonce داخل id_token، وSupabase يرفض
// التبديل إذا لم يصله نفس nonce («Passed nonce and nonce in id_token
// should either both exist or not»). الطريقة الصحيحة: نولّد nonce
// عشوائياً لكل محاولة، نعطي Google بصمته SHA-256 في initialize،
// ونعطي Supabase القيمة الخام في signInWithIdToken.
let googleGisPromise = null;
let googleClientId = "";
let googleGisBusy = false;
async function createGoogleNonce() {
  const raw = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw));
  const hashed = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return { raw, hashed };
}
async function ensureGoogleIdentity() {
  if (googleClientId && window.google?.accounts?.id) return googleClientId;
  if (!googleGisPromise) {
    googleGisPromise = (async () => {
      const [config] = await Promise.all([
        fetch("/api/auth/google-config", { cache: "no-store", headers: { Accept: "application/json" } })
          .then(async (r) => { if (!r.ok) throw new Error("config"); return r.json(); }),
        window.google?.accounts?.id ? Promise.resolve() : new Promise((resolve, reject) => {
          const script = document.createElement("script");
          script.src = "https://accounts.google.com/gsi/client";
          script.async = true; script.defer = true;
          script.onload = resolve; script.onerror = reject;
          document.head.appendChild(script);
        })
      ]);
      googleClientId = String(config?.clientId || "").trim();
      if (!googleClientId || !window.google?.accounts?.id) throw new Error("config");
      return googleClientId;
    })().catch((e) => { googleGisPromise = null; googleClientId = ""; throw e; });
  }
  return googleGisPromise;
}
async function googleWebLogin() {
  try {
    const clientId = await ensureGoogleIdentity();
    // nonce جديد لكل محاولة، وinitialize من جديد حتى يرتبط منتقي
    // الحسابات والزر الرسمي الاحتياطي بنفس nonce هذه المحاولة.
    const nonce = await createGoogleNonce();
    document.getElementById("googleGisMount")?.remove();
    window.google.accounts.id.initialize({
      client_id: clientId,
      ux_mode: "popup",
      auto_select: false,
      cancel_on_tap_outside: true,
      nonce: nonce.hashed,
      callback: async (response) => {
        if (googleGisBusy) return;
        googleGisBusy = true;
        try {
          if (!response?.credential) throw new Error("لم يصل رمز التحقق من Google.");
          const { error } = await exchangeGoogleIdToken(response.credential, nonce.raw).catch((e) => ({ error: e }));
          if (error) throw error;
          rememberProvider("google");
          goProfile();
        } catch (error) { show(friendly(error)); }
        finally { googleGisBusy = false; }
      }
    });
    // لا نستعمل One Tap/prompt: في Mi وغيره يظهر حساباً واحداً محفوظاً
    // في المتصفح. نوقف الاختيار التلقائي ونعرض زر Google الرسمي؛
    // ضغطه يفتح منتقي الحسابات بجميع الحسابات وخيار إضافة حساب آخر.
    window.google.accounts.id.cancel?.();
    window.google.accounts.id.disableAutoSelect?.();
    let mount = document.getElementById("googleGisMount");
    if (!mount) {
      mount = document.createElement("div");
      mount.id = "googleGisMount";
      mount.style.cssText = "display:flex;justify-content:center;margin-top:12px";
      document.getElementById("socialRow")?.after(mount);
    }
    mount.replaceChildren();
    window.google.accounts.id.renderButton(mount, {
      type: "standard", theme: "outline", size: "large",
      shape: "pill", text: "continue_with", logo_alignment: "left", locale: "ar"
    });
    show("اضغط زر Google الرسمي لاختيار حسابك أو إضافة حساب آخر.");
    mount.scrollIntoView({ block: "center", behavior: "smooth" });
  } catch {
    show("تعذر تحميل تسجيل Google. حاول من جديد أو استعمل البريد.");
  }
}

async function socialLogin(provider) {
  show("");
  if (provider === "face") {
    // تسجيل الوجه (Passkey) سيُطوَّر لاحقاً؛ الزر موجود في مكانه من الآن.
    show("تسجيل الدخول بالوجه قادم قريباً. استعمل Google أو البريد الآن.");
    return;
  }
  if (provider === "email") { emailEl.focus(); return; }
  // إذا كتب بريده وهو مسجل بطريقة أخرى، نعلمه أولاً تحت خانة البريد،
  // والضغطة الثانية تتابع إلى نفس الحساب (لا حساب ثانٍ بنفس البريد).
  const typedEmail = emailEl.value.trim().toLowerCase();
  if (validEmail(typedEmail)) {
    const status = await checkEmailStatus(typedEmail, true);
    const warn = duplicateMessage(status, "social", provider);
    if (warn && socialWarnedFor !== provider + ":" + typedEmail) {
      socialWarnedFor = provider + ":" + typedEmail;
      showEmailHint(warn, status);
      emailEl.scrollIntoView({ block: "center", behavior: "smooth" });
      return;
    }
    if (!warn) showEmailHint("", null);
  }
  if (provider === "google") {
    // الطريقة القديمة التي كانت تعمل قبل صفحة التسجيل الجديدة:
    // - داخل التطبيق: منتقي حسابات Google الأصلي يظهر جميع حسابات الهاتف،
    //   والجسر يرجع idToken يتبدل بجلسة Supabase (نفس id).
    // - في الموقع: Google Identity Services بنافذة منبثقة تظهر جميع الحسابات،
    //   وترجع idToken لنفس التبديل. لا نستعمل OAuth redirect هنا، فلا يظهر
    //   خطأ redirect_uri_mismatch لأن رابط رجوع Supabase غير مصرّح عند Google.
    const bridge = androidBridge();
    if (bridge?.signInWithGoogle) { bridge.signInWithGoogle(); return; }
    if (bridge) { show("حدّث التطبيق لآخر نسخة لتسجيل Google، أو استعمل البريد الآن."); return; }
    await googleWebLogin();
    return;
  }
  if (!(await providerEnabled(provider))) {
    const names = { facebook: "Facebook", github: "GitHub", apple: "Apple" };
    show("تسجيل " + (names[provider] || provider) + " لم يُفعَّل بعد في إعدادات المشروع. استعمل Google أو البريد الآن.");
    return;
  }
  const { error } = await supabase.auth.signInWithOAuth({
    provider,
    options: {
      redirectTo: location.origin + "/login.html",
      queryParams: provider === "google" ? { prompt: "select_account" } : undefined
    }
  });
  if (error) show(friendly(error));
}
$("recentBtn").onclick = () => socialLogin(recentProvider() || "google");
$("faceBtn").onclick = () => socialLogin("face");
document.querySelectorAll("#socialRow .social-btn").forEach((b) => {
  b.onclick = () => socialLogin(b.dataset.provider);
});

$("togglePass").onclick = () => {
  passEl.type = passEl.type === "password" ? "text" : "password";
  $("togglePass").textContent = passEl.type === "password" ? "visibility" : "visibility_off";
};

$("toggleConfirm").onclick = () => {
  confirmEl.type = confirmEl.type === "password" ? "text" : "password";
  $("toggleConfirm").textContent = confirmEl.type === "password" ? "visibility" : "visibility_off";
};

// تأكيد كلمة المرور عند إنشاء الحساب: تحقق مباشر أثناء الكتابة.
function checkConfirm() {
  const hint = $("confirmHint"), field = $("confirmField");
  if (mode !== "signup" || !confirmEl.value) {
    hint.hidden = true; field.classList.remove("valid", "invalid");
    return mode !== "signup" || !confirmEl.value;
  }
  const ok = confirmEl.value === passEl.value;
  hint.hidden = false;
  hint.textContent = ok ? "كلمتا المرور متطابقتان ✓" : "كلمتا المرور غير متطابقتين";
  hint.className = "confirm-hint " + (ok ? "ok" : "bad");
  field.classList.toggle("valid", ok);
  field.classList.toggle("invalid", !ok);
  return ok;
}
confirmEl.addEventListener("input", checkConfirm);
passEl.addEventListener("input", checkConfirm);

function setMode(next) {
  mode = next;
  $("nameField").hidden = mode !== "signup";
  $("confirmField").hidden = mode !== "signup";
  $("forgotRow").hidden = mode !== "login";
  if (mode !== "signup") { confirmEl.value = ""; checkConfirm(); }
  $("heroTitle").textContent = mode === "signup" ? "أنشئ حسابك" : mode === "otp" ? "تأكيد بريدك" : "مرحباً بعودتك";
  $("heroSub").textContent = mode === "signup" ? "ابدأ رحلتك مع الخلفيات." : mode === "otp" ? "خطوة أخيرة وتصبح داخل حسابك." : "أكمل من حيث توقفت.";
  $("switchHint").textContent = mode === "signup" ? "لديك حساب؟" : "ليس لديك حساب؟";
  $("switchBtn").textContent = mode === "signup" ? "تسجيل الدخول" : "إنشاء حساب";
  document.querySelector(".switch-text").hidden = mode === "otp";
  passEl.autocomplete = mode === "signup" ? "new-password" : "current-password";
  show(""); busy(false); renderAuthButtons();
  if (mode === "login" || mode === "signup") refreshEmailHint(mode);
  else showEmailHint("", null);
}
$("switchBtn").onclick = () => setMode(mode === "login" ? "signup" : "login");

$("forgotBtn").onclick = async () => {
  const email = emailEl.value.trim();
  if (!email) { show("أدخل بريدك أولاً ثم اضغط نسيت كلمة المرور."); emailEl.focus(); return; }
  const known = await checkEmailStatus(email, true);
  const socialOnly = duplicateMessage(known, "login");
  if (socialOnly) { showEmailHint(socialOnly, known); show(""); return; }
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: location.origin + "/login.html"
  });
  show(error ? friendly(error) : "أرسلنا رابط إعادة تعيين كلمة المرور إلى بريدك.", !error);
};

// خانة رمز التحقق بعد إنشاء الحساب.
function openOtp(email) {
  otpEmail = email;
  $("otpEmail").textContent = email;
  $("otpCode").value = "";
  $("otpMsg").textContent = "";
  setMode("otp");
  $("otpCode").focus();
}
$("otpForm").onsubmit = async (e) => {
  e.preventDefault();
  const token = $("otpCode").value.trim();
  const otpMsg = $("otpMsg");
  if (!/^\d{6}$/.test(token)) { otpMsg.textContent = "أدخل رمز التحقق المكوّن من 6 أرقام."; return; }
  $("otpBtn").disabled = true;
  const { data, error } = await supabase.auth.verifyOtp({ email: otpEmail, token, type: "signup" });
  $("otpBtn").disabled = false;
  if (error || !data.session) { otpMsg.textContent = friendly(error); return; }
  rememberProvider("email");
  goHome();
};
$("otpResend").onclick = async () => {
  const { error } = await supabase.auth.resend({ type: "signup", email: otpEmail });
  $("otpMsg").textContent = error ? friendly(error) : "أعدنا إرسال رسالة التأكيد إلى بريدك.";
  $("otpMsg").classList.toggle("ok", !error);
};
$("otpBack").onclick = () => setMode("login");

$("authForm").onsubmit = async (e) => {
  e.preventDefault();
  const email = emailEl.value.trim(), password = passEl.value;
  if (mode === "recovery") {
    if (password.length < 6) { show("كلمة المرور يجب أن تكون 6 أحرف على الأقل."); return; }
    busy(true);
    const { error } = await supabase.auth.updateUser({ password });
    busy(false);
    if (error) { show(friendly(error)); return; }
    show("تم تغيير كلمة المرور.", true); goProfile(); return;
  }
  if (!email || !password) { show("أدخل البريد وكلمة المرور."); return; }
  busy(true); show("");
  try {
    if (mode === "signup") {
      if (password.length < 6) throw new Error("Password should be at least 6 characters");
      if (!confirmEl.value) { show("أدخل تأكيد كلمة المرور."); confirmEl.focus(); return; }
      if (confirmEl.value !== password) { checkConfirm(); show("كلمتا المرور غير متطابقتين. تأكد منهما."); confirmEl.focus(); return; }
      const existing = await refreshEmailHint("signup", true);
      if (existing?.registered) { show(""); emailEl.focus(); return; }
      const { data, error } = await supabase.auth.signUp({
        email, password,
        options: {
          emailRedirectTo: location.origin + "/login.html",
          data: { full_name: nameEl.value.trim() || "مستخدم WallpaperHub" }
        }
      });
      if (error) throw error;
      if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        const dup = await refreshEmailHint("signup", true);
        if (!dup?.registered) {
          showEmailHint("هذا البريد مسجل من قبل. سجّل الدخول بالطريقة التي استعملتها أول مرة.", null);
        }
        show(""); emailEl.focus(); return;
      }
      if (data.session) { rememberProvider("email"); goHome(); return; }
      // لا جلسة بعد: رسالة التأكيد في الطريق، نطلب رمز التحقق.
      openOtp(email);
    } else {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
      rememberProvider("email");
      goProfile();
    }
  } catch (error) {
    show(friendly(error));
    const m = String(error?.message || "");
    if (/already registered|already exists/i.test(m)) {
      await refreshEmailHint("signup", true);
    } else if (mode === "login" && /Invalid login credentials/i.test(m)) {
      // ربما سجّل بـGoogle ونسي: نذكّره بالطريقة الأصلية تحت البريد.
      await refreshEmailHint("login", true);
    }
  }
  finally { busy(false); }
};

// رجوع من منصة تسجيل أو رابط تأكيد/استعادة: الجلسة توصل في الرابط.
(async () => {
  renderAuthButtons();
  const hash = new URLSearchParams(location.hash.slice(1));
  if (hash.get("type") === "recovery") {
    mode = "recovery";
    $("heroTitle").textContent = "كلمة مرور جديدة";
    $("heroSub").textContent = "اختر كلمة مرور جديدة لحسابك.";
    emailEl.closest(".field").hidden = true;
    $("confirmField").hidden = true;
    $("forgotRow").hidden = true;
    busy(false); renderAuthButtons();
    return;
  }
  // إذا كانت الجلسة موجودة أصلاً (سجّل بنجاح وبقي في هذه الصفحة، أو
  // رجع إليها وهو داخل حسابه) نحوّله مباشرة إلى البروفايل، بدل تركه
  // في صفحة الدخول. بعض المتصفحات تتأخر في إظهار الجلسة المحفوظة،
  // لذا نعيد المحاولة مرات قصيرة، ونراقب حدث الدخول أيضاً.
  const redirectIfSignedIn = (session) => {
    if (!session || mode === "recovery") return false;
    const provider = session.user?.app_metadata?.provider;
    if (provider && PROVIDER_LABELS[provider]) rememberProvider(provider);
    goProfile();
    return true;
  };
  supabase.auth.onAuthStateChange((event, session) => {
    if ((event === "SIGNED_IN" || event === "INITIAL_SESSION") && session) {
      // تأجيل قصير حتى لا نتصادم مع قفل الجلسة أثناء حدث الدخول نفسه.
      setTimeout(() => redirectIfSignedIn(session), 50);
    }
  });
  for (let attempt = 0; attempt < 6 && !redirecting; attempt++) {
    try {
      const { data } = await supabase.auth.getSession();
      if (redirectIfSignedIn(data?.session)) return;
    } catch { /* نعيد المحاولة */ }
    await new Promise((r) => setTimeout(r, 600));
  }
})();

// زر 🛑: يفتح ويغلق النافذة المعلّقة التي تشرح أن نفس البريد = نفس الحساب.
(() => {
  const btn = $("accountWarningBtn"), pop = $("accountWarningPop");
  if (!btn || !pop) return;
  const setOpen = (open) => {
    pop.hidden = !open;
    btn.setAttribute("aria-expanded", String(open));
  };
  btn.addEventListener("click", () => setOpen(pop.hidden));
  $("accountWarningClose")?.addEventListener("click", () => { setOpen(false); btn.focus(); });
  document.addEventListener("click", (e) => {
    if (!pop.hidden && !e.target.closest(".account-warning-wrap")) setOpen(false);
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !pop.hidden) { setOpen(false); btn.focus(); }
  });
})();

if (new URLSearchParams(location.search).get("logged_out") === "1") { void disableGoogleAutoSelect(); }
