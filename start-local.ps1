$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot
if (-not (Get-Command mkcert -ErrorAction SilentlyContinue)) {
  Write-Host "Install mkcert first: https://github.com/FiloSottile/mkcert#installation" -ForegroundColor Yellow
  Read-Host "Press Enter to close"
  exit 1
}
if (-not (Test-Path ".\certs")) { New-Item -ItemType Directory -Path ".\certs" | Out-Null }
$addresses = Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.IPAddress -notlike "127.*" -and $_.IPAddress -notlike "169.254.*" } | Select-Object -ExpandProperty IPAddress -Unique
if (-not $addresses) { throw "No usable IPv4 address. Enable USB tethering and try again." }
Write-Host "Detected laptop IPv4 addresses:"
$addresses | ForEach-Object { Write-Host "  https://$($_):3000" }
$names = @("localhost", "127.0.0.1") + $addresses
mkcert -install
mkcert -key-file ".\certs\camera-key.pem" -cert-file ".\certs\camera-cert.pem" @names
if ($LASTEXITCODE -ne 0) { throw "Certificate generation failed." }
$root = (mkcert -CAROOT | Select-Object -Last 1).Trim()
Copy-Item (Join-Path $root "rootCA.pem") ".\certs\rootCA.pem" -Force
Write-Host ""
$usbAddress = Read-Host "Enter the laptop IP address for the USB tethering network from the list above"
if ($usbAddress -notin $addresses) { throw "That IP address was not in the detected list." }
$env:LOCAL_HOST = $usbAddress
Write-Host "Install certs\rootCA.pem on your Android phone as a CA certificate."
Write-Host "Open the laptop USB-network address above on the phone."
Write-Host "Local mode does not use Render or internet."
$env:LOCAL_MODE = "1"
node server.js
