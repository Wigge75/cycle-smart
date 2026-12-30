import AppKit
import AVFoundation

// Hörprobe für die Sprachsteuerung, getrennt von der App. Zählt, welcher Befehl bei welcher Ansage ankommt.
// --selbsttest prüft nur die Auswertung. --datei <ton> --ergebnis <text> [--sprache en] hört eine Tondatei statt des Mikrofons.
func argument(_ name: String) -> String? {
    guard let i = CommandLine.arguments.firstIndex(of: name), i + 1 < CommandLine.arguments.count else { return nil }
    return CommandLine.arguments[i + 1]
}

func selfTest() {
    /// Zwischenstände mit Zeit; „.“ heißt: Der Text steht.
    func run(_ german: Bool, _ steps: [(Double, String)]) -> [Command] {
        var f = CommandFilter(german: german), out: [Command] = []
        for (at, text) in steps { out += text == "." ? f.settled(at: at) : f.update(text, at: at) }
        return out
    }
    func check(_ name: String, _ got: [Command], _ want: [Command]) {
        guard got == want else { print("FEHLER \(name): \(got) statt \(want)"); exit(1) }
    }
    check("mehrfach gemeldet", run(true, [(0, "Power"), (0.2, "Power hoch"), (0.4, "Power hoch"), (0.9, ".")]), [.up])
    check("zusammengeschrieben", run(true, [(0, "Powerrunter")]), [.down])
    check("zweimal gesagt", run(true, [(0, "Power hoch"), (1.2, "Power hoch Power hoch")]), [.up, .up])
    check("kurz zurückgenommen", run(true, [(0, "Power hoch"), (0.2, "Power"), (0.4, "Power hoch")]), [.up])
    check("fängt von vorn an", run(true, [(0, "Power hoch"), (2, "Power"), (2.2, "Power hoch")]), [.up, .up])
    check("einzelne Wörter", run(true, [(0, "hoch"), (1, "runter"), (2, "Power"), (3, ".")]), [])
    check("Pause erst, wenn der Text steht", run(true, [(0, "Pause")]), [])
    check("Pause", run(true, [(0, "Pause"), (0.5, "."), (0.9, ".")]), [.pause])
    check("Pause im Satz", run(true, [(0, "Pause"), (0.2, "Pause machen"), (0.7, "."), (1, "wir fahren weiter"), (1.5, ".")]), [])
    check("Power im Satz", run(true, [(0, "so jetzt Power hoch")]), [.up])
    check("Englisch", run(false, [(0, "Power up"), (1.5, "Power up power down"), (3, "Resume"), (3.5, ".")]), [.up, .down, .resume])
    print("Auswertung in Ordnung")
}
if CommandLine.arguments.contains("--selbsttest") { selfTest(); exit(0) }

/// Spielt eine Tondatei in Echtzeit in die Erkennung.
func listenToFile(_ path: String, _ out: String) {
    var lines: [String] = []
    let write = { (s: String) in lines.append(s); try? lines.joined(separator: "\n").write(toFile: out, atomically: true, encoding: .utf8) }
    let listener = Listener(german: argument("--sprache") != "en")
    listener.onCommand = { write("BEFEHL \($0.rawValue)") }
    listener.onUtterance = { write("GEHÖRT \($0)") }
    listener.onProblem = { if let p = $0 { write("FEHLER \(p)"); exit(1) } }
    Listener.permission(microphone: false) { problem in
        if let problem { write("FEHLER \(problem)"); exit(1) }
        listener.start(microphone: false)
        DispatchQueue.global().async {
            do {
                let file = try AVAudioFile(forReading: URL(fileURLWithPath: path)), format = file.processingFormat, size = AVAudioFrameCount(format.sampleRate / 10)
                while file.framePosition < file.length, let b = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: size) {
                    try file.read(into: b, frameCount: size); listener.feed(.pcm(b)); Thread.sleep(forTimeInterval: 0.1)
                }
                Thread.sleep(forTimeInterval: 3)
                DispatchQueue.main.async { write("ENDE"); exit(0) }
            } catch { DispatchQueue.main.async { write("FEHLER \(error)"); exit(1) } }
        }
    }
}

final class Probe: NSObject, NSApplicationDelegate {
    private let names = ["Power hoch", "Power runter", "Pause", "Weiter"], english = ["Power up", "Power down", "Pause", "Resume"]
    private let language = NSSegmentedControl(labels: ["Deutsch", "English"], trackingMode: .selectOne, target: nil, action: nil)
    private let mode = NSSegmentedControl(labels: ["", "", "", "", "Nichts (Störprobe)"], trackingMode: .selectOne, target: nil, action: nil)
    private let button = NSButton(title: "Zuhören", target: nil, action: nil)
    private let big = NSTextField(labelWithString: "Bereit"), status = NSTextField(labelWithString: ""), table = NSTextField(labelWithString: "")
    private let log = NSTextView()
    private var window: NSWindow!, listener: Listener?, timer: Timer?
    private var counts = [[Int]](repeating: [Int](repeating: 0, count: 4), count: 5), seconds = [Int](repeating: 0, count: 5), lines: [String] = []
    private var labels: [String] { language.selectedSegment == 0 ? names : english }

