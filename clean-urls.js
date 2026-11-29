/* WallpaperHub clean URL compatibility.
   Existing .html links stay valid; visible internal navigation uses extensionless paths. */
(() => {
  "use strict";

  const currentPath = String(window.location.pathname || "");
  if (
    currentPath.startsWith("/admin/") ||
    currentPath.startsWith("/components/") ||
    ["/bottom-nav.html", "/sidebar.html", "/notification-button.html"].includes(currentPath)
  ) return;

  function cleanPath(pathname) {
    const path = String(pathname || "/");
    if (path.toLowerCase() === "/index.html") return "/";
    if (!path.toLowerCase().endsWith(".html")) return path;

    const withoutExtension = path.slice(0, -5) || "/";
    if (withoutExtension.toLowerCase() === "/community/community") return "/community";
    return withoutExtension;
  }

  function rewriteCurrentAddress() {
    const nextPath = cleanPath(window.location.pathname);
    if (nextPath !== window.location.pathname) {
      const nextUrl = nextPath + window.location.search + window.location.hash;
      window.history.replaceState(window.history.state, "", nextUrl);
    }
  }

  function rewriteInternalLinks(root) {
    const scope = root && root.querySelectorAll ? root : document;
    const anchors = [];
    if (scope.matches && scope.matches("a[href]")) anchors.push(scope);
    anchors.push(...scope.querySelectorAll("a[href]"));

    for (const anchor of anchors) {
      const raw = anchor.getAttribute("href");
      if (!raw || raw.startsWith("#") || /^(?:mailto:|tel:|javascript:|data:)/i.test(raw)) continue;

      let url;
      try {
        url = new URL(raw, window.location.href);
      } catch (_) {
        continue;
      }

      if (url.origin !== window.location.origin) continue;
      if (
        url.pathname.startsWith("/admin/") ||
        url.pathname.startsWith("/components/") ||
        ["/bottom-nav.html", "/sidebar.html", "/notification-button.html"].includes(url.pathname)
      ) continue;

      const nextPath = cleanPath(url.pathname);
      if (nextPath !== url.pathname) {
        anchor.setAttribute("href", nextPath + url.search + url.hash);
      }
    }
  }

  rewriteCurrentAddress();
  rewriteInternalLinks(document);

  if ("MutationObserver" in window) {
    const observer = new MutationObserver(records => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (node.nodeType === 1) rewriteInternalLinks(node);
        }
      }
    });
    observer.observe(document.documentElement, { childList: true, subtree: true });
  }
})();
