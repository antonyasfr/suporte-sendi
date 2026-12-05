-- =====================================================================
-- Suporte Sendi: estrutura do banco de dados (Supabase)
-- Rodar UMA vez no SQL Editor do Supabase (cole tudo e clique em Run).
-- =====================================================================

create extension if not exists pg_trgm with schema extensions;  -- busca por nome
create extension if not exists pg_cron;                          -- limpeza automática das 24h

-- ---------------------------------------------------------------------
-- Suportes (só quem está aqui e ativo consegue usar a extensão)
-- ---------------------------------------------------------------------
create table public.suportes (
  id         uuid primary key references auth.users(id) on delete cascade,
  nome       text not null,
  usuario    text not null unique,
  admin      boolean not null default false,
  ativo      boolean not null default true,
  criado_em  timestamptz not null default now()
);

create or replace function public.eh_suporte_ativo() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.suportes where id = auth.uid() and ativo);
$$;

create or replace function public.eh_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.suportes where id = auth.uid() and ativo and admin);
$$;

-- Ao cadastrar um usuário no Supabase, ele vira suporte automaticamente.
create or replace function public.novo_suporte() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.suportes (id, nome, usuario)
  values (new.id,
          coalesce(nullif(new.raw_user_meta_data->>'nome', ''), split_part(new.email, '@', 1)),
          split_part(new.email, '@', 1));
  return new;
end $$;

create trigger ao_criar_usuario
  after insert on auth.users
  for each row execute function public.novo_suporte();

-- ---------------------------------------------------------------------
-- Pastas (área 'arquivos' ou 'fotos'); pastas podem ter subpastas
-- apagado_em preenchido = está em "Arquivos antigos"
-- ---------------------------------------------------------------------
create table public.pastas (
  id           uuid primary key default gen_random_uuid(),
  area         text not null check (area in ('arquivos', 'fotos')),
  nome         text not null,
  pai_id       uuid references public.pastas(id) on delete restrict,
  criado_por   uuid references public.suportes(id) on delete set null,
  criado_em    timestamptz not null default now(),
  apagado_em   timestamptz,
  apagado_por  uuid references public.suportes(id) on delete set null
);
create index pastas_navegar on public.pastas (area, pai_id);

-- ---------------------------------------------------------------------
-- Arquivos e fotos (o conteúdo fica no Storage; aqui fica a ficha)
-- ---------------------------------------------------------------------
create table public.arquivos (
  id              uuid primary key default gen_random_uuid(),
  area            text not null check (area in ('arquivos', 'fotos')),
  pasta_id        uuid references public.pastas(id) on delete restrict,
  nome            text not null,
  caminho         text not null unique,        -- caminho no Storage
  tamanho         bigint not null default 0,
  tipo            text,                        -- ex.: application/zip, image/png
  conteudo_zip    jsonb,                       -- lista do que tem dentro do zip
  enviado_por     uuid references public.suportes(id) on delete set null,
  criado_em       timestamptz not null default now(),
  apagado_em      timestamptz,                 -- preenchido = "Arquivos antigos"
  apagado_por     uuid references public.suportes(id) on delete set null,
  substituido_por uuid references public.arquivos(id) on delete set null
);
create index arquivos_navegar on public.arquivos (area, pasta_id) where apagado_em is null;
create index arquivos_antigos on public.arquivos (area, apagado_em) where apagado_em is not null;
create index arquivos_busca on public.arquivos using gin (nome extensions.gin_trgm_ops);

