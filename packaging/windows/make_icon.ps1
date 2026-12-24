param([string]$OutIco = "packaging\windows\AppIcon.ico")
Add-Type -AssemblyName System.Drawing

$size = 256
$bmp = New-Object System.Drawing.Bitmap($size, $size)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$g.Clear([System.Drawing.Color]::Transparent)

# Rounded square path
$rect = New-Object System.Drawing.Rectangle(12, 12, 232, 232)
$radius = 54
$path = New-Object System.Drawing.Drawing2D.GraphicsPath
$d = $radius * 2
$path.AddArc($rect.X, $rect.Y, $d, $d, 180, 90)
$path.AddArc($rect.Right - $d, $rect.Y, $d, $d, 270, 90)
$path.AddArc($rect.Right - $d, $rect.Bottom - $d, $d, $d, 0, 90)
$path.AddArc($rect.X, $rect.Bottom - $d, $d, $d, 90, 90)
$path.CloseFigure()

$c1 = [System.Drawing.Color]::FromArgb(255, 26, 115, 232)
$c2 = [System.Drawing.Color]::FromArgb(255, 123, 97, 255)
$brush = New-Object System.Drawing.Drawing2D.LinearGradientBrush($rect, $c1, $c2, 45.0)
$g.FillPath($brush, $path)

# Soft inner glow
$glowBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(35, 255, 255, 255))
$g.FillEllipse($glowBrush, 46, 46, 164, 164)

# Crisp white Wi-Fi arcs
$cx = 128
$cy = 166
foreach ($pair in @(@(36, 13), @(64, 12), @(92, 11))) {
  $r = $pair[0]
  $w = $pair[1]
  $pen = New-Object System.Drawing.Pen([System.Drawing.Color]::White, $w)
  $pen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
  $pen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
  $g.DrawArc($pen, $cx - $r, $cy - $r, $r * 2, $r * 2, 222, 96)
  $pen.Dispose()
}

# Center dot
$g.FillEllipse([System.Drawing.Brushes]::White, $cx - 12, $cy - 12, 24, 24)
$g.Dispose()

# Save as modern PNG-in-ICO container (supported natively by Windows Vista–11 & Inno Setup)
$pngMs = New-Object System.IO.MemoryStream
$bmp.Save($pngMs, [System.Drawing.Imaging.ImageFormat]::Png)
$pngBytes = $pngMs.ToArray()
$pngMs.Dispose()
$bmp.Dispose()

$outDir = Split-Path -Parent $OutIco
if ($outDir) { New-Item -ItemType Directory -Force -Path $outDir | Out-Null }

$fs = [System.IO.File]::Open($OutIco, [System.IO.FileMode]::Create)
$bw = New-Object System.IO.BinaryWriter($fs)
# ICONDIR header (6 bytes)
$bw.Write([uint16]0)
$bw.Write([uint16]1)
$bw.Write([uint16]1)
# ICONDIRENTRY (16 bytes)
$bw.Write([byte]0)   # 0 = 256px
$bw.Write([byte]0)
$bw.Write([byte]0)
$bw.Write([byte]0)
$bw.Write([uint16]1)
$bw.Write([uint16]32)
$bw.Write([uint32]$pngBytes.Length)
$bw.Write([uint32]22)
# PNG image payload
$bw.Write($pngBytes)
$bw.Close()
$fs.Close()
Write-Host "Generated ICO: $OutIco ($($pngBytes.Length) bytes)"
