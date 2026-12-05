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
        --direita: 18px; --topo: 22vh;
        position: fixed; right: var(--direita); top: var(--topo); width: 46px; height: 46px;
        border-radius: 50%; border: 0; cursor: grab; z-index: 2147483647; touch-action: none;
        background: #0f3d8c; color: #fff; font: 600 13px system-ui, sans-serif;
        box-shadow: 0 4px 14px rgba(0,0,0,.25); transition: right .18s ease-out;
      }
      .botao.aberto { right: calc(var(--direita) + ${LARGURA}px); }
      .botao.arrastando { transition: none; cursor: grabbing; opacity: .85; }
      .contador {
        position: absolute; top: -4px; right: -4px; min-width: 20px; height: 20px; padding: 0 5px;
        border-radius: 10px; background: #d92d20; color: #fff; font: 600 11px/20px system-ui, sans-serif;
        box-sizing: border-box; text-align: center;
      }
      .contador[hidden] { display: none; }
      .balao {
        position: fixed; z-index: 2147483647; max-width: 260px; transform: translateY(-50%);
        background: #1d1d1f; color: #fff; font: 13px/1.4 system-ui, sans-serif;
        padding: 8px 12px; border-radius: 10px; box-shadow: 0 4px 14px rgba(0,0,0,.25); cursor: pointer;
      }
      .balao[hidden] { display: none; }
    </style>
    <div class="painel"></div>
    <div class="balao" hidden></div>
    <button class="botao" title="SendiJunior (Alt+Shift+S) · arraste para mudar de lugar">SUP<span class="contador" hidden></span></button>
  `;

  const painel = sombra.querySelector('.painel');
  const botao = sombra.querySelector('.botao');
  const contador = sombra.querySelector('.contador');
  const balao = sombra.querySelector('.balao');
  let iframe = null;
  let timerBalao;

  // ---------- botão arrastável (a posição fica salva) ----------
  const TAM = 46;
  let pos = null; // { direita, topo } em px

  function aplicarPosicao() {
    if (!pos) return;
    const direita = Math.min(Math.max(pos.direita, 0), innerWidth - TAM);
    const topo = Math.min(Math.max(pos.topo, 0), innerHeight - TAM);
    botao.style.setProperty('--direita', `${direita}px`);
    botao.style.setProperty('--topo', `${topo}px`);
  }
  function posicionarBalao() {
    const r = botao.getBoundingClientRect();
    balao.style.top = `${r.top + r.height / 2}px`;
    balao.style.right = `${innerWidth - r.left + 10}px`;
  }
  api.storage.local.get('posicaoBotao').then((r) => { pos = r.posicaoBotao || null; aplicarPosicao(); }).catch(() => {});
  addEventListener('resize', aplicarPosicao);

  let arraste = null, arrastou = false;
  botao.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    const r = botao.getBoundingClientRect();
    arraste = { x: e.clientX, y: e.clientY, direita: innerWidth - r.right, topo: r.top, aberto: aberto() };
    arrastou = false;
    botao.setPointerCapture(e.pointerId);
  });
  botao.addEventListener('pointermove', (e) => {
    if (!arraste) return;
    const dx = e.clientX - arraste.x, dy = e.clientY - arraste.y;
    if (!arrastou && Math.hypot(dx, dy) < 5) return;
    arrastou = true;
    botao.classList.add('arrastando');
    // Com o painel aberto, a distância do painel é descontada.
    pos = { direita: arraste.direita - dx - (arraste.aberto ? LARGURA : 0), topo: arraste.topo + dy };
    aplicarPosicao();
  });
  botao.addEventListener('pointerup', () => {
    if (!arraste) return;
    arraste = null;
    botao.classList.remove('arrastando');
    if (arrastou) api.storage.local.set({ posicaoBotao: pos }).catch(() => {});
  });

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

  botao.addEventListener('click', (e) => {
    if (arrastou) { arrastou = false; e.preventDefault(); return; } // foi arraste, não clique
    alternar();
  });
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
      posicionarBalao();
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
