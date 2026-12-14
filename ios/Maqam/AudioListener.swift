import AVFoundation
import UIKit
import WebKit

/// Listens to the microphone and reports the sung pitch to the page (window.__pitch).
final class AudioListener: NSObject, WKScriptMessageHandler {
    weak var webView: WKWebView?
    private let engine = AVAudioEngine()
    private var running = false
    private var wanted = false      // the page asked to listen (and has not asked to stop)
    private var restarts = 0        // automatic restarts in this listen, after audio changes
    private var pending: [Float] = []
    private var samplesDone: Double = 0

    override init() {
        super.init()
        let nc = NotificationCenter.default
        // phone call / Siri / another app took the mic
        nc.addObserver(forName: AVAudioSession.interruptionNotification, object: nil, queue: .main) { [weak self] n in
            guard let self = self, self.running || self.wanted,
                  let raw = n.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt,
                  AVAudioSession.InterruptionType(rawValue: raw) == .began else { return }
            self.stop()
            self.js("window.__micError && window.__micError('ההאזנה נקטעה – לחץ Listen שוב')")
        }
        // USB plugged/unplugged while listening: rebuild on the iPhone mic and keep going
        nc.addObserver(forName: .AVAudioEngineConfigurationChange, object: engine, queue: .main) { [weak self] _ in
            guard let self = self, self.running else { return }
            self.engine.inputNode.removeTap(onBus: 0)
            self.engine.stop()
            self.running = false
            self.restarts += 1
            guard self.restarts <= 3 else {
                self.wanted = false
                self.js("window.__micError && window.__micError('המיקרופון נעצר – לחץ Listen שוב')")
                return
            }
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { [weak self] in
                guard let self = self, self.wanted, !self.running else { return }
                self.begin()
            }
        }
        nc.addObserver(forName: UIApplication.willResignActiveNotification, object: nil, queue: .main) { [weak self] _ in
            guard let self = self, self.running || self.wanted else { return }
            self.stop()
            self.js("window.__micError && window.__micError('ההאזנה נעצרה')")
        }
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let body = message.body as? [String: Any], let op = body["op"] as? String else { return }
        if op == "start" { start() } else if op == "stop" { stop() }
    }

    private func start() {
        wanted = true; restarts = 0
        guard !running else { return }
        pending = []; samplesDone = 0
        AVAudioSession.sharedInstance().requestRecordPermission { [weak self] granted in
            DispatchQueue.main.async {
                guard let self = self, self.wanted else { return }
                guard granted else { self.js("window.__micError && window.__micError('אין הרשאה למיקרופון – אפשר לאשר בהגדרות')"); return }
                self.begin()
            }
        }
    }

    private func begin() {
        do {
            let session = AVAudioSession.sharedInstance()
            try session.setCategory(.playAndRecord, mode: .measurement, options: [.mixWithOthers, .defaultToSpeaker])
            try session.setActive(true)
            // When the Kronos (USB) is plugged in, iOS may switch the input to it. Always use the iPhone's own mic.
            if let mic = session.availableInputs?.first(where: { $0.portType == .builtInMic }) {
                try? session.setPreferredInput(mic)
            }
            let inName = session.currentRoute.inputs.first?.portName ?? "?"
            js("window.__micInfo && window.__micInfo(" + jsString(inName) + ")")
            let input = engine.inputNode
            let format = input.outputFormat(forBus: 0)
            guard format.sampleRate > 0, format.channelCount > 0 else {
                wanted = false
                try? session.setActive(false, options: .notifyOthersOnDeactivation)
                js("window.__micError && window.__micError('המיקרופון לא זמין כרגע – לחץ Listen שוב')")
                return
            }
            input.removeTap(onBus: 0)
            input.installTap(onBus: 0, bufferSize: 2048, format: format) { [weak self] buffer, _ in
                guard let self = self, let channel = buffer.floatChannelData?[0] else { return }
                let sr = buffer.format.sampleRate
                self.pending.append(contentsOf: UnsafeBufferPointer(start: channel, count: Int(buffer.frameLength)))
                var frames: [String] = []
                while self.pending.count >= 2048 {
                    let win = Array(self.pending[0..<2048])
                    self.pending.removeFirst(2048)
                    self.samplesDone += 2048
                    let t = self.samplesDone / sr * 1000
                    let r = Pitch.analyze(win, sampleRate: sr)
                    frames.append(String(format: "[%.1f,%.2f,%.3f,%.5f]", t, r.hz, r.clarity, r.rms))
                }
                guard !frames.isEmpty else { return }
                let js = "window.__pitchBatch && window.__pitchBatch([" + frames.joined(separator: ",") + "])"
                DispatchQueue.main.async { self.js(js) }
            }
            engine.prepare()
            try engine.start()
            running = true
        } catch {
            wanted = false
            cleanupInput()
            js("window.__micError && window.__micError('המיקרופון לא נפתח – לחץ Listen שוב')")
        }
    }

    private func cleanupInput() {
        engine.inputNode.removeTap(onBus: 0)
        if engine.isRunning { engine.stop() }
        running = false
    }

    private func stop() {
        wanted = false
        guard running else { return }
        engine.inputNode.removeTap(onBus: 0)
        engine.stop()
        running = false
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }

    private func jsString(_ v: String) -> String {
        let data = try? JSONSerialization.data(withJSONObject: [v])
        let arr = data.flatMap { String(data: $0, encoding: .utf8) } ?? "[\"\"]"
        return String(arr.dropFirst().dropLast())
    }

    private func js(_ code: String) {
        webView?.evaluateJavaScript(code, completionHandler: nil)
    }
}

/// YIN pitch detector.
enum Pitch {
    static func analyze(_ x: [Float], sampleRate: Double) -> (hz: Double, clarity: Double, rms: Double) {
        let n = min(x.count, 2048)
        var energy: Float = 0
        for i in 0..<n { energy += x[i] * x[i] }
        let rms = Double((energy / Float(max(n, 1))).squareRoot())
        guard rms >= 0.002, let r = yin(x, sampleRate: sampleRate) else { return (0, 0, rms) }
        return (r.hz, r.clarity, rms)
    }

    static func yin(_ x: [Float], sampleRate: Double) -> (hz: Double, clarity: Double)? {
        let n = min(x.count, 2048)
        guard n >= 1024 else { return nil }

        let maxTau = min(n / 2, Int(sampleRate / 70))
        let minTau = max(2, Int(sampleRate / 1100))
        let window = n - maxTau
        var cmnd = [Float](repeating: 1, count: maxTau + 1)
        var running: Float = 0
        for tau in 1...maxTau {
            var sum: Float = 0
            for i in 0..<window {
                let v = x[i] - x[i + tau]
                sum += v * v
            }
            running += sum
            cmnd[tau] = running > 0 ? sum * Float(tau) / running : 1
        }

        var tau = minTau
        var found = -1
        while tau < maxTau {
            if cmnd[tau] < 0.2 {
                while tau + 1 < maxTau && cmnd[tau + 1] < cmnd[tau] { tau += 1 }
                found = tau
                break
            }
            tau += 1
        }
        guard found > 0 else { return nil }

        var period = Double(found)
        if found > 1 && found < maxTau {
            let a = cmnd[found - 1], b = cmnd[found], c = cmnd[found + 1]
            let den = a - 2 * b + c
            if den != 0 { period += Double((a - c) / (2 * den)) }
        }
        return (sampleRate / period, Double(1 - cmnd[found]))
    }
}
