// Programa auxiliar do Suporte Sendi.
// A extensao do navegador nao pode colocar arquivos na area de transferencia do Windows.
// Este programa recebe o pedido da extensao (Native Messaging), baixa os arquivos para uma
// pasta temporaria e os deixa copiados, igual ao Ctrl+C do Explorador de Arquivos.
// Assim o Ctrl+V funciona no AnyDesk, na area de trabalho, em pastas etc.

using System;
using System.Collections;
using System.Collections.Generic;
using System.Collections.Specialized;
using System.Drawing;
using System.IO;
using System.Net;
using System.Text;
using System.Web.Script.Serialization;
using System.Windows.Forms;

static class SendiAuxiliar
{
    const string VERSAO = "0.2.0";
    static readonly string PastaBase = Path.Combine(Path.GetTempPath(), "SuporteSendi");
    static readonly JavaScriptSerializer Json = new JavaScriptSerializer { MaxJsonLength = int.MaxValue };

    [STAThread]
    static int Main(string[] args)
    {
        try
        {
            ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12 | (SecurityProtocolType)12288; // TLS 1.2 e 1.3
        }
        catch { ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12; }

        // Sobra de uma atualizacao anterior.
        try { File.Delete(System.Reflection.Assembly.GetExecutingAssembly().Location + ".old"); } catch { }

        Stream entrada = Console.OpenStandardInput();
        Stream saida = Console.OpenStandardOutput();

        string texto = LerMensagem(entrada);
        if (texto == null) return 0; // aberto sem a extensao

        Dictionary<string, object> resposta;
        try
        {
            var pedido = Json.Deserialize<Dictionary<string, object>>(texto);
            resposta = Processar(pedido);
        }
        catch (Exception e)
        {
            resposta = new Dictionary<string, object> { { "ok", false }, { "erro", e.Message } };
        }

        EscreverMensagem(saida, Json.Serialize(resposta));
        return 0;
    }

    static Dictionary<string, object> Processar(Dictionary<string, object> pedido)
    {
        string acao = pedido.ContainsKey("acao") ? Convert.ToString(pedido["acao"]) : "";
        switch (acao)
        {
            case "ping":
                return new Dictionary<string, object> { { "ok", true }, { "versao", VERSAO } };
            case "copiar":
                return Copiar((ArrayList)pedido["arquivos"]);
            case "atualizar":
                return Atualizar(Convert.ToString(pedido["url"]));
            default:
                throw new Exception("Acao desconhecida: " + acao);
        }
    }

    static Dictionary<string, object> Copiar(ArrayList arquivos)
    {
        if (arquivos == null || arquivos.Count == 0) throw new Exception("Nenhum arquivo recebido.");

        LimparAntigos();
        string pasta = Path.Combine(PastaBase, DateTime.Now.ToString("yyyyMMdd-HHmmss-fff"));
        Directory.CreateDirectory(pasta);

        // No Ctrl+V entram só os itens do primeiro nível (arquivos soltos e pastas inteiras).
        var caminhos = new StringCollection();
        foreach (Dictionary<string, object> arq in arquivos)
        {
            string nome = NomeSeguro(arq.ContainsKey("nome") ? Convert.ToString(arq["nome"]) : "arquivo");
            string sub = arq.ContainsKey("pasta") ? Convert.ToString(arq["pasta"]) : "";
            string[] partes = (sub ?? "").Replace('\\', '/').Split(new[] { '/' }, StringSplitOptions.RemoveEmptyEntries);
            string dirDestino = pasta;
            foreach (string p in partes) dirDestino = Path.Combine(dirDestino, NomeSeguro(p));
            Directory.CreateDirectory(dirDestino);
            string destino = partes.Length > 0 ? Path.Combine(dirDestino, nome) : CaminhoLivre(pasta, nome);
            string topo = partes.Length > 0 ? Path.Combine(pasta, NomeSeguro(partes[0])) : destino;

            if (arq.ContainsKey("base64") && arq["base64"] != null)
            {
                File.WriteAllBytes(destino, Convert.FromBase64String(Convert.ToString(arq["base64"])));
            }
            else if (arq.ContainsKey("url") && arq["url"] != null)
            {
                using (var web = new WebClient())
                {
                    web.Headers[HttpRequestHeader.UserAgent] = "SuporteSendi/" + VERSAO;
                    if (arq.ContainsKey("cabecalhos") && arq["cabecalhos"] is Dictionary<string, object>)
                        foreach (var c in (Dictionary<string, object>)arq["cabecalhos"])
                            web.Headers[c.Key] = Convert.ToString(c.Value);
                    web.DownloadFile(Convert.ToString(arq["url"]), destino);
                }
            }
            else throw new Exception("Arquivo sem conteudo: " + nome);

            if (!caminhos.Contains(topo)) caminhos.Add(topo);
        }

        ColocarNaAreaDeTransferencia(caminhos);
        return new Dictionary<string, object> { { "ok", true }, { "copiados", caminhos.Count }, { "pasta", pasta } };
    }