-- ---------------------------------------------------------------------
-- Figurinhas (cada suporte tem as suas; todos conseguem ver nas conversas)
-- ---------------------------------------------------------------------
create table public.figurinhas (
  id         uuid primary key default gen_random_uuid(),
  dono       uuid not null references public.suportes(id) on delete cascade,
  caminho    text not null unique,
  criado_em  timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Mensagens privadas (apagadas automaticamente após 24 horas)
-- ---------------------------------------------------------------------
create table public.mensagens (
  id             bigint generated always as identity primary key,
  de             uuid not null references public.suportes(id) on delete cascade,
  para           uuid not null references public.suportes(id) on delete cascade,
  texto          text,
  arquivo_id     uuid references public.arquivos(id) on delete set null,   -- arquivo da aba Arquivos
  anexo_caminho  text,                                                     -- arquivo enviado do PC
  anexo_nome     text,
  anexo_tamanho  bigint,
  figurinha_id   uuid references public.figurinhas(id) on delete set null,
  criado_em      timestamptz not null default now(),
  check (coalesce(texto, '') <> '' or arquivo_id is not null
         or anexo_caminho is not null or figurinha_id is not null)
);
create index mensagens_conversa on public.mensagens (de, para, criado_em);
create index mensagens_conversa_inv on public.mensagens (para, de, criado_em);
create index mensagens_idade on public.mensagens (criado_em);

alter publication supabase_realtime add table public.mensagens;  -- mensagens chegam na hora

select cron.schedule(
  'limpar-mensagens-24h', '*/10 * * * *',
  $$ delete from public.mensagens where criado_em < now() - interval '24 hours' $$
);
-- Os anexos enviados do PC (bucket "conversas") serão apagados por uma
-- Edge Function na etapa das Conversas.

-- ---------------------------------------------------------------------
-- Acesso pela Data API: liberado só para quem fez login (nada para anônimos).
-- Necessário quando "Grant API access to new tables automatically" está desmarcado.
-- ---------------------------------------------------------------------
grant usage on schema public to authenticated, service_role;
grant select, update                 on public.suportes   to authenticated;
grant select, insert, update, delete on public.pastas     to authenticated;
grant select, insert, update, delete on public.arquivos   to authenticated;
grant select, insert, delete         on public.figurinhas to authenticated;
grant select, insert                 on public.mensagens  to authenticated;
grant all on public.suportes, public.pastas, public.arquivos,
             public.figurinhas, public.mensagens          to service_role;

-- ---------------------------------------------------------------------
-- Segurança: cada tabela só responde para suportes ativos
-- ---------------------------------------------------------------------
alter table public.suportes   enable row level security;
alter table public.pastas     enable row level security;
alter table public.arquivos   enable row level security;
alter table public.figurinhas enable row level security;
alter table public.mensagens  enable row level security;

create policy "ver suportes"      on public.suportes for select to authenticated using (public.eh_suporte_ativo());
create policy "admin edita"       on public.suportes for update to authenticated using (public.eh_admin()) with check (public.eh_admin());

create policy "ver pastas"        on public.pastas for select to authenticated using (public.eh_suporte_ativo());
create policy "criar pastas"      on public.pastas for insert to authenticated with check (public.eh_suporte_ativo() and criado_por = auth.uid());
create policy "editar pastas"     on public.pastas for update to authenticated using (public.eh_suporte_ativo()) with check (public.eh_suporte_ativo());
create policy "apagar de vez pastas" on public.pastas for delete to authenticated using (public.eh_suporte_ativo() and apagado_em is not null);

create policy "ver arquivos"      on public.arquivos for select to authenticated using (public.eh_suporte_ativo());
create policy "enviar arquivos"   on public.arquivos for insert to authenticated with check (public.eh_suporte_ativo() and enviado_por = auth.uid());
create policy "editar arquivos"   on public.arquivos for update to authenticated using (public.eh_suporte_ativo()) with check (public.eh_suporte_ativo());
-- Só dá para apagar de vez o que já está em "Arquivos antigos".
create policy "apagar de vez arquivos" on public.arquivos for delete to authenticated using (public.eh_suporte_ativo() and apagado_em is not null);

create policy "ver figurinhas"    on public.figurinhas for select to authenticated using (public.eh_suporte_ativo());
create policy "criar figurinha"   on public.figurinhas for insert to authenticated with check (public.eh_suporte_ativo() and dono = auth.uid());
create policy "apagar figurinha"  on public.figurinhas for delete to authenticated using (dono = auth.uid());

create policy "ver minhas conversas" on public.mensagens for select to authenticated
  using (public.eh_suporte_ativo() and auth.uid() in (de, para));
create policy "enviar mensagem"      on public.mensagens for insert to authenticated
  with check (public.eh_suporte_ativo() and de = auth.uid() and para <> auth.uid());

-- ---------------------------------------------------------------------
-- Storage: onde ficam os arquivos de verdade (todos privados)
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public) values
  ('arquivos',   'arquivos',   false),
  ('fotos',      'fotos',      false),
  ('conversas',  'conversas',  false),
  ('figurinhas', 'figurinhas', false)
