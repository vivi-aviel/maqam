import UIKit
import WebKit

/// Keeps a copy of the app's settings in the iPhone app itself, in case the page storage is ever cleared.
final class StateStore: NSObject, WKScriptMessageHandler {
    static let key = "maqam-state"
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        if let text = message.body as? String { UserDefaults.standard.set(text, forKey: StateStore.key) }
    }
}

final class WebViewController: UIViewController, WKNavigationDelegate {
    private var webView: WKWebView!
    private let midi = MIDIBridge()
    private let audio = AudioListener()
    private let store = StateStore()

    override func loadView() {
        let controller = WKUserContentController()
        if let url = Bundle.main.url(forResource: "midi-polyfill", withExtension: "js"),
           let source = try? String(contentsOf: url, encoding: .utf8) {
            controller.addUserScript(WKUserScript(source: source, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }
        controller.add(midi, name: "midi")
        controller.add(audio, name: "audio")
        controller.add(store, name: "store")
        if let saved = UserDefaults.standard.string(forKey: StateStore.key),
           let data = try? JSONSerialization.data(withJSONObject: [saved]),
           let arr = String(data: data, encoding: .utf8) {
            controller.addUserScript(WKUserScript(source: "window.__savedState = \(arr)[0];", injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }

        let config = WKWebViewConfiguration()
        config.userContentController = controller

        let web = WKWebView(frame: .zero, configuration: config)
        let dark = UIColor(red: 0x14 / 255.0, green: 0x13 / 255.0, blue: 0x0F / 255.0, alpha: 1)
        web.isOpaque = false
        web.backgroundColor = dark
        web.scrollView.backgroundColor = dark
        web.scrollView.bounces = false
        web.scrollView.isScrollEnabled = false
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.navigationDelegate = self
        midi.webView = web
        audio.webView = web
        webView = web
        view = web
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        if let folder = Bundle.main.url(forResource: "web", withExtension: nil) {
            webView.loadFileURL(folder.appendingPathComponent("index.html"), allowingReadAccessTo: folder)
        }
    }

    // If iOS ever kills the page in the background, bring it straight back (settings are restored).
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        guard let folder = Bundle.main.url(forResource: "web", withExtension: nil) else { return }
        var parts = URLComponents(url: folder.appendingPathComponent("index.html"), resolvingAgainstBaseURL: false)
        parts?.query = "recovered=1"   // keep tonic and transpose exactly as they were
        if let url = parts?.url { webView.loadFileURL(url, allowingReadAccessTo: folder) }
    }

    override func viewWillAppear(_ animated: Bool) {
        super.viewWillAppear(animated)
        setNeedsUpdateOfScreenEdgesDeferringSystemGestures()
    }

    // A swipe from the edge must be done twice, so Control Center / notifications don't open by accident.
    override var preferredScreenEdgesDeferringSystemGestures: UIRectEdge { .all }
    override var prefersStatusBarHidden: Bool { true }
    override var prefersHomeIndicatorAutoHidden: Bool { true }
    override var supportedInterfaceOrientations: UIInterfaceOrientationMask { .landscape }
}
