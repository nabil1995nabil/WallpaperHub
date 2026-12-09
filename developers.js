import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const $ = (selector) => document.querySelector(selector);
const form = $("#createTokenForm");
const tokensList = $("#tokensList");
const developerPage = $("#developerPage");
const loginPopup = $("#loginPopup");
const googleLoginBtn = $("#googleLoginBtn");
const createTokenButton = $("#createTokenButton");
const toastNode = $("#apiToast");

let supabase = null;
let configPromise = null;
let currentUser = null;
let authSubscription = null;
let toastTimer = null;
let activeLoad = 0;
let cachedTokens = [];
let cachedProjects = [];
let loadingLogs = false;
let loadingAnalytics = false;
let projectsLoadId = 0;
let logsLoadId = 0;
let analyticsLoadId = 0;


function setupDeveloperTabs() {
    const tabs = Array.from(document.querySelectorAll("[data-dev-tab]"));
    if (!tabs.length) return;

    const panels = tabs.map(tab => document.getElementById(tab.dataset.devTab)).filter(Boolean);

    const activate = (tab, moveFocus = false) => {
        const targetId = tab.dataset.devTab;
        tabs.forEach(item => {
            const selected = item === tab;
            item.classList.toggle("is-active", selected);
            item.setAttribute("aria-selected", selected ? "true" : "false");
            item.tabIndex = selected ? 0 : -1;
        });
        panels.forEach(panel => {
            panel.hidden = panel.id !== targetId;
        });
        if (targetId === "panel-logs") loadApiLogs();
        if (targetId === "panel-analytics") loadApiAnalytics();
        if (targetId === "panel-errors") renderApiErrors();
        if (moveFocus) tab.focus();
    };

    tabs.forEach((tab, index) => {
        tab.addEventListener("click", () => activate(tab));
        tab.addEventListener("keydown", event => {
            let nextIndex = index;
            if (event.key === "ArrowLeft") nextIndex = (index + 1) % tabs.length;
            else if (event.key === "ArrowRight") nextIndex = (index - 1 + tabs.length) % tabs.length;
            else if (event.key === "Home") nextIndex = 0;
            else if (event.key === "End") nextIndex = tabs.length - 1;
            else return;
            event.preventDefault();
            activate(tabs[nextIndex], true);
        });
    });

    const initiallySelected = tabs.find(tab => tab.getAttribute("aria-selected") === "true") || tabs[0];
    activate(initiallySelected);
}

function showToast(message, isError = false) {
    if (!toastNode) return;
    toastNode.textContent = String(message || "");
    toastNode.classList.toggle("is-error", Boolean(isError));
    toastNode.classList.add("is-visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastNode.classList.remove("is-visible"), 2800);
}

async function getSupabaseClient() {
    if (supabase) return supabase;
    if (!configPromise) {
        configPromise = (async () => {
            const controller = new AbortController();
            const timeout = setTimeout(() => controller.abort(), 9000);
            try {
                const response = await fetch("/api/supabase/config", {
                    cache: "no-store",
                    credentials: "same-origin",
                    signal: controller.signal
                });
                const data = await response.json().catch(() => ({}));
                if (!response.ok || !data.success || !data.url || !data.anonKey) {
                    throw new Error(data.message || "إعداد الاتصال غير متاح حالياً.");
                }
                return data;
            } finally {
                clearTimeout(timeout);
            }
        })().catch(error => {
            configPromise = null;
            throw error;
        });
    }
    const config = await configPromise;
    supabase = createClient(config.url, config.anonKey, {
        auth: {
            persistSession: true,
            autoRefreshToken: true,
            detectSessionInUrl: true
        }
    });
    return supabase;
}

async function getAccessToken() {
    const client = await getSupabaseClient();
    const { data, error } = await client.auth.getSession();
    if (error) throw error;
    const token = data?.session?.access_token || "";
    if (!token) throw new Error("انتهت جلسة الدخول. سجّل الدخول مجدداً.");
    return token;
}

async function apiFetch(url, options = {}, timeoutMs = 12000) {
    const accessToken = await getAccessToken();
    const headers = new Headers(options.headers || {});
    headers.set("Authorization", "Bearer " + accessToken);
    headers.set("Accept", "application/json");
    if (options.body && !(options.body instanceof FormData) && !headers.has("Content-Type")) {
        headers.set("Content-Type", "application/json");
    }
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    try {
        return await fetch(url, {
            ...options,
            headers,
            cache: "no-store",
            credentials: "same-origin",
            signal: controller.signal
        });
    } finally {
        clearTimeout(timeout);
    }
}

async function readResponse(response) {
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data.success === false) {
        const error = new Error(data.message || "تعذر إكمال الطلب.");
        error.status = response.status;
        error.code = data.code || "";
        throw error;
    }
    return data;
}

function formatDate(value) {
    if (!value) return "لم يستخدم بعد";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "غير متاح";
    return new Intl.DateTimeFormat("ar-MA", {
        dateStyle: "medium",
        timeStyle: "short"
    }).format(date);
}

function currentUtcDate() {
    return new Date().toISOString().slice(0, 10);
}

function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
}

function setSummary(tokens) {
    const active = tokens.filter(token => token.active);
    const today = currentUtcDate();
    const used = active.reduce((sum, token) => {
        return sum + (token.lastRequestDate === today ? Number(token.requests || 0) : 0);
    }, 0);
    const limit = active.reduce((sum, token) => sum + Number(token.dailyLimit || 0), 0);
    $("#tokensCount").textContent = String(active.length);
    $("#usageToday").textContent = String(used);
    $("#usageLimit").textContent = String(limit);
}

