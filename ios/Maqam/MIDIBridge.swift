import Foundation
import CoreMIDI
import WebKit

/// Connects the web page (index.html) to CoreMIDI.
/// The page talks to it through a small Web MIDI stand-in (midi-polyfill.js).
final class MIDIBridge: NSObject, WKScriptMessageHandler {
    weak var webView: WKWebView?

    private var client = MIDIClientRef()
    private var outPort = MIDIPortRef()
    private var inPort = MIDIPortRef()
    private var sources: [MIDIEndpointRef] = []
    private var sourceIDs: [String] = []
    /// Messages that point the current sound at the maqam scale, and where to send them.
    private var armed: [[UInt8]] = []
    private var armedID = ""
    private var pending: DispatchWorkItem?

    override init() {
        super.init()
        MIDIClientCreateWithBlock("Maqam" as CFString, &client) { [weak self] _ in
            DispatchQueue.main.async { self?.refresh() }
        }
        MIDIOutputPortCreate(client, "Maqam Out" as CFString, &outPort)
        MIDIInputPortCreateWithBlock(client, "Maqam In" as CFString, &inPort) { [weak self] list, refCon in
            let index = Int(bitPattern: refCon) - 1
            let messages = MIDIBridge.split(MIDIBridge.bytes(of: list))
            guard !messages.isEmpty else { return }
            DispatchQueue.main.async {
                guard let self = self else { return }
                if messages.contains(where: { ($0.first ?? 0) & 0xF0 == 0xC0 }) { self.repoint() }
                self.deliver(sourceIndex: index, messages: messages)
            }
        }
    }

    // MARK: - From the page

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let body = message.body as? [String: Any], let op = body["op"] as? String else { return }
        switch op {
        case "init":
            refresh(ready: true)
        case "arm":
            guard let id = body["id"] as? String, let msgs = body["msgs"] as? [[Any]] else { return }
            armedID = id
            armed = msgs.map { $0.compactMap { ($0 as? NSNumber)?.uint8Value } }
        case "send":
            guard let id = body["id"] as? String, let data = body["data"] as? [Any] else { return }
            send(to: id, bytes: data.compactMap { ($0 as? NSNumber)?.uint8Value })
        default:
            break
        }
    }

    // MARK: - Ports

    private func refresh(ready: Bool = false) {
        for src in sources { MIDIPortDisconnectSource(inPort, src) }
        sources = (0..<MIDIGetNumberOfSources()).map { MIDIGetSource($0) }
        sourceIDs = sources.map { uniqueID($0) }
        for (i, src) in sources.enumerated() {
            MIDIPortConnectSource(inPort, src, UnsafeMutableRawPointer(bitPattern: i + 1))
        }
        pushPorts(ready: ready)
    }

    private func pushPorts(ready: Bool) {
        let outs = (0..<MIDIGetNumberOfDestinations()).map { MIDIGetDestination($0) }
            .map { ["id": uniqueID($0), "name": displayName($0)] }
        let ins = sources.map { ["id": uniqueID($0), "name": displayName($0)] }
        guard let json = try? JSONSerialization.data(withJSONObject: ["outputs": outs, "inputs": ins]),
              let text = String(data: json, encoding: .utf8) else { return }
        var js = "window.__midiPorts && window.__midiPorts(\(text));"
        if ready { js += "window.__midiReady && window.__midiReady();" }
        webView?.evaluateJavaScript(js, completionHandler: nil)
    }

    private func send(to id: String, bytes: [UInt8]) {
        guard !bytes.isEmpty else { return }
        let count = MIDIGetNumberOfDestinations()
        guard let dest = (0..<count).map({ MIDIGetDestination($0) }).first(where: { uniqueID($0) == id }) else { return }
        let size = 1024
        var buffer = [UInt8](repeating: 0, count: size)
        buffer.withUnsafeMutableBytes { raw in
            guard let base = raw.baseAddress else { return }
            let list = base.assumingMemoryBound(to: MIDIPacketList.self)
            let first = MIDIPacketListInit(list)
            _ = MIDIPacketListAdd(list, size, first, 0, bytes.count, bytes)
            MIDISend(outPort, dest, list)
        }
    }

    /// New sound chosen on the Kronos: point it at the maqam scale again (natively, even if the page is busy).
    private func repoint() {
        guard !armed.isEmpty else { return }
        pending?.cancel()
        let work = DispatchWorkItem { [weak self] in
            guard let self = self else { return }
            for m in self.armed { self.send(to: self.armedID, bytes: m) }
        }
        pending = work
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.25, execute: work)
    }

    private func deliver(sourceIndex: Int, messages: [[UInt8]]) {
        guard sourceIndex >= 0, sourceIndex < sourceIDs.count else { return }
        let id = sourceIDs[sourceIndex]
        let arrays = messages.map { "[" + $0.map(String.init).joined(separator: ",") + "]" }.joined(separator: ",")
        webView?.evaluateJavaScript("window.__midiIn && window.__midiIn(\"\(id)\", [\(arrays)]);", completionHandler: nil)
    }

    // MARK: - Helpers

    private func uniqueID(_ obj: MIDIObjectRef) -> String {
        var value: Int32 = 0
        MIDIObjectGetIntegerProperty(obj, kMIDIPropertyUniqueID, &value)
        return String(value)
    }

    private func displayName(_ obj: MIDIObjectRef) -> String {
        var name: Unmanaged<CFString>?
        if MIDIObjectGetStringProperty(obj, kMIDIPropertyDisplayName, &name) == noErr, let n = name {
            return n.takeRetainedValue() as String
        }
        return "MIDI"
    }

    /// All bytes of every packet in the list.
    private static func bytes(of list: UnsafePointer<MIDIPacketList>) -> [UInt8] {
        var result: [UInt8] = []
        let count = Int(list.pointee.numPackets)
        guard count > 0,
              let packetOffset = MemoryLayout<MIDIPacketList>.offset(of: \MIDIPacketList.packet),
              let dataOffset = MemoryLayout<MIDIPacket>.offset(of: \MIDIPacket.data) else { return result }
        var packet = UnsafeRawPointer(list).advanced(by: packetOffset).assumingMemoryBound(to: MIDIPacket.self)
        for i in 0..<count {
            let length = Int(packet.pointee.length)
            let data = UnsafeRawPointer(packet).advanced(by: dataOffset)
            result.append(contentsOf: UnsafeRawBufferPointer(start: data, count: length))
            if i < count - 1 { packet = UnsafePointer(MIDIPacketNext(packet)) }
        }
        return result
    }

    /// Splits a byte stream into MIDI messages, dropping clock / active sensing.
    private static func split(_ bytes: [UInt8]) -> [[UInt8]] {
        var out: [[UInt8]] = []
        var cur: [UInt8] = []
        for b in bytes {
            if b >= 0xF8 { continue }
            if b >= 0x80 {
                if cur.first == 0xF0 && b == 0xF7 {
                    cur.append(b); out.append(cur); cur = []
                } else {
                    if !cur.isEmpty { out.append(cur) }
                    cur = [b]
                }
            } else {
                cur.append(b)
            }
        }
        if !cur.isEmpty { out.append(cur) }
        return out
    }
}