on conflict (id) do nothing;

-- arquivos e fotos: todos os suportes ativos veem, enviam e apagam
create policy "biblioteca ver"    on storage.objects for select to authenticated
  using (bucket_id in ('arquivos', 'fotos') and public.eh_suporte_ativo());
create policy "biblioteca enviar" on storage.objects for insert to authenticated
  with check (bucket_id in ('arquivos', 'fotos') and public.eh_suporte_ativo());
create policy "biblioteca apagar" on storage.objects for delete to authenticated
  using (bucket_id in ('arquivos', 'fotos') and public.eh_suporte_ativo());

-- figurinhas: pasta de cada suporte = id dele; todos veem, só o dono envia/apaga
create policy "figurinhas ver"    on storage.objects for select to authenticated
  using (bucket_id = 'figurinhas' and public.eh_suporte_ativo());
create policy "figurinhas enviar" on storage.objects for insert to authenticated
  with check (bucket_id = 'figurinhas' and public.eh_suporte_ativo()
              and (storage.foldername(name))[1] = auth.uid()::text);
create policy "figurinhas apagar" on storage.objects for delete to authenticated
  using (bucket_id = 'figurinhas' and (storage.foldername(name))[1] = auth.uid()::text);

-- conversas: caminho "<quem enviou>/<quem recebe>/<arquivo>"; só os dois veem
create policy "conversas ver"     on storage.objects for select to authenticated
  using (bucket_id = 'conversas' and public.eh_suporte_ativo()
         and auth.uid()::text in ((storage.foldername(name))[1], (storage.foldername(name))[2]));
create policy "conversas enviar"  on storage.objects for insert to authenticated
  with check (bucket_id = 'conversas' and public.eh_suporte_ativo()
              and (storage.foldername(name))[1] = auth.uid()::text);
create policy "conversas apagar"  on storage.objects for delete to authenticated
  using (bucket_id = 'conversas' and (storage.foldername(name))[1] = auth.uid()::text);

-- ---------------------------------------------------------------------
-- Preferências de cada suporte (fundo das conversas) — atualizacao-002
-- ---------------------------------------------------------------------
create table public.preferencias (
  id      uuid primary key references public.suportes(id) on delete cascade,
  fundos  jsonb not null default '{}'::jsonb
);
grant select, insert, update, delete on public.preferencias to authenticated;
grant all on public.preferencias to service_role;
alter table public.preferencias enable row level security;
create policy "minhas preferencias" on public.preferencias for all to authenticated
  using (id = auth.uid()) with check (id = auth.uid() and public.eh_suporte_ativo());

insert into storage.buckets (id, name, public) values ('fundos', 'fundos', false)
on conflict (id) do nothing;
create policy "fundos ver"    on storage.objects for select to authenticated
  using (bucket_id = 'fundos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "fundos enviar" on storage.objects for insert to authenticated
  with check (bucket_id = 'fundos' and public.eh_suporte_ativo() and (storage.foldername(name))[1] = auth.uid()::text);
create policy "fundos apagar" on storage.objects for delete to authenticated
  using (bucket_id = 'fundos' and (storage.foldername(name))[1] = auth.uid()::text);
