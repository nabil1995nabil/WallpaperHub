import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = "https://etuayfsoldimixslaqxx.supabase.co";

const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImV0dWF5ZnNvbGRpbWl4c2xhcXh4Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODgxODgzNTksImV4cCI6MjEwMzc2NDM1OX0.Fq2UxDG8pSdxvStSkEeokeXxwP57AbEKy17WFhvKHRw";

// بعض المتصفحات (Mi وغيره) قد تعلّق قفل الجلسة (navigator.locks)
// فيبقى تسجيل الدخول معلّقاً في صفحة الدخول رغم نجاحه عند الخادم.
// ننتظر القفل مدة قصيرة فقط، ثم نكمل بدونه بدل التعليق إلى الأبد.
async function whAuthLock(name, acquireTimeout, fn) {
    if (typeof navigator === "undefined" || !navigator.locks?.request) return fn();
    const controller = new AbortController();
    const waitMs = acquireTimeout > 0 ? Math.min(acquireTimeout, 4000) : 4000;
    const timer = setTimeout(() => controller.abort(), waitMs);
    try {
        return await navigator.locks.request(name, { signal: controller.signal }, fn);
    } catch (error) {
        if (error?.name === "AbortError") return fn();
        throw error;
    } finally {
        clearTimeout(timer);
    }
}

export const supabase = createClient(
    SUPABASE_URL,
    SUPABASE_ANON_KEY,
    { auth: { lock: whAuthLock } }
);


// بعض المتصفحات (مثل Mi Browser بحماية التتبع/حظر الإعلانات) تحظر
// الاتصال المباشر من الصفحة إلى خادم الحسابات، فيظهر «Failed to fetch»
// بعد اختيار حساب Google رغم أن المنتقي اشتغل. الحل: إعادة المحاولة
// مرة، ثم تبديل رمز Google عبر خادم موقعنا نفسه (نفس النطاق، لا يُحظر)
// وحفظ الجلسة محلياً بنفس صيغة مكتبة الحسابات.
const WH_AUTH_STORAGE_KEY = "sb-etuayfsoldimixslaqxx-auth-token";
function whIsNetworkError(error) {
    return /failed to fetch|network|load failed|fetch/i.test(String(error?.message || error || ""));
}
export async function exchangeGoogleIdToken(idToken, nonce) {
    let lastError = null;
    for (let attempt = 0; attempt < 2; attempt++) {
        try {
            const result = await supabase.auth.signInWithIdToken({
                provider: "google", token: idToken,
                ...(nonce ? { nonce } : {})
            });
            if (!result.error) return result;
            lastError = result.error;
            if (!whIsNetworkError(result.error)) return result;
        } catch (error) {
            lastError = error;
            if (!whIsNetworkError(error)) throw error;
        }
        await new Promise((r) => setTimeout(r, 700));
    }
    // الطريق البديل عبر خادم الموقع
    const response = await fetch("/api/auth/google-id-token", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ id_token: idToken, ...(nonce ? { nonce } : {}) }),
        cache: "no-store"
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data?.session?.access_token) {
        throw new Error(data?.message || "تعذر إكمال تسجيل Google. تحقق من الاتصال وحاول من جديد.");
    }
    const session = data.session;
    try { window.localStorage.setItem(WH_AUTH_STORAGE_KEY, JSON.stringify(session)); } catch (_e) {}
    try { await supabase.auth.setSession({ access_token: session.access_token, refresh_token: session.refresh_token }); } catch (_e) {}
    return { data: { session, user: session.user || null }, error: null };
}
export function friendlyAuthError(error) {
    const m = String(error?.message || error || "");
    if (/failed to fetch|network|load failed/i.test(m))
        return "تعذر الاتصال بخادم الحسابات من هذا المتصفح. جرّب من جديد، أو أوقف حظر الإعلانات/حماية التتبع لهذا الموقع، أو سجّل بالبريد وكلمة المرور.";
    return m;
}

// Referral attribution is claimed after a new user signs in and verifies the account.
const WH_REFERRAL_PENDING_KEY = "wallpaperHubPendingReferral";
let whReferralClaimInFlight = false;

async function whClaimPendingReferral(session) {
    if (whReferralClaimInFlight || !session?.access_token || typeof window === "undefined") return;
    let pending;
    try {
        pending = JSON.parse(window.localStorage.getItem(WH_REFERRAL_PENDING_KEY) || "null");
    } catch (_error) { return; }

    const code = String(pending?.code || "").trim().toUpperCase();
    const clickedAt = Number(pending?.clickedAt);
    if (!/^[A-F0-9]{12}$/.test(code) || !Number.isSafeInteger(clickedAt) ||
        clickedAt <= 0 || Date.now() - clickedAt > 7 * 24 * 60 * 60 * 1000 ||
        clickedAt > Date.now() + 2 * 60 * 1000) {
        try { window.localStorage.removeItem(WH_REFERRAL_PENDING_KEY); } catch (_error) {}
        return;
    }

    whReferralClaimInFlight = true;
    try {
        const response = await fetch("/api/referrals/claim", {
            method: "POST",
            headers: {
                Authorization: "Bearer " + session.access_token,
                "Content-Type": "application/json",
                Accept: "application/json"
            },
            body: JSON.stringify({ code, clickedAt }),
            cache: "no-store"
        });
        const result = await response.json().catch(() => ({}));

        // Keep the attribution while email/phone verification is still pending.
        if (response.status === 202 || response.status === 401 ||
            response.status === 429 || response.status >= 500) return;

        if (response.ok && result.success === true) {
            try { window.localStorage.removeItem(WH_REFERRAL_PENDING_KEY); } catch (_error) {}
            if (result.awarded === true) {
                window.dispatchEvent(new CustomEvent("wallpaperHubPointsChanged", {
                    detail: { source: "referral", points: Number(result.points || 5) }
                }));
            }
            return;
        }
        if (response.status >= 400 && response.status < 500) {
            try { window.localStorage.removeItem(WH_REFERRAL_PENDING_KEY); } catch (_error) {}
        }
    } catch (error) {
        console.warn("REFERRAL CLAIM RETRY:", error?.message || error);
    } finally {
        whReferralClaimInFlight = false;
    }
}

function whScheduleReferralClaim(session) {
    if (!session?.access_token || typeof window === "undefined") return;
    // Schedule network activity after the auth callback returns, avoiding auth-lock deadlocks.
    window.setTimeout(() => { void whClaimPendingReferral(session); }, 0);
}

if (typeof window !== "undefined") {
    supabase.auth.onAuthStateChange((event, session) => {
        if (["SIGNED_IN", "INITIAL_SESSION", "TOKEN_REFRESHED", "USER_UPDATED"].includes(event)) {
            whScheduleReferralClaim(session);
        }
    });

    window.addEventListener("focus", async () => {
        try {
            const { data } = await supabase.auth.getSession();
            whScheduleReferralClaim(data?.session);
        } catch (_error) {}
    });
}
