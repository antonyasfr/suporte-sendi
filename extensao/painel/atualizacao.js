// Procura versão nova no GitHub e atualiza com um clique.
const Atualizacao = (() => {
  const api = globalThis.browser ?? globalThis.chrome;
  const atual = api.runtime.getManifest().version;
  let info = null;

  const maior = (a, b) => {
    const pa = a.split('.').map(Number), pb = b.split('.').map(Number);
    for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0);
    return false;
  };

  // Só a extensão instalada pelo instalador se atualiza sozinha (a do VS Code não).
  async function instalada() {
    try { return (await fetch(api.runtime.getURL('instalacao.json'))).ok; } catch { return false; }
  }

  async function verificar() {
    if (!CONFIG.REPOSITORIO || CONFIG.REPOSITORIO.startsWith('COLE_AQUI')) return;
    try {
      const r = await fetch(`https://raw.githubusercontent.com/${CONFIG.REPOSITORIO}/main/versao.json?t=${Date.now()}`, { cache: 'no-store' });
      if (!r.ok) return;
      info = await r.json();
      if (!maior(info.versao, atual)) return;
      $('#atualizacao-versao').textContent = `v${info.versao}${info.notas ? ` · ${info.notas}` : ''}`;
      $('#atualizacao').hidden = false;
    } catch { /* sem internet: tenta depois */ }
  }

  $('#atualizar').addEventListener('click', async () => {
    const botao = $('#atualizar');
    if (!await instalada()) {
      return aviso('Esta cópia está rodando pela pasta de desenvolvimento. Atualize pelo VS Code.', 'erro', 6000);
    }
    botao.disabled = true; botao.textContent = 'Atualizando…';
    try {
      await Auxiliar.atualizar(info.zip);
      aviso('Atualizado. Recarregando…');
      setTimeout(() => api.runtime.reload(), 800);
    } catch (e) {
      botao.disabled = false; botao.textContent = 'Atualizar';
      aviso(`Não foi possível atualizar: ${e.message}`, 'erro', 8000);
    }
  });

  setInterval(verificar, 30 * 60 * 1000);
  return { verificar };
})();
