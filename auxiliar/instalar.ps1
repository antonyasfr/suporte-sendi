# Instala o auxiliar do Suporte Sendi para o usuario atual (nao precisa de administrador).
# Registra em todos os navegadores: Chrome, Edge, Brave, Opera / Opera GX, Vivaldi, Chromium e Firefox.

$ErrorActionPreference = 'Stop'
$NOME = 'com.vuca.suporte_sendi'

# IDs da extensao nos navegadores baseados em Chromium.
# Quando publicarmos nas lojas (Chrome, Edge, Opera), cada loja pode gerar um ID novo: adicionar aqui.
$IDS_CHROMIUM = @('bbnkpjfakjfojnpmccdmlepmhbnpglmg')
$ID_FIREFOX   = 'suporte-sendi@vuca'

$origem  = Join-Path $PSScriptRoot 'SendiAuxiliar.exe'
$destino = Join-Path $env:LOCALAPPDATA 'SuporteSendi\auxiliar'
if (-not (Test-Path $origem)) { throw "SendiAuxiliar.exe nao encontrado ao lado deste instalador." }

New-Item -ItemType Directory -Force $destino | Out-Null
$exe = Join-Path $destino 'SendiAuxiliar.exe'
Copy-Item $origem $exe -Force

$utf8 = New-Object System.Text.UTF8Encoding $false
$manChromium = Join-Path $destino "$NOME.chromium.json"
$manFirefox  = Join-Path $destino "$NOME.firefox.json"

$jsonChromium = [ordered]@{
    name = $NOME; description = 'Auxiliar do Suporte Sendi'; path = $exe; type = 'stdio'
    allowed_origins = @($IDS_CHROMIUM | ForEach-Object { "chrome-extension://$_/" })
} | ConvertTo-Json
$jsonFirefox = [ordered]@{
    name = $NOME; description = 'Auxiliar do Suporte Sendi'; path = $exe; type = 'stdio'
    allowed_extensions = @($ID_FIREFOX)
} | ConvertTo-Json
[IO.File]::WriteAllText($manChromium, $jsonChromium, $utf8)
[IO.File]::WriteAllText($manFirefox, $jsonFirefox, $utf8)

$chavesChromium = @(
    'Google\Chrome',              # Chrome, Opera, Opera GX
    'Chromium',
    'Microsoft\Edge',
    'BraveSoftware\Brave-Browser',
    'Vivaldi',
    'Opera Software'
)
foreach ($c in $chavesChromium) {
    $reg = "HKCU:\Software\$c\NativeMessagingHosts\$NOME"
    New-Item -Force $reg | Out-Null
    Set-Item $reg -Value $manChromium
}
$reg = "HKCU:\Software\Mozilla\NativeMessagingHosts\$NOME"
New-Item -Force $reg | Out-Null
Set-Item $reg -Value $manFirefox

Write-Host "Auxiliar instalado em $destino" -ForegroundColor Green

# Extensao: copia para uma pasta fixa, de onde ela se atualiza sozinha.
$raiz = Split-Path $PSScriptRoot -Parent
$origemExt = Join-Path $raiz 'extensao'
if (Test-Path (Join-Path $origemExt 'manifest.json')) {
    $destExt = Join-Path $env:LOCALAPPDATA 'SuporteSendi\extensao'
    if (Test-Path $destExt) { Remove-Item $destExt -Recurse -Force }
    Copy-Item $origemExt $destExt -Recurse
    [IO.File]::WriteAllText((Join-Path $destExt 'instalacao.json'), (@{ pasta = $destExt } | ConvertTo-Json), $utf8)
    Set-Clipboard -Value $destExt

    Write-Host ""
    Write-Host "Extensao copiada para: $destExt" -ForegroundColor Green
    Write-Host "(o caminho ja esta copiado, e so colar com Ctrl+V)"
    Write-Host ""
    Write-Host "Falta so uma vez, no navegador:" -ForegroundColor Yellow
    Write-Host "  1. Abra a pagina de extensoes:"
    Write-Host "       Opera / Opera GX: opera://extensions     Chrome: chrome://extensions"
    Write-Host "       Edge: edge://extensions                   Brave: brave://extensions"
    Write-Host "  2. Ative o 'Modo do desenvolvedor'."
    Write-Host "  3. Clique em 'Carregar sem compactacao' e cole o caminho acima."
    Write-Host "  4. Feche e abra o navegador e entre no Sendi."
    Write-Host ""
    Write-Host "Depois disso, as atualizacoes aparecem na propria extensao (botao Atualizar)."
} else {
    Write-Host "Feche e abra o navegador para ele reconhecer o auxiliar."
}
