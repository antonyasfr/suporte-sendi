# Testa o auxiliar falando com ele do mesmo jeito que o navegador fala (Native Messaging).
param([string]$Exe = (Join-Path (Split-Path $PSScriptRoot -Parent) 'auxiliar\SendiAuxiliar.exe'))

function Send-Pedido([string]$json) {
    # Usa arquivos em vez do StandardInput do PowerShell, que insere bytes extras (BOM) na entrada.
    $entrada = [IO.Path]::GetTempFileName(); $saida = [IO.Path]::GetTempFileName()
    $corpo = [Text.Encoding]::UTF8.GetBytes($json)
    [IO.File]::WriteAllBytes($entrada, [byte[]]([BitConverter]::GetBytes($corpo.Length) + $corpo))
    cmd /c "`"$Exe`" < `"$entrada`" > `"$saida`""
    $o = [IO.File]::ReadAllBytes($saida)
    Remove-Item $entrada, $saida
    if ($o.Length -lt 4) { return '(sem resposta)' }
    [Text.Encoding]::UTF8.GetString($o, 4, $o.Length - 4)
}

'1) ping:'
Send-Pedido '{"acao":"ping"}'

'2) copiar dois arquivos de teste:'
$a = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes('Teste do Suporte Sendi'))
Send-Pedido ('{"acao":"copiar","arquivos":[{"nome":"teste-suporte.txt","base64":"' + $a + '"},{"nome":"teste-suporte.txt","base64":"' + $a + '"}]}')

'3) o que ficou na area de transferencia:'
Add-Type -AssemblyName System.Windows.Forms
[System.Windows.Forms.Clipboard]::GetFileDropList()

'4) acao invalida (deve dar erro tratado):'
Send-Pedido '{"acao":"xyz"}'

'5) copiar pasta com subpastas (deve colar so a pasta "Drivers" e o leia-me):'
Send-Pedido ('{"acao":"copiar","arquivos":[{"nome":"a.txt","base64":"' + $a + '","pasta":"Drivers"},{"nome":"b.txt","base64":"' + $a + '","pasta":"Drivers/x64"},{"nome":"leia-me.txt","base64":"' + $a + '"}]}')
[System.Windows.Forms.Clipboard]::GetFileDropList()

'6) atualizar por endereco que nao e do GitHub (deve recusar):'
Send-Pedido '{"acao":"atualizar","url":"https://exemplo.com/x.zip"}'
