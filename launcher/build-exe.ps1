# Rebuilds "40K Dice Calculator.exe" using Windows built-in .NET C# compiler (zero dependencies)
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$csc = "C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
if (-not (Test-Path $csc)) {
  throw "Could not find .NET C# compiler at $csc"
}

# Generate a crisp custom golden D6 icon (.ico) in launcher/app.ico
Add-Type -AssemblyName System.Drawing
$bmp = New-Object System.Drawing.Bitmap 64, 64
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$g.Clear([System.Drawing.Color]::FromArgb(255, 11, 15, 23))

$pen = New-Object System.Drawing.Pen ([System.Drawing.Color]::FromArgb(255, 245, 158, 11)), 4
$fill = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 24, 35, 56))
$pip = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 245, 158, 11))

$g.FillRectangle($fill, 8, 8, 48, 48)
$g.DrawRectangle($pen, 8, 8, 48, 48)
foreach ($pt in @(@(20,20), @(44,20), @(32,32), @(20,44), @(44,44))) {
  $g.FillEllipse($pip, $pt[0]-5, $pt[1]-5, 10, 10)
}
$g.Dispose()

$icoPath = Join-Path $PSScriptRoot "app.ico"
$msPng = New-Object System.IO.MemoryStream
$bmp.Save($msPng, [System.Drawing.Imaging.ImageFormat]::Png)
$pngBytes = $msPng.ToArray()
$msPng.Dispose()
$bmp.Dispose()

# Wrap 64x64 PNG cleanly in standard ICO header
$fs = [System.IO.File]::Open($icoPath, [System.IO.FileMode]::Create)
$bw = New-Object System.IO.BinaryWriter($fs)
$bw.Write([UInt16]0)      # reserved
$bw.Write([UInt16]1)      # type = icon
$bw.Write([UInt16]1)      # count = 1
$bw.Write([Byte]64)       # width
$bw.Write([Byte]64)       # height
$bw.Write([Byte]0)        # color count
$bw.Write([Byte]0)        # reserved
$bw.Write([UInt16]1)      # planes
$bw.Write([UInt16]32)     # bit count
$bw.Write([UInt32]$pngBytes.Length)
$bw.Write([UInt32]22)     # offset
$bw.Write($pngBytes)
$bw.Close()
$fs.Close()

$outExe = Join-Path $root "40K Dice Calculator.exe"
$src = Join-Path $PSScriptRoot "Program.cs"
& $csc /nologo /target:winexe /optimize+ /win32icon:$icoPath /out:$outExe /reference:System.Windows.Forms.dll $src
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
Write-Host "Built $outExe successfully!"
