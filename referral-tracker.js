// Capture a referral before a visitor moves to sign-in or registration.
(function captureWallpaperHubReferral(){
    "use strict";
    const KEY = "wallpaperHubPendingReferral";
    const MAX_AGE = 7 * 24 * 60 * 60 * 1000;
    try {
        const url = new URL(window.location.href);
        const code = String(url.searchParams.get("ref") || "").trim().toUpperCase();
        if (!/^[A-F0-9]{12}$/.test(code)) return;

        let existing = null;
        try { existing = JSON.parse(localStorage.getItem(KEY) || "null"); } catch (_error) {}
        const existingAt = Number(existing?.clickedAt);
        const existingValid = /^[A-F0-9]{12}$/.test(String(existing?.code || "")) &&
            Number.isSafeInteger(existingAt) && existingAt > 0 &&
            Date.now() - existingAt <= MAX_AGE && existingAt <= Date.now() + 2 * 60 * 1000;

        // Keep the first valid invite if a visitor opens more than one invite link.
        if (!existingValid) {
            localStorage.setItem(KEY, JSON.stringify({ code, clickedAt: Date.now() }));
        }

        url.searchParams.delete("ref");
        window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    } catch (error) {
        console.warn("REFERRAL LINK CAPTURE:", error?.message || error);
    }
})();
