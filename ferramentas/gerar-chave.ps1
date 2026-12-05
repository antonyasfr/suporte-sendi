# Gera a chave da extensao para que o ID dela seja SEMPRE o mesmo em qualquer PC.
# O programa auxiliar so aceita conversar com a extensao que tiver esse ID.
# Rode apenas UMA vez. Se rodar de novo, o ID muda e e preciso reinstalar o auxiliar.

$ErrorActionPreference = 'Stop'
$raiz = Split-Path $PSScriptRoot -Parent

function Get-DerLength([int]$n) {
    if ($n -lt 128) { return ,([byte]$n) }
    $b = [System.Collections.Generic.List[byte]]::new()
    while ($n -gt 0) { $b.Insert(0, [byte]($n -band 0xFF)); $n = $n -shr 8 }
    return ,([byte[]](@([byte](0x80 + $b.Count)) + $b.ToArray()))
}
function New-Der([byte]$tag, [byte[]]$conteudo) {
    return ,([byte[]](@($tag) + (Get-DerLength $conteudo.Length) + $conteudo))
}
function New-DerInteger([byte[]]$v) {
    if ($v[0] -band 0x80) { $v = [byte[]](@([byte]0) + $v) }
    return New-Der 0x02 $v
}

$rsa = New-Object System.Security.Cryptography.RSACryptoServiceProvider 2048
$p = $rsa.ExportParameters($false)

$rsaPub = New-Der 0x30 ([byte[]]((New-DerInteger $p.Modulus) + (New-DerInteger $p.Exponent)))
$algo   = [byte[]](0x30,0x0D,0x06,0x09,0x2A,0x86,0x48,0x86,0xF7,0x0D,0x01,0x01,0x01,0x05,0x00)
$bits   = New-Der 0x03 ([byte[]](@([byte]0) + $rsaPub))
$spki   = New-Der 0x30 ([byte[]]($algo + $bits))

$chavePublica = [Convert]::ToBase64String($spki)
$hash = [System.Security.Cryptography.SHA256]::Create().ComputeHash($spki)
$id = -join ($hash[0..15] | ForEach-Object { '{0:x2}' -f $_ } | ForEach-Object { $_.ToCharArray() } | ForEach-Object { [char]([int][char]'a' + [Convert]::ToInt32([string]$_, 16)) })

# Chave privada: guardar, nunca distribuir junto com a extensao.
$rsa.ToXmlString($true) | Out-File -Encoding utf8 (Join-Path $raiz 'chave-privada-NAO-COMPARTILHAR.xml')
@{ chave = $chavePublica; id = $id } | ConvertTo-Json | Out-File -Encoding utf8 (Join-Path $raiz 'ferramentas\id-extensao.json')

"ID da extensao: $id"
"Chave publica salva em ferramentas\id-extensao.json"
