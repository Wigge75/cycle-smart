import CoreBluetooth

typealias Reply = (Any?, String?) -> Void

/// Was die Oberfläche vom Funk braucht. Echt: Radio, im Selbsttest: FakeRadio.
/// Protokolle (FTMS, Puls) und das Neuverbinden stehen in packages/bluetooth, hier geht es nur um Bytes.
protocol Backend: AnyObject {
    var emit: ([String: Any]) -> Void { get set }
    func call(_ op: String, _ a: [String: Any], _ reply: @escaping Reply)
    /// Sendet die hinterlegten Schlussbefehle (Widerstand lösen), trennt alles und meldet sich dann.
    func shutDown(_ done: @escaping () -> Void)
}

/// Geräteart aus den Herstellerdaten von Zwift: Firma 0x094A (niedriges Byte zuerst), danach ein Byte. Sonst `nil`.
func zwiftType(_ data: Data?) -> Int? {
    guard let b = data.map({ [UInt8]($0) }), b.count >= 3, b[0] == 0x4a, b[1] == 0x09 else { return nil }
    return Int(b[2])
}

final class Radio: NSObject, Backend, CBCentralManagerDelegate, CBPeripheralDelegate {
    var emit: ([String: Any]) -> Void = { _ in }
    // Erst beim ersten Zugriff anlegen: Dann fragt macOS nach der Bluetooth-Erlaubnis.
    private lazy var central: CBCentralManager = { started = true; return CBCentralManager(delegate: self, queue: .main) }()
    private var started = false
    private var whenReady: [() -> Void] = []
    private var known: [String: CBPeripheral] = [:]
    private var pending: [String: [Reply]] = [:]
    private var characteristics: [String: CBCharacteristic] = [:]
    private var exits: [String: (CBCharacteristic, [Data])] = [:]
    private var scanning = false, found: [String: String] = [:], zwift: [String: Int] = [:]
    private var closing: [() -> Void]?

    static let services = ["1826", "1818", "180D", "FC82"].map { CBUUID(string: $0) }

    // MARK: Aufrufe der Oberfläche

    func call(_ op: String, _ a: [String: Any], _ reply: @escaping Reply) {
        // Nach einem Neuladen der Seite wird erst alles Alte getrennt
        if closing != nil { closing!.append { [self] in call(op, a, reply) }; return }
        ready { [self] in
            if let why = unavailable { return reply(nil, why) }
            switch op {
            case "scan": startScan(); return reply(true, nil)
            case "stopScan": stopScan(); return reply(true, nil)
            default: break
            }
            let id = a["id"] as? String ?? ""
            guard let p = peripheral(id) else { return reply(nil, "Der Mac kennt das Gerät nicht mehr. Bitte neu auswählen") }
            if op == "connect" {
                // Rest einer alten Verbindung: sauber neu beginnen, der nächste Versuch folgt von selbst
                if p.state == .connected { central.cancelPeripheralConnection(p); return reply(nil, "alte Verbindung wird getrennt") }
                wait("\(id)|connect", reply); central.connect(p); return
            }
            if op == "disconnect" {
                exits[id] = nil
                let live = p.state == .connected
                central.cancelPeripheralConnection(p)
                if !live { failAll(id, "Verbindungsaufbau abgebrochen") }
                return reply(true, nil)
            }
            guard p.state == .connected else { return reply(nil, "nicht verbunden") }
            characteristic(p, a["service"] as? String ?? "", a["characteristic"] as? String ?? "") { [self] c, problem in
                guard let c else { return reply(nil, problem ?? "Merkmal fehlt") }
                let key = self.key(p, c)
                switch op {
                case "subscribe": wait("\(key)|subscribe", reply); p.setNotifyValue(true, for: c)
                case "read": wait("\(key)|read", reply); p.readValue(for: c)
                case "write":
                    guard let v = Data(base64Encoded: a["value"] as? String ?? "") else { return reply(nil, "ungültige Daten") }
                    // Der Klicker nimmt Befehle nur ohne Bestätigung an
                    guard c.properties.contains(.write) else { p.writeValue(v, for: c, type: .withoutResponse); return reply(true, nil) }
                    wait("\(key)|write", reply); p.writeValue(v, for: c, type: .withResponse)
                case "onExit":
                    exits[id] = (c, (a["values"] as? [String] ?? []).compactMap { Data(base64Encoded: $0) }); reply(true, nil)
                default: reply(nil, "Unbekannter Aufruf \(op)")
                }
            }
        }
    }

