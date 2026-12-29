// Macht aus dem Symbol der Oberfläche die Bilder für das App-Symbol: swift Icon.swift <icon.svg> <ziel.iconset>
import AppKit
let args = CommandLine.arguments, image = NSImage(contentsOfFile: args[1])!
try FileManager.default.createDirectory(atPath: args[2], withIntermediateDirectories: true)
for size in [16, 32, 128, 256, 512] {
    for scale in [1, 2] {
        let px = size * scale, rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: px, pixelsHigh: px, bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
        NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
        let edge = CGFloat(px) * 0.1
        image.draw(in: NSRect(x: 0, y: 0, width: px, height: px).insetBy(dx: edge, dy: edge))
        NSGraphicsContext.current?.flushGraphics()
        try rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: "\(args[2])/icon_\(size)x\(size)\(scale == 2 ? "@2x" : "").png"))
    }
}
