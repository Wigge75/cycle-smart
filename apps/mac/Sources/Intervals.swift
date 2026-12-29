import Foundation

/// Anfragen an intervals.icu. Die Adresse steht hier fest, die Oberfläche kann nur das eigene Konto und den Kalender lesen und Fahrten hochladen.
final class Intervals: NSObject, URLSessionTaskDelegate {
    private let address: String?
    private lazy var session: URLSession = {
        let c = URLSessionConfiguration.ephemeral // keine Cookies, kein Zwischenspeicher
        c.timeoutIntervalForRequest = 20; c.timeoutIntervalForResource = 60
        c.httpShouldSetCookies = false; c.requestCachePolicy = .reloadIgnoringLocalCacheData
        return URLSession(configuration: c, delegate: self, delegateQueue: .main)
    }()
    init(address: String?) { self.address = address }

    func call(_ a: [String: Any], _ reply: @escaping Reply) {
        guard let address else { return reply(nil, "Im Selbsttest ohne intervals.icu") }
        let file = a["data"] as? String
        guard let path = a["path"] as? String, let key = a["key"] as? String,
              path.range(of: file == nil ? #"^/athlete/0(/events\?[A-Za-z0-9=&-]+)?$"# : #"^/athlete/0/activities\?[A-Za-z0-9=&%._-]+$"#, options: .regularExpression) != nil,
              let url = URL(string: address + "/api/v1" + path) else { return reply(nil, "Ungültiger Aufruf") }
        var request = URLRequest(url: url)
        request.setValue("Basic " + Data("API_KEY:\(key)".utf8).base64EncodedString(), forHTTPHeaderField: "Authorization")
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        if let file {
            guard let fit = Data(base64Encoded: file), !fit.isEmpty else { return reply(nil, "Ungültige Datei") }
            let mark = "cycle-smart-\(UUID().uuidString)"
            request.httpMethod = "POST"
            request.setValue("multipart/form-data; boundary=\(mark)", forHTTPHeaderField: "Content-Type")
            request.httpBody = Data("--\(mark)\r\nContent-Disposition: form-data; name=\"file\"; filename=\"ride.fit\"\r\nContent-Type: application/octet-stream\r\n\r\n".utf8) + fit + Data("\r\n--\(mark)--\r\n".utf8)
        }
        session.dataTask(with: request) { data, response, error in
            guard let http = response as? HTTPURLResponse, let data, data.count < 10_000_000 else { return reply(nil, error?.localizedDescription ?? "Keine Antwort") }
            reply(["status": http.statusCode, "text": String(decoding: data, as: UTF8.self)] as [String: Any], nil)
        }.resume()
    }
    /// Keinen Umleitungen folgen: Der Schlüssel geht nur an die feste Adresse.
    func urlSession(_ s: URLSession, task: URLSessionTask, willPerformHTTPRedirection r: HTTPURLResponse, newRequest: URLRequest, completionHandler done: @escaping (URLRequest?) -> Void) { done(nil) }
}
