# Suporte Sendi

Extensão para os suportes usarem dentro do Sendi (`suportevuca.sendi.chat`): conversas, arquivos e fotos.

Funciona em Chrome, Edge, Brave, Opera, Opera GX e Vivaldi (Windows). Firefox: ver observação no fim.

## Pastas

| Pasta | O que é |
|---|---|
| `extensao/` | A extensão do navegador (painel lateral dentro do Sendi) |
| `auxiliar/` | Programa do Windows que faz o Ctrl+C de arquivos funcionar e instala as atualizações |
| `supabase/` | Banco de dados: estrutura (`esquema.sql`), atualizações e passo a passo |
| `ferramentas/` | Scripts de desenvolvimento (empacotar versão, testar o auxiliar, gerar chave) |

`chave-privada-NAO-COMPARTILHAR.xml` mantém o ID da extensão. Guarde e não publique (já está no `.gitignore`).

## Usar

- Abrir/fechar: botão **SUP** no canto do Sendi, ícone da extensão ou **Alt+Shift+S**. **Esc** fecha.
- **Arquivos / Fotos:** arraste arquivos ou pastas do Windows para enviar, ou Ctrl+V dentro da lista. Botão direito abre o menu (abrir, copiar, baixar, enviar a um suporte, renomear, mover, apagar). Arraste itens em cima de uma pasta para mover.
- Atalhos na lista: **Ctrl+C** copiar, **Del** apagar, **F2** renomear, **Enter** abrir, **Backspace** voltar, **Ctrl+A** selecionar tudo.
- **Apagar** manda para *Arquivos antigos* (dá para restaurar). Lá dentro: apagar de vez os selecionados ou tudo.
- **Zip:** abrir um zip mostra o que tem dentro; dá para baixar ou copiar só um item ou pasta de dentro.
- **Conversas:** Enter envia, Shift+Enter quebra linha, 📎 ou arrastar/colar envia arquivo, ☺ figurinhas (botão direito numa figurinha recebida salva nas suas).

## Instalar (suportes)

1. Baixe `suporte-sendi.zip` da página de Releases do GitHub e extraia.
2. Dê dois cliques em `instalar.bat`. Ele instala o auxiliar e copia a extensão para `%LOCALAPPDATA%\SuporteSendi\extensao` (o caminho fica copiado).
3. Na página de extensões do navegador, ative o **Modo do desenvolvedor**, clique em **Carregar sem compactação** e cole o caminho.
   - Opera / GX: `opera://extensions` · Chrome: `chrome://extensions` · Edge: `edge://extensions` · Brave: `brave://extensions`
4. Feche e abra o navegador e entre no Sendi.

Depois disso, quando sair versão nova, aparece **Nova atualização** no painel. Um clique em **Atualizar** resolve.

## Publicar uma versão nova (você)

1. Aumente `"version"` em `extensao/manifest.json` (ex.: 0.2.0 → 0.2.1).
2. `powershell -File ferramentas\empacotar.ps1 -Notas "o que mudou"`
3. No GitHub, crie uma Release com a tag `v<versão>` e anexe `dist\suporte-sendi.zip`.
4. Envie o `versao.json` atualizado para o repositório. Em até 30 minutos os painéis mostram o aviso.

## Desenvolvimento

- Recompilar o auxiliar: `auxiliar\compilar.bat`
- Testar o auxiliar sem navegador: `powershell -STA -File ferramentas\testar-auxiliar.ps1`
- A cópia carregada direto desta pasta (pelo VS Code) não se atualiza sozinha; ela já é a mais nova.

## Firefox

O Firefox só mantém extensões assinadas pela Mozilla. Para ele, será preciso enviar a extensão para assinatura (gratuito) no addons.mozilla.org. Fica para depois.
