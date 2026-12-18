# VoltYonder for Windows.
# Serves the app on this PC only (http://localhost) and opens it in its own window.
# Close this window to quit.
param([int]$Port = 8723, [switch]$NoWindow)

$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$url = "http://localhost:$Port/"

function Open-VoltYonder {
    $edge = @(
        "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
        "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe"
    ) | Where-Object { Test-Path $_ } | Select-Object -First 1
    if ($edge) {
        Start-Process $edge -ArgumentList "--app=$url", '--window-size=1280,820'
    } else {
        Start-Process $url
    }
}

$listener = [System.Net.HttpListener]::new()
$listener.Prefixes.Add($url)
try {
    $listener.Start()
} catch {
    # Already running in another window: just open the app.
    if (-not $NoWindow) { Open-VoltYonder }
    exit
}

$host.UI.RawUI.WindowTitle = 'VoltYonder'
Write-Host ''
Write-Host '  VoltYonder is running at' $url
Write-Host '  Keep this window open while you use it. Close it to quit.'
Write-Host ''
if (-not $NoWindow) { Open-VoltYonder }

$types = @{
    '.html' = 'text/html; charset=utf-8'
    '.js' = 'text/javascript; charset=utf-8'
    '.css' = 'text/css; charset=utf-8'
    '.json' = 'application/json'
    '.webmanifest' = 'application/manifest+json'
    '.svg' = 'image/svg+xml'
    '.png' = 'image/png'
    '.ico' = 'image/x-icon'
}

while ($listener.IsListening) {
    $ctx = $listener.GetContext()
    $res = $ctx.Response
    try {
        $rel = [Uri]::UnescapeDataString($ctx.Request.Url.AbsolutePath).TrimStart('/')
        if ($rel -eq '') { $rel = 'index.html' }
        $file = [IO.Path]::GetFullPath((Join-Path $root $rel))
        $inside = $file.StartsWith($root + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)
        $hidden = $rel -match '(^|/)\.' -or $rel -like 'desktop/*'
        if ($inside -and -not $hidden -and (Test-Path $file -PathType Leaf)) {
            $bytes = [IO.File]::ReadAllBytes($file)
            $ext = [IO.Path]::GetExtension($file).ToLower()
            $res.ContentType = if ($types.ContainsKey($ext)) { $types[$ext] } else { 'application/octet-stream' }
            $res.Headers.Add('Cache-Control', 'no-cache')
            $res.ContentLength64 = $bytes.Length
            $res.OutputStream.Write($bytes, 0, $bytes.Length)
        } else {
            $res.StatusCode = 404
        }
    } catch {
        $res.StatusCode = 500
    } finally {
        $res.Close()
    }
}
