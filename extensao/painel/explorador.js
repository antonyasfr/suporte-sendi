// Explorador de arquivos (usado pelas abas Arquivos e Fotos).
function criarExplorador(raiz, area) {
  const bucket = area;
  const fotos = area === 'fotos';
  const nomeRaiz = fotos ? 'Fotos' : 'Arquivos';

  const est = {
    modo: 'pasta',          // pasta | busca | antigos | zip
    pastaId: null,
    pastas: new Map(),      // todas as pastas da área (inclusive apagadas)
    itens: [],              // o que está na tela
    sel: new Set(),         // chaves selecionadas
    ultimo: null,           // para Shift+clique
    busca: '',
    zip: null,              // { arquivo, entradas, dentro: 'pasta/interna/' }
    carregado: false,
  };

  // ---------- estrutura da tela ----------
  const trilha = el('div', { class: 'trilha' });
  const busca = el('input', { type: 'search', class: 'busca', placeholder: `Pesquisar em ${nomeRaiz.toLowerCase()}` });
  const seletor = el('input', { type: 'file', multiple: true, hidden: true, accept: fotos ? 'image/*' : null });
  const btNovaPasta = el('button', { text: fotos ? '+ Sessão' : '+ Pasta', title: 'Criar pasta aqui' });
  const btEnviar = el('button', { text: '↑ Enviar', title: 'Enviar arquivos (ou arraste, ou Ctrl+V)' });
  const btAntigos = el('button', { text: fotos ? '🕘 Fotos antigas' : '🕘 Arquivos antigos' });
  const acoesAntigos = el('div', { class: 'acoes-antigos', hidden: true });
  const lista = el('div', { class: fotos ? 'lista grade' : 'lista', tabindex: '0' });
  const progresso = el('div', { class: 'progresso' });
  const rodape = el('div', { class: 'rodape-sel', hidden: true });
  const soltar = el('div', { class: 'soltar', hidden: true, text: 'Solte para enviar para esta pasta' });

  raiz.append(
    el('div', { class: 'barra' }, trilha),
    el('div', { class: 'barra' }, busca, btNovaPasta, btEnviar, btAntigos, seletor),
    acoesAntigos, lista, progresso, rodape, soltar);

  // ---------- carregar dados ----------
  async function carregarPastas() {
    const { data, error } = await sb.from('pastas').select('id, nome, pai_id, apagado_em').eq('area', area);
    if (error) throw error;
    est.pastas = new Map(data.map((p) => [p.id, p]));
  }

  const ativas = () => [...est.pastas.values()].filter((p) => !p.apagado_em);
  const ordenar = (a, b) => a.nome.localeCompare(b.nome, 'pt-BR', { numeric: true, sensitivity: 'base' });

  function caminhoDe(pastaId) {
    const partes = [];
    for (let p = est.pastas.get(pastaId); p; p = est.pastas.get(p.pai_id)) partes.unshift(p);
    return partes;
  }

  function descendentes(pastaId, incluirApagadas = false) {
    const ids = [pastaId];
    for (let i = 0; i < ids.length; i++) {
      for (const p of est.pastas.values()) {
        if (p.pai_id === ids[i] && (incluirApagadas || !p.apagado_em)) ids.push(p.id);
      }
    }
    return ids;
  }

  const CAMPOS = 'id, area, nome, caminho, tamanho, mime:tipo, pasta_id, enviado_por, criado_em, apagado_em, apagado_por';

  async function carregar() {
    lista.classList.add('carregando-lista');
    try {
      await carregarPastas();
      if (est.modo === 'pasta') {
        let q = sb.from('arquivos').select(CAMPOS).eq('area', area).is('apagado_em', null);
        q = est.pastaId ? q.eq('pasta_id', est.pastaId) : q.is('pasta_id', null);
        const { data, error } = await q;
        if (error) throw error;
        est.itens = [
          ...ativas().filter((p) => p.pai_id === est.pastaId).sort(ordenar).map((p) => ({ ...p, tipo: 'pasta' })),
          ...data.sort(ordenar).map((a) => ({ ...a, tipo: 'arquivo' })),
        ];
      } else if (est.modo === 'busca') {
        const termo = `%${est.busca.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
        const { data, error } = await sb.from('arquivos').select(CAMPOS)
          .eq('area', area).is('apagado_em', null).ilike('nome', termo).order('nome').limit(300);
        if (error) throw error;
        const t = est.busca.toLowerCase();
        est.itens = [
          ...ativas().filter((p) => p.nome.toLowerCase().includes(t)).sort(ordenar).map((p) => ({ ...p, tipo: 'pasta' })),
          ...data.map((a) => ({ ...a, tipo: 'arquivo' })),
        ];
      } else if (est.modo === 'antigos') {
        const { data, error } = await sb.from('arquivos').select(CAMPOS)
          .eq('area', area).not('apagado_em', 'is', null).order('apagado_em', { ascending: false }).limit(1000);
        if (error) throw error;
        // Itens apagados junto com a pasta deles aparecem só dentro da pasta.
        const juntoComPai = (paiId, quando) => est.pastas.get(paiId)?.apagado_em === quando;
        est.itens = [
          ...[...est.pastas.values()].filter((p) => p.apagado_em && !juntoComPai(p.pai_id, p.apagado_em))
            .map((p) => ({ ...p, tipo: 'pasta' })),
          ...data.filter((a) => !juntoComPai(a.pasta_id, a.apagado_em)).map((a) => ({ ...a, tipo: 'arquivo' })),
        ].sort((a, b) => b.apagado_em.localeCompare(a.apagado_em));
      }
      est.sel.clear();
      desenhar();
    } catch (e) {
      aviso(`Não foi possível carregar: ${e.message}`, 'erro', 6000);
    } finally { lista.classList.remove('carregando-lista'); }
  }

  // ---------- desenhar ----------
  const chave = (i) => (i.tipo === 'entrada' ? `e:${i.caminhoZip}` : `${i.tipo}:${i.id}`);

  function desenharTrilha() {
    const passo = (rotulo, aoClicar, pastaDestino) => {
      const b = el('button', { class: 'passo', text: rotulo, onclick: aoClicar });
      if (pastaDestino !== undefined) aceitarSoltar(b, pastaDestino);
      return b;
    };
    const partes = [passo(nomeRaiz, () => irPara(null), null)];
    if (est.modo === 'busca') partes.push(el('span', { class: 'passo-atual', text: `Resultados para "${est.busca}"` }));
    else if (est.modo === 'antigos') partes.push(el('span', { class: 'passo-atual', text: fotos ? 'Fotos antigas' : 'Arquivos antigos' }));
    else {
      for (const p of caminhoDe(est.pastaId)) partes.push(passo(p.nome, () => irPara(p.id), p.id));
      if (est.modo === 'zip') {
        partes.push(passo(est.zip.arquivo.nome, () => { est.zip.dentro = ''; desenhar(); }));
        let acumulado = '';
        for (const parte of est.zip.dentro.split('/').filter(Boolean)) {
          acumulado += `${parte}/`;
          const alvo = acumulado;
          partes.push(passo(parte, () => { est.zip.dentro = alvo; desenhar(); }));
        }
      }
    }
    trilha.replaceChildren(...partes.flatMap((p, i) => (i ? [el('span', { class: 'sep', text: '›' }), p] : [p])));
  }

  function itensDoZip() {
    const { entradas, dentro } = est.zip;
    const pastas = new Map(), arquivos = [];
    for (const e of entradas) {
      if (!e[0].startsWith(dentro)) continue;
      const resto = e[0].slice(dentro.length);
      if (!resto) continue;
      const barra = resto.indexOf('/');
      if (barra >= 0) {
        const nome = resto.slice(0, barra);
        if (!pastas.has(nome)) pastas.set(nome, { tipo: 'entrada', pastaZip: true, nome, caminhoZip: `${dentro}${nome}/` });
      } else arquivos.push({ tipo: 'entrada', nome: resto, tamanho: e[1], caminhoZip: e[0], entrada: e });
    }
    return [...[...pastas.values()].sort(ordenar), ...arquivos.sort(ordenar)];
  }

  async function desenhar() {
    desenharTrilha();
    const emZip = est.modo === 'zip';
    if (emZip) est.itens = itensDoZip();
    btNovaPasta.hidden = btEnviar.hidden = est.modo !== 'pasta';
    btAntigos.classList.toggle('ativa', est.modo === 'antigos');
    acoesAntigos.hidden = est.modo !== 'antigos';
    lista.classList.toggle('grade', fotos && !emZip && est.modo !== 'antigos');

    if (!est.itens.length) {
      const vazio = {
        pasta: est.pastaId ? 'Pasta vazia. Arraste arquivos para cá ou use Enviar.' : `Nenhum${fotos ? 'a foto' : ' arquivo'} ainda. Arraste para cá ou use Enviar.`,
        busca: 'Nada encontrado com esse nome.',
        antigos: 'Nada aqui. Itens apagados ou substituídos aparecem nesta área.',
        zip: 'Pasta vazia.',
      }[est.modo];
      lista.replaceChildren(el('p', { class: 'vazio', text: vazio }));
    } else if (lista.classList.contains('grade')) {
      await desenharGrade();
    } else {
      lista.replaceChildren(...est.itens.map(linha));
    }
    if (est.modo === 'antigos') desenharAcoesAntigos();
    atualizarSelecao();
  }

  function linha(i) {
    const ehPasta = i.tipo === 'pasta' || i.pastaZip;
    let detalhe = '';
    if (est.modo === 'antigos') detalhe = `apagado por ${Banco.nomeDe(i.apagado_por)} · ${dataCurta(i.apagado_em)}`;
    else if (i.tipo === 'arquivo') {
      detalhe = `${Banco.nomeDe(i.enviado_por)} · ${tamanho(i.tamanho)}`;
      if (est.modo === 'busca') detalhe = `${caminhoDe(i.pasta_id).map((p) => p.nome).join(' / ') || nomeRaiz} · ${tamanho(i.tamanho)}`;
    } else if (i.tipo === 'entrada' && !ehPasta) detalhe = tamanho(i.tamanho);
    else if (est.modo === 'busca' && i.tipo === 'pasta') detalhe = caminhoDe(i.pai_id).map((p) => p.nome).join(' / ') || nomeRaiz;

    const l = el('div', { class: 'item', dataset: { chave: chave(i) }, draggable: i.tipo !== 'entrada' && est.modo === 'pasta' ? 'true' : null },
      est.modo === 'antigos' ? el('span', { class: 'marca' }) : null,
      el('span', { class: 'icone-item', text: ehPasta ? '📁' : iconeArquivo(i.nome) }),
      el('span', { class: 'nome', text: i.nome, title: i.nome }),
      el('span', { class: 'detalhe', text: detalhe }));
    ligarItem(l, i);
    if (i.tipo === 'pasta' && est.modo === 'pasta') aceitarSoltar(l, i.id);
    return l;
  }

  async function desenharGrade() {
    const caminhos = est.itens.filter((i) => i.tipo === 'arquivo').map((i) => i.caminho);
    const urls = caminhos.length ? await Banco.urls(bucket, caminhos) : {};
    lista.replaceChildren(...est.itens.map((i) => {
      const ehPasta = i.tipo === 'pasta';
      const c = el('div', { class: ehPasta ? 'cartao pasta' : 'cartao', dataset: { chave: chave(i) }, draggable: est.modo === 'pasta' ? 'true' : null },
        ehPasta ? el('span', { class: 'icone-pasta', text: '📁' }) : el('img', { src: urls[i.caminho] || '', alt: '', loading: 'lazy', draggable: 'false' }),
        el('span', { class: 'nome', text: i.nome, title: i.nome }));
      ligarItem(c, i);
      if (ehPasta && est.modo === 'pasta') aceitarSoltar(c, i.id);
      return c;
    }));
  }

  // ---------- seleção ----------
  function atualizarSelecao() {
    $$('[data-chave]', lista).forEach((e) => e.classList.toggle('sel', est.sel.has(e.dataset.chave)));
    const n = est.sel.size;
    rodape.hidden = n === 0 || est.modo === 'antigos';
    if (n) {
      const itens = selecionados();
      const soArquivos = itens.every((i) => i.tipo !== 'pasta' && !i.pastaZip);
      rodape.replaceChildren(...[
        el('span', { text: `${n} selecionado(s)` }),
        el('button', { text: '⧉ Copiar (Ctrl+C)', class: 'principal', onclick: () => copiar(itens) }),
        soArquivos ? el('button', { text: '↓ Baixar', onclick: () => itens.forEach(baixar) }) : null,
      ].filter(Boolean));
    }
    if (est.modo === 'antigos') desenharAcoesAntigos();
  }

  const selecionados = () => est.itens.filter((i) => est.sel.has(chave(i)));

  function clicar(e, i) {
    const k = chave(i);
    if (e.shiftKey && est.ultimo) {
      const ks = est.itens.map(chave);
      const [a, b] = [ks.indexOf(est.ultimo), ks.indexOf(k)].sort((x, y) => x - y);
      if (!e.ctrlKey) est.sel.clear();
      ks.slice(a, b + 1).forEach((x) => est.sel.add(x));
    } else if (e.ctrlKey || e.metaKey || est.modo === 'antigos') {
      est.sel.has(k) ? est.sel.delete(k) : est.sel.add(k);
      est.ultimo = k;
    } else {
      est.sel.clear(); est.sel.add(k); est.ultimo = k;
    }
    atualizarSelecao();
  }

  function ligarItem(elem, i) {
    elem.addEventListener('click', (e) => clicar(e, i));
    elem.addEventListener('dblclick', () => abrirItem(i));
    elem.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      if (!est.sel.has(chave(i))) { est.sel.clear(); est.sel.add(chave(i)); est.ultimo = chave(i); atualizarSelecao(); }
      menuDoItem(e.clientX, e.clientY, i);
    });
    elem.addEventListener('dragstart', (e) => {
      if (!est.sel.has(chave(i))) { est.sel.clear(); est.sel.add(chave(i)); atualizarSelecao(); }
      e.dataTransfer.setData('application/x-suporte-sendi', JSON.stringify(selecionados().map((s) => ({ tipo: s.tipo, id: s.id }))));
      e.dataTransfer.effectAllowed = 'move';
    });
  }

  // Soltar itens do próprio explorador em cima de uma pasta = mover.
  function aceitarSoltar(elem, pastaDestino) {
    elem.addEventListener('dragover', (e) => {
      if (e.dataTransfer.types.includes('application/x-suporte-sendi')) { e.preventDefault(); elem.classList.add('alvo'); }
    });
    elem.addEventListener('dragleave', () => elem.classList.remove('alvo'));
    elem.addEventListener('drop', async (e) => {
      const dados = e.dataTransfer.getData('application/x-suporte-sendi');
      elem.classList.remove('alvo');
      if (!dados) return;
      e.preventDefault(); e.stopPropagation();
      const itens = JSON.parse(dados).map((d) => est.itens.find((x) => x.tipo === d.tipo && x.id === d.id)).filter(Boolean);
      await mover(itens, pastaDestino);
    });
  }

  // ---------- menu do botão direito ----------
  function menuDoItem(x, y, i) {
    const varios = est.sel.size > 1;
    const itens = selecionados();
    if (est.modo === 'antigos') {
      return menuContexto(x, y, [
        { icone: '↺', rotulo: 'Restaurar', acao: () => restaurar(itens) },
        '-',
        { icone: '🗑', rotulo: 'Apagar de vez', perigo: true, acao: () => apagarDeVez(itens) },
      ]);
    }
    if (est.modo === 'zip') {
      return menuContexto(x, y, [
        !varios && i.pastaZip ? { icone: '📂', rotulo: 'Abrir', acao: () => abrirItem(i) } : null,
        { icone: '⧉', rotulo: 'Copiar', atalho: 'Ctrl+C', acao: () => copiar(itens) },
        !itens.some((s) => s.pastaZip) ? { icone: '↓', rotulo: varios ? 'Baixar estes itens' : 'Baixar só este item', acao: () => itens.forEach(baixar) } : null,
      ]);
    }
    const arq = i.tipo === 'arquivo';
    menuContexto(x, y, [
      !varios ? { icone: '📂', rotulo: i.tipo === 'pasta' ? 'Abrir' : (ehZip(i.nome) ? 'Ver o que tem dentro' : 'Abrir'), acao: () => abrirItem(i) } : null,
      est.modo === 'busca' && !varios ? { icone: '📍', rotulo: 'Abrir local', acao: () => irPara(arq ? i.pasta_id : i.pai_id) } : null,
      { icone: '⧉', rotulo: 'Copiar', atalho: 'Ctrl+C', acao: () => copiar(itens) },
      itens.every((s) => s.tipo === 'arquivo') ? { icone: '↓', rotulo: 'Baixar', acao: () => itens.forEach(baixar) } : null,
      !varios && arq ? { icone: '➤', rotulo: 'Enviar a um suporte', acao: () => enviarASuporte(i) } : null,
      '-',
      !varios ? { icone: '✎', rotulo: 'Renomear', atalho: 'F2', acao: () => renomear(i) } : null,
      { icone: '↪', rotulo: 'Mover para pasta…', acao: () => escolherDestino(itens) },
      '-',
      { icone: '🗑', rotulo: 'Apagar', atalho: 'Del', perigo: true, acao: () => apagar(itens) },
    ]);
  }

  lista.addEventListener('contextmenu', (e) => {
    if (e.target.closest('[data-chave]') || est.modo !== 'pasta') return;
    e.preventDefault();
    est.sel.clear(); atualizarSelecao();
    menuContexto(e.clientX, e.clientY, [
      { icone: '📁', rotulo: fotos ? 'Nova sessão' : 'Nova pasta', acao: novaPasta },
      { icone: '↑', rotulo: 'Enviar arquivos', acao: () => seletor.click() },
      { icone: '⟳', rotulo: 'Atualizar', acao: carregar },
    ]);
  });
  lista.addEventListener('click', (e) => { if (!e.target.closest('[data-chave]')) { est.sel.clear(); atualizarSelecao(); } });

  // ---------- ações ----------
  function irPara(pastaId) {
    est.modo = 'pasta'; est.pastaId = pastaId ?? null; est.zip = null;
    busca.value = ''; est.busca = '';
    carregar();
  }

  async function abrirItem(i) {
    if (est.modo === 'antigos') return;
    if (i.tipo === 'pasta') return irPara(i.id);
    if (i.pastaZip) { est.zip.dentro = i.caminhoZip; est.sel.clear(); return desenhar(); }
    if (i.tipo === 'entrada') return baixar(i);
    if (ehZip(i.nome)) return abrirZip(i);
    if (ehImagem(i.nome)) return visualizar(i);
    baixar(i);
  }

  async function abrirZip(arquivo) {
    const { data, error } = await sb.from('arquivos').select('conteudo_zip').eq('id', arquivo.id).single();
    if (error) return aviso(error.message, 'erro');
    if (!data.conteudo_zip) {
      return aviso('Não deu para ler o conteúdo deste zip (pode ser muito grande ou protegido). Use Baixar.', 'erro', 6000);
    }
    est.pastaId = arquivo.pasta_id;
    est.modo = 'zip';
    est.zip = { arquivo, entradas: data.conteudo_zip, dentro: '' };
    est.sel.clear();
    desenhar();
  }

  async function itensDeZipParaBlobs(itens) {
    const url = await Banco.url(bucket, est.zip.arquivo.caminho);
    const lista_ = [];
    for (const i of itens) {
      if (i.pastaZip) {
        const base = i.caminhoZip.slice(0, -1).split('/').slice(0, -1).join('/');
        for (const e of est.zip.entradas) {
          if (!e[0].startsWith(i.caminhoZip) || e[0].endsWith('/')) continue;
          const rel = base ? e[0].slice(base.length + 1) : e[0];
          const partes = rel.split('/');
          lista_.push({ nome: partes.pop(), pasta: partes.join('/'), blob: await Zip.extrair(url, e) });
        }
      } else lista_.push({ nome: i.nome, blob: await Zip.extrair(url, i.entrada) });
    }
    return lista_;
  }

  async function baixar(i) {
    try {
      if (i.tipo === 'entrada') {
        const [{ blob }] = await itensDeZipParaBlobs([i]);
        const url = URL.createObjectURL(blob);
        const a = el('a', { href: url, download: i.nome });
        document.body.append(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 60000);
      } else await Banco.baixar(bucket, i.caminho, i.nome);
    } catch (e) { aviso(`Não foi possível baixar: ${e.message}`, 'erro'); }
  }

  // Copia arquivos e pastas inteiras (com subpastas) para o Ctrl+V do Windows.
  async function copiar(itens) {
    if (!itens.length) return;
    if (est.modo === 'antigos') return;
    try {
      if (est.modo === 'zip') return copiarParaWindows(await itensDeZipParaBlobs(itens));
      const lista_ = [];
      for (const i of itens) {
        if (i.tipo === 'arquivo') { lista_.push({ bucket, caminho: i.caminho, nome: i.nome }); continue; }
        const ids = descendentes(i.id);
        const { data, error } = await sb.from('arquivos').select('nome, caminho, pasta_id').in('pasta_id', ids).is('apagado_em', null);
        if (error) throw error;
        const base = caminhoDe(i.pai_id).length;
        for (const a of data) {
          lista_.push({ bucket, caminho: a.caminho, nome: a.nome, pasta: caminhoDe(a.pasta_id).slice(base).map((p) => p.nome).join('/') });
        }
        if (!data.length) aviso(`A pasta "${i.nome}" está vazia.`, 'erro');
      }
      if (lista_.length) await copiarParaWindows(lista_);
    } catch (e) { aviso(`Não foi possível copiar: ${e.message}`, 'erro'); }
  }

  async function novaPasta() {
    const nome = await dialogo({ titulo: fotos ? 'Nova sessão de fotos' : 'Nova pasta', campo: fotos ? 'Fotos para ver o cardápio digital' : 'Nome da pasta', botoes: ['Criar'] });
    if (!nome) return;
    const { error } = await sb.from('pastas').insert({ area, nome, pai_id: est.pastaId, criado_por: Banco.eu.id });
    if (error) return aviso(error.message, 'erro');
    carregar();
  }

  async function renomear(i) {
    const nome = await dialogo({ titulo: 'Renomear', campo: 'Novo nome', valor: i.nome, botoes: ['Salvar'] });
    if (!nome || nome === i.nome) return;
    const { error } = await sb.from(i.tipo === 'pasta' ? 'pastas' : 'arquivos').update({ nome }).eq('id', i.id);
    if (error) return aviso(error.message, 'erro');
    carregar();
  }

  async function escolherDestino(itens) {
    await carregarPastas();
    const proibidas = new Set(itens.filter((i) => i.tipo === 'pasta').flatMap((i) => descendentes(i.id)));
    const opcoes = [{ rotulo: `📁 ${nomeRaiz} (início)`, valor: 'raiz' },
      ...ativas().filter((p) => !proibidas.has(p.id))
        .map((p) => ({ rotulo: `📁 ${caminhoDe(p.id).map((x) => x.nome).join(' / ')}`, valor: p.id }))
        .sort((a, b) => a.rotulo.localeCompare(b.rotulo, 'pt-BR'))];
    const destino = await dialogo({ titulo: `Mover ${itens.length} item(ns) para…`, opcoes, botoes: ['Mover'] });
    if (destino) mover(itens, destino === 'raiz' ? null : destino);
  }

  async function mover(itens, pastaDestino) {
    const proibidas = new Set(itens.filter((i) => i.tipo === 'pasta').flatMap((i) => descendentes(i.id)));
    if (pastaDestino && proibidas.has(pastaDestino)) return aviso('Não dá para mover uma pasta para dentro dela mesma.', 'erro');
    const arqs = itens.filter((i) => i.tipo === 'arquivo').map((i) => i.id);
    const pastas = itens.filter((i) => i.tipo === 'pasta').map((i) => i.id);
    const r1 = arqs.length ? await sb.from('arquivos').update({ pasta_id: pastaDestino }).in('id', arqs) : {};
    const r2 = pastas.length ? await sb.from('pastas').update({ pai_id: pastaDestino }).in('id', pastas) : {};
    const erro = r1.error || r2.error;
    if (erro) return aviso(erro.message, 'erro');
    aviso(`${itens.length} item(ns) movido(s).`);
    carregar();
  }

  // Apagar = mandar para "Arquivos antigos" (dá para restaurar).
  async function apagar(itens) {
    const texto = itens.length === 1 ? `"${itens[0].nome}"` : `${itens.length} itens`;
    if (!await dialogo({ titulo: `Apagar ${texto}?`, texto: `Vai para ${fotos ? 'Fotos antigas' : 'Arquivos antigos'}, de onde dá para restaurar.`, botoes: ['Apagar', true] })) return;
    const quando = new Date().toISOString();
    const marca = { apagado_em: quando, apagado_por: Banco.eu.id };
    const pastas = itens.filter((i) => i.tipo === 'pasta').flatMap((i) => descendentes(i.id));
    const arqs = itens.filter((i) => i.tipo === 'arquivo').map((i) => i.id);
    const rs = await Promise.all([
      pastas.length ? sb.from('pastas').update(marca).in('id', pastas) : {},
      pastas.length ? sb.from('arquivos').update(marca).in('pasta_id', pastas).is('apagado_em', null) : {},
      arqs.length ? sb.from('arquivos').update(marca).in('id', arqs) : {},
    ]);
    const erro = rs.find((r) => r.error)?.error;
    if (erro) return aviso(erro.message, 'erro');
    aviso(`Movido para ${fotos ? 'Fotos antigas' : 'Arquivos antigos'}.`);
    carregar();
  }

  async function enviarASuporte(arquivo) {
    const opcoes = Banco.suportes.filter((s) => s.id !== Banco.eu.id).map((s) => ({ rotulo: s.nome, valor: s.id }));
    if (!opcoes.length) return aviso('Ainda não há outros suportes cadastrados.', 'erro');
    const para = await dialogo({ titulo: `Enviar "${arquivo.nome}" para…`, opcoes, botoes: ['Enviar'] });
    if (!para) return;
    try {
      await Conversas.enviarDaBiblioteca(para, arquivo);
      aviso(`Enviado para ${Banco.nomeDe(para)}.`);
    } catch (e) { aviso(e.message, 'erro'); }
  }

  // ---------- Arquivos antigos ----------
  function desenharAcoesAntigos() {
    const n = est.sel.size;
    acoesAntigos.replaceChildren(
      el('span', { class: 'suave', text: n ? `${n} selecionado(s)` : 'Clique para selecionar' }),
      el('button', { text: '↺ Restaurar', disabled: !n, onclick: () => restaurar(selecionados()) }),
      el('button', { text: 'Apagar selecionados', class: 'perigo', disabled: !n, onclick: () => apagarDeVez(selecionados()) }),
      el('button', { text: 'Apagar tudo', class: 'perigo', disabled: !est.itens.length, onclick: apagarTudo }));
  }

  // Grupo = o item + o que foi apagado junto com ele (conteúdo da pasta).
  async function grupo(itens) {
    const pastas = [], arqs = [];
    for (const i of itens) {
      if (i.tipo === 'arquivo') { arqs.push(i.id); continue; }
      const ids = descendentes(i.id, true).filter((id) => est.pastas.get(id)?.apagado_em === i.apagado_em);
      pastas.push(...ids);
      const { data } = await sb.from('arquivos').select('id').in('pasta_id', ids).eq('apagado_em', i.apagado_em);
      arqs.push(...(data || []).map((a) => a.id));
    }
    return { pastas, arqs };
  }

  async function restaurar(itens) {
    if (!itens.length) return;
    const { pastas, arqs } = await grupo(itens);
    const volta = { apagado_em: null, apagado_por: null };
    const rs = [];
    if (pastas.length) rs.push(await sb.from('pastas').update(volta).in('id', pastas));
    if (arqs.length) rs.push(await sb.from('arquivos').update(volta).in('id', arqs));
    // Se a pasta onde estava continua apagada, volta para o início.
    for (const i of itens) {
      const pai = est.pastas.get(i.tipo === 'pasta' ? i.pai_id : i.pasta_id);
      if (pai && (pai.apagado_em && !pastas.includes(pai.id))) {
        rs.push(await sb.from(i.tipo === 'pasta' ? 'pastas' : 'arquivos').update(i.tipo === 'pasta' ? { pai_id: null } : { pasta_id: null }).eq('id', i.id));
      }
    }
    const erro = rs.find((r) => r.error)?.error;
    if (erro) return aviso(erro.message, 'erro');
    aviso(`${itens.length} item(ns) restaurado(s).`);
    carregar();
  }

  async function removerDeVez(pastas, arqs) {
    // 1) arquivos: tira do armazenamento e depois do banco
    for (let i = 0; i < arqs.length; i += 500) {
      const ids = arqs.slice(i, i + 500);
      const { data } = await sb.from('arquivos').select('caminho').in('id', ids);
      if (data?.length) {
        const { error } = await sb.storage.from(bucket).remove(data.map((a) => a.caminho));
        if (error) throw error;
      }
      const { error } = await sb.from('arquivos').delete().in('id', ids);
      if (error) throw error;
    }
    if (!pastas.length) return;
    // 2) pastas: solta o que ainda aponta para elas e apaga
    await sb.from('arquivos').update({ pasta_id: null }).in('pasta_id', pastas);
    await sb.from('pastas').update({ pai_id: null }).in('id', pastas);
    await sb.from('pastas').update({ pai_id: null }).in('pai_id', pastas);
    const { error } = await sb.from('pastas').delete().in('id', pastas);
    if (error) throw error;
  }

  async function apagarDeVez(itens) {
    if (!itens.length) return;
    if (!await dialogo({ titulo: `Apagar ${itens.length} item(ns) de vez?`, texto: 'Isso não pode ser desfeito. Os arquivos saem do banco de dados e liberam espaço.', botoes: ['Apagar de vez', true] })) return;
    try {
      const { pastas, arqs } = await grupo(itens);
      await removerDeVez(pastas, arqs);
      aviso('Apagado de vez.');
    } catch (e) { aviso(`Erro ao apagar: ${e.message}`, 'erro', 6000); }
    carregar();
  }

  async function apagarTudo() {
    if (!await dialogo({ titulo: `Esvaziar ${fotos ? 'Fotos antigas' : 'Arquivos antigos'}?`, texto: 'Tudo o que está aqui será apagado de vez. Isso não pode ser desfeito.', botoes: ['Apagar tudo', true] })) return;
    try {
      const { data, error } = await sb.from('arquivos').select('id').eq('area', area).not('apagado_em', 'is', null);
      if (error) throw error;
      const pastas = [...est.pastas.values()].filter((p) => p.apagado_em).map((p) => p.id);
      await removerDeVez(pastas, data.map((a) => a.id));
      aviso('Área esvaziada.');
    } catch (e) { aviso(`Erro ao apagar: ${e.message}`, 'erro', 6000); }
    carregar();
  }

  // ---------- envio ----------
  async function enviarArquivos(arquivos, pastaBase = est.pastaId) {
    if (fotos) {
      const nao = arquivos.filter((a) => !ehImagem(a.arquivo.name));
      if (nao.length) aviso(`${nao.length} arquivo(s) ignorado(s): a aba Fotos aceita só imagens.`, 'erro');
      arquivos = arquivos.filter((a) => ehImagem(a.arquivo.name));
    }
    const pastasCriadas = new Map(); // 'sub/pasta' -> id
    async function pastaPara(rel) {
      if (!rel) return pastaBase;
      if (pastasCriadas.has(rel)) return pastasCriadas.get(rel);
      const partes = rel.split('/');
      const nome = partes.pop();
      const pai = await pastaPara(partes.join('/'));
      const existente = ativas().find((p) => p.pai_id === pai && p.nome === nome);
      let id = existente?.id;
      if (!id) {
        const { data, error } = await sb.from('pastas').insert({ area, nome, pai_id: pai, criado_por: Banco.eu.id }).select('id').single();
        if (error) throw error;
        id = data.id;
        est.pastas.set(id, { id, nome, pai_id: pai, apagado_em: null });
      }
      pastasCriadas.set(rel, id);
      return id;
    }

    let enviados = 0;
    for (const { arquivo, pasta: rel } of arquivos) {
      const barra = el('div', { class: 'barra-progresso' }, el('span', { text: arquivo.name }), el('i'));
      progresso.append(barra);
      try {
        const pastaId = await pastaPara(rel);
        // Mesmo nome na mesma pasta: substituir (o antigo vai para Arquivos antigos)?
        let q = sb.from('arquivos').select('id').eq('area', area).eq('nome', arquivo.name).is('apagado_em', null);
        q = pastaId ? q.eq('pasta_id', pastaId) : q.is('pasta_id', null);
        const { data: iguais } = await q;
        let substituir = null;
        if (iguais?.length) {
          const r = await dialogo({
            titulo: `Já existe "${arquivo.name}" aqui`,
            texto: 'Substituir manda o antigo para Arquivos antigos, de onde dá para restaurar.',
            acoes: [{ texto: 'Pular', valor: 'pular' }, { texto: 'Manter os dois', valor: 'manter' }, { texto: 'Substituir', valor: 'substituir', tipo: 'principal' }],
          });
          if (!r || r === 'pular') { barra.remove(); continue; }
          if (r === 'substituir') substituir = iguais.map((x) => x.id);
        }
        const ext = extensao(arquivo.name);
        const caminho = `${novoId()}${ext ? `.${ext}` : ''}`;
        await Banco.enviar(bucket, caminho, arquivo, (p) => { $('i', barra).style.width = `${Math.round(p * 100)}%`; });
        const conteudo_zip = ehZip(arquivo.name) ? await Zip.listar(arquivo).catch(() => null) : null;
        const { data: novo, error } = await sb.from('arquivos').insert({
          area, pasta_id: pastaId, nome: arquivo.name, caminho, tamanho: arquivo.size,
          tipo: arquivo.type || null, conteudo_zip, enviado_por: Banco.eu.id,
        }).select('id').single();
        if (error) { await sb.storage.from(bucket).remove([caminho]); throw error; }
        if (substituir) {
          await sb.from('arquivos').update({ apagado_em: new Date().toISOString(), apagado_por: Banco.eu.id, substituido_por: novo.id }).in('id', substituir);
        }
        enviados++;
        barra.remove();
      } catch (e) {
        barra.classList.add('falhou');
        $('span', barra).textContent = `${arquivo.name}: ${e.message}`;
        setTimeout(() => barra.remove(), 8000);
      }
    }
    if (enviados) { aviso(`${enviados} arquivo(s) enviado(s).`); carregar(); }
  }

  // Lê arquivos e pastas arrastadas do Windows (mantém a estrutura de pastas).
  async function lerArrastados(dt) {
    const entradas = [...dt.items].map((it) => it.webkitGetAsEntry?.()).filter(Boolean);
    if (!entradas.length) return [...dt.files].map((arquivo) => ({ arquivo, pasta: '' }));
    const saida = [];
    async function visitar(entrada, rel) {
      if (entrada.isFile) {
        saida.push({ arquivo: await new Promise((ok, erro) => entrada.file(ok, erro)), pasta: rel });
      } else if (entrada.isDirectory) {
        const leitor = entrada.createReader();
        const sub = rel ? `${rel}/${entrada.name}` : entrada.name;
        let lote;
        do {
          lote = await new Promise((ok, erro) => leitor.readEntries(ok, erro));
          for (const e of lote) await visitar(e, sub);
        } while (lote.length);
      }
    }
    for (const e of entradas) await visitar(e, '');
    return saida;
  }

  let contaArraste = 0;
  raiz.addEventListener('dragenter', (e) => {
    if (est.modo !== 'pasta' || !e.dataTransfer.types.includes('Files')) return;
    contaArraste++; soltar.hidden = false;
  });
  raiz.addEventListener('dragleave', () => { if (--contaArraste <= 0) { contaArraste = 0; soltar.hidden = true; } });
  raiz.addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes('Files') && est.modo === 'pasta') e.preventDefault(); });
  raiz.addEventListener('drop', async (e) => {
    contaArraste = 0; soltar.hidden = true;
    if (!e.dataTransfer.types.includes('Files') || est.modo !== 'pasta') return;
    e.preventDefault();
    enviarArquivos(await lerArrastados(e.dataTransfer));
  });

  seletor.addEventListener('change', () => {
    enviarArquivos([...seletor.files].map((arquivo) => ({ arquivo, pasta: '' })));
    seletor.value = '';
  });

  // ---------- visualizar fotos ----------
  async function visualizar(i) {
    const imagens = est.itens.filter((x) => x.tipo === 'arquivo' && ehImagem(x.nome));
    let pos = imagens.findIndex((x) => x.id === i.id);
    const img = el('img', { alt: '' });
    const legenda = el('span');
    const fundo = el('div', { class: 'visualizador', tabindex: '0' },
      el('div', { class: 'vis-barra' }, legenda,
        el('button', { text: '⧉ Copiar', class: 'principal', onclick: () => copiar([imagens[pos]]) }),
        el('button', { text: '↓ Baixar', onclick: () => baixar(imagens[pos]) }),
        el('button', { text: '✕', class: 'icone', onclick: () => fechar() })),
      el('button', { class: 'vis-ant', text: '‹', onclick: () => ir(-1) }),
      img,
      el('button', { class: 'vis-prox', text: '›', onclick: () => ir(1) }));
    async function mostrar() {
      const atual = imagens[pos];
      legenda.textContent = `${atual.nome} (${pos + 1}/${imagens.length})`;
      img.src = (await Banco.urls(bucket, [atual.caminho]))[atual.caminho];
    }
    function ir(d) { pos = (pos + d + imagens.length) % imagens.length; mostrar(); }
    function fechar() { fundo.remove(); lista.focus(); }
    fundo.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); fechar(); }
      if (e.key === 'ArrowLeft') ir(-1);
      if (e.key === 'ArrowRight') ir(1);
      if (e.key === 'c' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); copiar([imagens[pos]]); }
    });
    document.body.append(fundo);
    fundo.focus();
    mostrar();
  }

  // ---------- teclado e busca ----------
  lista.addEventListener('keydown', (e) => {
    const itens = selecionados();
    const ctrl = e.ctrlKey || e.metaKey;
    if (ctrl && e.key.toLowerCase() === 'c') { e.preventDefault(); copiar(itens); }
    else if (ctrl && e.key.toLowerCase() === 'a') { e.preventDefault(); est.itens.forEach((i) => est.sel.add(chave(i))); atualizarSelecao(); }
    else if (e.key === 'Delete' && itens.length) {
      if (est.modo === 'pasta' || est.modo === 'busca') apagar(itens);
      else if (est.modo === 'antigos') apagarDeVez(itens);
    } else if (e.key === 'F2' && itens.length === 1 && itens[0].tipo !== 'entrada' && est.modo !== 'antigos') { e.preventDefault(); renomear(itens[0]); }
    else if (e.key === 'Enter' && itens.length === 1) abrirItem(itens[0]);
    else if (e.key === 'Backspace') { e.preventDefault(); voltar(); }
  });

  // Ctrl+V dentro do explorador = enviar o que foi copiado no Windows.
  lista.addEventListener('paste', (e) => {
    if (est.modo !== 'pasta' || !e.clipboardData.files.length) return;
    e.preventDefault();
    enviarArquivos([...e.clipboardData.files].map((arquivo) => ({ arquivo, pasta: '' })));
  });

  function voltar() {
    if (est.modo === 'zip') {
      if (est.zip.dentro) { est.zip.dentro = est.zip.dentro.split('/').filter(Boolean).slice(0, -1).map((p) => `${p}/`).join(''); return desenhar(); }
      return irPara(est.pastaId);
    }
    if (est.modo !== 'pasta') return irPara(null);
    if (est.pastaId) irPara(est.pastas.get(est.pastaId)?.pai_id ?? null);
  }

  let temporizador;
  busca.addEventListener('input', () => {
    clearTimeout(temporizador);
    temporizador = setTimeout(() => {
      est.busca = busca.value.trim();
      if (est.busca) { est.modo = 'busca'; est.zip = null; carregar(); }
      else irPara(est.pastaId);
    }, 250);
  });

  btNovaPasta.addEventListener('click', novaPasta);
  btEnviar.addEventListener('click', () => seletor.click());
  btAntigos.addEventListener('click', () => {
    if (est.modo === 'antigos') return irPara(null);
    est.modo = 'antigos'; est.zip = null; busca.value = ''; est.busca = '';
    carregar();
  });

  return {
    abrir() { if (!est.carregado) { est.carregado = true; carregar(); } lista.focus(); },
    recarregar: carregar,
  };
}
