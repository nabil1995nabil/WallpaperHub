(function () {
  "use strict";
  var VERSION = "20261203-local-packs-2";
  var LANGUAGE_KEY = "wh-site-language-v2";
  var DEFAULT_LANGUAGE = "ar";
  var DB_NAME = "wallpaperhub-language-packs";
  var STORE_NAME = "packs";
  var RTL = new Set(["ar","fa","ur","ps","he","yi","sd","ug","ku"]);
  var hadLocalSelection = Boolean(getStored(LANGUAGE_KEY, ""));
  var legacyLanguage = getStored("wh-site-language-v1", DEFAULT_LANGUAGE);
  var currentLanguage = getStored(LANGUAGE_KEY, legacyLanguage);
  var currentName = getStored(LANGUAGE_KEY + ":name", currentLanguage === DEFAULT_LANGUAGE ? "العربية" : currentLanguage);
  var currentPack = null, manifest = null, modal = null, listNode = null, searchNode = null, statusNode = null;
  var originals = new Map(), rendered = new Map(), attributeOriginals = new Map(), attributeRendered = new Map();
  var observer = null, scanPending = false, requestSequence = 0, templateMatchers = [];

  function getStored(key, fallback) { try { return localStorage.getItem(key) || fallback; } catch (_) { return fallback; } }
  function saveSelection(code, name) {
    currentLanguage = code; currentName = name || code;
    try { localStorage.setItem(LANGUAGE_KEY, code); localStorage.setItem(LANGUAGE_KEY + ":name", currentName); } catch (_) {}
  }
  function dbOpen() {
    return new Promise(function (resolve, reject) {
      if (!window.indexedDB) return reject(new Error("IndexedDB unavailable"));
      var request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = function () { if (!request.result.objectStoreNames.contains(STORE_NAME)) request.result.createObjectStore(STORE_NAME, { keyPath: "code" }); };
      request.onsuccess = function () { resolve(request.result); };
      request.onerror = function () { reject(request.error); };
    });
  }
  async function getSavedPack(code) {
    try {
      var db = await dbOpen();
      var value = await new Promise(function (resolve, reject) {
        var tx = db.transaction(STORE_NAME, "readonly"), request = tx.objectStore(STORE_NAME).get(code);
        request.onsuccess = function () { resolve(request.result || null); };
        request.onerror = function () { reject(request.error); };
      });
      db.close(); return value;
    } catch (_) {
      try { return JSON.parse(localStorage.getItem("wh-language-pack:" + code) || "null"); } catch (_e) { return null; }
    }
  }
  async function savePack(pack) {
    try {
      var db = await dbOpen();
      await new Promise(function (resolve, reject) {
        var tx = db.transaction(STORE_NAME, "readwrite");
        tx.objectStore(STORE_NAME).put(pack);
        tx.oncomplete = resolve;
        tx.onerror = function () { reject(tx.error); };
      });
      db.close();
    } catch (_) {
      try { localStorage.setItem("wh-language-pack:" + pack.code, JSON.stringify(pack)); }
      catch (_e) { throw new Error("مساحة التخزين المحلية غير كافية لحفظ حزمة اللغة."); }
    }
  }
  async function getManifest() {
    if (manifest) return manifest;
    var response = await fetch("/locales/manifest.json?v=" + VERSION, { cache: "no-cache", credentials: "same-origin" });
    if (!response.ok) throw new Error("تعذر تحميل قائمة اللغات.");
    manifest = await response.json();
    if (!manifest || !Array.isArray(manifest.languages)) throw new Error("قائمة اللغات غير صالحة.");
    return manifest;
  }
  async function loadPack(code) {
    var saved = await getSavedPack(code);
    if (saved && saved.version === VERSION && saved.translations) return saved;
    var response = await fetch("/locales/" + encodeURIComponent(code) + ".json?v=" + VERSION, { cache: "no-cache", credentials: "same-origin" });
    if (!response.ok) {
      if (saved && saved.translations) return saved;
      throw new Error("حزمة اللغة غير متوفرة حالياً.");
    }
    var pack = await response.json();
    if (!pack || pack.code !== code || !pack.translations || typeof pack.translations !== "object") throw new Error("ملف حزمة اللغة غير صالح.");
    pack.version = VERSION;
    await savePack(pack);
    return pack;
  }
  function normalized(value) { return String(value || "").normalize("NFC").replace(/\s+/g, " ").trim(); }
  function setDocumentLanguage() {
    document.documentElement.lang = currentLanguage;
    document.documentElement.dir = (currentPack && currentPack.direction === "rtl") || RTL.has(currentLanguage.split("-")[0]) ? "rtl" : "ltr";
    document.documentElement.setAttribute("data-wh-language", currentLanguage);
    var value = document.getElementById("languageCurrentValue");
    if (value) value.textContent = currentName;
  }
  function shouldSkip(element) {
    return !element || element.nodeType !== 1 || Boolean(element.closest('script,style,noscript,svg,canvas,code,pre,textarea,input,select,option,[contenteditable="true"],.material-icons,.material-icons-round,.material-symbols-outlined,.notranslate,[translate="no"],[data-no-translate],#wh-language-list'));
  }
  function escapeRegex(value) {
    var special = ".*+?^$()|[]{}\\";
    return Array.from(value).map(function (character) { return special.indexOf(character) >= 0 ? "\\" + character : character; }).join("");
  }
  function compileTemplateMatchers() {
    templateMatchers = [];
    if (!currentPack || !currentPack.translations) return;
    Object.keys(currentPack.translations).forEach(function (key) {
      if (key.indexOf("__WH_VAR__") < 0) return;
      var translated = String(currentPack.translations[key] || "").trim();
      if (!translated || translated.indexOf("__WH_VAR__") < 0) return;
      var parts = key.split("__WH_VAR__");
      var pattern = "^" + parts.map(escapeRegex).join("([\\s\\S]*?)") + "$";
      try { templateMatchers.push({ regex: new RegExp(pattern), parts: translated.split("__WH_VAR__") }); } catch (_) {}
    });
    templateMatchers.sort(function (a, b) { return b.parts.join("").length - a.parts.join("").length; });
  }
  function shouldSkipAttribute(element) {
    return !element || element.nodeType !== 1 || Boolean(element.closest('script,style,noscript,svg,canvas,code,pre,[contenteditable="true"],.material-icons,.material-icons-round,.material-symbols-outlined,.notranslate,[translate="no"],[data-no-translate],#wh-language-list'));
  }
  function getTranslation(source) {
    if (!currentPack || currentLanguage === DEFAULT_LANGUAGE) return "";
    var normalizedSource = normalized(source);
    var value = currentPack.translations[normalizedSource];
    if (typeof value === "string" && value.trim()) return value.trim();
    for (var i = 0; i < templateMatchers.length; i++) {
      var matcher = templateMatchers[i], match = matcher.regex.exec(normalizedSource);
      if (!match || matcher.parts.length !== match.length) continue;
      var output = matcher.parts[0];
      for (var partIndex = 1; partIndex < matcher.parts.length; partIndex++) output += (match[partIndex] || "") + matcher.parts[partIndex];
      if (output.trim()) return output.trim();
    }
    return "";
  }
  function translateMessage(value) {
    if (typeof value !== "string" || !/[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/.test(value)) return value;
    return getTranslation(value) || value;
  }
  function installNativeDialogTranslation() {
    if (window.__whLocalDialogTranslationInstalled) return;
    window.__whLocalDialogTranslationInstalled = true;
    var nativeAlert = window.alert ? window.alert.bind(window) : null;
    var nativeConfirm = window.confirm ? window.confirm.bind(window) : null;
    var nativePrompt = window.prompt ? window.prompt.bind(window) : null;
    if (nativeAlert) window.alert = function (message) { return nativeAlert(translateMessage(String(message == null ? "" : message))); };
    if (nativeConfirm) window.confirm = function (message) { return nativeConfirm(translateMessage(String(message == null ? "" : message))); };
    if (nativePrompt) window.prompt = function (message, value) { return nativePrompt(translateMessage(String(message == null ? "" : message)), value); };
  }
  function translateText(node) {
    if (!node || !node.isConnected || shouldSkip(node.parentElement)) return;
    var value = node.nodeValue || "", original = originals.get(node), last = rendered.get(node);
    if (original !== undefined && value === last) return;
    if (original !== undefined && value !== original) { original = value; originals.set(node, original); rendered.delete(node); }
    if (original === undefined) { original = value; originals.set(node, original); }
    if (!/[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/.test(original)) return;
    var translated = getTranslation(original);
    if (!translated || translated === normalized(original)) return;
    var leading = (original.match(/^\s*/) || [""])[0], trailing = (original.match(/\s*$/) || [""])[0];
    var output = leading + translated + trailing;
    rendered.set(node, output); node.nodeValue = output;
  }
  function translateAttribute(element, attribute) {
    if (!element || !element.isConnected || shouldSkipAttribute(element) || !element.hasAttribute(attribute)) return;
    var value = element.getAttribute(attribute) || "", originalsForElement = attributeOriginals.get(element), renderedForElement = attributeRendered.get(element);
    if (!originalsForElement) { originalsForElement = {}; attributeOriginals.set(element, originalsForElement); }
    if (!renderedForElement) { renderedForElement = {}; attributeRendered.set(element, renderedForElement); }
    if (originalsForElement[attribute] !== undefined && value === renderedForElement[attribute]) return;
    if (originalsForElement[attribute] === undefined || value !== originalsForElement[attribute]) originalsForElement[attribute] = value;
    var source = originalsForElement[attribute];
    if (!/[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/.test(source)) return;
    var translated = getTranslation(source);
    if (translated && translated !== normalized(source)) { renderedForElement[attribute] = translated; element.setAttribute(attribute, translated); }
  }
  function scan(root) {
    if (!root || (root.nodeType === 1 && shouldSkip(root))) return;
    if (root.nodeType === 3) { translateText(root); return; }
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), node;
    while ((node = walker.nextNode())) translateText(node);
    if (root.querySelectorAll) root.querySelectorAll("[placeholder],[title],[aria-label],[alt]").forEach(function (element) {
      ["placeholder","title","aria-label","alt"].forEach(function (attribute) { translateAttribute(element, attribute); });
    });
    if (root.nodeType === 1 && root.matches("[placeholder],[title],[aria-label],[alt]")) ["placeholder","title","aria-label","alt"].forEach(function (attribute) { translateAttribute(root, attribute); });
  }
  function restore() {
    originals.forEach(function (source, node) { if (node && node.isConnected && node.nodeValue === rendered.get(node)) node.nodeValue = source; });
    attributeOriginals.forEach(function (sourceMap, element) {
      if (!element || !element.isConnected) return;
      Object.keys(sourceMap).forEach(function (attribute) {
        var renderedMap = attributeRendered.get(element) || {};
        if (element.getAttribute(attribute) === renderedMap[attribute]) element.setAttribute(attribute, sourceMap[attribute]);
      });
    });
    originals.clear(); rendered.clear(); attributeOriginals.clear(); attributeRendered.clear();
  }
  function apply() { if (currentPack && currentLanguage !== DEFAULT_LANGUAGE) scan(document.documentElement); }
  function queueScan() {
    if (scanPending) return;
    scanPending = true;
    requestAnimationFrame(function () { scanPending = false; apply(); });
  }
  function observe() {
    if (!window.MutationObserver || !document.body || observer) return;
    observer = new MutationObserver(function (records) {
      records.forEach(function (record) {
        if (record.type === "childList") record.addedNodes.forEach(function (node) { if (node.nodeType === 1 || node.nodeType === 3) scan(node); });
        else if (record.type === "characterData") translateText(record.target);
        else if (record.type === "attributes") translateAttribute(record.target, record.attributeName);
      });
      queueScan();
    });
    observer.observe(document.documentElement || document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["placeholder","title","aria-label","alt"] });
  }
  function status(message, error) {
    if (!statusNode) return;
    statusNode.textContent = message || "";
    statusNode.classList.toggle("is-error", Boolean(error));
  }
  function createModal() {
    if (modal) return;
    var overlay = document.createElement("div");
    overlay.id = "whLanguageModal"; overlay.className = "wh-language-overlay"; overlay.hidden = true;
    overlay.innerHTML = '<section class="wh-language-dialog" role="dialog" aria-modal="true" aria-labelledby="whLanguageTitle">' +
      '<header class="wh-language-header"><div><span class="wh-language-kicker">WALLPAPERHUB · LOCAL LANGUAGES</span><h2 id="whLanguageTitle">اختر حزمة لغة الموقع</h2><p>تنزيل من خوادم الموقع وحفظها على جهازك لاستخدامها في الصفحات كلها.</p></div><button type="button" class="wh-language-close" id="whLanguageClose" aria-label="إغلاق"><span class="material-icons">close</span></button></header>' +
      '<label class="wh-language-search"><span class="material-icons">search</span><input id="whLanguageSearch" type="search" placeholder="ابحث عن لغة أو رمزها" autocomplete="off"></label>' +
      '<div class="wh-language-meta"><span id="whLanguageCount">جاري تحميل اللغات...</span><button type="button" id="whLanguageOriginal">اللغة الأصلية: العربية</button></div>' +
      '<div class="wh-language-status" id="whLanguageStatus" role="status" aria-live="polite"></div><div class="wh-language-list" id="wh-language-list"></div>' +
      '<p class="wh-language-footnote">تُحفظ الحزمة المختارة محلياً. أي نص جديد يظهر بالعربية إلى أن تُضاف ترجمته إلى ملف اللغة.</p></section>';
    document.body.appendChild(overlay); modal = overlay;
    searchNode = overlay.querySelector("#whLanguageSearch"); listNode = overlay.querySelector("#wh-language-list"); statusNode = overlay.querySelector("#whLanguageStatus");
    overlay.querySelector("#whLanguageClose").addEventListener("click", closePicker);
    overlay.querySelector("#whLanguageOriginal").addEventListener("click", function () { changeLanguage("ar", "العربية").then(closePicker); });
    overlay.addEventListener("click", function (event) { if (event.target === overlay) closePicker(); });
    searchNode.addEventListener("input", renderList);
    document.addEventListener("keydown", function (event) { if (event.key === "Escape" && modal && !modal.hidden) closePicker(); });
  }
  function closePicker() { if (modal) modal.hidden = true; var trigger = document.getElementById("languageSettingButton"); if (trigger) trigger.focus(); }
  function option(item) {
    var button = document.createElement("button"); button.type = "button";
    button.className = "wh-language-option" + (item.code === currentLanguage ? " is-selected" : ""); button.disabled = !item.available;
    var copy = document.createElement("span"); copy.className = "wh-language-option-copy";
    var name = document.createElement("strong"); name.className = "wh-language-option-name"; name.textContent = item.nativeName || item.name;
    var note = document.createElement("small"); note.textContent = item.available ? (item.code === currentLanguage ? "اللغة الحالية" : "حزمة قابلة للتنزيل") : "قريباً · قيد الترجمة";
    copy.append(name, note);
    var code = document.createElement("span"); code.className = "wh-language-option-code"; code.textContent = item.code;
    var mark = document.createElement("span"); mark.className = "wh-language-option-check"; mark.textContent = item.code === currentLanguage ? "✓" : (item.available ? "↓" : "·");
    button.append(copy, code, mark);
    if (item.available) button.addEventListener("click", function () { changeLanguage(item.code, item.nativeName || item.name).then(closePicker).catch(function () {}); });
    return button;
  }
  async function renderList() {
    if (!listNode) return;
    listNode.replaceChildren();
    try {
      var data = await getManifest(), query = normalized(searchNode.value).toLocaleLowerCase();
      var items = data.languages.filter(function (item) { return !query || [item.code,item.name,item.nativeName].join(" ").toLocaleLowerCase().includes(query); });
      var available = items.filter(function (item) { return item.available; }), planned = items.filter(function (item) { return !item.available; });
      if (available.length) {
        var h1 = document.createElement("div"); h1.className = "wh-language-group-title"; h1.textContent = "حزم اللغات المتاحة"; listNode.appendChild(h1);
        available.forEach(function (item) { listNode.appendChild(option(item)); });
      }
      if (planned.length) {
        var h2 = document.createElement("div"); h2.className = "wh-language-group-title is-muted"; h2.textContent = "لغات ستضاف تباعاً"; listNode.appendChild(h2);
        planned.forEach(function (item) { listNode.appendChild(option(item)); });
      }
      var count = document.getElementById("whLanguageCount"); if (count) count.textContent = items.length + " لغة ضمن قائمة WallpaperHub";
      if (!items.length) { var empty = document.createElement("p"); empty.className = "wh-language-empty"; empty.textContent = "لم يتم العثور على لغة بهذا الاسم."; listNode.appendChild(empty); }
    } catch (error) { status(error.message || "تعذر تحميل قائمة اللغات.", true); }
  }
  async function changeLanguage(code, name) {
    var sequence = ++requestSequence;
    status(code === "ar" ? "جارٍ استعادة اللغة الأصلية..." : "جارٍ تنزيل حزمة اللغة من خوادم WallpaperHub...", false);
    if (code === "ar") {
      restore(); currentPack = null; templateMatchers = []; saveSelection("ar", "العربية"); setDocumentLanguage(); status("تمت استعادة اللغة العربية.", false); return;
    }
    try {
      var pack = await loadPack(code);
      if (sequence !== requestSequence) return;
      restore(); currentPack = pack; compileTemplateMatchers(); saveSelection(code, name || pack.nativeName || pack.name || code);
      setDocumentLanguage(); apply();
      var values = Object.values(pack.translations || {}), done = values.filter(function (value) { return typeof value === "string" && value.trim(); }).length;
      var coverage = values.length ? Math.round(done * 100 / values.length) : 0;
      status("تم تنزيل الحزمة وحفظها على جهازك. اكتمال النصوص المترجمة حالياً: " + coverage + "%. النصوص الناقصة ستبقى بالعربية.", false);
    } catch (error) { status(error.message || "تعذر تنزيل الحزمة.", true); throw error; }
  }
  function openPicker() {
    createModal(); modal.hidden = false; searchNode.value = "";
    status("اختَر اللغة وسيتم تنزيل ملفها مرة واحدة ثم حفظه محلياً.", false); renderList(); searchNode.focus();
  }
  async function initialize() {
    if (currentLanguage === DEFAULT_LANGUAGE) { setDocumentLanguage(); return; }
    try { currentPack = await loadPack(currentLanguage); compileTemplateMatchers(); if (!hadLocalSelection) { currentName = currentPack.nativeName || currentPack.name || currentLanguage; saveSelection(currentLanguage, currentName); hadLocalSelection = true; } setDocumentLanguage(); apply(); }
    catch (error) { console.warn("WallpaperHub local language pack unavailable:", error); currentPack = null; saveSelection("ar", "العربية"); setDocumentLanguage(); }
  }
  function init() {
    createModal(); setDocumentLanguage(); installNativeDialogTranslation(); observe();
    document.querySelectorAll("[data-wh-language-open]").forEach(function (node) {
      node.addEventListener("click", openPicker);
      node.addEventListener("keydown", function (event) { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); openPicker(); } });
    });
    window.WallpaperHubLanguage = { open: openPicker, getLanguage: function () { return currentLanguage; }, setLanguage: changeLanguage, getPack: function () { return currentPack; } };
    window.openLanguagePicker = openPicker;
    initialize();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true }); else init();
})();