function makeTokenCard(token) {
    const card = element("article", "token-item");
    const top = element("div", "token-top");
    const title = element("div", "token-title");
    title.append(
        element("strong", "", token.appName || "تطبيق بدون اسم"),
        element("small", "", token.domain || "لا يوجد نطاق")
    );
    const state = element("span", "token-state" + (token.active ? "" : " is-paused"), token.active ? "نشط" : "متوقف");
    top.append(title, state);

    const project = cachedProjects.find(item => Number(item.id) === Number(token.projectId));
    const meta = element("div", "token-meta-row");
    meta.append(
        element("span", "token-meta-chip" + (token.environment === "test" ? " is-test" : ""),
            token.environment === "test" ? "بيئة تجريبية · Test" : "بيئة الإنتاج · Live"),
        element("span", "token-meta-chip", token.expiresAt ? "ينتهي: " + formatDate(token.expiresAt) : "بدون انتهاء"),
        element("span", "token-meta-chip", project ? "المشروع: " + project.name : "بدون مشروع")
    );
    (Array.isArray(token.scopes) ? token.scopes : []).forEach(scope => {
        const labels = {"read:wallpapers":"الخلفيات","read:search":"البحث","read:categories":"الأقسام","read:trending":"الرائج"};
        meta.append(element("span", "token-meta-chip", labels[scope] || scope));
    });

    const usage = element("div", "token-usage");
    const dailyLimit = Math.max(1, Number(token.dailyLimit || 200));
    const used = token.lastRequestDate === currentUtcDate() ? Math.max(0, Number(token.requests || 0)) : 0;
    const usageHead = element("div", "token-usage-head");
    usageHead.append(
        element("span", "", "استهلاك اليوم"),
        element("strong", "", used.toLocaleString("ar-MA") + " / " + dailyLimit.toLocaleString("ar-MA"))
    );
    const track = element("div", "quota-track");
    const bar = element("span");
    bar.style.width = Math.min(100, (used / dailyLimit) * 100) + "%";
    track.append(bar);
    usage.append(usageHead, track);
    if (used >= Math.ceil(dailyLimit * 0.8)) {
        usage.append(element("small", "token-quota-warning", "تنبيه: استهلكت " + Math.round(used / dailyLimit * 100) + "% من الحصة اليومية."));
    }

    const foot = element("div", "token-foot");
    foot.append(
        element("span", "", "آخر استخدام: " + formatDate(token.lastUsed)),
        element("span", "", "أنشئ: " + formatDate(token.created))
    );

    const projectControl = element("div", "token-project-control");
    const projectSelect = element("select", "token-project-select");
    projectSelect.setAttribute("aria-label", "مشروع المفتاح");
    const noProject = element("option", "", "بدون مشروع");
    noProject.value = "";
    projectSelect.append(noProject);
    cachedProjects.forEach(item => {
        const option = element("option", "", item.name);
        option.value = String(item.id);
        if (Number(item.id) === Number(token.projectId)) option.selected = true;
        projectSelect.append(option);
    });
    const saveProject = element("button", "token-project-save", "حفظ المشروع");
    saveProject.type = "button";
    saveProject.addEventListener("click", async () => {
        saveProject.disabled = true;
        try {
            const projectId = projectSelect.value ? Number(projectSelect.value) : null;
            const response = await apiFetch("/api/tokens/" + encodeURIComponent(token.id) + "/settings", {
                method: "PATCH", body: JSON.stringify({ projectId })
            });
            await readResponse(response);
            showToast("تم تحديث ارتباط المفتاح بالمشروع.");
            await loadTokens();
        } catch (error) {
            showToast(error.message || "تعذر تحديث المشروع.", true);
            saveProject.disabled = false;
        }
    });
    projectControl.append(projectSelect, saveProject);

    const settings = element("button", "token-settings-button", "تعديل الصلاحيات والمدة");
    settings.type = "button";
    settings.addEventListener("click", async () => {
        const currentScopes = Array.isArray(token.scopes) ? token.scopes : ["read:wallpapers","read:search","read:categories","read:trending"];
        const scopesText = window.prompt(
            "أدخل الصلاحيات مفصولة بفاصلة:\nread:wallpapers, read:search, read:categories, read:trending",
            currentScopes.join(", ")
        );
        if (scopesText === null) return;
        const scopes = [...new Set(scopesText.split(",").map(value => value.trim()).filter(Boolean))];
        const currentDays = token.expiresAt ? Math.max(0,Math.ceil((Date.parse(token.expiresAt)-Date.now())/86400000)) : 0;
        const defaultDays = [30,90,365].includes(currentDays) ? currentDays : (token.expiresAt ? 90 : 0);
        const expiryText = window.prompt("مدة الصلاحية بالأيام: 30 أو 90 أو 365 أو 0 بدون انتهاء", String(defaultDays));
        if (expiryText === null) return;
        const expiresInDays = Number(expiryText);
        if (![0,30,90,365].includes(expiresInDays)) return showToast("اختر 0 أو 30 أو 90 أو 365 يوماً.", true);
        settings.disabled = true;
        try {
            const response = await apiFetch("/api/tokens/" + encodeURIComponent(token.id) + "/settings", {
                method: "PATCH", body: JSON.stringify({ scopes, expiresInDays })
            });
            await readResponse(response);
            showToast("تم تحديث صلاحيات المفتاح ومدة صلاحيته.");
            await loadTokens();
        } catch (error) {
            showToast(error.message || "تعذر تحديث إعدادات المفتاح.", true);
            settings.disabled = false;
        }
    });

    const actions = element("div", "token-actions");
    const toggle = element("button", "token-action", token.active ? "إيقاف مؤقت" : "تفعيل");
    toggle.type = "button";
    toggle.addEventListener("click", () => updateTokenStatus(token, !token.active, toggle));
    const rotate = element("button", "token-action", "تجديد المفتاح");
    rotate.type = "button";
    rotate.addEventListener("click", () => rotateToken(token, rotate));
    const remove = element("button", "token-action is-danger", "حذف المفتاح");
    remove.type = "button";
    remove.addEventListener("click", () => deleteToken(token, remove));
    actions.append(toggle, rotate, remove);
    card.append(top, meta, projectControl, settings, usage, foot, actions);
    return card;
}

