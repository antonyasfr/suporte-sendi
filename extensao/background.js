// Funciona em Chrome, Edge, Brave, Opera/Opera GX, Vivaldi e Firefox.
const api = globalThis.browser ?? globalThis.chrome;
const SENDI = 'https://*.sendi.chat/*';

async function alternarPainel(tab) {
  if (!tab?.id) return;
  try {
    await api.tabs.sendMessage(tab.id, { tipo: 'alternar-painel' });
  } catch {
    // Aba que não é do Sendi: abre o Sendi.
    api.tabs.create({ url: 'https://suportevuca.sendi.chat/chat' });
  }
}

api.action.onClicked.addListener(alternarPainel);

api.commands.onCommand.addListener(async (comando) => {
  if (comando !== 'alternar-painel') return;
  const [tab] = await api.tabs.query({ active: true, currentWindow: true });
  alternarPainel(tab);
});

// Depois de instalar ou atualizar, coloca o botão de novo nas abas do Sendi já abertas
// (sem precisar recarregar a página e perder o que estava digitado).
api.runtime.onInstalled.addListener(async () => {
  const abas = await api.tabs.query({ url: SENDI });
  for (const aba of abas) {
    api.scripting.executeScript({ target: { tabId: aba.id }, files: ['content.js'] }).catch(() => {});
  }
});
