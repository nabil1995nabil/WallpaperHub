import { auth } from "./firebase.js";
import { supabase } from "./supabase.js";
import {
    GoogleAuthProvider,
    signInWithPopup,
    signInWithCredential,
    createUserWithEmailAndPassword,
    signInWithEmailAndPassword,
    updateProfile
} from "https://www.gstatic.com/firebasejs/10.13.2/firebase-auth.js";

const googleBtn = document.getElementById("googleBtn");
const email = document.getElementById("email");
const password = document.getElementById("password");
const loginBtn = document.getElementById("loginBtn");
const registerBtn = document.getElementById("registerBtn");
const inAndroidApp = Boolean(window.WallpaperHubAndroid);

// داخل تطبيق Android: Google كيمنع OAuth داخل WebView (صفحة بيضاء)،
// كنستعملو تسجيل الدخول الأصلي ديال التطبيق: الجسر كيرجع idToken
// وكنبدلوه بجلسة Firebase هنا داخل WebView.
window.__nativeGoogleIdToken = async (idToken) => {
    try {
        const { error } = await supabase.auth.signInWithIdToken({ provider: "google", token: idToken });
        if (error) throw error;
        location.href = "profile.html";
    } catch (supabaseError) {
        console.error("Supabase native Google login error:", supabaseError);
        try {
            const credential = GoogleAuthProvider.credential(idToken);
            await signInWithCredential(auth, credential);
            location.href = "profile.html";
        } catch (error) {
            console.error("Native Google login error:", error);
            alert(error.message || supabaseError.message || "حدث خطأ أثناء تسجيل الدخول");
        }
    }
};
window.__nativeGoogleIdTokenError = (code) => {
    console.error("Native Google login error:", code);
    if (code === "not-configured") {
        alert("تسجيل الدخول بـ Google باقي ما مهيأش في التطبيق");
    } else if (code !== "api-12501") { // 12501 = user cancelled
        alert("حدث خطأ أثناء تسجيل الدخول بـ Google");
    }
};

// =========================
// تسجيل عبر Google
// =========================
googleBtn.onclick = async () => {
    try {
        const provider = new GoogleAuthProvider();
        
        // إجبار اختيار الحساب في كل مرة
        provider.setCustomParameters({
            prompt: 'select_account'
        });

        if (inAndroidApp && typeof window.WallpaperHubAndroid.signInWithGoogle === "function") {
            // منتقي حسابات Google الأصلي في التطبيق: كيظهر جميع حسابات الهاتف،
            // والجسر كيرجع idToken لـ __nativeGoogleIdToken باش يتبدل بجلسة Supabase.
            window.WallpaperHubAndroid.signInWithGoogle();
            return;
        }
        if (inAndroidApp) {
            const { error } = await supabase.auth.signInWithOAuth({
                provider: "google",
                options: { redirectTo: "wallpaperhub://auth-callback" }
            });
            if (error) throw error;
            return;
        }

        const result = await signInWithPopup(auth, provider);
        console.log("Google login success:", result.user);
        
        // الانتقال بعد التأكد من النجاح
        location.href = "profile.html";

    } catch (error) {
        console.error("Google login error:", error);
        
        // رسائل خطأ أكثر وضوحاً
        let errorMessage = "حدث خطأ أثناء تسجيل الدخول";
        
        switch(error.code) {
            case 'auth/popup-blocked':
                errorMessage = "تم حظر النافذة المنبثقة. يرجى السماح بالنوافذ المنبثقة لهذا الموقع.";
                break;
            case 'auth/popup-closed-by-user':
                errorMessage = "تم إغلاق نافذة تسجيل الدخول.";
                break;
            case 'auth/cancelled-popup-request':
                errorMessage = "تم إلغاء طلب تسجيل الدخول.";
                break;
            case 'auth/unauthorized-domain':
                errorMessage = "هذا النطاق غير مصرح له. أضفه في إعدادات Firebase.";
                break;
            case 'auth/operation-not-allowed':
                errorMessage = "تسجيل الدخول عبر Google غير مفعل في Firebase Console.";
                break;
            default:
                errorMessage = error.message;
        }
        
        alert(errorMessage);
    }
};

// =========================
// إنشاء حساب
// =========================
registerBtn.onclick = async () => {
    try {
        if (!email.value || !password.value) {
            alert("يرجى إدخال البريد وكلمة المرور");
            return;
        }
        
        if (password.value.length < 6) {
            alert("كلمة المرور يجب أن تكون 6 أحرف على الأقل");
            return;
        }

        const userCredential = await createUserWithEmailAndPassword(
            auth,
            email.value,
            password.value
        );

        await updateProfile(userCredential.user, {
            displayName: "مستخدم WallpaperHub"
        });

        location.href = "profile.html";

    } catch (error) {
        console.error("Register error:", error);
        alert(error.message);
    }
};

// =========================
// تسجيل الدخول
// =========================
loginBtn.onclick = async () => {
    try {
        if (!email.value || !password.value) {
            alert("يرجى إدخال البريد وكلمة المرور");
            return;
        }

        await signInWithEmailAndPassword(
            auth,
            email.value,
            password.value
        );

        location.href = "profile.html";

    } catch (error) {
        console.error("Login error:", error);
        alert(error.message);
    }
};