function renderTokens(tokens) {
    cachedTokens = Array.isArray(tokens) ? tokens : [];
    populateTokenFilters();
    tokensList.replaceChildren();
    if (!tokens.length) {
        const empty = element("div", "empty-note");
        empty.append(
            element("span", "", "✎"),
            element("strong", "", "لا توجد مفاتيح حتى الآن"),
            element("small", "", "أنشئ أول مفتاح لتبدأ ربط تطبيقك بمكتبة الخلفيات.")
        );
        tokensList.append(empty);
        setSummary([]);
        return;
    }
    cachedTokens.forEach(token => tokensList.append(makeTokenCard(token)));
    setSummary(cachedTokens);
}

async function loadTokens() {
    if (!currentUser) return;
    const loadId = ++activeLoad;
    tokensList.replaceChildren(element("div", "empty-note", "جاري تحديث القائمة..."));
    try {
        const response = await apiFetch("/api/tokens/" + encodeURIComponent(currentUser.id), {
            method: "GET"
        });
        const data = await readResponse(response);
        if (loadId !== activeLoad) return;
        renderTokens(Array.isArray(data) ? data : []);
    } catch (error) {
        if (loadId !== activeLoad) return;
        console.error("API TOKEN LIST:", error);
        tokensList.replaceChildren(element("div", "empty-note", error.message || "تعذر تحميل المفاتيح."));
        showToast(error.message || "تعذر تحميل المفاتيح.", true);
    }
}

async function updateTokenStatus(token, active, button) {
    button.disabled = true;
    try {
        const response = await apiFetch("/api/tokens/" + encodeURIComponent(token.id) + "/status", {
            method: "PATCH",
            body: JSON.stringify({ active })
        });
        await readResponse(response);
        showToast(active ? "تم تفعيل المفتاح." : "تم إيقاف المفتاح مؤقتاً.");
        await loadTokens();
    } catch (error) {
        console.error("API TOKEN STATUS:", error);
        showToast(error.message || "تعذر تحديث المفتاح.", true);
        button.disabled = false;
    }
}

async function rotateToken(token, button) {
    const accepted = window.confirm(
        "سيتم إبطال المفتاح الحالي فوراً وإنشاء مفتاح جديد. يجب تحديث إعدادات تطبيقك بالمفتاح الجديد. هل تريد المتابعة؟"
    );
    if (!accepted) return;
    button.disabled = true;
    try {
        const response = await apiFetch("/api/tokens/" + encodeURIComponent(token.id) + "/rotate", {
            method: "POST"
        });
        const data = await readResponse(response);
        if (!data.token?.token) throw new Error("تم تجديد المفتاح لكن لم نستلم قيمته.");
        showToast("تم تجديد المفتاح وإبطال القديم.");
        showNewToken(data.token.token, data.token.appName || token.appName);
        await loadTokens();
    } catch (error) {
        console.error("API TOKEN ROTATE:", error);
        showToast(error.message || "تعذر تجديد المفتاح.", true);
        button.disabled = false;
    }
}

async function deleteToken(token, button) {
    const accepted = window.confirm("سيتم حذف مفتاح " + (token.appName || "هذا التطبيق") + " نهائياً. هل تريد المتابعة؟");
    if (!accepted) return;
    button.disabled = true;
    try {
        const response = await apiFetch("/api/tokens/" + encodeURIComponent(token.id), {
            method: "DELETE"
        });
        await readResponse(response);
        showToast("تم حذف المفتاح.");
        await loadTokens();
    } catch (error) {
        console.error("API TOKEN DELETE:", error);
        showToast(error.message || "تعذر حذف المفتاح.", true);
        button.disabled = false;
    }
}

function normalizeDomain(value) {
    const url = new URL(value.trim());
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) {
        throw new Error("أدخل نطاقاً صحيحاً يبدأ بـ https://");
    }
    if (url.protocol !== "https:" && !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) {
        throw new Error("استخدم https:// للنطاقات العامة.");
    }
    return url.origin;
}

function showNewToken(secret, tokenName) {
    const layer = element("div", "one-time-layer");
    const dialog = element("section", "one-time-card");
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-modal", "true");
    dialog.setAttribute("aria-labelledby", "oneTimeTitle");
    const title = element("h2", "", "تم إنشاء مفتاح API");
    title.id = "oneTimeTitle";
    const note = element("p", "", "المفتاح الخاص بتطبيق " + tokenName + " سيظهر هنا مرة واحدة فقط. انسخه واحفظه في إعدادات الخادم.");
    const key = element("code", "one-time-secret", secret);
    const actions = element("div", "one-time-actions");
    const copy = element("button", "", "نسخ المفتاح");
    copy.type = "button";
    copy.addEventListener("click", async () => {
        await copyText(secret, "تم نسخ المفتاح.");
    });
    const close = element("button", "save-secret", "حفظت المفتاح");
    close.type = "button";
    close.addEventListener("click", () => layer.remove());
    actions.append(copy, close);
    dialog.append(title, note, key, actions);
    layer.append(dialog);
    layer.addEventListener("click", event => {
        if (event.target === layer) layer.remove();
    });
    document.body.append(layer);
    close.focus();
}

async function copyText(value, successMessage) {
    try {
        await navigator.clipboard.writeText(String(value));
        showToast(successMessage || "تم النسخ.");
    } catch (_error) {
        const temporary = element("textarea");
        temporary.value = String(value);
        temporary.style.position = "fixed";
        temporary.style.opacity = "0";
        document.body.append(temporary);
        temporary.select();
        const copied = document.execCommand("copy");
        temporary.remove();
        showToast(copied ? (successMessage || "تم النسخ.") : "تعذر النسخ؛ حدّد النص وانسخه يدوياً.", !copied);
    }
}

function bindDocumentation() {
    const endpoint = new URL("/api/v1/wallpapers", window.location.origin).href;
    $("#endpointPath").textContent = endpoint;
    $("#copyEndpoint").addEventListener("click", () => copyText(endpoint, "تم نسخ رابط API."));
    $("#copyExample").addEventListener("click", () => copyText($("#sampleCode").textContent, "تم نسخ المثال."));
    $("#copyPythonExample")?.addEventListener("click", () => copyText($("#pythonSample").textContent, "تم نسخ مثال Python."));
    $("#copyCurlExample")?.addEventListener("click", () => copyText($("#curlSample").textContent, "تم نسخ مثال cURL."));
}

