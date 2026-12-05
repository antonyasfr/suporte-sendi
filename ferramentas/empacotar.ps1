# Gera o pacote para publicar no GitHub (Releases) e atualiza o versao.json.
#   powershell -File ferramentas\empacotar.ps1 -Notas "o que mudou"
# Antes: aumente "version" no extensao\manifest.json.
param([string]$Notas = '')

$ErrorActionPreference = 'Stop'
$raiz = Split-Path $PSScriptRoot -Parent
$manifesto = Get-Content (Join-Path $raiz 'extensao\manifest.json') -Raw | ConvertFrom-Json
$versao = $manifesto.version

$config = Get-Content (Join-Path $raiz 'extensao\painel\config.js') -Raw
if ($config -match "SUPABASE_CHAVE:\s*'COLE_AQUI") { throw 'Falta a chave do Supabase no config.js.' }
if ($config -notmatch "REPOSITORIO:\s*'([^']+)'" -or $Matches[1] -like 'COLE_AQUI*') { throw 'Falta o REPOSITORIO no config.js.' }
$repo = $Matches[1]

& cmd /c (Join-Path $raiz 'auxiliar\compilar.bat')
if ($LASTEXITCODE -ne 0) { throw 'Falha ao compilar o auxiliar.' }

$dist = Join-Path $raiz 'dist'
$montar = Join-Path $dist 'montar'
if (Test-Path $montar) { Remove-Item $montar -Recurse -Force }
New-Item -ItemType Directory -Force (Join-Path $montar 'auxiliar') | Out-Null

Copy-Item (Join-Path $raiz 'extensao') (Join-Path $montar 'extensao') -Recurse
Get-ChildItem (Join-Path $montar 'extensao') -Recurse -Filter 'instalacao.json' | Remove-Item -Force
foreach ($f in 'SendiAuxiliar.exe', 'instalar.ps1', 'desinstalar.ps1') {
    Copy-Item (Join-Path $raiz "auxiliar\$f") (Join-Path $montar "auxiliar\$f")
}
@'
@echo off
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0auxiliar\instalar.ps1"
pause
'@ | Out-File -Encoding ascii (Join-Path $montar 'instalar.bat')

$zip = Join-Path $dist 'suporte-sendi.zip'
if (Test-Path $zip) { Remove-Item $zip }
Add-Type -AssemblyName System.IO.Compression.FileSystem
[IO.Compression.ZipFile]::CreateFromDirectory($montar, $zip)
Remove-Item $montar -Recurse -Force

$info = [ordered]@{
    versao = $versao
    notas  = $Notas
    zip    = "https://github.com/$repo/releases/download/v$versao/suporte-sendi.zip"
}
[IO.File]::WriteAllText((Join-Path $raiz 'versao.json'), ($info | ConvertTo-Json), (New-Object System.Text.UTF8Encoding $false))

Write-Host "Pacote: $zip (versao $versao)" -ForegroundColor Green
Write-Host "Agora: crie a Release 'v$versao' no GitHub com esse zip e envie o versao.json para o repositorio."