    static void ColocarNaAreaDeTransferencia(StringCollection caminhos)
    {
        var dados = new DataObject();
        dados.SetFileDropList(caminhos);
        // Indica "copiar" (e nao "recortar") para quem for colar.
        dados.SetData("Preferred DropEffect", new MemoryStream(BitConverter.GetBytes(1)));

        // Uma unica imagem: tambem vai como imagem, para colar direto em conversas.
        if (caminhos.Count == 1 && EhImagem(caminhos[0]))
        {
            try
            {
                using (var img = Image.FromFile(caminhos[0])) dados.SetImage(new Bitmap(img));
            }
            catch { }
        }

        // true = os dados continuam na area de transferencia depois que o programa fecha.
        Clipboard.SetDataObject(dados, true, 10, 100);
    }

    // ------------------------------------------------------------------
    // Atualizacao: baixa a nova versao do GitHub e troca os arquivos da
    // extensao instalada (e o proprio auxiliar, se vier um novo).
    // ------------------------------------------------------------------
    static readonly string PastaInstalacao = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "SuporteSendi");

    static Dictionary<string, object> Atualizar(string url)
    {
        Uri uri;
        if (!Uri.TryCreate(url, UriKind.Absolute, out uri) || uri.Scheme != "https" ||
            !(uri.Host == "github.com" || uri.Host.EndsWith(".githubusercontent.com")))
            throw new Exception("Endereco de atualizacao nao permitido.");

        string pastaExtensao = Path.Combine(PastaInstalacao, "extensao");
        if (!File.Exists(Path.Combine(pastaExtensao, "instalacao.json")))
            throw new Exception("A extensao nao foi instalada pelo instalador; atualize manualmente.");

        string temp = Path.Combine(Path.GetTempPath(), "SuporteSendi-atualizacao-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(temp);
        try
        {
            string zip = Path.Combine(temp, "nova.zip");
            using (var web = new WebClient())
            {
                web.Headers[HttpRequestHeader.UserAgent] = "SuporteSendi/" + VERSAO;
                web.DownloadFile(uri, zip);
            }
            string extraido = Path.Combine(temp, "x");
            System.IO.Compression.ZipFile.ExtractToDirectory(zip, extraido);

            // Acha a pasta da extensao dentro do zip (a que tem manifest.json).
            string novaExtensao = null;
            foreach (string m in Directory.GetFiles(extraido, "manifest.json", SearchOption.AllDirectories))
            {
                novaExtensao = Path.GetDirectoryName(m);
                break;
            }
            if (novaExtensao == null) throw new Exception("Pacote de atualizacao invalido.");

            // Troca os arquivos da extensao, mantendo o instalacao.json.
            foreach (string f in Directory.GetFiles(pastaExtensao, "*", SearchOption.AllDirectories))
                if (!Path.GetFileName(f).Equals("instalacao.json", StringComparison.OrdinalIgnoreCase)) File.Delete(f);
            CopiarPasta(novaExtensao, pastaExtensao);

            // Novo auxiliar: renomeia o que esta rodando e coloca o novo no lugar.
            string[] novosExe = Directory.GetFiles(extraido, "SendiAuxiliar.exe", SearchOption.AllDirectories);
            if (novosExe.Length > 0)
            {
                string atual = System.Reflection.Assembly.GetExecutingAssembly().Location;
                string velho = atual + ".old";
                if (File.Exists(velho)) File.Delete(velho);
                File.Move(atual, velho);
                File.Copy(novosExe[0], atual);
            }
            return new Dictionary<string, object> { { "ok", true } };
        }
        finally
        {
            try { Directory.Delete(temp, true); } catch { }
        }
    }

    static void CopiarPasta(string origem, string destino)
    {
        Directory.CreateDirectory(destino);
        foreach (string d in Directory.GetDirectories(origem, "*", SearchOption.AllDirectories))
            Directory.CreateDirectory(d.Replace(origem, destino));
        foreach (string f in Directory.GetFiles(origem, "*", SearchOption.AllDirectories))
            File.Copy(f, f.Replace(origem, destino), true);
    }

    static bool EhImagem(string caminho)
    {
        string ext = Path.GetExtension(caminho).ToLowerInvariant();
        return ext == ".png" || ext == ".jpg" || ext == ".jpeg" || ext == ".bmp" || ext == ".gif";
    }

    // Os arquivos precisam continuar no disco ate o Ctrl+V terminar (o AnyDesk le na hora de colar).
    // Por isso so apagamos copias com mais de 24 horas.
    static void LimparAntigos()
    {
        if (!Directory.Exists(PastaBase)) return;
        foreach (string dir in Directory.GetDirectories(PastaBase))
        {
            try
            {
                if (Directory.GetCreationTime(dir) < DateTime.Now.AddHours(-24)) Directory.Delete(dir, true);
            }
            catch { }
        }
    }

    static string NomeSeguro(string nome)
    {
        nome = Path.GetFileName(nome ?? "");
        foreach (char c in Path.GetInvalidFileNameChars()) nome = nome.Replace(c, '_');
        nome = nome.Trim().TrimEnd('.');
        return string.IsNullOrEmpty(nome) ? "arquivo" : nome;
    }

    static string CaminhoLivre(string pasta, string nome)
    {
        string destino = Path.Combine(pasta, nome);
        int n = 2;
        while (File.Exists(destino))
            destino = Path.Combine(pasta, Path.GetFileNameWithoutExtension(nome) + " (" + n++ + ")" + Path.GetExtension(nome));
        return destino;
    }

    // Protocolo Native Messaging: 4 bytes com o tamanho + JSON em UTF-8.
    static string LerMensagem(Stream s)
    {
        byte[] tam = LerExato(s, 4);
        if (tam == null) return null;
        int n = BitConverter.ToInt32(tam, 0);
        if (n <= 0 || n > 1024 * 1024 * 1024) return null; // mensagem invalida
        byte[] corpo = LerExato(s, n);
        return corpo == null ? null : Encoding.UTF8.GetString(corpo);
    }

    static byte[] LerExato(Stream s, int n)
    {
        byte[] b = new byte[n];
        int lidos = 0;
        while (lidos < n)
        {
            int r = s.Read(b, lidos, n - lidos);
            if (r <= 0) return null;
            lidos += r;
        }
        return b;
    }

    static void EscreverMensagem(Stream s, string json)
    {
        byte[] corpo = Encoding.UTF8.GetBytes(json);
        s.Write(BitConverter.GetBytes(corpo.Length), 0, 4);
        s.Write(corpo, 0, corpo.Length);
        s.Flush();
    }
}
