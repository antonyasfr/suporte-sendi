-- Atualização 002: fundo personalizado das conversas.
-- Cada suporte guarda as preferências dele (só ele vê) e as imagens de fundo no bucket "fundos".
-- Rodar uma vez no SQL Editor.

create table public.preferencias (
  id      uuid primary key references public.suportes(id) on delete cascade,
  -- { "padrao": {"tipo":"cor","valor":"#d6e4f0"}, "<id do contato>": {"tipo":"imagem","caminho":"..."} }
  fundos  jsonb not null default '{}'::jsonb
);

grant select, insert, update, delete on public.preferencias to authenticated;
grant all on public.preferencias to service_role;
alter table public.preferencias enable row level security;

create policy "minhas preferencias" on public.preferencias for all to authenticated
  using (id = auth.uid()) with check (id = auth.uid() and public.eh_suporte_ativo());

insert into storage.buckets (id, name, public) values ('fundos', 'fundos', false)
on conflict (id) do nothing;

-- Pasta de cada suporte = id dele; só o dono vê, envia e apaga.
create policy "fundos ver"    on storage.objects for select to authenticated
  using (bucket_id = 'fundos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "fundos enviar" on storage.objects for insert to authenticated
  with check (bucket_id = 'fundos' and public.eh_suporte_ativo() and (storage.foldername(name))[1] = auth.uid()::text);
create policy "fundos apagar" on storage.objects for delete to authenticated
  using (bucket_id = 'fundos' and (storage.foldername(name))[1] = auth.uid()::text);
