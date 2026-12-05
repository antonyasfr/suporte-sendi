// Coloca o botão flutuante e o painel lateral dentro da página do Sendi.
(() => {
  const api = globalThis.browser ?? globalThis.chrome;
  const LARGURA = 440;

  // Depois de uma atualização, tira o painel da versão antiga.
  document.getElementById('suporte-sendi-raiz')?.remove();

  const host = document.createElement('div');
  host.id = 'suporte-sendi-raiz';
  const sombra = host.attachShadow({ mode: 'closed' });
  sombra.innerHTML = `
    <style>
      :host { all: initial; }
      .painel {
        position: fixed; top: 0; right: 0; height: 100vh; width: ${LARGURA}px; max-width: 100vw;
        transform: translateX(100%); transition: transform .18s ease-out; visibility: hidden;
        z-index: 2147483646; box-shadow: -4px 0 24px rgba(0,0,0,.18);
        background: #fff; border-left: 1px solid #e3e3e3;
      }
      .painel.aberto { transform: translateX(0); visibility: visible; }
      iframe { width: 100%; height: 100%; border: 0; display: block; }
      .botao {
        position: fixed; right: 18px; bottom: 88px; width: 48px; height: 48px;
        border-radius: 50%; border: 0; cursor: pointer; z-index: 2147483647;
        background: #0f3d8c; color: #fff; font: 600 13px system-ui, sans-serif;
        box-shadow: 0 4px 14px rgba(0,0,0,.25); transition: right .18s ease-out;
      }
      .botao.aberto { right: ${LARGURA + 18}px; }
      .contador {
        position: absolute; top: -4px; right: -4px; min-width: 20px; height: 20px; padding: 0 5px;
        border-radius: 10px; background: #d92d20; color: #fff; font: 600 11px/20px system-ui, sans-serif;
        box-sizing: border-box; text-align: center;
      }
      .contador[hidden] { display: none; }
      .balao {
        position: fixed; right: 76px; bottom: 96px; z-index: 2147483647; max-width: 260px;
        background: #1d1d1f; color: #fff; font: 13px/1.4 system-ui, sans-serif;
        padding: 8px 12px; border-radius: 10px; box-shadow: 0 4px 14px rgba(0,0,0,.25); cursor: pointer;
      }
      .balao[hidden] { display: none; }
    </style>
    <div class="painel"></div>
    <div class="balao" hidden></div>
    <button class="botao" title="SendiJunior (Alt+Shift+S)">SUP<span class="contador" hidden></span></button>
  `;

  const painel = sombra.querySelector('.painel');
  const botao = sombra.querySelector('.botao');
  const contador = sombra.querySelector('.contador');
  const balao = sombra.querySelector('.balao');
  let iframe = null;
  let timerBalao;

  const aberto = () => painel.classList.contains('aberto');

  function avisarVisibilidade() {
    iframe?.contentWindow?.postMessage({ suporteSendi: 'visivel', valor: aberto() }, '*');
  }

  function criarIframe() {
    if (iframe) return;
    iframe = document.createElement('iframe');
    iframe.src = api.runtime.getURL('painel/painel.html');
    iframe.allow = 'clipboard-read; clipboard-write';
    iframe.addEventListener('load', avisarVisibilidade);
    painel.appendChild(iframe);
  }
  // Carrega o painel escondido alguns segundos depois do Sendi, para as mensagens
  // chegarem mesmo com ele fechado e para abrir na hora quando clicar.
  setTimeout(criarIframe, 3000);

  function alternar(forcar) {
    const abrir = forcar ?? !aberto();
    if (abrir) criarIframe();
    painel.classList.toggle('aberto', abrir);
    botao.classList.toggle('aberto', abrir);
    if (abrir) { balao.hidden = true; iframe.focus(); }
    avisarVisibilidade();
  }

  botao.addEventListener('click', () => alternar());
  balao.addEventListener('click', () => alternar(true));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && aberto()) alternar(false);
  });
  window.addEventListener('message', (e) => {
    if (!iframe || e.source !== iframe.contentWindow) return;
    const d = e.data || {};
    if (d.suporteSendi === 'fechar') alternar(false);
    if (d.suporteSendi === 'naoLidas') { contador.hidden = !d.n; contador.textContent = d.n > 99 ? '99+' : d.n; }
    if (d.suporteSendi === 'novaMensagem' && !aberto()) {
      balao.textContent = `Nova mensagem de ${d.de}`;
      balao.hidden = false;
      clearTimeout(timerBalao);
      timerBalao = setTimeout(() => { balao.hidden = true; }, 6000);
    }
  });
  api.runtime.onMessage.addListener((msg) => {
    if (msg?.tipo === 'alternar-painel') alternar();
  });

  document.documentElement.appendChild(host);
})();
