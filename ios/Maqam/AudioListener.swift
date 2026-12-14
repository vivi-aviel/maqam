import Accelerate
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
    private let mix = MixProfile()   // whole-sound notes (all instruments), for songs played from speakers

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
        pending = []; samplesDone = 0; mix.reset()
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
                var mixes: [String] = []
                while self.pending.count >= 2048 {
                    let win = Array(self.pending[0..<2048])
                    self.pending.removeFirst(2048)
                    self.samplesDone += 2048
                    let t = self.samplesDone / sr * 1000
                    let r = Pitch.analyze(win, sampleRate: sr)
                    frames.append(String(format: "[%.1f,%.2f,%.3f,%.5f]", t, r.hz, r.clarity, r.rms))
                    if let c = self.mix.add(win, sampleRate: sr) {
                        mixes.append(String(format: "[%.1f,", t) + (c.mix + c.sal).map { String(format: "%.1f", $0) }.joined(separator: ",") + "]")
                    }
                }
                guard !frames.isEmpty else { return }
                var js = "window.__pitchBatch && window.__pitchBatch([" + frames.joined(separator: ",") + "])"
                if !mixes.isEmpty { js += ";window.__chromaBatch && window.__chromaBatch([" + mixes.joined(separator: ",") + "])" }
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

        var found = firstDip(cmnd, minTau, maxTau, 0.2)
        if found < 0 { found = firstDip(cmnd, minTau, maxTau, 0.35) }
        guard found > 0 else { return nil }

        var period = Double(found)
        if found > 1 && found < maxTau {
            let a = cmnd[found - 1], b = cmnd[found], c = cmnd[found + 1]
            let den = a - 2 * b + c
            if den != 0 { period += Double((a - c) / (2 * den)) }
        }
        return (sampleRate / period, Double(1 - cmnd[found]))
    }

    private static func firstDip(_ cmnd: [Float], _ minTau: Int, _ maxTau: Int, _ threshold: Float) -> Int {
        var tau = minTau
        while tau < maxTau {
            if cmnd[tau] < threshold {
                while tau + 1 < maxTau && cmnd[tau + 1] < cmnd[tau] { tau += 1 }
                return tau
            }
            tau += 1
        }
        return -1
    }
}

/// Whole-sound note profiles, one for every two 2048-sample windows (8192-point FFT), folded into 48 steps of 25 cents:
/// mix = the strongest spectral peaks between 100 and 2000 Hz (all instruments);
/// sal = the 4 notes (100-1000 Hz) whose harmonics are most present, so an overtone does not count as a note of its own.
final class MixProfile {
    private let n = 8192
    private let log2n: vDSP_Length = 13
    private let setup: FFTSetup
    private var window: [Float]
    private var ring: [Float]
    private var filled = 0
    private var count = 0
    private var rate: Double = 0
    private var kLo = 0
    private var kHi = 0
    private var binLo: [Int] = []
    private var binFr: [Float] = []
    private var kTop = 0
    private var candK: [[Int]] = []      // FFT bins of the first 5 harmonics of each candidate note
    private var candLo: [Int] = []
    private var candFr: [Float] = []

    init() {
        setup = vDSP_create_fftsetup(13, FFTRadix(kFFTRadix2))!
        var w = [Float](repeating: 0, count: 8192)
        vDSP_hann_window(&w, vDSP_Length(8192), Int32(vDSP_HANN_NORM))
        window = w
        ring = [Float](repeating: 0, count: 8192)
    }

    deinit { vDSP_destroy_fftsetup(setup) }

    func reset() {
        ring = [Float](repeating: 0, count: n)
        filled = 0
        count = 0
    }

