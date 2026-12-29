import AppKit
import WebKit

// Zeigt die gebaute Oberfläche aus dem Programmpaket und gibt ihr Bluetooth, Dateien und wachen Bildschirm.
// Das echte intervals.icu erreicht der Selbsttest nie.
// Selbsttest: --selbsttest <skript.js> --daten <ordner> [--intervals <adresse>], mit simulierten Geräten und eigenem Datenordner.
func argument(_ name: String) -> String? {
    guard let i = CommandLine.arguments.firstIndex(of: name), i + 1 < CommandLine.arguments.count else { return nil }
    return CommandLine.arguments[i + 1]
}
let testScript = argument("--selbsttest")
let appName = "Cycle Smart"

final class App: NSObject, NSApplicationDelegate, WKScriptMessageHandlerWithReply, WKURLSchemeHandler, WKNavigationDelegate, WKUIDelegate {
    private let files: Files
    private let backend: Backend
    private let intervals = Intervals(address: testScript == nil ? "https://intervals.icu" : argument("--intervals"))
    private var window: NSWindow!, web: WKWebView!, activity: NSObjectProtocol?
    private var scriptStarted = false, reloading = false, loaded = false, scriptRun = 0
    private let site = Bundle.main.resourceURL!.appendingPathComponent("web").standardizedFileURL

    init(root: URL) throws {
        files = try Files(root: root)
        backend = testScript == nil ? Radio() : FakeRadio(journal: root.appendingPathComponent("befehle.txt"))
    }

