import AVFoundation
import CoreAudio
import Speech

// Hört auf vier feste Befehle, nur auf dem Gerät. Ton und Text werden nirgends gespeichert.

enum Command: String, CaseIterable { case up, down, pause, resume }

/// Macht aus dem laufend verbesserten Text der Erkennung einzelne Befehle, jeden genau einmal.
struct CommandFilter {
    let german: Bool
    private var powerSent = 0, singleSent = 0, last = -Double.infinity, text = ""

    init(german: Bool) { self.german = german }

    var phrases: [String] { german ? ["Power hoch", "Power runter", "Pause", "Weiter"] : ["Power up", "Power down", "Pause", "Resume"] }

    /// „Pause“ und „Weiter“ zählen nur allein, nicht als Teil eines Satzes.
    private func parse(_ text: String) -> (power: [Command], single: [Command]) {
        let words = text.lowercased().components(separatedBy: CharacterSet.letters.inverted).filter { !$0.isEmpty }
        let ends: [String: Command] = german ? ["hoch": .up, "runter": .down] : ["up": .up, "down": .down]
        let singles: [String: Command] = german ? ["pause": .pause, "weiter": .resume] : ["pause": .pause, "resume": .resume]
        var power: [Command] = [], single: [Command] = [], sentence = false, i = 0
        while i < words.count {
            let word = words[i]
            if word == "power", i + 1 < words.count, let c = ends[words[i + 1]] { power.append(c); i += 2; continue }
            if word.hasPrefix("power"), let c = ends[String(word.dropFirst(5))] { power.append(c) }
            else if let c = singles[word] { single.append(c) }
            else { sentence = true }
            i += 1
        }
        return (power, sentence ? [] : single)
    }

    /// Neuer Zwischenstand. „Power …“ gilt sofort.
    mutating func update(_ text: String, at now: Double) -> [Command] {
        self.text = text
        let found = parse(text)
        // Die Erkennung nimmt Wörter kurz zurück oder fängt nach einer Pause von vorn an. Nur Letzteres zählt neu
        if now - last > 1 { powerSent = min(powerSent, found.power.count); singleSent = min(singleSent, found.single.count) }
        return take(found.power, \.powerSent, now)
    }
    /// Der Text steht seit einem Moment. Erst jetzt ist klar, dass auf „Pause“ kein Satz folgt.
    mutating func settled(at now: Double) -> [Command] { take(parse(text).single, \.singleSent, now) }

    private mutating func take(_ found: [Command], _ sent: WritableKeyPath<CommandFilter, Int>, _ now: Double) -> [Command] {
        guard found.count > self[keyPath: sent] else { return [] }
        let new = Array(found[self[keyPath: sent]...])
        self[keyPath: sent] = found.count; last = now
        return new
    }
}

final class Listener: NSObject, AVCaptureAudioDataOutputSampleBufferDelegate {
    enum Audio { case sample(CMSampleBuffer), pcm(AVAudioPCMBuffer) }
    /// Deutsche Texte, die Oberfläche übersetzt sie (en.ts).
    static let settleAfter = 0.5, endAfter = 1.2, keep = 0.5

    /// Alle drei kommen auf dem Hauptthread an.
    var onCommand: (Command) -> Void = { _ in }
    var onUtterance: (String) -> Void = { _ in }
    /// `nil`: hört wieder zu.
    var onProblem: (String?) -> Void = { _ in }

    private let queue = DispatchQueue(label: "hören"), german: Bool, recognizer: SFSpeechRecognizer?
    private var session: AVCaptureSession?, observers: [NSObjectProtocol] = []
    private var request: SFSpeechAudioBufferRecognitionRequest?, task: SFSpeechRecognitionTask?
    private var filter: CommandFilter, text = "", round = 0, startedAt = 0.0, active = false, timers: [DispatchWorkItem] = [], failures = 0, troubled = false
    /// Der letzte Moment Ton, damit beim Wechsel der Anfrage kein Wortanfang fehlt.
    private var recent: [(at: Double, audio: Audio)] = []

    init(german: Bool) {
        self.german = german
        filter = CommandFilter(german: german)
        recognizer = SFSpeechRecognizer(locale: Self.locale(german))
        super.init()
        let operations = OperationQueue(); operations.underlyingQueue = queue
        recognizer?.queue = operations
    }

    static func permission(microphone: Bool, _ done: @escaping (String?) -> Void) {
        SFSpeechRecognizer.requestAuthorization { status in
            guard status == .authorized, microphone else { return DispatchQueue.main.async { done(refused(microphone: false)) } }
            AVCaptureDevice.requestAccess(for: .audio) { _ in DispatchQueue.main.async { done(refused(microphone: true)) } }
        }
    }
    /// Was gerade fehlt, ohne danach zu fragen.
    static func refused(microphone: Bool) -> String? {
        func answer(_ s: String) -> String { s }
        if SFSpeechRecognizer.authorizationStatus() != .authorized { return answer("Die Spracherkennung ist nicht erlaubt. Erlaube sie in den Systemeinstellungen unter „Datenschutz & Sicherheit“") }
        if microphone, AVCaptureDevice.authorizationStatus(for: .audio) != .authorized { return answer("Das Mikrofon ist nicht erlaubt. Erlaube es in den Systemeinstellungen unter „Datenschutz & Sicherheit“") }
        return nil
    }
    static func unsupported(german: Bool) -> String? {
        func answer(_ s: String) -> String { s }
        return SFSpeechRecognizer(locale: locale(german))?.supportsOnDeviceRecognition == true ? nil : answer("Dieser Mac kann die Befehle nicht ohne Internet erkennen. Schalte in den Systemeinstellungen unter „Tastatur“ die Diktierfunktion ein und versuch es noch einmal")
    }
    private static func locale(_ german: Bool) -> Locale { Locale(identifier: german ? "de-DE" : "en-US") }

