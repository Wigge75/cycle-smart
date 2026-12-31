import Foundation

/// Simulierter KICKR, Brustgurt und Klicker für den Selbsttest. Prüft die Brücke zwischen Oberfläche und Swift, nicht den Funk.
/// Schreibt jeden Befehl an den KICKR in eine Datei, damit der Test auch das Beenden der App prüfen kann.
final class FakeRadio: Backend {
    var emit: ([String: Any]) -> Void = { _ in }
    private var live: Set<String> = [], on: Set<String> = [], control = false, target = 0, power = 0.0, reachable = true, greeted = false
    private var timer: Timer?, exits: [String: [Data]] = [:], pedalling = true
    private let journal: URL

    init(journal: URL) { self.journal = journal; note("start") }

    private func note(_ s: String) {
        if !FileManager.default.fileExists(atPath: journal.path) { try? Data().write(to: journal) }
        guard let h = try? FileHandle(forWritingTo: journal) else { return }
        _ = try? h.seekToEnd(); try? h.write(contentsOf: Data((s + "\n").utf8)); try? h.close()
    }
    private func push(_ id: String, _ service: String, _ c: String, _ b: [UInt8]) {
        if live.contains(id), on.contains(id + c) { emit(["type": "value", "id": id, "service": service, "characteristic": c, "value": Data(b).base64EncodedString()]) }
    }
    private func tick() {
        let goal = pedalling ? (target > 0 ? Double(target) : 90) : 0
        power += (goal - power) * 0.4
        let w = Int(power.rounded()), speed = Int(power > 5 ? 1800 + power * 8 : 0), cadence = pedalling ? 176 : 0
        push("KICKR", "1826", "2ad2", [0x44, 0, UInt8(speed & 255), UInt8(speed >> 8), UInt8(cadence), 0, UInt8(w & 255), UInt8(w >> 8)])
        push("GURT", "180d", "2a37", [0x16, UInt8(min(180, 100 + w / 5)), 0, 2])
    }
    private func write(_ b: [UInt8]) {
        note(b.map { String(format: "%02x", $0) }.joined(separator: " "))
        guard let first = b.first else { return }
        let ok = first == 0 || control
        if ok {
            if first == 0 { control = true }
            if first == 1 { control = false; target = 0 }
            if first == 5, b.count == 3 { target = Int(b[1]) | Int(b[2]) << 8 }
            if first == 8 { target = 0 }
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.03) { [self] in push("KICKR", "1826", "2ad9", [0x80, first, ok ? 1 : 5]) }
    }
    private func drop(_ id: String) {
        guard live.remove(id) != nil else { return }
        on = on.filter { !$0.hasPrefix(id) }; exits[id] = nil
        if id == "KICKR" { control = false }
        emit(["type": "lost", "id": id])
    }

    func call(_ op: String, _ a: [String: Any], _ reply: @escaping Reply) {
        let id = a["id"] as? String ?? "", c = a["characteristic"] as? String ?? ""
        switch op {
        case "scan":
            reply(true, nil)
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { [self] in
                emit(["type": "found", "id": "KICKR", "name": "KICKR SIM", "signal": -48, "services": ["1826", "1818"]])
                // Wie der echte KICKR CORE: bietet auch einen Pulsdienst an, darf aber nicht als Brustgurt erscheinen
                emit(["type": "found", "id": "KICKR", "name": "KICKR SIM", "signal": 0, "services": ["180d"]])
                emit(["type": "found", "id": "GURT", "name": "HRM SIM", "signal": -60, "services": ["180d"]])
                // Der linke sendet stärker, darf aber nicht vor dem rechten stehen
                emit(["type": "found", "id": "LINKS", "name": "Zwift Click L", "signal": -40, "services": ["fc82"], "zwift": zwiftType(Data([0x4a, 0x09, 0x0b])) ?? -1])
                emit(["type": "found", "id": "KLICKER", "name": "Zwift Click SIM", "signal": -55, "services": ["fc82"], "zwift": zwiftType(Data([0x4a, 0x09, 0x0a])) ?? -1])
            }
        case "connect":
            guard reachable || id != "KICKR" else { return reply(nil, "nicht erreichbar") }
            live.insert(id); reply(true, nil)
            if timer == nil { timer = Timer.scheduledTimer(withTimeInterval: 0.25, repeats: true) { [weak self] _ in self?.tick() } }
        case "disconnect": reply(true, nil); drop(id)
        case "subscribe": on.insert(id + c); reply(true, nil)
        case "read": reply(Data([0, 0, 0xd0, 7, 1, 0]).base64EncodedString(), nil)
        case "write" where id == "KLICKER":
            let v = Data(base64Encoded: a["value"] as? String ?? "") ?? Data()
            reply(true, nil)
            if v == Data([0x18]) { drop("KLICKER") } else { greeted = v == Data("RideOn".utf8) }
        case "write": write([UInt8](Data(base64Encoded: a["value"] as? String ?? "") ?? Data())); reply(true, nil)
        case "onExit": exits[id] = (a["values"] as? [String] ?? []).compactMap { Data(base64Encoded: $0) }; reply(true, nil)
        // Nur für den Selbsttest: Verbindung verlieren, nicht treten
        case "testDrop":
            reachable = false; drop("KICKR"); reply(true, nil)
            DispatchQueue.main.asyncAfter(deadline: .now() + (a["seconds"] as? Double ?? 2)) { [self] in reachable = true }
        // Klicker: Bitfeld drücken und loslassen
        case "testPress":
            let keys = "00000002-19ca-4651-86e5-fa29dcdd09d1", bits = (a["bits"] as? [Int] ?? []).map { UInt8($0) }
            if greeted { push("KLICKER", "fc82", keys, [0x23, 8] + bits); push("KLICKER", "fc82", keys, [0x23, 8, 0xff, 0xff, 0xff, 0xff, 0x0f]) }
            reply(true, nil)
        case "testSleep": drop("KLICKER"); reply(true, nil)
        case "testPedal": pedalling = a["on"] as? Bool ?? true; reply(true, nil)
        default: reply(true, nil)
        }
    }
    func shutDown(_ done: @escaping () -> Void) {
        for (id, values) in exits where live.contains(id) { values.forEach { write([UInt8]($0)) } }
        exits = [:]; live = []; on = []; control = false; note("getrennt")
        done()
    }
}
