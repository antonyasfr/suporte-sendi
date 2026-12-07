// Funções pequenas usadas em todo o painel.
const $ = (s, raiz = document) => raiz.querySelector(s);
const $$ = (s, raiz = document) => [...raiz.querySelectorAll(s)];

// Cria elementos sem usar innerHTML (nomes de arquivos nunca viram HTML).
function el(tag, props = {}, ...filhos) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'dataset') Object.assign(e.dataset, v);
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'text') e.textContent = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const f of filhos.flat()) if (f != null && f !== false) e.append(f instanceof Node ? f : String(f));
  return e;
}

function tamanho(b) {
  if (b == null) return '';
  if (b >= 1073741824) return `${(b / 1073741824).toFixed(1)} GB`;
  if (b >= 1048576) return `${(b / 1048576).toFixed(1)} MB`;
  return `${Math.max(1, Math.ceil(b / 1024))} KB`;
}

function dataCurta(iso) {
  const d = new Date(iso), hoje = new Date();
  const hora = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  if (d.toDateString() === hoje.toDateString()) return hora;
  return `${d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit' })} ${hora}`;
}

function extensao(nome) {
  const m = /\.([a-z0-9]{1,8})$/i.exec(nome || '');
  return m ? m[1].toLowerCase() : '';
}

const EXT_IMAGEM = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp'];
const ehImagem = (nome) => EXT_IMAGEM.includes(extensao(nome));
const ehZip = (nome) => extensao(nome) === 'zip';

function iconeArquivo(nome) {
  const e = extensao(nome);
  if (e === 'zip' || e === 'rar' || e === '7z') return '🗜️';
  if (e === 'exe' || e === 'msi') return '⚙️';
  if (EXT_IMAGEM.includes(e)) return '🖼️';
  if (e === 'pdf') return '📕';
  if (['html', 'htm', 'mht', 'mhtml'].includes(e)) return '🌐';
  if (['txt', 'log', 'ini', 'cfg', 'json', 'xml'].includes(e)) return '📄';
  return '📄';
}

function novoId() { return crypto.randomUUID(); }

function paraBase64(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] || '');
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

// Avisos rápidos no rodapé do painel.
function aviso(texto, tipo = 'ok', ms = 3500) {
  const t = el('div', { class: `aviso ${tipo}`, text: texto });
  $('#avisos').append(t);
  setTimeout(() => t.remove(), ms);
  return t;
}

// Janelas de diálogo do próprio painel.
// acoes: [{ texto, valor, tipo: 'principal' | 'perigo' }]. O botão com valor true confirma
// (devolve o texto digitado ou a opção escolhida). Atalho: botoes = ['Texto do OK', perigo?].
function dialogo({ titulo, texto, campo, valor = '', opcoes, botoes, acoes }) {
  return new Promise((resolve) => {
    const fundo = el('div', { class: 'dialogo-fundo' });
    const input = campo ? el('input', { type: 'text', value: valor, placeholder: campo }) : null;
    let escolhido = null;
    const lista = opcoes ? el('div', { class: 'dialogo-lista' }, opcoes.map((o) =>
      el('button', { class: 'item-lista', onclick: (e) => {
        $$('.item-lista', fundo).forEach((b) => b.classList.remove('ativa'));
        e.currentTarget.classList.add('ativa'); escolhido = o.valor;
      }, ondblclick: () => fechar(o.valor) }, o.rotulo))) : null;

    function fechar(v) { fundo.remove(); document.removeEventListener('keydown', tecla, true); resolve(v); }
    function confirmar() {
      if (input) return fechar(input.value.trim() || null);
      if (opcoes) return fechar(escolhido);
      fechar(true);
    }
    function tecla(e) {
      if (e.key === 'Escape') { e.stopPropagation(); fechar(null); }
      if (e.key === 'Enter' && (input || !opcoes)) { e.preventDefault(); confirmar(); }
    }

    const [txtOk = 'Confirmar', perigo = false] = botoes || [];
    const lista_acoes = acoes || [
      { texto: 'Cancelar', valor: null },
      { texto: txtOk, valor: true, tipo: perigo ? 'perigo' : 'principal' },
    ];
    fundo.append(el('div', { class: 'dialogo' },
      el('h3', { text: titulo }),
      texto ? el('p', { text: texto }) : null,
      input, lista,
      el('div', { class: 'dialogo-botoes' }, lista_acoes.map((a) => el('button', {
        class: a.tipo || '', text: a.texto,
        onclick: () => (a.valor === true ? confirmar() : fechar(a.valor)),
      })))));
    document.body.append(fundo);
    document.addEventListener('keydown', tecla, true);
    (input || $('.principal, .perigo', fundo)).focus();
    if (input) input.select();
  });
}

// Menu do botão direito.
function menuContexto(x, y, itens) {
  fecharMenu();
  const m = el('div', { class: 'menu', id: 'menu-contexto' }, itens.filter(Boolean).map((i) =>
    i === '-' ? el('hr') : el('button', { class: i.perigo ? 'perigo' : '', onclick: () => { fecharMenu(); i.acao(); } },
      el('span', { class: 'menu-icone', text: i.icone || '' }), i.rotulo, i.atalho ? el('kbd', { text: i.atalho }) : null)));
  document.body.append(m);
  const r = m.getBoundingClientRect();
  m.style.left = `${Math.min(x, innerWidth - r.width - 6)}px`;
  m.style.top = `${Math.min(y, innerHeight - r.height - 6)}px`;
}
function fecharMenu() { $('#menu-contexto')?.remove(); }
document.addEventListener('mousedown', (e) => { if (!e.target.closest('#menu-contexto')) fecharMenu(); });
window.addEventListener('blur', fecharMenu);
