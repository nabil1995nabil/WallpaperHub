import { supabase } from "./supabase.js";

// كل الطرق (Google + البريد) تمر عبر Supabase Auth، فيكون id المستخدم
// واحداً (auth.users.id) مهما كانت طريقة الدخول بنفس البريد المؤكد.
const $ = (id) => document.getElementById(id);
const emailEl = $("email"), passEl = $("password"), nameEl = $("name");
const msg = $("msg"), submitBtn = $("submitBtn");
const inAndroidApp = Boolean(window.WallpaperHubAndroid);
let mode = "login"; // login | signup | recovery

function show(text, ok = false) { msg.textContent = text; msg.classList.toggle("ok", ok); }
function busy(on) { submitBtn.disabled = on; submitBtn.textContent = on ? "جارٍ..." : (mode === "signup" ? "إنشاء الحساب" : mode === "recovery" ? "حفظ كلمة المرور الجديدة" : "تسجيل الدخول"); }
function friendly(error) {
  const m = String(error?.message || "");
  if (/Invalid login credentials/i.test(m)) return "البريد أو كلمة المرور غير صحيحة.";
  if (/already registered|already exists/i.test(m)) return "هذا البريد مسجل من قبل. سجّل الدخول أو استعمل Google بنفس البريد.";
  if (/Email not confirmed/i.test(m)) return "أكّد بريدك من رابط التأكيد المرسل إليك أولاً.";
  if (/Password should be/i.test(m)) return "كلمة المرور قصيرة. استعمل 6 أحرف على الأقل.";
  if (/rate limit|too many/i.test(m)) return "محاولات كثيرة. انتظر قليلاً ثم حاول من جديد.";
  return m || "حدث خطأ. حاول من جديد.";
}
function goProfile() { location.href = "profile.html"; }

// Google داخل التطبيق: المنتقي الأصلي يرجع idToken ويتبدل بجلسة Supabase.
window.__nativeGoogleIdToken = async (idToken) => {
  const { error } = await supabase.auth.signInWithIdToken({ provider: "google", token: idToken });
  if (error) { show(friendly(error)); return; }
  goProfile();
};
window.__nativeGoogleIdTokenError = () => show("تعذر تسجيل Google. حاول من جديد أو استعمل البريد.");

async function googleLogin() {
  show("");
  if (inAndroidApp && window.WallpaperHubAndroid.signInWithGoogle) {
    window.WallpaperHubAndroid.signInWithGoogle();
    return;
  }
  const { error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: location.origin + "/login.html",
      queryParams: { prompt: "select_account" }
    }
  });
  if (error) show(friendly(error));
}
$("googleBtn").onclick = googleLogin;
$("googleIconBtn").onclick = googleLogin;

$("togglePass").onclick = () => {
  passEl.type = passEl.type === "password" ? "text" : "password";
  $("togglePass").textContent = passEl.type === "password" ? "visibility" : "visibility_off";
};

$("switchBtn").onclick = () => {
  mode = mode === "login" ? "signup" : "login";
  $("nameField").hidden = mode !== "signup";
  $("heroTitle").textContent = mode === "signup" ? "أنشئ حسابك" : "مرحباً بعودتك";
  $("heroSub").textContent = mode === "signup" ? "ابدأ رحلتك مع الخلفيات." : "أكمل من حيث توقفت.";
  $("switchHint").textContent = mode === "signup" ? "لديك حساب؟" : "ليس لديك حساب؟";
  $("switchBtn").textContent = mode === "signup" ? "تسجيل الدخول" : "إنشاء حساب";
  passEl.autocomplete = mode === "signup" ? "new-password" : "current-password";
  show(""); busy(false);
};

$("forgotBtn").onclick = async () => {
  const email = emailEl.value.trim();
  if (!email) { show("أدخل بريدك أولاً ثم اضغط نسيت كلمة المرور."); emailEl.focus(); return; }
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: location.origin + "/login.html"
  });
  show(error ? friendly(error) : "أرسلنا رابط إعادة تعيين كلمة المرور إلى بريدك.", !error);
};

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
      const { data, error } = await supabase.auth.signUp({
        email, password,
        options: {
          emailRedirectTo: location.origin + "/login.html",
          data: { full_name: nameEl.value.trim() || "مستخدم WallpaperHub" }
        }
      });
      if (error) throw error;
      if (data.session) { goProfile(); return; }
      show("أنشأنا حسابك. أكّد بريدك من الرابط المرسل إليك ثم سجّل الدخول.", true);
      mode = "login"; $("switchBtn").click();
    } else {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
      goProfile();
    }
  } catch (error) { show(friendly(error)); }
  finally { busy(false); }
};

// رجوع من Google أو رابط تأكيد/استعادة: الجلسة توصل في الرابط.
(async () => {
  const hash = new URLSearchParams(location.hash.slice(1));
  if (hash.get("type") === "recovery") {
    mode = "recovery";
    $("heroTitle").textContent = "كلمة مرور جديدة";
    $("heroSub").textContent = "اختر كلمة مرور جديدة لحسابك.";
    emailEl.closest(".field").hidden = true;
    busy(false);
    return;
  }
  const { data } = await supabase.auth.getSession();
  if (data.session && (hash.get("access_token") || new URLSearchParams(location.search).get("code"))) {
    goProfile();
  }
})();