async function handleCreateToken(event) {
    event.preventDefault();
    if (!currentUser) {
        showToast("سجّل الدخول أولاً.", true);
        return;
    }
    const appName = $("#appName").value.trim();
    let domain;
    try {
        domain = normalizeDomain($("#appDomain").value);
    } catch (error) {
        showToast(error.message, true);
        $("#appDomain").focus();
        return;
    }
    const dailyLimit = Number($("#rateLimit").value);
    const projectIdValue = $("#projectSelect")?.value || "";
    const projectId = projectIdValue ? Number(projectIdValue) : null;
    const environment = $("#tokenEnvironment")?.value === "test" ? "test" : "live";
    const expiresInDays = Number($("#tokenExpiry")?.value ?? 90);
    const scopes = Array.from(document.querySelectorAll('input[name="tokenScope"]:checked')).map(input => input.value);
    if (appName.length < 2 || appName.length > 60) {
        showToast("اسم التطبيق يجب أن يكون بين حرفين و60 حرفاً.", true);
        $("#appName").focus();
        return;
    }
    if (![20, 50, 100, 200].includes(dailyLimit)) {
        showToast("اختر حصة يومية صحيحة.", true);
        return;
    }
    if (projectId !== null && (!Number.isSafeInteger(projectId) || !cachedProjects.some(project => Number(project.id) === projectId))) {
        showToast("المشروع المحدد غير صالح.", true);
        return;
    }
    if (![0,30,90,365].includes(expiresInDays)) {
        showToast("اختر مدة صلاحية صحيحة.", true);
        return;
    }
    if (!scopes.length) {
        showToast("اختر صلاحية واحدة على الأقل للمفتاح.", true);
        return;
    }

    createTokenButton.disabled = true;
    createTokenButton.querySelector("span:nth-child(2)").textContent = "جارٍ الإنشاء...";
    try {
        const response = await apiFetch("/api/tokens/create", {
            method: "POST",
            body: JSON.stringify({ appName, domain, dailyLimit, projectId, environment, expiresInDays, scopes })
        });
        const data = await readResponse(response);
        if (!data.token?.token) throw new Error("تم إنشاء المفتاح لكن لم نستلم قيمته. راجع قائمة المفاتيح.");
        form.reset();
        $("#rateLimit").value = "100";
        if ($("#tokenEnvironment")) $("#tokenEnvironment").value = "live";
        if ($("#tokenExpiry")) $("#tokenExpiry").value = "90";
        document.querySelectorAll('input[name="tokenScope"]').forEach(input => { input.checked = true; });
        showNewToken(data.token.token, data.token.appName || appName);
        await loadTokens();
    } catch (error) {
        console.error("API TOKEN CREATE:", error);
        showToast(error.message || "تعذر إنشاء المفتاح.", true);
    } finally {
        createTokenButton.disabled = false;
        createTokenButton.querySelector("span:nth-child(2)").textContent = "إنشاء المفتاح";
    }
}

function updateAuthView(user) {
    const oldId = currentUser?.id || "";
    currentUser = user || null;
    const signedIn = Boolean(currentUser);
    developerPage.hidden = !signedIn;
    loginPopup.hidden = signedIn;
    if (signedIn) {
        const label = currentUser.email || currentUser.user_metadata?.full_name || "حساب WallpaperHub";
        $("#currentAccountLabel").textContent = label;
        if (oldId !== currentUser.id) {
            cachedTokens = [];
            cachedProjects = [];
            renderTokens([]);
            renderProjects();
            logsLoadId++;
            analyticsLoadId++;
            loadTokens();
            loadProjects();
        }
    } else {
        activeLoad++;
        projectsLoadId++;
        logsLoadId++;
        analyticsLoadId++;
        cachedTokens = [];
        cachedProjects = [];
        renderTokens([]);
        renderProjects();
    }
}

async function initAuth() {
    try {
        const client = await getSupabaseClient();
        const { data, error } = await client.auth.getSession();
        if (error) throw error;
        updateAuthView(data?.session?.user || null);
        const subscriptionData = client.auth.onAuthStateChange((_event, session) => {
            updateAuthView(session?.user || null);
        });
        authSubscription = subscriptionData?.data?.subscription || null;
    } catch (error) {
        console.error("DEVELOPER AUTH INIT:", error);
        developerPage.hidden = true;
        loginPopup.hidden = false;
        $("#authMessage").textContent = error.name === "AbortError"
            ? "انتهت مهلة الاتصال بخدمة الدخول. أعد المحاولة."
            : (error.message || "تعذر الاتصال بخدمة الدخول. حاول تحديث الصفحة.");
    }
}


function populateTokenFilters() {
    const filter = $("#logsToken");
    if (!filter) return;
    const current = filter.value;
    filter.replaceChildren(element("option", "", "كل المفاتيح"));
    cachedTokens.forEach(token => {
        const option = element("option", "", (token.appName || "مفتاح") + (token.environment === "test" ? " · Test" : " · Live"));
        option.value = String(token.id);
        filter.append(option);
    });
    if (Array.from(filter.options).some(option => option.value === current)) filter.value = current;
}

function populateProjectSelect() {
    const select = $("#projectSelect");
    if (!select) return;
    const current = select.value;
    select.replaceChildren(element("option", "", "بدون مشروع محدد"));
    cachedProjects.forEach(project => {
        const option = element("option", "", project.name);
        option.value = String(project.id);
        select.append(option);
    });
    if (Array.from(select.options).some(option => option.value === current)) select.value = current;
}