    func shutDown(_ done: @escaping () -> Void) {
        if closing != nil { closing!.append(done); return }
        guard started else { return done() }
        stopScan()
        closing = [done]
        let group = DispatchGroup()
        for (id, (c, values)) in exits {
            guard let p = known[id], p.state == .connected else { continue }
            for v in values {
                group.enter()
                wait("\(key(p, c))|write") { _, _ in group.leave() }
                p.writeValue(v, for: c, type: .withResponse)
            }
        }
        exits = [:]
        var finished = false
        let end = { [self] in
            if finished { return }
            finished = true
            for p in known.values where p.state != .disconnected { central.cancelPeripheralConnection(p) }
            // Kurz Zeit geben, damit das Trennen den Funk noch erreicht
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.15) { [self] in
                let list = closing ?? []; closing = nil; list.forEach { $0() }
            }
        }
        group.notify(queue: .main, execute: end)
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.5, execute: end)
    }

    // MARK: Zustand

    private var unavailable: String? {
        switch central.state {
        case .poweredOn: nil
        case .unauthorized: "Bluetooth ist für diese App nicht erlaubt. Erlaube es in den Systemeinstellungen unter Datenschutz & Sicherheit, Bluetooth"
        case .unsupported: "Dieser Mac hat kein Bluetooth"
        default: "Bluetooth ist ausgeschaltet"
        }
    }
    private func ready(_ f: @escaping () -> Void) {
        if central.state == .unknown || central.state == .resetting { whenReady.append(f) } else { f() }
    }
    func centralManagerDidUpdateState(_ c: CBCentralManager) {
        if c.state != .poweredOn {
            for id in known.keys { failAll(id, "Bluetooth ist aus"); emit(["type": "lost", "id": id]) }
            characteristics = [:]; exits = [:]
        } else if scanning { startScan() }
        if c.state == .unknown || c.state == .resetting { return }
        let list = whenReady; whenReady = []; list.forEach { $0() }
    }
    private func peripheral(_ id: String) -> CBPeripheral? {
        if let p = known[id] { return p }
        guard let uuid = UUID(uuidString: id), let p = central.retrievePeripherals(withIdentifiers: [uuid]).first else { return nil }
        p.delegate = self; known[id] = p
        return p
    }

    private func wait(_ key: String, _ reply: @escaping Reply) { pending[key, default: []].append(reply) }
    private func finish(_ key: String, _ value: Any?, _ error: Error?) {
        guard var list = pending[key], !list.isEmpty else { return }
        let r = list.removeFirst(); pending[key] = list.isEmpty ? nil : list
        if let error { r(nil, error.localizedDescription) } else { r(value ?? true, nil) }
    }
    private func failAll(_ id: String, _ why: String) {
        for (key, list) in pending where key.hasPrefix(id) { pending[key] = nil; list.forEach { $0(nil, why) } }
    }

    // MARK: Suche

    private func startScan() {
        scanning = true; found = [:]
        // Geräte, die der Mac für eine andere App schon verbunden hat, senden keine Werbung mehr
        for s in Self.services {
            for p in central.retrieveConnectedPeripherals(withServices: [s]) { report(p, p.name ?? "", [s.uuidString.lowercased()], 0) }
        }
        central.scanForPeripherals(withServices: nil, options: [CBCentralManagerScanOptionAllowDuplicatesKey: true])
    }
    private func stopScan() {
        guard scanning else { return }
        scanning = false
        if central.state == .poweredOn { central.stopScan() }
    }
    func centralManager(_ c: CBCentralManager, didDiscover p: CBPeripheral, advertisementData ad: [String: Any], rssi: NSNumber) {
        let services = (ad[CBAdvertisementDataServiceUUIDsKey] as? [CBUUID] ?? []).map { $0.uuidString.lowercased() }
        // Gemerkt, weil nicht jede Werbung die Herstellerdaten enthält
        if let type = zwiftType(ad[CBAdvertisementDataManufacturerDataKey] as? Data) { zwift[p.identifier.uuidString] = type }
        report(p, ad[CBAdvertisementDataLocalNameKey] as? String ?? p.name ?? "", services, rssi.intValue)
    }
    /// Meldet jedes Gerät einmal, und noch einmal, wenn Name oder Dienste dazukommen.
    private func report(_ p: CBPeripheral, _ name: String, _ services: [String], _ signal: Int) {
        guard scanning, !(name.isEmpty && services.isEmpty) else { return }
        let id = p.identifier.uuidString, type = zwift[id], mark = "\(name)|\(services.sorted().joined(separator: ","))|\(type ?? -1)"
        if found[id] == mark { return }
        found[id] = mark; known[id] = known[id] ?? p; known[id]!.delegate = self
        var e: [String: Any] = ["type": "found", "id": id, "name": name, "signal": signal, "services": services]
        if let type { e["zwift"] = type }
        emit(e)
    }

    // MARK: Verbindung

    /// Sucht Dienst und Merkmal beim ersten Gebrauch.
    private func characteristic(_ p: CBPeripheral, _ service: String, _ uuid: String, _ done: @escaping (CBCharacteristic?, String?) -> Void) {
        let id = p.identifier.uuidString, key = "\(id)|\(service)|\(uuid)"
        if let c = characteristics[key] { return done(c, nil) }
        let find = { [self] in
            guard let s = p.services?.first(where: { $0.uuid == CBUUID(string: service) }) else { return done(nil, "Dienst fehlt") }
            if s.characteristics != nil { return done(characteristics[key], "Merkmal fehlt") }
            wait("\(id)|\(service)|discover") { [self] _, e in done(characteristics[key], e ?? "Merkmal fehlt") }
            p.discoverCharacteristics(nil, for: s)
        }
        if p.services != nil { return find() }
        wait("\(id)|services") { _, e in if let e { done(nil, e) } else { find() } }
        p.discoverServices(Self.services)
    }
    private func short(_ u: CBUUID) -> String { u.uuidString.lowercased() }
    private func key(_ p: CBPeripheral, _ c: CBCharacteristic) -> String { "\(p.identifier.uuidString)|\(c.service.map { short($0.uuid) } ?? "")|\(short(c.uuid))" }

    func centralManager(_ c: CBCentralManager, didConnect p: CBPeripheral) { finish("\(p.identifier.uuidString)|connect", true, nil) }
    func centralManager(_ c: CBCentralManager, didFailToConnect p: CBPeripheral, error: Error?) { failAll(p.identifier.uuidString, error?.localizedDescription ?? "Verbindung fehlgeschlagen") }
    func centralManager(_ c: CBCentralManager, didDisconnectPeripheral p: CBPeripheral, error: Error?) {
        let id = p.identifier.uuidString
        characteristics = characteristics.filter { !$0.key.hasPrefix(id) }; exits[id] = nil
        failAll(id, error?.localizedDescription ?? "Verbindung getrennt"); emit(["type": "lost", "id": id])
    }
    func peripheral(_ p: CBPeripheral, didDiscoverServices error: Error?) { finish("\(p.identifier.uuidString)|services", true, error) }
    func peripheral(_ p: CBPeripheral, didDiscoverCharacteristicsFor s: CBService, error: Error?) {
        for c in s.characteristics ?? [] { characteristics[key(p, c)] = c }
        finish("\(p.identifier.uuidString)|\(short(s.uuid))|discover", true, error)
    }
    func peripheral(_ p: CBPeripheral, didUpdateNotificationStateFor c: CBCharacteristic, error: Error?) { finish("\(key(p, c))|subscribe", true, error) }
    func peripheral(_ p: CBPeripheral, didWriteValueFor c: CBCharacteristic, error: Error?) { finish("\(key(p, c))|write", true, error) }
    func peripheral(_ p: CBPeripheral, didUpdateValueFor c: CBCharacteristic, error: Error?) {
        let k = "\(key(p, c))|read", value = (c.value ?? Data()).base64EncodedString()
        if pending[k] != nil { return finish(k, value, error) }
        guard error == nil, let s = c.service else { return }
        emit(["type": "value", "id": p.identifier.uuidString, "service": short(s.uuid), "characteristic": short(c.uuid), "value": value])
    }
}
