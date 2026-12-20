# Máy chủ web tối giản cho Windows (dùng PowerShell có sẵn, không cần cài gì).
# Được gọi từ file CHAY_WEB_WINDOWS.bat ở thư mục gốc.
param([int]$Port = 8000)
$Root = Split-Path -Parent $PSScriptRoot
$Mime = @{ ".html"="text/html; charset=utf-8"; ".js"="text/javascript; charset=utf-8"; ".mjs"="text/javascript; charset=utf-8";
  ".css"="text/css; charset=utf-8"; ".json"="application/json; charset=utf-8"; ".wasm"="application/wasm"; ".png"="image/png";
  ".jpg"="image/jpeg"; ".svg"="image/svg+xml"; ".woff2"="font/woff2"; ".ttf"="font/ttf"; ".task"="application/octet-stream";
  ".onnx"="application/octet-stream"; ".mp4"="video/mp4"; ".md"="text/plain; charset=utf-8" }
$Listener = New-Object System.Net.HttpListener
$Prefix = "http://localhost:$Port/"
$Listener.Prefixes.Add($Prefix)
try { $Listener.Start() } catch { Write-Host "Không mở được cổng $Port (có thể đang được dùng). Hãy đóng cửa sổ AI Coach cũ rồi thử lại."; Read-Host "Nhấn Enter để thoát"; exit 1 }
Write-Host "AI Coach đang chạy tại $Prefix"
Write-Host "Giữ cửa sổ này mở trong lúc dùng. Đóng cửa sổ để dừng."
Start-Process $Prefix
while ($Listener.IsListening) {
  $ctx = $Listener.GetContext()
  $path = [Uri]::UnescapeDataString($ctx.Request.Url.AbsolutePath.TrimStart("/"))
  if ($path -eq "") { $path = "index.html" }
  $file = [System.IO.Path]::GetFullPath((Join-Path $Root $path))
  $res = $ctx.Response
  try {
    if ($file.StartsWith($Root) -and (Test-Path $file -PathType Leaf)) {
      $ext = [System.IO.Path]::GetExtension($file).ToLower()
      $res.ContentType = if ($Mime.ContainsKey($ext)) { $Mime[$ext] } else { "application/octet-stream" }
      $res.AddHeader("Cache-Control", "no-cache")
      $res.AddHeader("Cross-Origin-Opener-Policy", "same-origin")
      $res.AddHeader("Cross-Origin-Embedder-Policy", "require-corp")
      $bytes = [System.IO.File]::ReadAllBytes($file)
      $res.ContentLength64 = $bytes.Length
      $res.OutputStream.Write($bytes, 0, $bytes.Length)
    } else { $res.StatusCode = 404 }
  } catch { } finally { $res.Close() }
}
