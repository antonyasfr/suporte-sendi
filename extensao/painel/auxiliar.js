// Conversa com o programa auxiliar instalado no Windows (Native Messaging).
// Ele é quem coloca os arquivos na área de transferência, para o Ctrl+V funcionar no AnyDesk.
const Auxiliar = (() => {
  const NOME = 'com.vuca.suporte_sendi';

  function enviarBruto(mensagem) {
    if (globalThis.browser) return browser.runtime.sendNativeMessage(NOME, mensagem); // Firefox
    return new Promise((resolve, reject) => {
      chrome.runtime.sendNativeMessage(NOME, mensagem, (resposta) => {
        if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
        else resolve(resposta);
      });
    });
  }

  function enviar(mensagem) {
    return enviarBruto(mensagem).then((resposta) => {
      if (!resposta?.ok) throw new Error(resposta?.erro || 'Resposta inválida do auxiliar');
      return resposta;
    });
  }

  return {
    verificar: () => enviar({ acao: 'ping' }),
    // arquivos: [{ nome, url }] ou [{ nome, base64 }]
    copiarArquivos: (arquivos) => enviar({ acao: 'copiar', arquivos }),
    atualizar: (url) => enviar({ acao: 'atualizar', url }),
  };
})();
