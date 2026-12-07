// Ligação com o Supabase.
const sb = supabase.createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_CHAVE, {
  auth: { persistSession: true, autoRefreshToken: true, storageKey: 'suporte-sendi-sessao' },
});

const Banco = {
  eu: null,        // linha do suporte logado
  suportes: [],    // todos os suportes ativos

  async entrar(usuario, senha) {
    const email = usuario.includes('@') ? usuario : `${usuario.toLowerCase()}@${CONFIG.DOMINIO_LOGIN}`;
    const { error } = await sb.auth.signInWithPassword({ email, password: senha });
    if (error) throw new Error(error.message === 'Invalid login credentials' ? 'Usuário ou senha incorretos.' : error.message);
    return this.carregarEu();
  },

  async carregarEu() {
    const { data: { user } } = await sb.auth.getUser();
    if (!user) return null;
    const { data, error } = await sb.from('suportes').select('*').eq('id', user.id).maybeSingle();
    if (error || !data || !data.ativo) {
      await sb.auth.signOut();
      throw new Error('Seu acesso não está ativo. Fale com o administrador.');
    }
    this.eu = data;
    const r = await sb.from('suportes').select('id, nome, usuario, ativo').eq('ativo', true).order('nome');
    this.suportes = r.data || [];
    return data;
  },

  sair: () => sb.auth.signOut(),

  nomeDe(id) { return this.suportes.find((s) => s.id === id)?.nome || 'Suporte'; },

  // Envio com barra de progresso (a biblioteca não mostra progresso).
  async enviar(bucket, caminho, arquivo, aoProgresso) {
    if (arquivo.size > CONFIG.LIMITE_MB * 1048576) {
      throw new Error(`"${arquivo.name}" tem ${tamanho(arquivo.size)}. O limite atual é ${CONFIG.LIMITE_MB} MB por arquivo.`);
    }
    const { data: { session } } = await sb.auth.getSession();
    const url = `${CONFIG.SUPABASE_URL}/storage/v1/object/${bucket}/${caminho.split('/').map(encodeURIComponent).join('/')}`;
    await new Promise((resolve, reject) => {
      const x = new XMLHttpRequest();
      x.open('POST', url);
      x.setRequestHeader('Authorization', `Bearer ${session.access_token}`);
      x.setRequestHeader('apikey', CONFIG.SUPABASE_CHAVE);
      x.setRequestHeader('x-upsert', 'false');
      x.setRequestHeader('Content-Type', tipoParaEnvio(arquivo));
      x.upload.onprogress = (e) => e.lengthComputable && aoProgresso?.(e.loaded / e.total);
      x.onload = () => (x.status < 300 ? resolve() : reject(new Error(`Falha no envio (${x.status}): ${x.responseText.slice(0, 160)}`)));
      x.onerror = () => reject(new Error('Sem conexão com o servidor.'));
      x.send(arquivo);
    });
  },

  async url(bucket, caminho, nomeDownload) {
    const { data, error } = await sb.storage.from(bucket).createSignedUrl(caminho, 3600, nomeDownload ? { download: nomeDownload } : undefined);
    if (error) throw error;
    return data.signedUrl;
  },

  // Várias de uma vez (miniaturas de fotos, figurinhas). Guarda em cache por 50 min.
  _cache: new Map(),
  async urls(bucket, caminhos) {
    const agora = Date.now();
    const faltam = caminhos.filter((c) => !(this._cache.get(`${bucket}/${c}`)?.ate > agora));
    if (faltam.length) {
      const { data } = await sb.storage.from(bucket).createSignedUrls(faltam, 3600);
      (data || []).forEach((d) => d.signedUrl && this._cache.set(`${bucket}/${d.path}`, { url: d.signedUrl, ate: agora + 3e6 }));
    }
    return Object.fromEntries(caminhos.map((c) => [c, this._cache.get(`${bucket}/${c}`)?.url]));
  },

  async baixar(bucket, caminho, nome) {
    const a = el('a', { href: await this.url(bucket, caminho, nome), download: nome });
    document.body.append(a); a.click(); a.remove();
  },
};

// O Supabase recusa (ou desarma) arquivos do tipo página da web. Esses vão como
// "arquivo comum": o conteúdo é o mesmo, só muda o rótulo usado no envio.
const EXT_PAGINA = ['html', 'htm', 'xhtml', 'mht', 'mhtml', 'svg', 'xml', 'js', 'mjs'];
function tipoParaEnvio(arquivo) {
  if (EXT_PAGINA.includes(extensao(arquivo.name)) || /html|xml|javascript|svg/i.test(arquivo.type)) {
    return 'application/octet-stream';
  }
  return arquivo.type || 'application/octet-stream';
}

// Ctrl+C de verdade (para colar no AnyDesk, na área de trabalho, no chat do cliente).
// itens: [{ bucket, caminho, nome, pasta? }] ou [{ blob, nome }]
async function copiarParaWindows(itens) {
  const t = aviso('Preparando para colar…', 'ok', 60000);
  try {
    const arquivos = await Promise.all(itens.map(async (i) => (i.blob
      ? { nome: i.nome, base64: await paraBase64(i.blob), pasta: i.pasta || '' }
      : { nome: i.nome, url: await Banco.url(i.bucket, i.caminho), pasta: i.pasta || '' })));
    const r = await Auxiliar.copiarArquivos(arquivos);
    aviso(`${r.copiados} arquivo(s) copiado(s). É só dar Ctrl+V.`);
  } catch (e) {
    // Sem o auxiliar, ainda dá para copiar uma imagem sozinha pelo navegador.
    if (itens.length === 1 && ehImagem(itens[0].nome) && navigator.clipboard?.write) {
      try {
        const blob = itens[0].blob || await (await fetch(await Banco.url(itens[0].bucket, itens[0].caminho))).blob();
        const png = await paraPng(blob);
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
        aviso('Imagem copiada. É só dar Ctrl+V.');
        return;
      } catch { /* cai no erro abaixo */ }
    }
    aviso(/native|host|not found/i.test(e.message)
      ? 'O auxiliar não está instalado neste PC. Rode o instalar.bat.'
      : `Não foi possível copiar: ${e.message}`, 'erro', 6000);
  } finally { t.remove(); }
}

async function paraPng(blob) {
  if (blob.type === 'image/png') return blob;
  const img = await createImageBitmap(blob);
  const c = new OffscreenCanvas(img.width, img.height);
  c.getContext('2d').drawImage(img, 0, 0);
  return c.convertToBlob({ type: 'image/png' });
}
