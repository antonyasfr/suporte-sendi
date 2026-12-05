$NOME = 'com.vuca.suporte_sendi'
foreach ($c in 'Google\Chrome','Chromium','Microsoft\Edge','BraveSoftware\Brave-Browser','Vivaldi','Opera Software','Mozilla') {
    Remove-Item "HKCU:\Software\$c\NativeMessagingHosts\$NOME" -Force -ErrorAction SilentlyContinue
}
Remove-Item (Join-Path $env:LOCALAPPDATA 'SuporteSendi') -Recurse -Force -ErrorAction SilentlyContinue
Write-Host 'Auxiliar removido.'
