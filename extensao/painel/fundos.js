// Fundo personalizado das conversas: um geral para todas e, se quiser, um diferente por pessoa.
// Fica salvo na conta do suporte (vale em qualquer PC) e só ele vê.
const Fundos = (() => {
  const CORES = ['#e9e4dc', '#dbe8d4', '#d6e4f0', '#efdfe8', '#f3ead2', '#e4e0f2', '#1f2c34', '#2b2438', '#10231d', '#3a2a1e'];
  let prefs = {};          // { padrao: fundo, <idContato>: fundo }
  let disponivel = true;   // falso se a atualizacao-002.sql ainda não foi rodada

  async function carregar() {
    const { data, error } = await sb.from('preferencias').select('fundos').eq('id', Banco.eu.id).maybeSingle();
    if (error) { disponivel = false; return; }
    prefs = data?.fundos || {};
  }

  const de = (contatoId) => prefs[contatoId] || prefs.padrao || null;

  async function aplicar(elem, contatoId) {
    const f = de(contatoId);
    elem.style.background = '';
    elem.classList.toggle('com-fundo', !!f);
    if (!f) return;
    if (f.tipo === 'cor') elem.style.background = f.valor;
    if (f.tipo === 'imagem') {
      const url = (await Banco.urls('fundos', [f.caminho]))[f.caminho];
      if (url) elem.style.background = `center / cover no-repeat url("${url}")`;
    }
  }

  async function salvar(novas) {
    const { error } = await sb.from('preferencias').upsert({ id: Banco.eu.id, fundos: novas });
    if (error) throw error;
    prefs = novas;
    limparImagensSemUso();
  }

  // Apaga do armazenamento as imagens de fundo que não estão mais em uso.
  async function limparImagensSemUso() {
    try {
      const usadas = new Set(Object.values(prefs).filter((f) => f?.tipo === 'imagem').map((f) => f.caminho));
      const { data } = await sb.storage.from('fundos').list(Banco.eu.id, { limit: 100 });
      const sobras = (data || []).map((i) => `${Banco.eu.id}/${i.name}`).filter((c) => !usadas.has(c));
      if (sobras.length) await sb.storage.from('fundos').remove(sobras);
    } catch { /* tenta de novo na próxima troca */ }
  }

  // Diminui a imagem (máx. 1920 px, JPG) para ocupar pouco espaço e carregar rápido.
  async function reduzir(arquivo) {
    const img = await createImageBitmap(arquivo);
    const escala = Math.min(1, 1920 / Math.max(img.width, img.height));
    const c = new OffscreenCanvas(Math.round(img.width * escala), Math.round(img.height * escala));
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const blob = await c.convertToBlob({ type: 'image/jpeg', quality: 0.85 });
    return new File([blob], 'fundo.jpg', { type: 'image/jpeg' });
  }

  // Janela para escolher o fundo. aoMudar() é chamado depois de cada troca.
  function escolher(contatoId, aoMudar) {
    if (!disponivel) {
      return aviso('Falta rodar a atualizacao-002.sql no Supabase para usar fundos.', 'erro', 6000);
    }
    let alvo = prefs[contatoId] ? contatoId : 'padrao';
    const nome = Banco.nomeDe(contatoId);
    const fundo = el('div', { class: 'dialogo-fundo' });
    const corpo = el('div', { class: 'dialogo dialogo-fundos' });
    const seletor = el('input', { type: 'file', accept: 'image/*', hidden: true });

    function fechar() { fundo.remove(); document.removeEventListener('keydown', tecla, true); }
    function tecla(e) { if (e.key === 'Escape') { e.stopPropagation(); fechar(); } }

    async function trocar(novoFundo) {
      const novas = { ...prefs };
      if (novoFundo) novas[alvo] = novoFundo; else delete novas[alvo];
      try { await salvar(novas); await aoMudar(); desenhar(); }
      catch (e) { aviso(`Não foi possível salvar o fundo: ${e.message}`, 'erro'); }
    }

    seletor.addEventListener('change', async () => {
      const arquivo = seletor.files[0];
      seletor.value = '';
      if (!arquivo || !ehImagem(arquivo.name)) return;
      const t = aviso('Enviando imagem…', 'ok', 60000);
      try {
        const caminho = `${Banco.eu.id}/${novoId()}.jpg`;
        await Banco.enviar('fundos', caminho, await reduzir(arquivo));
        await trocar({ tipo: 'imagem', caminho });
      } catch (e) { aviso(e.message, 'erro'); } finally { t.remove(); }
    });

    async function desenhar() {
      const atual = prefs[alvo] || null;
      const igual = (f) => JSON.stringify(f || null) === JSON.stringify(atual);
      const imagemAtual = atual?.tipo === 'imagem' ? (await Banco.urls('fundos', [atual.caminho]))[atual.caminho] : null;

      const opcao = (rotulo, valor) => el('label', { class: 'opcao-alvo' },
        el('input', { type: 'radio', name: 'alvo', checked: alvo === valor, onchange: () => { alvo = valor; desenhar(); } }), rotulo);

      corpo.replaceChildren(
        el('h3', { text: 'Fundo da conversa' }),
        el('div', { class: 'alvos' },
          opcao('Todas as conversas', 'padrao'),
          opcao(`Só a conversa com ${nome}`, contatoId)),
        el('div', { class: 'grade-fundos' },
          el('button', { class: `tile-fundo sem ${igual(null) ? 'sel' : ''}`, title: alvo === 'padrao' ? 'Sem fundo' : 'Usar o fundo geral', onclick: () => trocar(null) },
            alvo === 'padrao' ? 'Nenhum' : 'Geral'),
          ...CORES.map((cor) => el('button', {
            class: `tile-fundo ${igual({ tipo: 'cor', valor: cor }) ? 'sel' : ''}`, title: cor,
            style: `background:${cor}`, onclick: () => trocar({ tipo: 'cor', valor: cor }),
          })),
          imagemAtual ? el('button', { class: 'tile-fundo sel', title: 'Imagem atual', style: `background: center / cover url("${imagemAtual}")` }) : null,
          el('button', { class: 'tile-fundo imagem', title: 'Escolher uma imagem do computador', onclick: () => seletor.click() }, '+ Imagem')),
        el('p', { text: alvo === 'padrao'
          ? 'Vale para todas as conversas que não têm um fundo próprio.'
          : `Só para ${nome}. "Geral" volta a usar o fundo de todas as conversas.` }),
        seletor,
        el('div', { class: 'dialogo-botoes' }, el('button', { class: 'principal', text: 'Pronto', onclick: fechar })));
    }

    fundo.append(corpo);
    fundo.addEventListener('mousedown', (e) => { if (e.target === fundo) fechar(); });
    document.body.append(fundo);
    document.addEventListener('keydown', tecla, true);
    desenhar();
  }

  return { carregar, aplicar, escolher };
})();
