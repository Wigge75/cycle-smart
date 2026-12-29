import Foundation

/// Dateien der App unter ~/Library/Application Support/Cycle Smart, außerhalb des Programmpakets:
/// Ein Neubau oder das Ersetzen der App berührt sie nicht.
final class Files {
    let root: URL
    // Der Reihe nach und nicht im Hauptablauf: Warten auf die Festplatte bremst weder Bluetooth noch Anzeige
    private let queue = DispatchQueue(label: "dateien", qos: .userInitiated)
    private var lock: Int32 = -1

    init(root: URL) throws {
        self.root = root
        try FileManager.default.createDirectory(at: root, withIntermediateDirectories: true)
    }
    /// Verhindert, dass zwei Kopien der App in dieselben Dateien schreiben. Endet auch bei einem Absturz von selbst.
    func claim() -> Bool {
        lock = open(root.appendingPathComponent(".offen").path, O_CREAT | O_RDWR | O_CLOEXEC, 0o600)
        return lock >= 0 && flock(lock, LOCK_EX | LOCK_NB) == 0
    }

    func call(_ op: String, _ a: [String: Any], _ reply: @escaping Reply) {
        queue.async { [self] in
            do { let v = try run(op, a); DispatchQueue.main.async { reply(v, nil) } }
            catch { let text = error.localizedDescription; DispatchQueue.main.async { reply(nil, text) } }
        }
    }
    /// Wartet, bis alles Angenommene geschrieben ist.
    func drain() { queue.sync {} }

    private struct Problem: LocalizedError { let errorDescription: String? }

    private func url(_ a: [String: Any]) throws -> URL {
        let name = a["name"] as? String ?? ""
        guard name.range(of: #"^[A-Za-z0-9_-][A-Za-z0-9_.-]*(/[A-Za-z0-9_-][A-Za-z0-9_.-]*)?$"#, options: .regularExpression) != nil else { throw Problem(errorDescription: "Ungültiger Dateiname") }
        return root.appendingPathComponent(name)
    }
    private func run(_ op: String, _ a: [String: Any]) throws -> Any {
        let url = try url(a), fm = FileManager.default
        switch op {
        case "fileRead":
            return ["text": fm.fileExists(atPath: url.path) ? String(decoding: try Data(contentsOf: url), as: UTF8.self) : NSNull()] as [String: Any]
        case "fileWrite":
            guard let text = a["text"] as? String else { throw Problem(errorDescription: "Text fehlt") }
            try fm.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
            try Data(text.utf8).write(to: url, options: .atomic)
            // Enthält die Schlüssel für intervals.icu
            if url.lastPathComponent == "schluessel.json" { try fm.setAttributes([.posixPermissions: 0o600], ofItemAtPath: url.path) }
        case "fileAppend":
            guard let text = a["text"] as? String else { throw Problem(errorDescription: "Text fehlt") }
            try fm.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
            if !fm.fileExists(atPath: url.path) { try Data().write(to: url) }
            let h = try FileHandle(forUpdating: url)
            defer { try? h.close() }
            let end = try h.seekToEnd()
            var data = Data(text.utf8)
            if end > 0 {
                // Abgerissene letzte Zeile nach einem Absturz: neue Zeile beginnen, statt sie zu verlängern
                try h.seek(toOffset: end - 1)
                if try h.read(upToCount: 1) != Data([10]) { data.insert(10, at: 0) }
                try h.seekToEnd()
            }
            try h.write(contentsOf: data)
            try h.synchronize()
        case "fileRemove":
            if fm.fileExists(atPath: url.path) { try fm.removeItem(at: url) }
        case "fileNames":
            return names(url)
        case "fileReadAll":
            let ending = a["ending"] as? String ?? ""
            return try names(url).filter { $0.hasSuffix(ending) }.map { ["name": $0, "text": String(decoding: try Data(contentsOf: url.appendingPathComponent($0)), as: UTF8.self)] }
        default: throw Problem(errorDescription: "Unbekannter Aufruf \(op)")
        }
        return true
    }
    private func names(_ folder: URL) -> [String] {
        ((try? FileManager.default.contentsOfDirectory(atPath: folder.path)) ?? []).filter { !$0.hasPrefix(".") }.sorted()
    }
}