    private func prepare(_ sr: Double) {
        rate = sr
        kLo = Int((100.0 * Double(n) / sr).rounded(.up))
        kHi = min(n / 2 - 2, Int((2000.0 * Double(n) / sr).rounded(.down)))
        kTop = min(n / 2 - 2, Int((4000.0 * Double(n) / sr).rounded(.down)))
        binLo = [Int](repeating: 0, count: kHi + 2)
        binFr = [Float](repeating: 0, count: kHi + 2)
        for k in kLo...(kHi + 1) {
            let x = MixProfile.step(Double(k) * sr / Double(n))
            binLo[k] = Int(x.rounded(.down))
            binFr[k] = Float(x - x.rounded(.down))
        }
        candK = []; candLo = []; candFr = []
        for i in 0..<160 {
            let f0 = 100.0 * pow(2.0, Double(i) / 48.0)
            var ks: [Int] = []
            for h in 1...5 {
                let kk = Int((Double(h) * f0 * Double(n) / sr).rounded())
                if kk + 1 > kTop { break }
                ks.append(kk)
            }
            candK.append(ks)
            let x = MixProfile.step(f0)
            candLo.append(Int(x.rounded(.down)))
            candFr.append(Float(x - x.rounded(.down)))
        }
    }

    /// Position of a frequency in 25-cent steps inside the octave (0..<48), C = 0.
    private static func step(_ f: Double) -> Double {
        var x = (1200 * log2(f / 440) + 6900).truncatingRemainder(dividingBy: 1200)
        if x < 0 { x += 1200 }
        return x / 25
    }

    func add(_ win: [Float], sampleRate sr: Double) -> (mix: [Float], sal: [Float])? {
        if sr != rate { prepare(sr); reset() }
        ring.removeFirst(win.count)
        ring.append(contentsOf: win)
        filled = min(n, filled + win.count)
        count += 1
        guard filled >= n, count % 2 == 0 else { return nil }
        var xw = [Float](repeating: 0, count: n)
        vDSP_vmul(ring, 1, window, 1, &xw, 1, vDSP_Length(n))
        var re = [Float](repeating: 0, count: n / 2)
        var im = [Float](repeating: 0, count: n / 2)
        var mags = [Float](repeating: 0, count: n / 2)
        let half = n / 2
        re.withUnsafeMutableBufferPointer { rp in
            im.withUnsafeMutableBufferPointer { ip in
                var split = DSPSplitComplex(realp: rp.baseAddress!, imagp: ip.baseAddress!)
                xw.withUnsafeBufferPointer { xp in
                    xp.baseAddress!.withMemoryRebound(to: DSPComplex.self, capacity: half) { cp in
                        vDSP_ctoz(cp, 2, &split, 1, vDSP_Length(half))
                    }
                }
                vDSP_fft_zrip(setup, &split, 1, log2n, FFTDirection(FFT_FORWARD))
                mags.withUnsafeMutableBufferPointer { mp in
                    vDSP_zvabs(&split, 1, mp.baseAddress!, 1, vDSP_Length(half))
                }
            }
        }
        var mean: Float = 0
        for k in kLo...kHi { mean += mags[k] }
        mean /= Float(kHi - kLo + 1)
        var out = [Float](repeating: 0, count: 48)
        var sal = [Float](repeating: 0, count: 48)
        guard mean > 1e-9 else { return (out, sal) }
        var level = [Float](repeating: 0, count: kTop + 2)
        for k in kLo...kTop { level[k] = Float(log1p(Double(mags[k] / mean))) }
        var peak = [Float](repeating: 0, count: kTop + 2)
        for k in (kLo + 1)..<kTop where level[k] > 1 && level[k] > level[k - 1] && level[k] >= level[k + 1] { peak[k] = level[k] }
        for k in (kLo + 1)..<kHi where peak[k] > 0 {
            out[binLo[k] % 48] += peak[k] * (1 - binFr[k])
            out[(binLo[k] + 1) % 48] += peak[k] * binFr[k]
        }
        var score = [Float](repeating: 0, count: 160)
        for i in 0..<160 {
            var sc: Float = 0
            var w: Float = 1
            for kk in candK[i] {
                sc += w * max(peak[kk - 1], peak[kk], peak[kk + 1])
                w *= 0.8
            }
            score[i] = sc
        }
        var tops: [Int] = []
        for i in 1..<159 where score[i] > 0 && score[i] >= score[i - 1] && score[i] >= score[i + 1] { tops.append(i) }
        tops.sort { score[$0] > score[$1] }
        for i in tops.prefix(4) {
            sal[candLo[i] % 48] += score[i] * (1 - candFr[i])
            sal[(candLo[i] + 1) % 48] += score[i] * candFr[i]
        }
        return (out, sal)
    }
}
