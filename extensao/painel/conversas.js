// Conversas privadas entre suportes (mensagens somem 24h depois de enviadas).
const Conversas = (() => {
  const DIA = 24 * 3600 * 1000;
  const est = {
    raiz: null,
    msgs: [],                 // todas as minhas mensagens das últimas 24h
    aberta: null,             // id do suporte da conversa aberta
    arquivos: new Map(),      // fichas de arquivos da biblioteca citados nas mensagens
    figurinhas: new Map(),    // todas as figurinhas (id -> linha)
    visivel: false,           // painel aberto na tela? (a página do Sendi avisa)
  };
  let telaLista, telaConversa, cabecalho, areaMsgs, texto, seletorAnexo, painelFig;

  // ---------- lidas / não lidas (guardado só neste PC) ----------
  const chaveLidas = () => `lidas:${Banco.eu.id}`;
  const lidas = () => { try { return JSON.parse(localStorage.getItem(chaveLidas()) || '{}'); } catch { return {}; } };
  function marcarLida(id) {
    const l = lidas(); l[id] = new Date().toISOString();
    try { localStorage.setItem(chaveLidas(), JSON.stringify(l)); } catch { /* sem armazenamento */ }
  }
  function naoLidasDe(id, l = lidas()) {
    return est.msgs.filter((m) => m.de === id && m.criado_em > (l[id] || '')).length;
  }
  function atualizarContador() {
    const l = lidas();
    const total = Banco.suportes.reduce((s, x) => s + (x.id === Banco.eu.id ? 0 : naoLidasDe(x.id, l)), 0);
    const c = $('#nao-lidas');
    c.hidden = !total; c.textContent = total;
    parent.postMessage({ suporteSendi: 'naoLidas', n: total }, '*');
  }

  const outro = (m) => (m.de === Banco.eu.id ? m.para : m.de);
  const lendoAgora = () => est.visivel && abaAtual === 'conversas' && est.aberta;

  // ---------- carregar ----------
  async function carregarMensagens() {
    const desde = new Date(Date.now() - DIA).toISOString();
    const { data, error } = await sb.from('mensagens').select('*').gte('criado_em', desde).order('criado_em');
    if (error) throw error;
    est.msgs = data;
    await carregarReferencias(data);
  }

  async function carregarFigurinhas() {
    const { data } = await sb.from('figurinhas').select('*').order('criado_em');
    est.figurinhas = new Map((data || []).map((f) => [f.id, f]));
  }

  async function carregarReferencias(msgs) {
    const ids = [...new Set(msgs.map((m) => m.arquivo_id).filter((id) => id && !est.arquivos.has(id)))];
    if (ids.length) {
      const { data } = await sb.from('arquivos').select('id, nome, caminho, tamanho, area').in('id', ids);
      (data || []).forEach((a) => est.arquivos.set(a.id, a));
    }
    if (msgs.some((m) => m.figurinha_id && !est.figurinhas.has(m.figurinha_id))) await carregarFigurinhas();
  }

  // ---------- lista de conversas ----------
  function desenharLista() {
    const l = lidas();
    const outros = Banco.suportes.filter((s) => s.id !== Banco.eu.id).map((s) => {
      const doContato = est.msgs.filter((m) => outro(m) === s.id);
      return { s, ultima: doContato[doContato.length - 1], n: naoLidasDe(s.id, l) };
    }).sort((a, b) => (b.ultima?.criado_em || '').localeCompare(a.ultima?.criado_em || '') || a.s.nome.localeCompare(b.s.nome, 'pt-BR'));

    telaLista.replaceChildren(
      el('p', { class: 'dica-24h', text: '🕘 As mensagens são apagadas 24 horas depois de enviadas.' }),
      ...(outros.length ? outros.map(({ s, ultima, n }) => el('button', { class: 'contato', onclick: () => abrir(s.id) },
        el('span', { class: 'avatar', text: s.nome.slice(0, 2).toUpperCase() }),
        el('span', { class: 'contato-texto' },
          el('b', { text: s.nome }),
          el('small', { text: ultima ? resumo(ultima) : 'Sem mensagens' })),
        el('span', { class: 'contato-fim' },
          ultima ? el('small', { text: dataCurta(ultima.criado_em) }) : null,
          n ? el('span', { class: 'contador', text: n }) : null)))
        : [el('p', { class: 'vazio', text: 'Nenhum outro suporte cadastrado ainda.' })]));
    atualizarContador();
  }

  function resumo(m) {
    const eu = m.de === Banco.eu.id ? 'Você: ' : '';
    if (m.figurinha_id) return `${eu}Figurinha`;
    if (m.arquivo_id) return `${eu}📎 ${est.arquivos.get(m.arquivo_id)?.nome || 'Arquivo'}`;
    if (m.anexo_nome) return `${eu}📎 ${m.anexo_nome}`;
    return eu + (m.texto || '');
  }

  // ---------- conversa aberta ----------
  function abrir(id) {
    est.aberta = id;
    telaLista.hidden = true; telaConversa.hidden = false;
    $('.conversa-nome', cabecalho).textContent = Banco.nomeDe(id);
    painelFig.hidden = true;
    Fundos.aplicar(areaMsgs, id);
    desenharMensagens();
    marcarLida(id); atualizarContador();
    texto.focus();
  }

  function fecharConversa() {
    est.aberta = null;
    telaConversa.hidden = true; telaLista.hidden = false;
    desenharLista();
  }

  async function desenharMensagens() {
    const msgs = est.msgs.filter((m) => outro(m) === est.aberta);
    if (!msgs.length) {
      areaMsgs.replaceChildren(el('p', { class: 'vazio', text: 'Nenhuma mensagem nas últimas 24 horas.' }));
      return;
    }
    const figs = msgs.filter((m) => m.figurinha_id).map((m) => est.figurinhas.get(m.figurinha_id)?.caminho).filter(Boolean);
    const anexosImg = msgs.filter((m) => m.anexo_caminho && ehImagem(m.anexo_nome)).map((m) => m.anexo_caminho);
    const [urlsFig, urlsImg] = await Promise.all([
      figs.length ? Banco.urls('figurinhas', figs) : {},
      anexosImg.length ? Banco.urls('conversas', anexosImg) : {},
    ]);
    const embaixo = areaMsgs.scrollHeight - areaMsgs.scrollTop - areaMsgs.clientHeight < 80;
    areaMsgs.replaceChildren(...msgs.map((m) => bolha(m, urlsFig, urlsImg)));
    if (embaixo || areaMsgs.dataset.primeira !== est.aberta) areaMsgs.scrollTop = areaMsgs.scrollHeight;
    areaMsgs.dataset.primeira = est.aberta;
  }

  function bolha(m, urlsFig, urlsImg) {
    const minha = m.de === Banco.eu.id;
    const conteudo = [];
    if (m.figurinha_id) {
      const f = est.figurinhas.get(m.figurinha_id);
      const img = el('img', { class: 'figurinha', src: (f && urlsFig[f.caminho]) || '', alt: 'figurinha' });
      if (f && f.dono !== Banco.eu.id) {
        img.addEventListener('contextmenu', (e) => {
          e.preventDefault();
          menuContexto(e.clientX, e.clientY, [{ icone: '★', rotulo: 'Salvar nas minhas figurinhas', acao: () => salvarFigurinhaDeOutro(f) }]);
        });
      }
      conteudo.push(img);
    } else if (m.arquivo_id || m.anexo_caminho) {
      const a = m.arquivo_id ? est.arquivos.get(m.arquivo_id) : null;
      const info = a ? { bucket: a.area, caminho: a.caminho, nome: a.nome, tamanho: a.tamanho }
        : { bucket: 'conversas', caminho: m.anexo_caminho, nome: m.anexo_nome, tamanho: m.anexo_tamanho };
      if (!info.caminho) conteudo.push(el('i', { class: 'suave', text: 'Arquivo não está mais disponível' }));
      else {
        if (info.bucket === 'conversas' && ehImagem(info.nome) && urlsImg[info.caminho]) {
          conteudo.push(el('img', { class: 'anexo-img', src: urlsImg[info.caminho], alt: '' }));
        }
        conteudo.push(el('div', { class: 'anexo' },
          el('span', { class: 'icone-item', text: iconeArquivo(info.nome) }),
          el('span', { class: 'anexo-texto' }, el('b', { text: info.nome, title: info.nome }), el('small', { text: tamanho(info.tamanho) })),
          el('button', { title: 'Copiar para colar (Ctrl+V) no cliente', text: '⧉', onclick: () => copiarParaWindows([info]) }),
          el('button', { title: 'Baixar', text: '↓', onclick: () => Banco.baixar(info.bucket, info.caminho, info.nome).catch((e) => aviso(e.message, 'erro')) })));
      }
    }
    if (m.texto) conteudo.push(el('div', { class: 'texto', text: m.texto }));
    return el('div', { class: `msg ${minha ? 'minha' : ''} ${m.figurinha_id ? 'so-fig' : ''}` },
      ...conteudo, el('small', { class: 'hora', text: dataCurta(m.criado_em) }));
  }

  // ---------- enviar ----------
  async function inserir(dados) {
    const { error } = await sb.from('mensagens').insert({ de: Banco.eu.id, ...dados });
    if (error) throw error;
  }

  async function enviarTexto() {
    const t = texto.value.trim();
    if (!t || !est.aberta) return;
    texto.value = ''; ajustarAltura();
    try { await inserir({ para: est.aberta, texto: t }); }
    catch (e) { texto.value = t; aviso(`Mensagem não enviada: ${e.message}`, 'erro'); }
  }

  async function enviarAnexos(arquivos) {
    const para = est.aberta;
    if (!para) return;
    for (const arquivo of arquivos) {
      const t = aviso(`Enviando ${arquivo.name}…`, 'ok', 600000);
      try {
        const ext = extensao(arquivo.name);
        const caminho = `${Banco.eu.id}/${para}/${novoId()}${ext ? `.${ext}` : ''}`;
        await Banco.enviar('conversas', caminho, arquivo, (p) => { t.textContent = `Enviando ${arquivo.name}… ${Math.round(p * 100)}%`; });
        await inserir({ para, anexo_caminho: caminho, anexo_nome: arquivo.name, anexo_tamanho: arquivo.size });
      } catch (e) { aviso(e.message, 'erro', 6000); } finally { t.remove(); }
    }
  }

  async function enviarDaBiblioteca(para, arquivo) {
    est.arquivos.set(arquivo.id, { id: arquivo.id, nome: arquivo.nome, caminho: arquivo.caminho, tamanho: arquivo.tamanho, area: arquivo.area || 'arquivos' });
    await inserir({ para, arquivo_id: arquivo.id });
  }

  // ---------- figurinhas ----------
  async function desenharFigurinhas() {
    const minhas = [...est.figurinhas.values()].filter((f) => f.dono === Banco.eu.id);
    const urls = minhas.length ? await Banco.urls('figurinhas', minhas.map((f) => f.caminho)) : {};
    const entrada = el('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true, onchange: (e) => adicionarFigurinhas([...e.target.files]) });
    painelFig.replaceChildren(
      el('div', { class: 'fig-topo' }, el('b', { text: 'Minhas figurinhas' }),
        el('button', { text: '+ Adicionar', onclick: () => entrada.click() }), entrada),
      minhas.length ? el('div', { class: 'fig-grade' }, minhas.map((f) => {
        const b = el('button', { class: 'fig', title: 'Enviar', onclick: () => enviarFigurinha(f) }, el('img', { src: urls[f.caminho] || '', alt: '' }));
        b.addEventListener('contextmenu', (e) => {
          e.preventDefault();
          menuContexto(e.clientX, e.clientY, [{ icone: '🗑', rotulo: 'Remover figurinha', perigo: true, acao: () => removerFigurinha(f) }]);
        });
        return b;
      })) : el('p', { class: 'vazio', text: 'Adicione imagens para usar como figurinhas.' }));
  }

  async function adicionarFigurinhas(arquivos) {
    for (const arquivo of arquivos.filter((a) => ehImagem(a.name))) {
      try {
        const caminho = `${Banco.eu.id}/${novoId()}.${extensao(arquivo.name)}`;
        await Banco.enviar('figurinhas', caminho, arquivo);
        const { error } = await sb.from('figurinhas').insert({ dono: Banco.eu.id, caminho });
        if (error) throw error;
      } catch (e) { aviso(e.message, 'erro'); }
    }
    await carregarFigurinhas();
    desenharFigurinhas();
  }

  async function salvarFigurinhaDeOutro(f) {
    try {
      const url = (await Banco.urls('figurinhas', [f.caminho]))[f.caminho];
      const blob = await (await fetch(url)).blob();
      const ext = extensao(f.caminho) || 'png';
      await adicionarFigurinhas([new File([blob], `figurinha.${ext}`, { type: blob.type })]);
      aviso('Figurinha salva.');
    } catch (e) { aviso(e.message, 'erro'); }
  }

  async function removerFigurinha(f) {
    await sb.storage.from('figurinhas').remove([f.caminho]);
    await sb.from('figurinhas').delete().eq('id', f.id);
    est.figurinhas.delete(f.id);
    desenharFigurinhas();
  }

  async function enviarFigurinha(f) {
    if (!est.aberta) return;
    painelFig.hidden = true;
    try { await inserir({ para: est.aberta, figurinha_id: f.id }); } catch (e) { aviso(e.message, 'erro'); }
  }

  // ---------- tempo real ----------
  function ouvir() {
    sb.channel('mensagens-suporte')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'mensagens' }, async ({ new: m }) => {
        if (m.de !== Banco.eu.id && m.para !== Banco.eu.id) return;
        if (est.msgs.some((x) => x.id === m.id)) return;
        await carregarReferencias([m]);
        est.msgs.push(m);
        if (est.aberta === outro(m)) {
          desenharMensagens();
          if (lendoAgora()) marcarLida(est.aberta);
        } else if (!telaLista.hidden) desenharLista();
        atualizarContador();
        if (m.de !== Banco.eu.id && !lendoAgora()) parent.postMessage({ suporteSendi: 'novaMensagem', de: Banco.nomeDe(m.de) }, '*');
      })
      .subscribe();

    // Tira da tela o que passou de 24h.
    setInterval(() => {
      const limite = new Date(Date.now() - DIA).toISOString();
      const antes = est.msgs.length;
      est.msgs = est.msgs.filter((m) => m.criado_em >= limite);
      if (est.msgs.length !== antes) (est.aberta ? desenharMensagens() : desenharLista());
    }, 60000);
  }

  // Apaga do armazenamento os anexos que EU enviei há mais de 24h.
  async function limparMeusAnexos() {
    try {
      const limite = Date.now() - DIA;
      const { data: pastas } = await sb.storage.from('conversas').list(Banco.eu.id, { limit: 1000 });
      for (const p of pastas || []) {
        const { data: itens } = await sb.storage.from('conversas').list(`${Banco.eu.id}/${p.name}`, { limit: 1000 });
        const velhos = (itens || []).filter((i) => i.created_at && new Date(i.created_at).getTime() < limite)
          .map((i) => `${Banco.eu.id}/${p.name}/${i.name}`);
        if (velhos.length) await sb.storage.from('conversas').remove(velhos);
      }
    } catch { /* tenta de novo na próxima vez */ }
  }

  function ajustarAltura() { texto.style.height = 'auto'; texto.style.height = `${Math.min(texto.scrollHeight, 120)}px`; }

  // ---------- montar a tela ----------
  async function iniciar(raiz) {
    est.raiz = raiz;
    telaLista = el('div', { class: 'lista-conversas' });
    cabecalho = el('div', { class: 'conversa-topo' },
      el('button', { class: 'icone', text: '‹', title: 'Voltar', onclick: fecharConversa }),
      el('b', { class: 'conversa-nome' }),
      el('button', { class: 'icone botao-fundo', text: '🎨', title: 'Fundo da conversa',
        onclick: () => Fundos.escolher(est.aberta, () => Fundos.aplicar(areaMsgs, est.aberta)) }));
    areaMsgs = el('div', { class: 'mensagens' });
    painelFig = el('div', { class: 'painel-fig', hidden: true });
    seletorAnexo = el('input', { type: 'file', multiple: true, hidden: true, onchange: () => { enviarAnexos([...seletorAnexo.files]); seletorAnexo.value = ''; } });
    texto = el('textarea', { rows: '1', placeholder: 'Escreva uma mensagem' });
    const compositor = el('div', { class: 'compositor' },
      el('button', { class: 'icone', title: 'Figurinhas', text: '☺', onclick: async () => { painelFig.hidden = !painelFig.hidden; if (!painelFig.hidden) desenharFigurinhas(); } }),
      el('button', { class: 'icone', title: 'Anexar arquivo', text: '📎', onclick: () => seletorAnexo.click() }),
      texto, seletorAnexo,
      el('button', { class: 'principal enviar', title: 'Enviar (Enter)', text: '➤', onclick: enviarTexto }));
    telaConversa = el('div', { class: 'conversa', hidden: true }, cabecalho, areaMsgs, painelFig, compositor);
    raiz.append(telaLista, telaConversa);

    texto.addEventListener('input', ajustarAltura);
    texto.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); enviarTexto(); }
      if (e.key === 'Escape' && est.aberta) { e.stopPropagation(); fecharConversa(); }
    });
    // Colar arquivos/prints na conversa envia como anexo.
    texto.addEventListener('paste', (e) => {
      if (e.clipboardData.files.length) { e.preventDefault(); enviarAnexos([...e.clipboardData.files]); }
    });
    telaConversa.addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); });
    telaConversa.addEventListener('drop', (e) => {
      if (!e.dataTransfer.files.length) return;
      e.preventDefault(); enviarAnexos([...e.dataTransfer.files]);
    });

    window.addEventListener('message', (e) => {
      if (e.source !== parent || e.data?.suporteSendi !== 'visivel') return;
      est.visivel = !!e.data.valor;
      if (lendoAgora()) { marcarLida(est.aberta); atualizarContador(); }
    });

    await Promise.all([carregarFigurinhas(), carregarMensagens(), Fundos.carregar()]);
    desenharLista();
    ouvir();
    limparMeusAnexos();
  }

  return {
    iniciar,
    enviarDaBiblioteca,
    aoMostrar() {
      if (est.aberta) { marcarLida(est.aberta); atualizarContador(); texto.focus(); } else desenharLista();
    },
  };
})();
