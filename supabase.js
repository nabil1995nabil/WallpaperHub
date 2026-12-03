import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = "https://etuayfsoldimixslaqxx.supabase.co";

const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImV0dWF5ZnNvbGRpbWl4c2xhcXh4Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODgxODgzNTksImV4cCI6MjEwMzc2NDM1OX0.Fq2UxDG8pSdxvStSkEeokeXxwP57AbEKy17WFhvKHRw";

export const supabase = createClient(
    SUPABASE_URL,
    SUPABASE_ANON_KEY
);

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