    func applicationDidFinishLaunching(_ n: Notification) {
        language.selectedSegment = 0; mode.selectedSegment = 0
        for (control, action) in [(language, #selector(switchLanguage)), (button, #selector(toggle))] as [(NSControl, Selector)] { control.target = self; control.action = action }
        big.font = .systemFont(ofSize: 64, weight: .bold)
        table.font = .monospacedSystemFont(ofSize: 15, weight: .regular); table.maximumNumberOfLines = 0
        status.textColor = .secondaryLabelColor
        log.isEditable = false; log.font = .monospacedSystemFont(ofSize: 12, weight: .regular)
        log.autoresizingMask = .width
        let scroll = NSScrollView(); scroll.documentView = log; scroll.hasVerticalScroller = true
        let buttons = NSStackView(views: [button, NSButton(title: "Ergebnis kopieren", target: self, action: #selector(copyResult)), NSButton(title: "Von vorn", target: self, action: #selector(clear)), language])
        let stack = NSStackView(views: [NSTextField(labelWithString: "Was sagst du gerade? Vor dem Sprechen auswählen, jeden Befehl etwa 20-mal."), mode, buttons, status, big, table, scroll])
        stack.orientation = .vertical; stack.alignment = .leading; stack.spacing = 14
        stack.edgeInsets = NSEdgeInsets(top: 20, left: 20, bottom: 20, right: 20)
        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 820, height: 720), styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
        window.title = "Hörprobe für Cycle Smart"; window.contentView = stack; window.isReleasedWhenClosed = false
        scroll.widthAnchor.constraint(equalTo: stack.widthAnchor, constant: -40).isActive = true
        scroll.heightAnchor.constraint(greaterThanOrEqualToConstant: 180).isActive = true
        window.center(); window.makeKeyAndOrderFront(nil); NSApp.activate()
        timer = Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { [weak self] _ in
            guard let self, self.listener != nil else { return }
            self.seconds[self.mode.selectedSegment] += 1; self.show()
        }
        switchLanguage()
    }
    func applicationShouldTerminateAfterLastWindowClosed(_ s: NSApplication) -> Bool { true }

    @objc private func switchLanguage() {
        stop(); clear()
        for (i, l) in labels.enumerated() { mode.setLabel("„\(l)“", forSegment: i) }
    }
    @objc private func toggle() {
        if listener != nil { return stop() }
        button.isEnabled = false
        Listener.permission(microphone: true) { [self] problem in
            button.isEnabled = true
            if let problem { status.stringValue = problem; return }
            let l = Listener(german: language.selectedSegment == 0)
            l.onCommand = { [weak self, weak l] c in if let self, self.listener === l { self.command(c) } }
            l.onUtterance = { [weak self, weak l] t in if let self, self.listener === l { self.write("gehört: \(t)") } }
            l.onProblem = { [weak self] p in self?.status.stringValue = p ?? "" }
            listener = l; l.start(microphone: true)
            button.title = "Stopp"; big.stringValue = "Hört zu"
            status.stringValue = "Mikrofon: \(Listener.microphone()?.localizedName ?? "keins"). Nichts verlässt den Mac, nichts wird gespeichert."
        }
    }
    private func stop() { listener?.stop(); listener = nil; button.title = "Zuhören"; big.stringValue = "Bereit"; status.stringValue = "" }
    private func command(_ c: Command) {
        let i = Command.allCases.firstIndex(of: c)!
        counts[mode.selectedSegment][i] += 1
        big.stringValue = labels[i]; NSSound(named: ["Tink", "Pop", "Submarine", "Glass"][i])?.play()
        write("BEFEHL: \(labels[i])"); show()
    }
    private func write(_ s: String) {
        let f = DateFormatter(); f.dateFormat = "HH:mm:ss"
        lines.append("\(f.string(from: Date()))  [\(mode.selectedSegment < 4 ? labels[mode.selectedSegment] : "Nichts")]  \(s)")
        log.string = lines.joined(separator: "\n"); log.scrollToEndOfDocument(nil)
    }
    private var result: String {
        func pad(_ s: String, _ n: Int = 14) -> String { s.padding(toLength: n, withPad: " ", startingAt: 0) }
        let head = pad("gesagt") + labels.map { pad($0) }.joined() + "Zeit"
        return ([head] + counts.enumerated().map { i, row in pad(i < 4 ? labels[i] : "Nichts") + row.map { pad(String($0)) }.joined() + String(format: "%d:%02d", seconds[i] / 60, seconds[i] % 60) }).joined(separator: "\n")
    }
    private func show() { table.stringValue = result }
    @objc private func clear() { counts = counts.map { $0.map { _ in 0 } }; seconds = seconds.map { _ in 0 }; lines = []; log.string = ""; show() }
    @objc private func copyResult() { NSPasteboard.general.clearContents(); NSPasteboard.general.setString(result + "\n\n" + lines.joined(separator: "\n"), forType: .string); status.stringValue = "Kopiert" }
}

let app = NSApplication.shared
let probe = Probe()
if let file = argument("--datei"), let out = argument("--ergebnis") {
    app.setActivationPolicy(.accessory); listenToFile(file, out)
} else {
    app.setActivationPolicy(.regular); app.delegate = probe
    let menu = NSMenu(), item = NSMenuItem(), sub = NSMenu()
    sub.addItem(withTitle: "Hörprobe beenden", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
    item.submenu = sub; menu.addItem(item); app.mainMenu = menu
}
app.run()