function renderProjects() {
    const list = $("#projectsList");
    if (!list) return;
    list.replaceChildren();
    $("#projectsCount").textContent = cachedProjects.length.toLocaleString("ar-MA") + " / 20";
    populateProjectSelect();
    if (!cachedProjects.length) {
        list.append(element("div", "empty-note", "لا توجد مشاريع بعد. أنشئ مشروعاً لتجميع مفاتيح تطبيقك."));
        return;
    }
    cachedProjects.forEach(project => {
        const row = element("article", "project-row");
        const info = element("div", "project-info");
        info.append(element("strong", "", project.name), element("small", "", project.description || "بدون وصف"));
        const actions = element("div", "project-actions");
        const edit = element("button", "", "تعديل");
        edit.type = "button";
        edit.addEventListener("click", async () => {
            const name = window.prompt("اسم المشروع الجديد:", project.name);
            if (name === null) return;
            const description = window.prompt("وصف المشروع:", project.description || "");
            if (description === null) return;
            edit.disabled = true;
            try {
                const response = await apiFetch("/api/developer/projects/" + encodeURIComponent(project.id), {
                    method: "PATCH", body: JSON.stringify({ name, description })
                });
                await readResponse(response);
                showToast("تم تحديث المشروع.");
                await loadProjects();
            } catch (error) {
                showToast(error.message || "تعذر تحديث المشروع.", true);
                edit.disabled = false;
            }
        });
        const remove = element("button", "is-danger", "حذف");
        remove.type = "button";
        remove.addEventListener("click", async () => {
            const accepted = window.confirm("سيتم حذف المشروع وفصل مفاتيحه عنه، دون حذف المفاتيح نفسها. هل تريد المتابعة؟");
            if (!accepted) return;
            remove.disabled = true;
            try {
                const response = await apiFetch("/api/developer/projects/" + encodeURIComponent(project.id), { method: "DELETE" });
                await readResponse(response);
                showToast("تم حذف المشروع وفصل المفاتيح عنه.");
                await Promise.all([loadProjects(), loadTokens()]);
            } catch (error) {
                showToast(error.message || "تعذر حذف المشروع.", true);
                remove.disabled = false;
            }
        });
        actions.append(edit, remove);
        row.append(info, actions);
        list.append(row);
    });
}

async function loadProjects() {
    if (!currentUser) return;
    const loadId = ++projectsLoadId;
    const ownerId = currentUser.id;
    const list = $("#projectsList");
    if (list) list.replaceChildren(element("div", "empty-note", "جاري تحميل المشاريع..."));
    try {
        const response = await apiFetch("/api/developer/projects", { method: "GET" });
        const data = await readResponse(response);
        if (loadId !== projectsLoadId || currentUser?.id !== ownerId) return;
        cachedProjects = Array.isArray(data.projects) ? data.projects : [];
        renderProjects();
        if (cachedTokens.length) renderTokens(cachedTokens);
    } catch (error) {
        if (loadId !== projectsLoadId || currentUser?.id !== ownerId) return;
        console.error("DEVELOPER PROJECTS:", error);
        if (list) list.replaceChildren(element("div", "empty-note", error.message || "تعذر تحميل المشاريع."));
    }
}

async function createProject(event) {
    event.preventDefault();
    if (!currentUser) return showToast("سجّل الدخول أولاً.", true);
    const name = $("#projectName").value.trim();
    const description = $("#projectDescription").value.trim();
    if (name.length < 2 || name.length > 80) return showToast("اسم المشروع يجب أن يكون بين حرفين و80 حرفاً.", true);
    const button = $("#createProjectButton");
    button.disabled = true;
    try {
        const response = await apiFetch("/api/developer/projects", {
            method: "POST", body: JSON.stringify({ name, description })
        });
        await readResponse(response);
        $("#createProjectForm").reset();
        showToast("تم إنشاء المشروع.");
        await loadProjects();
    } catch (error) {
        showToast(error.message || "تعذر إنشاء المشروع.", true);
    } finally {
        button.disabled = false;
    }
}

async function loadApiLogs() {
    if (!currentUser) return;
    const loadId = ++logsLoadId;
    const ownerId = currentUser.id;
    loadingLogs = true;
    const list = $("#apiLogsList");
    const button = $("#refreshLogs");
    if (list) list.replaceChildren(element("div", "empty-note", "جاري تحميل سجل الطلبات..."));
    if (button) button.disabled = true;
    try {
        const params = new URLSearchParams({ days: $("#logsDays")?.value || "7", status: $("#logsStatus")?.value || "all" });
        if ($("#logsToken")?.value) params.set("tokenId", $("#logsToken").value);
        const response = await apiFetch("/api/developer/api-logs?" + params.toString(), { method: "GET" });
        const data = await readResponse(response);
        if (loadId !== logsLoadId || currentUser?.id !== ownerId) return;
        const rows = Array.isArray(data.logs) ? data.logs : [];
        if (!rows.length) {
            list.replaceChildren(element("div", "empty-note", "لا توجد طلبات في الفترة المحددة حتى الآن."));
            return;
        }
        list.replaceChildren();
        rows.forEach(log => {
            const row = element("article", "api-log-row");
            const main = element("div", "api-log-main");
            main.append(
                element("code", "", log.method + " " + log.route),
                element("small", "", (log.tokenName || "مفتاح") + (log.environment ? " · " + log.environment.toUpperCase() : "") + " · " + formatDate(log.createdAt))
            );
            const side = element("div", "api-log-side");
            side.append(
                element("span", "status-pill" + (Number(log.status) >= 400 ? " is-error" : ""), String(log.status || "—")),
                element("small", "", Math.round(Number(log.durationMs) || 0) + " ms")
            );
            row.append(main, side);
            list.append(row);
        });
    } catch (error) {
        if (loadId !== logsLoadId || currentUser?.id !== ownerId) return;
        console.error("DEVELOPER API LOGS:", error);
        list.replaceChildren(element("div", "empty-note", error.message || "تعذر تحميل سجل الطلبات."));
    } finally {
        if (loadId === logsLoadId) {
            loadingLogs = false;
            if (button) button.disabled = false;
        }
    }
}