    func applicationDidFinishLaunching(_ n: Notification) {
        guard files.claim() else {
            let a = NSAlert(); a.messageText = "\(appName) läuft schon"; a.informativeText = "Es kann nur ein Fenster den KICKR steuern."
            a.runModal(); exit(0)
        }
        let conf = WKWebViewConfiguration()
        // Im Hintergrund nicht bremsen. Die öffentliche Einstellung genügt nicht: Bei verdecktem oder ausgeblendetem Fenster
        // verlangsamt WebKit die Zeitgeber trotzdem. Die übrigen Schalter sind nicht öffentlich, deshalb mit Prüfung;
        // der Selbsttest misst, ob sie noch wirken.
        conf.preferences.inactiveSchedulingPolicy = .none
        for key in ["HiddenPageDOMTimerThrottlingEnabled", "PageVisibilityBasedProcessSuppressionEnabled"] { switchOff(conf.preferences, key) }
        conf.setURLSchemeHandler(self, forURLScheme: "cycling")
        conf.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "mac")
        web = WKWebView(frame: .zero, configuration: conf)
        web.navigationDelegate = self; web.uiDelegate = self
        switchOff(web, "WindowOcclusionDetectionEnabled")
        if testScript != nil { web.isInspectable = true }
        backend.emit = { [weak self] e in
            guard let d = try? JSONSerialization.data(withJSONObject: e), let s = String(data: d, encoding: .utf8) else { return }
            self?.web.evaluateJavaScript("window.macEvent?.(\(s));0")
        }
        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1280, height: 820), styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
        window.title = testScript == nil ? appName : "Selbsttest, schließt sich von selbst"
        window.contentMinSize = NSSize(width: 720, height: 560)
        window.collectionBehavior = .fullScreenPrimary
        window.contentView = web; window.center(); window.isReleasedWhenClosed = false
        if testScript == nil { window.setFrameAutosaveName("Hauptfenster") }
        window.makeKeyAndOrderFront(nil)
        if testScript == nil { NSApp.activate() } else { window.ignoresMouseEvents = true }
        web.load(URLRequest(url: URL(string: "cycling://app/index.html")!))
    }
    private func switchOff(_ target: NSObject, _ key: String) {
        if target.responds(to: NSSelectorFromString("_set\(key):")) { target.setValue(false, forKey: key.prefix(1).lowercased() + key.dropFirst()) }
        else { NSLog("WebKit kennt %@ nicht mehr", key) }
    }
    func applicationShouldTerminateAfterLastWindowClosed(_ s: NSApplication) -> Bool { true }
    /// Vor dem Ende: Widerstand lösen, trennen, Geschriebenes sichern.
    func applicationShouldTerminate(_ s: NSApplication) -> NSApplication.TerminateReply {
        backend.shutDown { [self] in files.drain(); s.reply(toApplicationShouldTerminate: true) }
        return .terminateLater
    }

    // MARK: Aufrufe der Oberfläche

    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage, replyHandler reply: @escaping (Any?, String?) -> Void) {
        guard m.frameInfo.isMainFrame, let a = m.body as? [String: Any], let op = a["op"] as? String else { return reply(nil, "Ungültiger Aufruf") }
        switch op {
        case "awake": awake(a["on"] as? Bool == true); reply(true, nil)
        case "copy" where testScript != nil: print("KOPIERT\n\(a["text"] as? String ?? "")\nENDE"); fflush(stdout); reply(true, nil)
        case "copy":
            NSPasteboard.general.clearContents()
            NSPasteboard.general.setString(a["text"] as? String ?? "", forType: .string); reply(true, nil)
        case "export": export(a["name"] as? String ?? "", Data(base64Encoded: a["data"] as? String ?? ""), reply)
        case "intervals": intervals.call(a, reply)
        case _ where op.hasPrefix("file"): files.call(op, a, reply)
        default: backend.call(op, a, reply)
        }
    }
    /// Sichern-Fenster für die FIT-Datei. Hängt am Fenster und hält Bluetooth nicht an. Antwort `false` bei Abbruch.
    private func export(_ name: String, _ data: Data?, _ reply: @escaping Reply) {
        guard let data, !data.isEmpty, !name.isEmpty, !name.hasPrefix("."), !name.contains("/") else { return reply(nil, "Ungültige Datei") }
        let save = { (url: URL) in
            do { try data.write(to: url, options: .atomic); reply(true, nil) } catch { reply(nil, error.localizedDescription) }
        }
        if testScript != nil { return save(files.root.appendingPathComponent(name)) } // der Selbsttest kann kein Fenster bedienen
        let panel = NSSavePanel()
        panel.nameFieldStringValue = name
        panel.directoryURL = FileManager.default.urls(for: .downloadsDirectory, in: .userDomainMask).first
        panel.beginSheetModal(for: window) { r in
            if r == .OK, let url = panel.url { save(url) } else { reply(false, nil) }
        }
    }
    private func awake(_ on: Bool) {
        if let activity { ProcessInfo.processInfo.endActivity(activity) }
        activity = on ? ProcessInfo.processInfo.beginActivity(options: [.userInitiated, .idleDisplaySleepDisabled, .latencyCritical], reason: "Training läuft") : nil
    }

    // MARK: Seite aus dem Programmpaket

    func webView(_ w: WKWebView, start task: WKURLSchemeTask) {
        let types = ["html": "text/html; charset=utf-8", "js": "text/javascript; charset=utf-8", "css": "text/css; charset=utf-8", "svg": "image/svg+xml", "woff2": "font/woff2", "woff": "font/woff"]
        let file = site.appendingPathComponent(task.request.url!.path).standardizedFileURL
        guard file.path.hasPrefix(site.path + "/"), let type = types[file.pathExtension], let data = try? Data(contentsOf: file) else {
            return task.didFailWithError(URLError(.fileDoesNotExist))
        }
        task.didReceive(HTTPURLResponse(url: task.request.url!, statusCode: 200, httpVersion: nil, headerFields: ["Content-Type": type, "Cache-Control": "no-store"])!)
        task.didReceive(data); task.didFinish()
    }
    func webView(_ w: WKWebView, stop task: WKURLSchemeTask) {}

    func webView(_ w: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping @MainActor (WKNavigationActionPolicy) -> Void) {
        decisionHandler(action.request.url?.scheme == "cycling" ? .allow : .cancel)
    }
    /// Neuladen: Die alte Seite kann den Widerstand nicht mehr lösen, also hier.
    func webView(_ w: WKWebView, didStartProvisionalNavigation n: WKNavigation!) {
        if loaded { cleanUp {} }
        loaded = true
    }
    func webView(_ w: WKWebView, didFailProvisionalNavigation n: WKNavigation!, withError e: Error) {
        guard testScript != nil, !reloading else { return }
        print("FEHLER Seite lädt nicht: \(e)"); fflush(stdout); exit(1)
    }
    /// Abgestürzte Seite neu laden. Die Fahrt liegt auf der Festplatte und wird wieder angeboten.
    func webViewWebContentProcessDidTerminate(_ w: WKWebView) { cleanUp { w.load(URLRequest(url: URL(string: "cycling://app/index.html")!)) } }
    private func cleanUp(_ done: @escaping () -> Void) { awake(false); backend.shutDown(done) }

    /// Dateiauswahl der Bibliothek und des Imports. Hängt am Fenster und hält Bluetooth nicht an.
    func webView(_ w: WKWebView, runOpenPanelWith p: WKOpenPanelParameters, initiatedByFrame f: WKFrameInfo, completionHandler done: @escaping @MainActor ([URL]?) -> Void) {
        if testScript != nil { return done(p.allowsDirectories ? argument("--ordner").map { [URL(fileURLWithPath: $0)] } : nil) } // der Selbsttest kann kein Fenster bedienen
        let panel = NSOpenPanel()
        panel.allowsMultipleSelection = p.allowsMultipleSelection
        panel.canChooseDirectories = p.allowsDirectories
        panel.canChooseFiles = !p.allowsDirectories
        panel.message = p.allowsDirectories ? "Ordner mit MRC-Dateien auswählen. Unterordner werden zu Schlagworten." : !p.allowsMultipleSelection ? "Exportdatei von Cycle Smart auswählen, sie endet auf .json.gz." : "MRC-Dateien auswählen. Mehrere auf einmal mit Umschalt oder Cmd + A."
        panel.prompt = "Laden"
        panel.beginSheetModal(for: window) { r in done(r == .OK ? panel.urls : nil) }
    }

    // MARK: Selbsttest

    func webView(_ w: WKWebView, didFinish n: WKNavigation!) {
        guard let testScript, !scriptStarted, let js = try? String(contentsOfFile: testScript, encoding: .utf8) else { return }
        scriptStarted = true; reloading = false; scriptRun += 1
        let run = scriptRun
        w.callAsyncJavaScript(js, arguments: [:], in: nil, in: .page) { r in
            switch r {
            case .success(let v): print("ERGEBNIS \(v)"); fflush(stdout); NSApp.terminate(nil)
            case .failure where self.reloading || run != self.scriptRun: break // Skript der vorigen Seite
            case .failure(let e): print("FEHLER \((e as NSError).userInfo["WKJavaScriptExceptionMessage"] ?? e)"); fflush(stdout); exit(1)
            }
        }
    }
    func webView(_ w: WKWebView, runJavaScriptAlertPanelWithMessage m: String, initiatedByFrame f: WKFrameInfo, completionHandler done: @escaping @MainActor () -> Void) {
        // Der Selbsttest meldet so Zwischenstände und lässt sich Bilder machen
        guard testScript != nil else { return done() }
        if m == "ausblenden" { NSApp.hide(nil); return done() }
        if m == "wechseln" { reloading = true; scriptStarted = false; return done() } // die Seite lädt sich gleich selbst neu
        if m == "neuladen" { reloading = true; scriptStarted = false; done(); web.reload(); return } // das Skript läuft danach noch einmal
        if m == "einblenden" { NSApp.unhideWithoutActivation(); return done() }
        // Von hier ausgelöst gilt ein Klick als Handlung des Nutzers, sonst öffnet WebKit keine Dateiauswahl
        if m.hasPrefix("klick ") { done(); return w.evaluateJavaScript("[...document.querySelectorAll('button')].find((b) => b.textContent === '\(m.dropFirst(6))').click()") }
        guard m.hasPrefix("bild "), let out = argument("--bilder") else { print(m); fflush(stdout); return done() }
        // Bei schlafendem Bildschirm kommt nie ein Bild. Der Test geht dann ohne weiter
        var open = true
        let go = { if open { open = false; done() } }
        DispatchQueue.main.asyncAfter(deadline: .now() + 2, execute: go)
        web.takeSnapshot(with: nil) { image, _ in
            if let t = image?.tiffRepresentation, let png = NSBitmapImageRep(data: t)?.representation(using: .png, properties: [:]) {
                try? png.write(to: URL(fileURLWithPath: out).appendingPathComponent("\(m.dropFirst(5)).png"))
            }
            go()
        }
    }

    // MARK: Menü

    func buildMenu() {
        let main = NSMenu()
        func menu(_ title: String, _ items: [(String, Selector, String)]) {
            let item = NSMenuItem(), sub = NSMenu(title: title)
            for (t, action, key) in items { sub.addItem(withTitle: t, action: action, keyEquivalent: key) }
            item.submenu = sub; main.addItem(item)
        }
        menu(appName, [("\(appName) ausblenden", #selector(NSApplication.hide(_:)), "h"), ("\(appName) beenden", #selector(NSApplication.terminate(_:)), "q")])
        menu("Bearbeiten", [("Ausschneiden", #selector(NSText.cut(_:)), "x"), ("Kopieren", #selector(NSText.copy(_:)), "c"), ("Einsetzen", #selector(NSText.paste(_:)), "v"), ("Alles auswählen", #selector(NSText.selectAll(_:)), "a")])
        menu("Fenster", [("Im Dock ablegen", #selector(NSWindow.performMiniaturize(_:)), "m"), ("Vollbild", #selector(NSWindow.toggleFullScreen(_:)), "f"), ("Schließen", #selector(NSWindow.performClose(_:)), "w")])
        main.item(at: 2)?.submenu?.item(at: 1)?.keyEquivalentModifierMask = [.command, .control]
        NSApp.mainMenu = main
    }
}

let app = NSApplication.shared
app.setActivationPolicy(.regular)
let support = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent(appName)
if testScript != nil, argument("--daten") == nil { print("Der Selbsttest braucht --daten <ordner>"); exit(2) }
var delegate: App! // global, weil NSApplication den Delegate nicht festhält
do {
    delegate = try App(root: testScript == nil ? support : URL(fileURLWithPath: argument("--daten")!))
    app.delegate = delegate
    delegate.buildMenu()
    app.run()
} catch {
    let a = NSAlert(); a.messageText = "\(appName) kann keine Daten speichern"; a.informativeText = "\(error.localizedDescription)\n\(support.path)"
    a.runModal(); exit(1)
}
