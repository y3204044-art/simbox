import Cocoa

let size = CGFloat(1024)
let img = NSImage(size: NSSize(width: size, height: size))
img.lockFocus()

let bounds = NSRect(x: 48, y: 48, width: size - 96, height: size - 96)
let path = NSBezierPath(roundedRect: bounds, xRadius: 215, yRadius: 215)

// Material You vibrant blue -> violet gradient
let grad = NSGradient(colors: [
    NSColor(red: 0.10, green: 0.45, blue: 0.91, alpha: 1.0),
    NSColor(red: 0.48, green: 0.38, blue: 1.00, alpha: 1.0),
])!
grad.draw(in: path, angle: -45)

// Soft inner glow circle
let glow = NSBezierPath(ovalIn: NSRect(x: 190, y: 190, width: 644, height: 644))
NSColor(white: 1.0, alpha: 0.14).setFill()
glow.fill()

// Draw crisp white Wi-Fi / signal arcs
NSColor.white.setStroke()
let center = NSPoint(x: size / 2, y: size / 2 - 140)
let radii: [CGFloat] = [145, 255, 365]
for (i, r) in radii.enumerated() {
    let arc = NSBezierPath()
    arc.lineWidth = CGFloat(54 - i * 4)
    arc.lineCapStyle = .round
    arc.appendArc(withCenter: center, radius: r, startAngle: 42, endAngle: 138, clockwise: false)
    arc.stroke()
}

// Center dot
let dot = NSBezierPath(ovalIn: NSRect(x: center.x - 48, y: center.y - 48, width: 96, height: 96))
NSColor.white.setFill()
dot.fill()

img.unlockFocus()

guard let tiff = img.tiffRepresentation,
      let rep = NSBitmapImageRep(data: tiff),
      let png = rep.representation(using: .png, properties: [:]) else {
    exit(1)
}
let outPath = CommandLine.arguments[1]
try png.write(to: URL(fileURLWithPath: outPath))
