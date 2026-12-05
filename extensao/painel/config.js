// Dados do projeto no Supabase (Project Settings > API Keys).
// A chave "publishable"/"anon" é feita para ficar no aplicativo: quem protege os dados
// são as regras de segurança do esquema.sql. NUNCA coloque aqui a chave "secret"/"service_role".
const CONFIG = {
  SUPABASE_URL: 'https://iklkutqjzymrtzoyrshg.supabase.co',
  SUPABASE_CHAVE: 'sb_publishable_vbwoCvFBkZ-q0QJ-qya4ew_aQDbemYX',
  // Quem digita só "ana" no login entra como ana@suporte.sendi
  DOMINIO_LOGIN: 'suporte.sendi',
  // Limite por arquivo do plano gratuito do Supabase. No plano Pro, aumentar.
  LIMITE_MB: 50,
  // Onde a extensão procura novas versões (GitHub). Ex.: 'usuario/suporte-sendi'
  REPOSITORIO: 'antonyasfr/suporte-sendi',
};
