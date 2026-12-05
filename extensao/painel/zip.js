// Lê o que tem dentro de um .zip sem descompactar tudo.
// - Ao enviar: lê o índice do zip (do arquivo local) e guarda no banco.
// - Ao baixar um item só: busca no servidor apenas o pedaço daquele item.
const Zip = (() => {
  const u16 = (v, o) => v.getUint16(o, true);
  const u32 = (v, o) => v.getUint32(o, true);

  function decodificar(bytes, utf8) {
    if (utf8) return new TextDecoder('utf-8').decode(bytes);
    try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
    catch { return new TextDecoder('windows-1252').decode(bytes); }
  }

  // Retorna [[nome, tamanho, comprimido, metodo, posicao], ...] ou null se não der para ler.
  async function listar(arquivo) {
    const tam = arquivo.size;
    if (tam < 22) return null;
    const ini = Math.max(0, tam - 65557);
    const fim = new DataView(await arquivo.slice(ini, tam).arrayBuffer());
    let p = -1;
    for (let i = fim.byteLength - 22; i >= 0; i--) if (u32(fim, i) === 0x06054b50) { p = i; break; }
    if (p < 0) return null;
    const total = u16(fim, p + 10), tamCD = u32(fim, p + 12), posCD = u32(fim, p + 16);
    if (total === 0xffff || posCD === 0xffffffff) return null; // zip64: não listamos por enquanto
    const cd = new DataView(await arquivo.slice(posCD, posCD + tamCD).arrayBuffer());
    const entradas = [];
    let o = 0;
    for (let i = 0; i < total && o + 46 <= cd.byteLength; i++) {
      if (u32(cd, o) !== 0x02014b50) break;
      const flags = u16(cd, o + 8), metodo = u16(cd, o + 10);
      const comp = u32(cd, o + 20), tamanho = u32(cd, o + 24);
      const n = u16(cd, o + 28), e = u16(cd, o + 30), c = u16(cd, o + 32), pos = u32(cd, o + 42);
      const nome = decodificar(new Uint8Array(cd.buffer, o + 46, n), flags & 0x800);
      if (!(flags & 1)) entradas.push([nome.replace(/\\/g, '/'), tamanho, comp, metodo, pos]);
      o += 46 + n + e + c;
    }
    return entradas;
  }

  async function pedaco(url, de, ate) {
    const r = await fetch(url, { headers: { Range: `bytes=${de}-${ate}` } });
    if (!r.ok) throw new Error(`Falha ao ler o zip (${r.status})`);
    const buf = await r.arrayBuffer();
    return r.status === 206 ? buf : buf.slice(de, ate + 1); // servidor ignorou o Range
  }

  // Extrai um item do zip guardado no servidor e devolve um Blob.
  async function extrair(url, [, , comp, metodo, pos]) {
    const cab = new DataView(await pedaco(url, pos, pos + 29));
    if (u32(cab, 0) !== 0x04034b50) throw new Error('Zip inválido');
    const inicio = pos + 30 + u16(cab, 26) + u16(cab, 28);
    const dados = comp ? await pedaco(url, inicio, inicio + comp - 1) : new ArrayBuffer(0);
    if (metodo === 0) return new Blob([dados]);
    if (metodo === 8) {
      const fluxo = new Blob([dados]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      return new Response(fluxo).blob();
    }
    throw new Error('Esse item usa uma compressão que só dá para abrir baixando o zip inteiro.');
  }

  return { listar, extrair };
})();