async function loadApiAnalytics() {
    if (!currentUser) return;
    const loadId = ++analyticsLoadId;
    const ownerId = currentUser.id;
    loadingAnalytics = true;
    const chart = $("#analyticsChart");
    const routes = $("#analyticsRoutes");
    if (chart) chart.replaceChildren(element("div", "empty-note", "جاري تحميل الإحصائيات..."));
    try {
        const days = $("#analyticsDays")?.value || "30";
        const response = await apiFetch("/api/developer/api-analytics?days=" + encodeURIComponent(days), { method: "GET" });
        const data = await readResponse(response);
        if (loadId !== analyticsLoadId || currentUser?.id !== ownerId) return;
        const totals = data.totals || {};
        $("#analyticsRequests").textContent = Number(totals.requests || 0).toLocaleString("ar-MA");
        $("#analyticsSuccesses").textContent = Number(totals.successes || 0).toLocaleString("ar-MA");
        $("#analyticsErrors").textContent = Number(totals.errors || 0).toLocaleString("ar-MA") + " (" + (Number(totals.errorRate) || 0) + "%)";
        $("#analyticsLatency").textContent = Math.round(Number(totals.averageLatencyMs) || 0).toLocaleString("ar-MA") + " ms";
        chart.replaceChildren();
        const daily = Array.isArray(data.daily) ? data.daily : [];
        if (!daily.length) {
            chart.append(element("div", "empty-note", "لا توجد بيانات استخدام ضمن هذه الفترة."));
        } else {
            const max = Math.max(1, ...daily.map(row => Number(row.requests) || 0));
            daily.forEach(day => {
                const col = element("div", "analytics-day");
                const track = element("div", "analytics-day-track");
                const bar = element("span", "analytics-day-bar");
                const value = Number(day.requests) || 0;
                bar.style.height = (value ? Math.max(3, value / max * 100) : 2) + "%";
                track.append(bar);
                col.append(track, element("b", "", value.toLocaleString("ar-MA")), element("small", "", String(day.day || "").slice(5)));
                col.title = String(day.requests || 0) + " طلب · " + String(day.errors || 0) + " خطأ";
                chart.append(col);
            });
        }
        routes.replaceChildren();
        const top = Array.isArray(data.topEndpoints) ? data.topEndpoints : [];
        if (!top.length) routes.append(element("div", "empty-note", "لا توجد نقاط API مستخدمة بعد."));
        else top.forEach(item => {
            const row = element("div", "analytics-route-row");
            row.append(
                element("code", "", item.method + " " + item.route),
                element("small", "", Number(item.requests || 0).toLocaleString("ar-MA") + " طلب · " + Math.round(Number(item.averageLatencyMs) || 0) + " ms")
            );
            routes.append(row);
        });
    } catch (error) {
        if (loadId !== analyticsLoadId || currentUser?.id !== ownerId) return;
        console.error("DEVELOPER API ANALYTICS:", error);
        if (chart) chart.replaceChildren(element("div", "empty-note", error.message || "تعذر تحميل الإحصائيات."));
    } finally {
        if (loadId === analyticsLoadId) loadingAnalytics = false;
    }
}

const API_ERROR_GUIDE = [
    {code:"400",key:"API_KEY_IN_QUERY",title:"طلب أو مرشح غير صالح",reason:"الطلب يحتوي على قيمة غير مقبولة، أو تم تمرير المفتاح داخل الرابط.",fix:"أرسل المفتاح في ترويسة X-API-Key فقط. تحقق من limit وoffset والقسم والجهاز والجودة."},
    {code:"401",key:"API_KEY_REQUIRED / API_KEY_INVALID",title:"المفتاح مفقود أو غير صالح",reason:"لم يصل المفتاح، أو تم إيقافه، أو لا يطابق أي مفتاح نشط.",fix:"أرسل المفتاح الصحيح في X-API-Key، ثم راجع حالته أو جدده من مركز المطورين."},
    {code:"401",key:"API_KEY_EXPIRED",title:"انتهت صلاحية المفتاح",reason:"وصل المفتاح إلى تاريخ انتهاء صلاحيته.",fix:"أنشئ مفتاحاً جديداً أو جدّد المفتاح، ثم حدّثه في إعدادات الخادم."},
    {code:"403",key:"API_ORIGIN_BLOCKED",title:"النطاق غير مسموح",reason:"الطلب قادم من نطاق لا يطابق النطاق المسجل للمفتاح.",fix:"راجع النطاق المسجل مع المفتاح. طلبات المتصفح يجب أن تطابقه، واحتفظ بالمفتاح على خادمك."},
    {code:"403",key:"API_SCOPE_DENIED",title:"صلاحية المفتاح غير كافية",reason:"المفتاح لا يملك إذن قراءة نقطة API المطلوبة.",fix:"أنشئ مفتاحاً بصلاحية القراءة المناسبة أو أعد إصدار المفتاح بصلاحيات أوسع حسب حاجتك."},
    {code:"404",key:"WALLPAPER_NOT_FOUND / TOKEN_NOT_FOUND",title:"العنصر غير موجود",reason:"معرّف الخلفية أو المفتاح المطلوب غير موجود ضمن حسابك.",fix:"تحقق من المعرّف، ومن أنك تستعمل المفتاح الذي يخص حسابك."},
    {code:"429",key:"DAILY_WALLPAPER_LIMIT_REACHED",title:"انتهت الحصة اليومية",reason:"استهلك المفتاح عدد الخلفيات المسموح به لليوم.",fix:"راجع الحصة المتبقية، وقلل عدد النتائج أو انتظر إعادة ضبط الحصة اليومية بتوقيت UTC."},
    {code:"429",key:"RATE_LIMITED",title:"طلبات كثيرة خلال وقت قصير",reason:"تجاوز التطبيق حد الطلبات الآمن في الدقيقة أو اليوم.",fix:"أضف تخزيناً مؤقتاً وأعد المحاولة تدريجياً مع تأخير متزايد."},
    {code:"503",key:"API_AUTH_UNAVAILABLE / DEVELOPER_API_UNAVAILABLE",title:"الخدمة غير متاحة مؤقتاً",reason:"تعذر التحقق من المفتاح أو قراءة بيانات المكتبة أو الوصول إلى خدمة الحصص.",fix:"أعد المحاولة بعد قليل. إذا استمرت المشكلة فأرسل رمز الخطأ ووقته إلى الدعم دون مشاركة المفتاح."},
    {code:"504",key:"PLAYGROUND_TIMEOUT",title:"انتهت مهلة المختبر",reason:"لم تكتمل استجابة نقطة API خلال المهلة المحددة.",fix:"قلل عدد النتائج، وتحقق من الاتصال، ثم أعد المحاولة."}
];