    /// Eingebautes Mikrofon zuerst: Bluetooth-Kopfhörer klingen schlechter, sobald ihr Mikrofon läuft.
    static func microphone() -> AVCaptureDevice? {
        let all = AVCaptureDevice.DiscoverySession(deviceTypes: [.microphone], mediaType: .audio, position: .unspecified).devices
        return all.first { UInt32(bitPattern: $0.transportType) == kAudioDeviceTransportTypeBuiltIn } ?? AVCaptureDevice.default(for: .audio)
    }

    /// Ohne Mikrofon kommt der Ton über `feed`.
    func start(microphone: Bool) {
        queue.async { [self] in
            guard !active else { return }
            if let missing = Self.unsupported(german: german) { return problem(missing) }
            active = true
            if microphone, !openMicrophone() { reopen() }
            listen()
        }
    }
    func stop() {
        queue.async { [self] in
            active = false; round += 1
            observers.forEach(NotificationCenter.default.removeObserver); observers = []
            session?.stopRunning(); session = nil
            timers.forEach { $0.cancel() }; timers = []
            task?.cancel(); task = nil; request = nil; recent = []; text = ""
        }
    }
    func feed(_ audio: Audio) { queue.async { self.append(audio) } }

    private func openMicrophone() -> Bool {
        guard let device = Self.microphone(), let input = try? AVCaptureDeviceInput(device: device) else { problem("Kein Mikrofon gefunden"); return false }
        let new = AVCaptureSession(), output = AVCaptureAudioDataOutput()
        guard new.canAddInput(input), new.canAddOutput(output) else { problem("Das Mikrofon lässt sich nicht öffnen"); return false }
        new.addInput(input); new.addOutput(output)
        output.setSampleBufferDelegate(self, queue: queue)
        observers.append(NotificationCenter.default.addObserver(forName: AVCaptureSession.runtimeErrorNotification, object: new, queue: nil) { [weak self] _ in self?.reopen() })
        observers.append(NotificationCenter.default.addObserver(forName: AVCaptureDevice.wasDisconnectedNotification, object: device, queue: nil) { [weak self] _ in self?.reopen() })
        new.startRunning(); session = new
        return true
    }
    /// Mikrofon weg oder gestört: nach kurzer Zeit neu öffnen, bis es klappt.
    private func reopen() {
        queue.asyncAfter(deadline: .now() + 1) { [self] in
            guard active else { return }
            observers.forEach(NotificationCenter.default.removeObserver); observers = []
            session?.stopRunning()
            if openMicrophone() { fine() } else { reopen() }
        }
    }

    func captureOutput(_ o: AVCaptureOutput, didOutput buffer: CMSampleBuffer, from c: AVCaptureConnection) { append(.sample(buffer)) }

    private var now: Double { ProcessInfo.processInfo.systemUptime }

    private func append(_ audio: Audio) {
        guard active else { return }
        recent.append((now, audio)); recent.removeAll { now - $0.at > Self.keep }
        send(audio)
    }
    private func send(_ audio: Audio) {
        switch audio {
        case .sample(let b): request?.appendAudioSampleBuffer(b)
        case .pcm(let b): request?.append(b)
        }
    }

    /// Beginnt eine neue Anfrage. Nach jeder Äußerung, damit alter Text nie noch einmal zählt.
    private func listen() {
        guard active, let recognizer else { return }
        task?.cancel(); timers.forEach { $0.cancel() }; timers = []
        round += 1; startedAt = now; text = ""; filter = CommandFilter(german: german)
        let mine = round, new = SFSpeechAudioBufferRecognitionRequest()
        new.requiresOnDeviceRecognition = true
        new.shouldReportPartialResults = true
        new.taskHint = .confirmation
        new.contextualStrings = filter.phrases
        request = new
        recent.forEach { send($0.audio) }
        task = recognizer.recognitionTask(with: new) { [weak self] result, error in
            guard let self, self.active, mine == self.round else { return }
            if let result { self.heard(result.bestTranscription.formattedString) }
            if error != nil || result?.isFinal == true { self.finish() }
        }
    }
    private func heard(_ new: String) {
        guard new != text, !new.isEmpty else { return }
        text = new; failures = 0; fine()
        report(filter.update(new, at: now))
        timers.forEach { $0.cancel() }
        timers = [after(Self.settleAfter) { $0.report($0.filter.settled(at: $0.now)) }, after(Self.endAfter) { $0.finish() }]
    }
    private func finish() {
        report(filter.settled(at: now))
        if !text.isEmpty { let t = text; DispatchQueue.main.async { self.onUtterance(t) } }
        // Bricht die Erkennung sofort wieder ab, nicht im Kreis laufen
        if now - startedAt > 0.5 { failures = 0; return listen() }
        round += 1; text = ""; failures += 1
        if failures == 5 { problem("Die Spracherkennung startet nicht. Schalte in den Systemeinstellungen unter „Tastatur“ die Diktierfunktion ein") }
        timers = [after(failures < 5 ? 0.5 : 5) { $0.listen() }]
    }
    private func after(_ seconds: Double, _ run: @escaping (Listener) -> Void) -> DispatchWorkItem {
        let item = DispatchWorkItem { [weak self] in if let self, self.active { run(self) } }
        queue.asyncAfter(deadline: .now() + seconds, execute: item)
        return item
    }
    private func report(_ commands: [Command]) { for c in commands { DispatchQueue.main.async { self.onCommand(c) } } }
    private func problem(_ s: String) { troubled = true; DispatchQueue.main.async { self.onProblem(s) } }
    private func fine() { if troubled { troubled = false; DispatchQueue.main.async { self.onProblem(nil) } } }
}
