// Início do painel: login, abas e ligação com a página do Sendi.
const fecharPainel = () => parent.postMessage({ suporteSendi: 'fechar' }, '*');
$('#fechar').addEventListener('click', fecharPainel);
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !$('.dialogo-fundo') && !$('#menu-contexto') && !$('.visualizador')) fecharPainel();
});

let abaAtual = 'conversas';
function mostrarAba(nome) {
  abaAtual = nome;
  $$('.aba').forEach((b) => b.classList.toggle('ativa', b.dataset.aba === nome));
  $$('#tela-app > section').forEach((s) => { s.hidden = s.dataset.aba !== nome; });
  if (nome === 'arquivos') ExploradorArquivos.abrir();
  if (nome === 'fotos') ExploradorFotos.abrir();
  if (nome === 'conversas') Conversas.aoMostrar();
}
$$('.aba').forEach((b) => b.addEventListener('click', () => mostrarAba(b.dataset.aba)));

function mostrarTela(nome) {
  $('#carregando').hidden = true;
  $('#tela-login').hidden = nome !== 'login';
  $('#tela-app').hidden = nome !== 'app';
  $('#sair').hidden = nome !== 'app';
}

let ExploradorArquivos, ExploradorFotos;

async function iniciarApp() {
  $('#quem').textContent = Banco.eu.nome;
  ExploradorArquivos = criarExplorador($('#arquivos'), 'arquivos');
  ExploradorFotos = criarExplorador($('#fotos'), 'fotos');
  await Conversas.iniciar($('#conversas'));
  mostrarTela('app');
  mostrarAba(abaAtual);
}

$('#tela-login').addEventListener('submit', async (e) => {
  e.preventDefault();
  const botao = $('#tela-login button');
  $('#login-erro').textContent = '';
  botao.disabled = true;
  try {
    await Banco.entrar($('#login-usuario').value.trim(), $('#login-senha').value);
    $('#login-senha').value = '';
    await iniciarApp();
  } catch (err) {
    $('#login-erro').textContent = err.message;
  } finally { botao.disabled = false; }
});

$('#sair').addEventListener('click', async () => {
  if (!await dialogo({ titulo: 'Sair da conta?', botoes: ['Sair'] })) return;
  await Banco.sair();
  location.reload();
});

async function verificarAuxiliar() {
  const s = $('#status-auxiliar');
  try {
    await Auxiliar.verificar();
    s.textContent = '● Ctrl+C ativo'; s.className = 'status ok';
  } catch {
    s.textContent = '● Auxiliar ausente'; s.className = 'status erro';
    s.title = 'Rode o instalar.bat para o Ctrl+C funcionar';
  }
}

(async function iniciar() {
  verificarAuxiliar();
  Atualizacao.verificar();
  if (CONFIG.SUPABASE_CHAVE.startsWith('COLE_AQUI')) {
    $('#carregando').textContent = 'Falta configurar a chave do Supabase em painel/config.js.';
    return;
  }
  try {
    if (await Banco.carregarEu()) return await iniciarApp();
  } catch (e) { $('#login-erro').textContent = e.message; }
  mostrarTela('login');
  $('#login-usuario').focus();
})();