function renderApiErrors(query = $("#errorSearch")?.value || "") {
    const target = $("#apiErrorsList");
    if (!target) return;
    const needle = String(query).trim().toLowerCase();
    target.replaceChildren();
    const entries = API_ERROR_GUIDE.filter(item =>
        !needle || [item.code,item.key,item.title,item.reason,item.fix].some(value => value.toLowerCase().includes(needle))
    );
    if (!entries.length) {
        target.append(element("div", "empty-note", "لا توجد نتيجة مطابقة. جرّب رمز HTTP أو جزءاً من اسم الخطأ."));
        return;
    }
    entries.forEach(item => {
        const card = element("article", "api-error-item");
        const head = element("div", "api-error-head");
        head.append(element("code", "", item.code), element("strong", "", item.title), element("code", "", item.key));
        card.append(head, element("p", "", "السبب: " + item.reason), element("p", "", "الحل: " + item.fix));
        target.append(card);
    });
}

function getPlaygroundEndpoint(endpoint,id) {
    const safeId = String(id || "").trim();
    if (endpoint === "detail") return safeId ? "/api/v1/wallpapers/" + encodeURIComponent(safeId) : "";
    return ({
        categories:"/api/v1/categories",
        search:"/api/v1/search",
        random:"/api/v1/wallpapers/random",
        trending:"/api/v1/trending",
        wallpapers:"/api/v1/wallpapers"
    })[endpoint] || "";
}

async function runPlayground() {
    const button = $("#runPlayground");
    const output = $("#playgroundResponse");
    const meta = $("#playgroundMeta");
    const token = $("#playgroundKey").value.trim();
    const endpoint = $("#playgroundEndpoint").value;
    const path = getPlaygroundEndpoint(endpoint, $("#playgroundWallpaperId").value);
    if (!/^wall_(live|test)_[a-f0-9]{64}$/i.test(token)) {
        showToast("أدخل مفتاح API صحيحاً أنشأته من حسابك.", true);
        $("#playgroundKey").focus();
        return;
    }
    if (!path) {
        showToast("أدخل معرّف الخلفية لتجربة نقطة التفاصيل.", true);
        $("#playgroundWallpaperId").focus();
        return;
    }
    const payload = {
        token, endpoint,
        id:$("#playgroundWallpaperId").value,
        search:$("#playgroundSearch").value.trim(),
        category:$("#playgroundCategory").value.trim(),
        device:$("#playgroundDevice").value,
        quality:$("#playgroundQuality").value,
        limit:Number($("#playgroundLimit").value)
    };
    button.disabled = true;
    button.textContent = "جارٍ تنفيذ الطلب...";
    output.textContent = "جاري الاتصال...";
    meta.textContent = "جارٍ التنفيذ";
    try {
        const response = await apiFetch("/api/developer/playground", {
            method:"POST", body:JSON.stringify(payload)
        }, 20000);
        const data = await response.json().catch(() => ({}));
        if (!response.ok || data.success === false) {
            const error = new Error(data.message || "تعذر تنفيذ الاختبار.");
            error.status = response.status;
            throw error;
        }
        output.textContent = JSON.stringify(data.response ?? {}, null, 2);
        meta.textContent = "HTTP " + data.upstreamStatus + " · " + data.durationMs + " ms · " + data.endpoint;
        if (Number(data.upstreamStatus) >= 400) showToast("استجاب API بخطأ " + data.upstreamStatus + ". راجع دليل الأخطاء.", true);
        else showToast("تم تنفيذ الطلب التجريبي.");
    } catch (error) {
        output.textContent = JSON.stringify({success:false,message:error.message || "تعذر تنفيذ الطلب."}, null, 2);
        meta.textContent = error.status ? "HTTP " + error.status : "تعذر الاتصال";
        showToast(error.message || "تعذر تنفيذ الاختبار.", true);
    } finally {
        button.disabled = false;
        button.textContent = "تنفيذ الطلب";
    }
}

function buildGeneratedEndpoint(endpoint, search) {
    const paths = {wallpapers:"/api/v1/wallpapers",search:"/api/v1/search",random:"/api/v1/wallpapers/random",trending:"/api/v1/trending",categories:"/api/v1/categories"};
    if (endpoint === "detail") return "/api/v1/wallpapers/123";
    const path = paths[endpoint] || paths.wallpapers;
    if (endpoint === "search") return path + "?q=" + encodeURIComponent(search || "nature") + "&limit=10";
    if (["wallpapers","random","trending"].includes(endpoint)) return path + "?limit=10";
    return path;
}

