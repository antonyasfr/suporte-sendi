# Configurar o Supabase

## 1. Criar o projeto

1. Entre em supabase.com e crie a conta (ou entre com a da empresa).
2. **New project**: nome `suporte-sendi`, região **South America (São Paulo)**, crie uma senha forte para o banco e guarde.
3. Espere o projeto terminar de criar (1 a 2 minutos).

## 2. Criar as tabelas

1. Menu lateral: **SQL Editor** → **New query**.
2. Cole todo o conteúdo de `supabase/esquema.sql` e clique em **Run**.
3. Deve aparecer "Success". Rode só uma vez.

## 3. Fechar o cadastro público

Em **Authentication** → **Sign In / Providers**:

- Desligue **Allow new users to sign up** (só você cadastra suportes).
- Em **Email**, desligue **Confirm email**.

## 4. Cadastrar os suportes

Em **Authentication** → **Users** → **Add user** → **Create new user**:

- Email: `ana@suporte.sendi` (no login da extensão ela digita só `ana`)
- Senha: a senha do suporte
- Marque **Auto Confirm User**

Para deixar alguém como administrador, rode no SQL Editor:

```sql
update public.suportes set admin = true, nome = 'Ana' where usuario = 'ana';
```

Para bloquear um suporte sem apagar: `update public.suportes set ativo = false where usuario = 'ana';`

## 5. Ligar a extensão ao projeto

Em **Project Settings** → **API** (ou **API Keys**), copie:

- **Project URL**
- A chave **anon public** (ou **publishable**). Nunca use a chave **service_role** / **secret**.

Coloque os dois em `extensao/painel/config.js`.

## Limites do plano gratuito

| | Gratuito | Pro (US$ 25/mês) |
|---|---|---|
| Tamanho máximo por arquivo | 50 MB | até 500 GB |
| Espaço total de arquivos | 1 GB | 100 GB |
| Projeto pausa sem uso | após 7 dias | não pausa |
