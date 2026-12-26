/* WallpaperHub — iPhone Shortcut wallpaper activation (preview)
   Apple does not let any app/site set the wallpaper directly.
   This sends the full-size image URL to a one-time user Shortcut
   named "WallpaperHub" that downloads it and runs Set Wallpaper Photo.
   Integration: load on wallpaper.html, then call
     WHIosShortcut.mount({ container, getImageUrl, isVideo })
   getImageUrl() must return the direct full-size image URL (not a thumbnail).
*/
(function () {
  'use strict';

  var SHORTCUT_NAME = 'WallpaperHub';
  var SETUP_URL = '/ios-shortcut.html';
  var LS_READY = 'wh_ios_shortcut_ready';

  function isIOS() {
    var ua = navigator.userAgent || '';
    if (/iPhone|iPad|iPod/i.test(ua)) return true;
    // iPadOS 13+ reports as MacIntel with touch points.
    return navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
  }

  function inAndroidApp() {
    return !!(window.WallpaperHubAndroid &&
      typeof window.WallpaperHubAndroid.setWallpaper === 'function');
  }

  function shortcutUrl(imageUrl) {
    return 'shortcuts://run-shortcut?name=' + encodeURIComponent(SHORTCUT_NAME) +
      '&input=text&text=' + encodeURIComponent(imageUrl);
  }

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text) node.textContent = text;
    return node;
  }

  function mount(opts) {
    opts = opts || {};
    if (!isIOS() || inAndroidApp()) return null;
    var container = typeof opts.container === 'string'
      ? document.querySelector(opts.container) : opts.container;
    if (!container || typeof opts.getImageUrl !== 'function') return null;
    if (container.querySelector('.wh-ios-shortcut')) return null;

    var wrap = el('div', 'wh-ios-shortcut');
    wrap.dir = 'rtl';

    var activateBtn = el('button', 'wh-ios-shortcut-btn', 'تفعيل مباشرة في آيفون');
    activateBtn.type = 'button';

    var setupLink = el('a', 'wh-ios-shortcut-setup', 'أول مرة؟ جهّز الاختصار في دقيقة');
    setupLink.href = SETUP_URL;

    var saveLink = el('a', 'wh-ios-shortcut-save', 'أو احفظ الصورة وعيّنها بنفسك');
    saveLink.href = '#';
    saveLink.rel = 'noopener';

    var note = el('p', 'wh-ios-shortcut-note', '');
    note.setAttribute('aria-live', 'polite');

    function currentUrl() {
      try { return opts.getImageUrl() || ''; } catch (e) { return ''; }
    }

    activateBtn.addEventListener('click', function () {
      if (typeof opts.isVideo === 'function' && opts.isVideo()) {
        note.textContent = 'هذه خلفية فيديو، والاختصار يعمل مع الصور فقط. احفظها من زر التنزيل.';
        return;
      }
      var url = currentUrl();
      if (!/^https:\/\//i.test(url)) {
        note.textContent = 'تعذر قراءة رابط الصورة كاملاً. جرّب زر حفظ الصورة بالأسفل.';
        return;
      }
      try { localStorage.setItem(LS_READY, '1'); } catch (e) {}
      note.textContent = 'يُفتح تطبيق الاختصارات الآن لتعيين الخلفية… إذا لم يحدث شيء، جهّز الاختصار أولاً من الرابط بالأسفل.';
      window.location.href = shortcutUrl(url);
    });

    saveLink.addEventListener('click', function (ev) {
      ev.preventDefault();
      var url = currentUrl();
      if (!url) {
        note.textContent = 'تعذر قراءة رابط الصورة. جرّب زر التنزيل في الصفحة.';
        return;
      }
      // iOS Safari ignores the download attribute cross-origin; opening the
      // full image lets the user long-press > Save to Photos, then set it
      // from Photos or Settings > Wallpaper.
      note.textContent = 'ستُفتح الصورة كاملة: اضغط عليها مطولاً واختر «حفظ في الصور»، ثم عيّنها من الصور أو من الإعدادات > الخلفية.';
      window.open(url, '_blank', 'noopener');
    });

    var ready = false;
    try { ready = localStorage.getItem(LS_READY) === '1'; } catch (e) {}
    if (ready) setupLink.textContent = 'إعداد الاختصار من جديد';

    wrap.appendChild(activateBtn);
    wrap.appendChild(setupLink);
    wrap.appendChild(saveLink);
    wrap.appendChild(note);
    container.appendChild(wrap);
    return wrap;
  }

  window.WHIosShortcut = {
    isIOS: isIOS,
    shortcutUrl: shortcutUrl,
    mount: mount
  };
})();
