# Download a portable Node.js (no admin rights needed) into .\runtime\node
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$ver = 'v20.18.1'
$arch = if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64') { 'arm64' } else { 'x64' }
$name = "node-$ver-win-$arch"
$root = Join-Path $PSScriptRoot 'runtime'
$zip = Join-Path $root "$name.zip"
New-Item -ItemType Directory -Force -Path $root | Out-Null

$urls = @(
  "https://registry.npmmirror.com/-/binary/node/$ver/$name.zip",
  "https://nodejs.org/dist/$ver/$name.zip",
  "https://mirrors.huaweicloud.com/nodejs/$ver/$name.zip"
)
$ok = $false
foreach ($u in $urls) {
  try {
    Write-Host "[setup] downloading $u"
    Invoke-WebRequest -Uri $u -OutFile $zip -UseBasicParsing -TimeoutSec 600
    if ((Get-Item $zip).Length -gt 10MB) { $ok = $true; break }
  } catch {
    Write-Host "[setup] failed: $($_.Exception.Message)"
  }
}
if (-not $ok) { Write-Host '[setup] could not download Node.js'; exit 1 }

Write-Host '[setup] extracting ...'
$tmp = Join-Path $root 'tmp_extract'
if (Test-Path $tmp) { Remove-Item $tmp -Recurse -Force }
Expand-Archive -Path $zip -DestinationPath $tmp -Force
$dst = Join-Path $root 'node'
if (Test-Path $dst) { Remove-Item $dst -Recurse -Force }
Move-Item (Join-Path $tmp $name) $dst
Remove-Item $tmp -Recurse -Force
Remove-Item $zip -Force
if (-not (Test-Path (Join-Path $dst 'node.exe'))) { Write-Host '[setup] node.exe missing'; exit 1 }
Write-Host '[setup] portable Node.js ready.'
exit 0
