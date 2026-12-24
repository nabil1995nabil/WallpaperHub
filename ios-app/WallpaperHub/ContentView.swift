import SwiftUI
import WebKit
import Photos
import UIKit

struct ContentView: View {
    var body: some View {
        WebView(url: URL(string: "https://wallpaperhub-morocco.vercel.app/home.html")!)
            .ignoresSafeArea(edges: .bottom)
    }
}

struct WebView: UIViewRepresentable {
    let url: URL

    func makeCoordinator() -> Coordinator { Coordinator() }

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        config.userContentController.add(context.coordinator, name: "wallpaperHubIOS")
        // Lets the site detect the iOS app, like WallpaperHubAndroid on Android.
        let marker = WKUserScript(
            source: "window.WallpaperHubIOS = { saveImage: function(u){ window.webkit.messageHandlers.wallpaperHubIOS.postMessage({action:'saveImage', url:u}); } };",
            injectionTime: .atDocumentStart,
            forMainFrameOnly: true
        )
        config.userContentController.addUserScript(marker)

        let webView = WKWebView(frame: .zero, configuration: config)
        webView.navigationDelegate = context.coordinator
        webView.allowsBackForwardNavigationGestures = true
        webView.scrollView.refreshControl = UIRefreshControl()
        webView.scrollView.refreshControl?.addTarget(
            context.coordinator, action: #selector(Coordinator.refresh(_:)), for: .valueChanged
        )
        context.coordinator.webView = webView
        webView.load(URLRequest(url: url))
        return webView
    }

    func updateUIView(_ uiView: WKWebView, context: Context) {}

    final class Coordinator: NSObject, WKNavigationDelegate, WKScriptMessageHandler {
        weak var webView: WKWebView?

        @objc func refresh(_ sender: UIRefreshControl) {
            webView?.reload()
            sender.endRefreshing()
        }

        // Keep WallpaperHub pages inside the app; open other hosts in Safari.
        func webView(_ webView: WKWebView,
                     decidePolicyFor navigationAction: WKNavigationAction,
                     decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            guard let target = navigationAction.request.url,
                  let host = target.host else {
                decisionHandler(.allow)
                return
            }
            let ownHosts = ["wallpaperhub-morocco.vercel.app"]
            if navigationAction.navigationType == .linkActivated && !ownHosts.contains(host) {
                UIApplication.shared.open(target)
                decisionHandler(.cancel)
            } else {
                decisionHandler(.allow)
            }
        }

        func userContentController(_ userContentController: WKUserContentController,
                                   didReceive message: WKScriptMessage) {
            guard let body = message.body as? [String: Any],
                  body["action"] as? String == "saveImage",
                  let urlString = body["url"] as? String,
                  let imageURL = URL(string: urlString) else { return }
            saveImage(from: imageURL)
        }

        // iOS cannot set the wallpaper from an app. The real native action is
        // saving the image to Photos so the user can set it in Settings.
        private func saveImage(from url: URL) {
            URLSession.shared.dataTask(with: url) { data, _, _ in
                guard let data, let image = UIImage(data: data) else { return }
                PHPhotoLibrary.requestAuthorization(for: .addOnly) { status in
                    guard status == .authorized || status == .limited else { return }
                    PHPhotoLibrary.shared().performChanges {
                        PHAssetChangeRequest.creationRequestForAsset(from: image)
                    }
                }
            }.resume()
        }
    }
}
