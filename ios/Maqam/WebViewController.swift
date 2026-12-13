import UIKit
import WebKit

final class WebViewController: UIViewController {
    private var webView: WKWebView!
    private let midi = MIDIBridge()
    private let audio = AudioListener()

    override func loadView() {
        let controller = WKUserContentController()
        if let url = Bundle.main.url(forResource: "midi-polyfill", withExtension: "js"),
           let source = try? String(contentsOf: url, encoding: .utf8) {
            controller.addUserScript(WKUserScript(source: source, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }
        controller.add(midi, name: "midi")
        controller.add(audio, name: "audio")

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

    override var prefersStatusBarHidden: Bool { true }
    override var prefersHomeIndicatorAutoHidden: Bool { true }
    override var supportedInterfaceOrientations: UIInterfaceOrientationMask { .landscape }
}