function generateCodeSample() {
    const language = $("#codeLanguage").value;
    const endpoint = $("#codeEndpoint").value;
    const search = $("#codeSearch").value.trim();
    const fullUrl = "https://wallpaperhub-morocco.vercel.app" + buildGeneratedEndpoint(endpoint,search);
    const urlLiteral = JSON.stringify(fullUrl);
    const snippets = {
        javascript: [
            "const API_URL = " + urlLiteral + ";",
            "const API_KEY = process.env.WALLPAPERHUB_API_KEY; // Server environment variable",
            "",
            "const response = await fetch(API_URL, {",
            '  headers: { "X-API-Key": API_KEY }',
            "});",
            'if (!response.ok) throw new Error("HTTP " + response.status);',
            "const result = await response.json();",
            "console.log(result.data);"
        ].join("\n"),
        node: [
            "const API_URL = " + urlLiteral + ";",
            "const API_KEY = process.env.WALLPAPERHUB_API_KEY;",
            "",
            "const response = await fetch(API_URL, {",
            '  headers: { "X-API-Key": API_KEY }',
            "});",
            'if (!response.ok) throw new Error("HTTP " + response.status);',
            "const result = await response.json();",
            "console.log(result.data);"
        ].join("\n"),
        python: [
            "import os",
            "import requests",
            "",
            "response = requests.get(",
            "    " + urlLiteral + ",",
            '    headers={"X-API-Key": os.environ["WALLPAPERHUB_API_KEY"]},',
            "    timeout=15",
            ")",
            "response.raise_for_status()",
            "result = response.json()",
            'print(result.get("data"))'
        ].join("\n"),
        php: [
            "<?php",
            "$url = " + urlLiteral + ";",
            "$apiKey = getenv('WALLPAPERHUB_API_KEY');",
            "",
            "$ch = curl_init($url);",
            "curl_setopt_array($ch, [",
            "    CURLOPT_RETURNTRANSFER => true,",
            "    CURLOPT_HTTPHEADER => ['X-API-Key: ' . $apiKey],",
            "    CURLOPT_TIMEOUT => 15,",
            "]);",
            "$body = curl_exec($ch);",
            "$status = curl_getinfo($ch, CURLINFO_HTTP_CODE);",
            "if ($body === false || $status >= 400) {",
            "    throw new RuntimeException(curl_error($ch) ?: 'HTTP ' . $status);",
            "}",
            "curl_close($ch);",
            "$result = json_decode($body, true);",
            "print_r($result['data'] ?? null);"
        ].join("\n"),
        dart: [
            "// Run this from a trusted backend, not from a public mobile build.",
            "import 'package:http/http.dart' as http;",
            "",
            "final uri = Uri.parse(" + urlLiteral + ");",
            "final response = await http.get(uri, headers: {'X-API-Key': serverSideApiKey});",
            "if (response.statusCode >= 400) {",
            "  throw Exception('HTTP ' + response.statusCode.toString());",
            "}",
            "print(response.body);"
        ].join("\n"),
        kotlin: [
            "// Keep this call in a trusted backend. Never ship the production key in an APK.",
            "val request = Request.Builder()",
            "    .url(" + urlLiteral + ")",
            '    .addHeader("X-API-Key", serverSideApiKey)',
            "    .get()",
            "    .build()",
            "",
            "okHttpClient.newCall(request).execute().use { response ->",
            '    if (!response.isSuccessful) error("HTTP " + response.code)',
            "    println(response.body?.string())",
            "}"
        ].join("\n"),
        swift: [
            "// Keep the production API key on your backend, not inside the iOS app.",
            "var request = URLRequest(url: URL(string: " + urlLiteral + ")!)",
            'request.setValue(serverSideApiKey, forHTTPHeaderField: "X-API-Key")',
            "",
            "let (data, response) = try await URLSession.shared.data(for: request)",
            "guard let http = response as? HTTPURLResponse, (200..<300).contains(http.statusCode) else {",
            "    throw URLError(.badServerResponse)",
            "}",
            'print(String(data: data, encoding: .utf8) ?? "")'
        ].join("\n"),
        curl: [
            "curl --get " + urlLiteral + " \\",
            '  --header "X-API-Key: $WALLPAPERHUB_API_KEY" \\',
            "  --max-time 15"
        ].join("\n")
    };
    $("#generatedCode").textContent = snippets[language] || snippets.javascript;
}

function bindDeveloperSuite() {
    $("#createProjectForm")?.addEventListener("submit", createProject);
    $("#refreshLogs")?.addEventListener("click", loadApiLogs);
    ["logsDays","logsStatus","logsToken"].forEach(id => $("#" + id)?.addEventListener("change", loadApiLogs));
    $("#analyticsDays")?.addEventListener("change", loadApiAnalytics);
    $("#errorSearch")?.addEventListener("input", event => renderApiErrors(event.target.value));
    $("#runPlayground")?.addEventListener("click", runPlayground);
    $("#clearPlayground")?.addEventListener("click", () => {
        $("#playgroundKey").value = "";
        $("#playgroundResponse").textContent = '{"message":"تم مسح نتيجة المختبر ومفتاح الجلسة."}';
        $("#playgroundMeta").textContent = "لم يتم تنفيذ طلب بعد";
    });
    $("#generateCode")?.addEventListener("click", generateCodeSample);
    $("#copyGeneratedCode")?.addEventListener("click", () => copyText($("#generatedCode").textContent, "تم نسخ الكود الجاهز."));
    document.querySelectorAll("[data-copy-sample]").forEach(button => {
        button.addEventListener("click", () => {
            const target = document.getElementById(button.dataset.copySample);
            if (target) copyText(target.textContent, "تم نسخ المثال.");
        });
    });
    $("#codeLanguage")?.addEventListener("change", generateCodeSample);
    $("#codeEndpoint")?.addEventListener("change", generateCodeSample);
    $("#codeSearch")?.addEventListener("input", generateCodeSample);
    generateCodeSample();
}

form?.addEventListener("submit", handleCreateToken);
googleLoginBtn?.addEventListener("click", async () => {
    googleLoginBtn.disabled = true;
    try {
        const client = await getSupabaseClient();
        const redirectTo = new URL("/developers.html", window.location.origin).href;
        const { error } = await client.auth.signInWithOAuth({
            provider: "google",
            options: { redirectTo }
        });
        if (error) throw error;
    } catch (error) {
        console.error("DEVELOPER GOOGLE LOGIN:", error);
        showToast(error.message || "تعذر بدء تسجيل الدخول.", true);
        googleLoginBtn.disabled = false;
    }
});

setupDeveloperTabs();
bindDocumentation();
bindDeveloperSuite();

window.addEventListener("beforeunload", () => {
    try { authSubscription?.unsubscribe?.(); } catch (_error) {}
});

initAuth();
